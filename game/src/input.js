// input.js — keyboard and mouse for Glass Reef GP.
// Held keys feed the simulation each frame; presses (item, pause, confirm)
// are edge-triggered. Holding the left mouse button steers toward the cursor
// and drives, clicking menus and the item slot works too.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 640, y: 240, down: false, clicked: null };
    this.bindKeyboard();
    this.bindMouse();
  }

  bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(code);
      this.keys.add(code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  bindMouse() {
    const toGame = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: (e.clientX - rect.left) / rect.width * this.canvas.width,
        y: (e.clientY - rect.top) / rect.height * this.canvas.height,
      };
    };
    this.canvas.addEventListener('mousemove', (e) => {
      const pos = toGame(e);
      this.mouse.x = pos.x;
      this.mouse.y = pos.y;
    });
    this.canvas.addEventListener('mousedown', (e) => {
      const pos = toGame(e);
      this.mouse.x = pos.x;
      this.mouse.y = pos.y;
      this.mouse.down = true;
      this.mouse.clicked = { x: pos.x, y: pos.y };
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Snapshot for one simulation step. `playerScreenX` anchors mouse steering.
  read(playerScreenX = 640) {
    const k = this.keys;
    const mouseSteer = this.mouse.down
      ? Math.max(-1, Math.min(1, (this.mouse.x - playerScreenX) / 190))
      : 0;
    const input = {
      up: k.has('KeyW') || k.has('ArrowUp') || this.mouse.down,
      down: k.has('KeyS') || k.has('ArrowDown'),
      left: k.has('KeyA') || k.has('ArrowLeft') || mouseSteer < -0.18,
      right: k.has('KeyD') || k.has('ArrowRight') || mouseSteer > 0.18,
      drift: k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight'),
      itemPressed: this.pressed.has('KeyE') || this.pressed.has('KeyF') || this.pressed.has('Enter'),
    };
    return input;
  }

  wasPressed(code) { return this.pressed.has(code); }

  // Consume the click (if any) and return the button it hit.
  takeClickedButton(buttons) {
    const click = this.mouse.clicked;
    this.mouse.clicked = null;
    if (!click) return null;
    return buttons.find((b) =>
      click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h) || null;
  }

  hoveredButton(buttons) {
    const { x, y } = this.mouse;
    return buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = null;
  }
}
