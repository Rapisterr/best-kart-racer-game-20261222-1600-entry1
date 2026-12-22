#!/usr/bin/env python3
"""Capture Glass Reef GP screenshots: real renders of the game's own code.

Serves game/ over a local static server, opens each deterministic
?shot= scene in headless Chromium at exactly 1280x480, and encodes the
capture as JPEG (the PNG capture alone exceeds the 256 KiB screenshot cap).
Usage: python3 tools/make-screenshots.py [chromium-binary]
"""

import glob
import http.server
import io
import os
import subprocess
import sys
import threading

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = [
    ("1-cover-drift-battle.jpg", "cover", 0),   # Glass Reef Causeway
    ("2-starting-grid.jpg", "grid", 2),         # Sunken Bell Market
    ("3-final-lap-chase.jpg", "final", 1),      # Kelp Canyon Run
    ("4-finish-first.jpg", "finish", 0),
]


def find_chromium():
    if len(sys.argv) > 1:
        return sys.argv[1]
    candidates = sorted(glob.glob(os.path.expanduser(
        "~/.cache/ms-playwright/chromium_headless_shell-*/"
        "chrome-headless-shell-linux64/chrome-headless-shell")))
    if candidates:
        return candidates[-1]
    return "chromium"


def main():
    game_dir = os.path.join(ROOT, "game")
    handler = lambda *a, **kw: http.server.SimpleHTTPRequestHandler(
        *a, directory=game_dir, **kw)
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    chrome = find_chromium()
    out_dir = os.path.join(ROOT, "screenshots")
    os.makedirs(out_dir, exist_ok=True)
    try:
        for filename, scene, track in SHOTS:
            url = f"http://127.0.0.1:{port}/index.html?shot={scene}&seed=1&track={track}"
            tmp_png = os.path.join(out_dir, ".capture.png")
            subprocess.run(
                [chrome, "--headless", "--disable-gpu", "--no-sandbox",
                 "--hide-scrollbars", "--force-device-scale-factor=1",
                 "--window-size=1280,480", "--virtual-time-budget=3000",
                 f"--screenshot={tmp_png}", url],
                capture_output=True, check=True)
            image = Image.open(tmp_png).convert("RGB")
            os.remove(tmp_png)
            assert image.size == (1280, 480), image.size
            path = os.path.join(out_dir, filename)
            image.save(path, "JPEG", quality=86, optimize=True)
            print(filename, os.path.getsize(path), "bytes", image.size)
    finally:
        server.shutdown()


if __name__ == "__main__":
    main()
