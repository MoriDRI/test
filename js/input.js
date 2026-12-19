// Клавиатура и мышь. Клавиши читаются по физическому положению (e.code), так что раскладка не важна.
export class Input {
  constructor(cv) {
    this.keys = new Set(); this.mx = window.innerWidth / 2; this.my = window.innerHeight / 2; this.fire = false;
    this.onKey = () => false; this.onWheel = () => {}; this.onMouse = () => {}; this.active = () => false;
    const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (this.active() && ['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Quote', 'Slash'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (this.onKey(e.code, e)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.fire = false; });
    window.addEventListener('mousemove', (e) => { this.mx = e.clientX; this.my = e.clientY; });
    cv.addEventListener('mousedown', (e) => { this.mx = e.clientX; this.my = e.clientY; if (e.button === 0) this.fire = true; this.onMouse(e.button); e.preventDefault(); });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.fire = false; });
    window.addEventListener('contextmenu', (e) => { if (this.active()) e.preventDefault(); });
    window.addEventListener('wheel', (e) => { if (this.active()) this.onWheel(e.deltaY); }, { passive: true });
  }
  down(c) { return this.keys.has(c); }
  mvx() { return (this.down('KeyD') || this.down('ArrowRight') ? 1 : 0) - (this.down('KeyA') || this.down('ArrowLeft') ? 1 : 0); }
  mvy() { return (this.down('KeyS') || this.down('ArrowDown') ? 1 : 0) - (this.down('KeyW') || this.down('ArrowUp') ? 1 : 0); }
}
