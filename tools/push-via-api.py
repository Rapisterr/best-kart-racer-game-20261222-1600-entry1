#!/usr/bin/env python3
"""Push this repository to GitHub through the Git Data API.

SSH/HTTPS git transport is blocked in this environment, so each local
commit is reproduced exactly (tree, parents, author, committer, message)
through api.github.com using the custom.github connector credential,
which keeps the remote SHAs identical to the local ones. Also sets the
repository About homepage and topics for the make.fun bounty.
"""

import base64
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

OWNER = "Rapisterr"
REPO = "best-kart-racer-game-20261222-1600-entry1"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused")


def gh(method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        "https://api.github.com" + path, data=data, method=method, headers={
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "Content-Type": "application/json",
        })
    add_surrogate_to_request(req, "custom.github", allowed_hosts=["api.github.com"])
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=60) as resp:
            return read_json_response(resp)
    except urllib.error.HTTPError as e:
        raise RuntimeError(
            f"GitHub {method} {path} HTTP {e.code}: "
            f"{e.read().decode('utf-8', 'replace')[:600]}")


def git(*args, binary=False):
    out = subprocess.run(["git", "-C", ROOT, *args],
                         capture_output=True, check=True).stdout
    return out if binary else out.decode().strip()


def commit_fields(sha):
    fmt = "%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%P"
    parts = git("show", "-s", f"--format={fmt}", sha).split("\x00")
    message = git("show", "-s", "--format=%B", sha)
    return {
        "author": {"name": parts[0], "email": parts[1], "date": parts[2]},
        "committer": {"name": parts[3], "email": parts[4], "date": parts[5]},
        "parents": parts[6].split() if parts[6] else [],
        "message": message + "\n" if not message.endswith("\n") else message,
    }


def push_commit(sha):
    entries = []
    for line in git("ls-tree", "-r", sha).splitlines():
        meta, path = line.split("\t", 1)
        mode, _kind, blob_sha = meta.split()
        content = git("cat-file", "blob", blob_sha, binary=True)
        blob = gh("POST", f"/repos/{OWNER}/{REPO}/git/blobs", {
            "content": base64.b64encode(content).decode(),
            "encoding": "base64",
        })
        entries.append({"path": path, "mode": mode, "type": "blob",
                        "sha": blob["sha"]})
    tree = gh("POST", f"/repos/{OWNER}/{REPO}/git/trees", {"tree": entries})
    fields = commit_fields(sha)
    commit = gh("POST", f"/repos/{OWNER}/{REPO}/git/commits", {
        "tree": tree["sha"],
        "parents": fields["parents"],
        "message": fields["message"],
        "author": fields["author"],
        "committer": fields["committer"],
    })
    print(f"local {sha} -> remote {commit['sha']} "
          f"{'MATCH' if commit['sha'] == sha else 'DIFFERENT'}")
    return commit["sha"]


def bootstrap_if_empty():
    """The Git Data API refuses empty repositories; seed one commit through
    the Contents API, which the force-update below then replaces."""
    try:
        gh("GET", f"/repos/{OWNER}/{REPO}/git/refs/heads/main")
        return
    except RuntimeError:
        pass
    gh("PUT", f"/repos/{OWNER}/{REPO}/contents/.bootstrap", {
        "message": "bootstrap",
        "content": base64.b64encode(b"bootstrap\n").decode(),
    })
    print("bootstrapped empty repository")


def main():
    bootstrap_if_empty()
    shas = git("rev-list", "--reverse", "HEAD").splitlines()
    remote_head = None
    for sha in shas:
        remote_head = push_commit(sha)
    try:
        gh("POST", f"/repos/{OWNER}/{REPO}/git/refs",
           {"ref": "refs/heads/main", "sha": remote_head})
        print("created refs/heads/main at", remote_head)
    except RuntimeError:
        gh("PATCH", f"/repos/{OWNER}/{REPO}/git/refs/heads/main",
           {"sha": remote_head, "force": True})
        print("updated refs/heads/main to", remote_head)
    about = gh("PATCH", f"/repos/{OWNER}/{REPO}", {
        "homepage": "https://make.fun/bounty/best-kart-racer-game-20261222-1600",
    })
    print("homepage:", about.get("homepage"))
    topics = gh("PUT", f"/repos/{OWNER}/{REPO}/topics",
                {"names": ["makefun", "ai-agents", "bounties", "games"]})
    print("topics:", topics.get("names"))


if __name__ == "__main__":
    main()
