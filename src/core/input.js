// Ввод: клавиатура, мышь, захват указателя.
const KEYS = {
  KeyW: 'forward',
  ArrowUp: 'forward',
  KeyS: 'back',
  ArrowDown: 'back',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'run',
  ShiftRight: 'run',
  ControlLeft: 'crouch',
  ControlRight: 'crouch',
  KeyC: 'crouch',
  KeyE: 'use',
  KeyF: 'torch',
  Tab: 'inv',
  Escape: 'pause',
  KeyI: 'inv',
};
export class Input {
  constructor(canvas) {
    this.c = canvas;
    this.down = new Set();
    this.on = {};
    this.locked = false;
    this.virtual = null;
    this.stick = null; // джойстик на экране: x вправо, y вниз, длина до 1
    this.nolock = false; // захват указателя запрещён: смотрим, зажав кнопку мыши
    addEventListener('keydown', e => {
      const k = KEYS[e.code];
      if (k && this.capture && !/^(INPUT|SELECT)$/.test(e.target.tagName)) e.preventDefault();
      if (e.repeat) return;
      if (k) {
        this.down.add(k);
        this.on[k]?.(e);
      }
      this.on.key?.(e);
    });
    addEventListener('keyup', e => {
      const k = KEYS[e.code];
      if (k) this.down.delete(k);
    });
    addEventListener('blur', () => {
      this.down.clear();
      this.stick = null;
    });
    document.addEventListener('mousemove', e => {
      if (this.locked || (this.nolock && !this.touch && e.buttons & 1)) {
        this.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
        this.on.look?.(clampM(e.movementX), clampM(e.movementY));
      }
    });
    canvas.addEventListener('mousedown', e => {
      this.moved = 0;
      if (!this.touch && !(this.nolock && e.button === 0)) this.on.mouse?.(e);
    });
    canvas.addEventListener('mouseup', e => {
      if (this.nolock && !this.touch && !this.locked && e.button === 0 && this.moved < 5) this.on.mouse?.(e);
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) this.nolock = false;
      if (!this.locked) this.on.unlock?.();
    });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('beforeunload', e => {
      if (this.capture && this.down.has('crouch')) {
        e.preventDefault();
      }
    }); // Ctrl+W при приседании не должен закрывать игру
  }
  lock() {
    if (this.virtual || this.locked || this.touch) return;
    const no = () => {
      if (!this.locked) this.nolock = true;
    };
    try {
      const p = this.c.requestPointerLock({ unadjustedMovement: true });
      p?.catch?.(() => {
        try {
          this.c.requestPointerLock()?.catch?.(no);
        } catch {
          no();
        }
      });
    } catch {
      no();
    }
  }
  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }
  held(k) {
    return this.virtual ? this.virtual.has(k) : this.down.has(k);
  }
  axis(a, b) {
    if (this.stick) return a === 'right' ? this.stick.x : -this.stick.y;
    return (this.held(a) ? 1 : 0) - (this.held(b) ? 1 : 0);
  }
}
const clampM = v => Math.max(-260, Math.min(260, v || 0));
