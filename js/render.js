// Отрисовка мира на Canvas 2D. Вся графика процедурная — без картинок.
import { TILE, MW, MH, WORLD_W, WORLD_H, PLAYER_R } from './map.js';
import { ENEMIES, BK, EL_COL, PICKUPS, PROPS, PROP, ZONE, CLASSES, BUFF, ST, EF, AFFIX, CURSES, BOONS, MUTATIONS, WEAPONS } from './data.js';
import { PERFECT_A, PERFECT_B } from './sim.js';
import { TAU, clamp } from './util.js';

function poly(c, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); }
function ngon(c, n, r, rot = 0) { c.beginPath(); for (let i = 0; i < n; i++) { const a = rot + (i * TAU) / n; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); }
// Формы врагов: рисуются «носом» вправо
const SHAPES = {
  tri: (c, r) => poly(c, [r, 0, -r * 0.8, r * 0.8, -r * 0.45, 0, -r * 0.8, -r * 0.8]),
  dart: (c, r) => poly(c, [r * 1.3, 0, -r, r * 0.7, -r * 0.4, 0, -r, -r * 0.7]),
  diamond: (c, r) => poly(c, [r, 0, 0, r * 0.75, -r, 0, 0, -r * 0.75]),
  circle: (c, r) => { c.beginPath(); c.arc(0, 0, r, 0, TAU); },
  square: (c, r) => poly(c, [r, -r * 0.5, r * 1.15, 0, r, r * 0.5, r * 0.6, r * 0.9, -r * 0.8, r * 0.9, -r * 0.8, -r * 0.9, r * 0.6, -r * 0.9]),
  blob: (c, r) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * TAU) / 10, rr = r * (i % 2 ? 0.82 : 1.05); c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); },
  shield: (c, r) => { c.beginPath(); c.arc(0, 0, r * 0.8, 0, TAU); },
  dot: (c, r) => ngon(c, 5, r, 0),
  cross: (c, r) => { const a = r * 0.38; poly(c, [r, -a, r, a, a, a, a, r, -a, r, -a, a, -r, a, -r, -a, -a, -a, -a, -r, a, -r, a, -a]); },
  hex: (c, r) => ngon(c, 6, r),
  arrow: (c, r) => poly(c, [r * 1.5, -r * 0.15, r * 1.5, r * 0.15, r * 0.2, r * 0.3, -r * 0.6, r * 0.9, -r, 0, -r * 0.6, -r * 0.9, r * 0.2, -r * 0.3]),
  ghost: (c, r) => { c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); c.lineTo(-r, r); c.lineTo(-r * 0.5, r * 0.5); c.lineTo(-r, 0); c.lineTo(-r * 0.5, -r * 0.5); c.lineTo(-r, -r); c.closePath(); },
  oct: (c, r) => ngon(c, 8, r, TAU / 16),
  star: (c, r) => { c.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * TAU) / 10, rr = i % 2 ? r * 0.5 : r * 1.1; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); },
  bag: (c, r) => { c.beginPath(); c.arc(-r * 0.1, 0, r * 0.9, 0, TAU); },
  crystal: (c, r) => poly(c, [0, -r * 1.2, r * 0.7, 0, 0, r * 1.2, -r * 0.7, 0]),
  boss1: (c, r) => poly(c, [r, -r * 0.35, r * 1.1, 0, r, r * 0.35, r * 0.75, r * 0.8, 0, r, -r * 0.8, r * 0.75, -r, 0, -r * 0.8, -r * 0.75, 0, -r, r * 0.75, -r * 0.8]),
  boss2: (c, r) => { c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * TAU) / 16, rr = i % 2 ? r * 0.8 : r * 1.05; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); },
  boss3: (c, r) => poly(c, [r * 1.2, 0, r * 0.3, r * 0.5, 0, r * 1.1, -r * 0.5, r * 0.4, -r, 0, -r * 0.5, -r * 0.4, 0, -r * 1.1, r * 0.3, -r * 0.5]),
  boss4: (c, r) => ngon(c, 8, r, TAU / 16),
};
function detail(c, shape, r, col) {
  c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2;
  switch (shape) {
    case 'circle': c.beginPath(); c.arc(0, 0, r * 0.4, 0, TAU); c.fill(); break;
    case 'shield': c.lineWidth = 5; c.beginPath(); c.arc(0, 0, r * 1.05, -1, 1); c.stroke(); break;
    case 'hex': ngon(c, 6, r * 0.5); c.stroke(); break;
    case 'oct': c.beginPath(); c.arc(0, 0, r * 0.45, 0, TAU); c.stroke(); c.fillRect(0, -3, r * 0.9, 6); break;
    case 'bag': c.font = `bold ${r * 1.2}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('$', -r * 0.1, 1); break;
    case 'square': c.beginPath(); c.moveTo(-r * 0.3, -r * 0.5); c.lineTo(r * 0.3, 0); c.lineTo(-r * 0.3, r * 0.5); c.stroke(); break;
    case 'boss1': c.lineWidth = 4; ngon(c, 6, r * 0.5); c.stroke(); c.beginPath(); c.arc(r * 0.45, 0, r * 0.14, 0, TAU); c.fill(); break;
    case 'boss2': c.lineWidth = 3; for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; c.beginPath(); c.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.16, 0, TAU); c.stroke(); } c.beginPath(); c.arc(0, 0, r * 0.2, 0, TAU); c.fill(); break;
    case 'boss3': c.lineWidth = 3; c.beginPath(); c.arc(r * 0.2, 0, r * 0.28, 0, TAU); c.stroke(); break;
    case 'boss4': c.lineWidth = 4; ngon(c, 8, r * 0.62, TAU / 16); c.stroke(); c.beginPath(); c.arc(0, 0, r * 0.28, 0, TAU); c.fill(); break;
    case 'arrow': case 'tri': case 'dart': case 'ghost': c.beginPath(); c.arc(r * 0.15, 0, Math.max(1.5, r * 0.16), 0, TAU); c.fill(); break;
    default: break;
  }
}

export class Renderer {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d', { alpha: false });
    this.sprites = new Map(); this.mapCv = null; this.miniCv = null; this.mapVer = -1; this.haz = [];
    this.scale = 1; this.dpr = 1; this.W = 0; this.H = 0;
    this.resize();
  }
  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.W = this.cv.width = Math.floor(window.innerWidth * this.dpr);
    this.H = this.cv.height = Math.floor(window.innerHeight * this.dpr);
    this.scale = Math.min(this.H / 860, this.W / 1250);
  }
  // экран (CSS-пиксели) → мир
  toWorld(cam, sx, sy) { return [cam.x + (sx * this.dpr - this.W / 2) / this.scale, cam.y + (sy * this.dpr - this.H / 2) / this.scale]; }
  sprite(key, size, fn) {
    let s = this.sprites.get(key);
    if (!s) {
      s = document.createElement('canvas'); s.width = s.height = Math.ceil(size);
      const c = s.getContext('2d'); c.translate(size / 2, size / 2); fn(c);
      this.sprites.set(key, s);
    }
    return s;
  }
  glow(col) {
    return this.sprite('g' + col, 64, (c) => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 32);
      g.addColorStop(0, col); g.addColorStop(0.35, col + 'aa'); g.addColorStop(1, col + '00');
      c.fillStyle = g; c.fillRect(-32, -32, 64, 64);
    });
  }
  enemySprite(def, flash) {
    const r = def.r, size = r * 2.8 + 24;
    return this.sprite('e' + def.id + (flash ? 'f' : ''), size, (c) => {
      c.lineJoin = 'round';
      c.shadowColor = def.col; c.shadowBlur = 12;
      SHAPES[def.shape](c, r);
      c.fillStyle = flash ? '#ffffff' : '#0a0d18'; c.fill();
      c.globalAlpha = flash ? 1 : 0.28; c.fillStyle = flash ? '#fff' : def.col; c.fill(); c.globalAlpha = 1;
      c.strokeStyle = flash ? '#ffffff' : def.col; c.lineWidth = def.boss ? 4 : 2.5; c.stroke();
      c.shadowBlur = 0;
      detail(c, def.shape, r, flash ? '#ffffff' : def.col);
    });
  }
  playerSprite(cls, grey) {
    const col = grey ? '#667' : CLASSES[cls].col;
    return this.sprite('p' + cls + (grey ? 'g' : ''), 64, (c) => {
      c.shadowColor = col; c.shadowBlur = 10;
      c.fillStyle = '#10131f'; c.strokeStyle = col; c.lineWidth = 3;
      c.fillRect(6, -3.5, 16, 7); c.strokeRect(6, -3.5, 16, 7);
      c.beginPath(); c.arc(0, 0, PLAYER_R, 0, TAU); c.fill(); c.stroke();
      c.shadowBlur = 0; c.fillStyle = col;
      c.beginPath(); c.arc(0, 0, PLAYER_R - 5, -0.9, 0.9); c.lineTo(0, 0); c.closePath(); c.fill();
    });
  }
  buildMap(map) {
    const th = map.theme;
    const cv = (this.mapCv = document.createElement('canvas')); cv.width = WORLD_W; cv.height = WORLD_H;
    const c = cv.getContext('2d');
    c.fillStyle = th.floor; c.fillRect(0, 0, WORLD_W, WORLD_H);
    c.strokeStyle = th.grid; c.lineWidth = 1; c.beginPath();
    for (let i = 1; i < MW; i++) { c.moveTo(i * TILE + 0.5, 0); c.lineTo(i * TILE + 0.5, WORLD_H); }
    for (let j = 1; j < MH; j++) { c.moveTo(0, j * TILE + 0.5); c.lineTo(WORLD_W, j * TILE + 0.5); }
    c.stroke();
    // крупная разметка в центре
    c.strokeStyle = th.grid; c.lineWidth = 3; c.beginPath(); c.arc(map.cx, map.cy, 150, 0, TAU); c.stroke();
    const t = map.t, wall = (i, j) => i < 0 || j < 0 || i >= MW || j >= MH || t[j * MW + i] === 1;
    c.fillStyle = th.wall;
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) if (t[j * MW + i] === 1) c.fillRect(i * TILE, j * TILE, TILE, TILE);
    c.fillStyle = 'rgba(0,0,0,0.28)';
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) if (t[j * MW + i] === 1) c.fillRect(i * TILE + 6, j * TILE + 6, TILE - 12, TILE - 12);
    c.strokeStyle = th.edge; c.lineWidth = 3; c.shadowColor = th.edge; c.shadowBlur = 12; c.lineCap = 'round';
    c.beginPath();
    this.haz = [];
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const v = t[j * MW + i];
      if (v === 2) this.haz.push(i, j);
      if (v !== 1) continue;
      const x = i * TILE, y = j * TILE;
      if (!wall(i, j - 1)) { c.moveTo(x, y); c.lineTo(x + TILE, y); }
      if (!wall(i, j + 1)) { c.moveTo(x, y + TILE); c.lineTo(x + TILE, y + TILE); }
      if (!wall(i - 1, j)) { c.moveTo(x, y); c.lineTo(x, y + TILE); }
      if (!wall(i + 1, j)) { c.moveTo(x + TILE, y); c.lineTo(x + TILE, y + TILE); }
    }
    c.stroke();
    // миникарта
    const m = (this.miniCv = document.createElement('canvas')); m.width = MW * 4; m.height = MH * 4;
    const mc = m.getContext('2d');
    mc.fillStyle = 'rgba(8,10,20,0.78)'; mc.fillRect(0, 0, m.width, m.height);
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const v = t[j * MW + i];
      if (v === 1) { mc.fillStyle = th.edge + '88'; mc.fillRect(i * 4, j * 4, 4, 4); }
      else if (v === 2) { mc.fillStyle = th.hazard === 'lava' ? '#ff5a1f55' : th.hazard === 'acid' ? '#5dff3d44' : '#b97bff55'; mc.fillRect(i * 4, j * 4, 4, 4); }
    }
    this.mapVer = -2;
  }
  img(s, x, y, rot, sc = 1) {
    const c = this.c;
    c.save(); c.translate(x, y); if (rot) c.rotate(rot); if (sc !== 1) c.scale(sc, sc);
    c.drawImage(s, -s.width / 2, -s.height / 2); c.restore();
  }
  ring(x, y, r, col, lw = 2, a0 = 0, a1 = TAU) { const c = this.c; c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(x, y, r, a0, a1); c.stroke(); }

  draw(w, ui) {
    const c = this.c, W = this.W, H = this.H, sc = this.scale, t = w.time, gt = w.gt, g = w.g;
    if (this.mapVer !== w.mapVer) { this.buildMap(w.map); this.mapVer = w.mapVer; }
    const th = w.map.theme;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#05060c'; c.fillRect(0, 0, W, H);
    const shx = w.shake ? (Math.random() - 0.5) * w.shake * 2 : 0, shy = w.shake ? (Math.random() - 0.5) * w.shake * 2 : 0;
    const camx = w.cam.x + shx, camy = w.cam.y + shy;
    c.setTransform(sc, 0, 0, sc, W / 2 - camx * sc, H / 2 - camy * sc);
    const vw = W / sc / 2 + 80, vh = H / sc / 2 + 80;
    const vis = (x, y, m = 0) => x > camx - vw - m && x < camx + vw + m && y > camy - vh - m && y < camy + vh + m;
    c.drawImage(this.mapCv, 0, 0);

    // опасные лужи
    if (th.hazard) {
      const hz = th.hazard, ph = gt % 4, on = ph < 1.2, pre = ph > 3.3;
      let col, a;
      if (hz === 'lava') { col = '#ff5a1f'; a = 0.34 + 0.1 * Math.sin(t * 3); }
      else if (hz === 'acid') { col = '#5dff3d'; a = 0.24 + 0.07 * Math.sin(t * 2); }
      else { col = on ? '#e9d6ff' : '#b97bff'; a = on ? 0.6 + 0.2 * Math.sin(t * 40) : pre ? 0.2 + 0.2 * (Math.sin(t * 25) > 0 ? 1 : 0) : 0.1; }
      c.fillStyle = col; c.globalAlpha = a;
      const hzs = this.haz;
      for (let i = 0; i < hzs.length; i += 2) { const x = hzs[i] * TILE, y = hzs[i + 1] * TILE; if (vis(x + 24, y + 24)) c.fillRect(x + 2, y + 2, TILE - 4, TILE - 4); }
      c.globalAlpha = 1;
    }

    // зоны на земле
    for (const z of w.zones.values()) {
      if (!vis(z.x, z.y, z.r)) continue;
      const left = z.end - t, fade = clamp(Math.min(left, t - z.born) * 3, 0, 1);
      if (z.kind === ZONE.HEAL) {
        c.globalAlpha = 0.14 * fade; c.fillStyle = '#4dff9a'; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
        c.globalAlpha = 0.8 * fade; this.ring(z.x, z.y, z.r, '#4dff9a', 2.5);
        c.font = 'bold 18px sans-serif'; c.textAlign = 'center'; c.fillStyle = '#4dff9a';
        for (let i = 0; i < 5; i++) { const a = t * 0.6 + (i * TAU) / 5, rr = z.r * 0.6; c.fillText('✚', z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr + 6); }
      } else if (z.kind === ZONE.DOME) {
        c.globalAlpha = 0.1 * fade; c.fillStyle = '#8f9dff'; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
        c.globalAlpha = 0.9 * fade; this.ring(z.x, z.y, z.r, '#b4bdff', 4); this.ring(z.x, z.y, z.r - 7, '#8f9dff', 1);
      } else if (z.kind === ZONE.FIRE || z.kind === ZONE.EFIRE) {
        c.globalAlpha = (0.22 + 0.08 * Math.sin(t * 12 + z.id)) * fade; c.fillStyle = z.kind === ZONE.FIRE ? '#ff8a2b' : '#ff3d2b';
        c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
        if (Math.random() < 0.25) w.part(z.x + (Math.random() - 0.5) * z.r * 1.4, z.y + (Math.random() - 0.5) * z.r * 1.4, 0, -40, 0.4, 5, z.kind === ZONE.FIRE ? '#ffb347' : '#ff5a3d', 0, 1);
      } else if (z.kind === ZONE.POISON) {
        c.globalAlpha = (0.2 + 0.05 * Math.sin(t * 3 + z.id)) * fade; c.fillStyle = '#7dff5a'; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
      } else if (z.kind === ZONE.FROST) {
        c.globalAlpha = 0.18 * fade; c.fillStyle = '#7ad7ff'; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
      } else if (z.kind === ZONE.BEACON) {
        const pr = g.obj ? g.obj.prog : 0;
        c.globalAlpha = 0.1 + 0.05 * Math.sin(t * 4); c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.fill();
        c.globalAlpha = 0.5; this.ring(z.x, z.y, z.r, '#ffd23f', 2);
        c.globalAlpha = 1; this.ring(z.x, z.y, z.r, '#fff3b0', 6, -Math.PI / 2, -Math.PI / 2 + TAU * pr);
        c.fillStyle = '#ffd23f'; c.font = 'bold 15px sans-serif'; c.textAlign = 'center'; c.fillText('МАЯК ' + Math.round(pr * 100) + '%', z.x, z.y - z.r - 10);
        this.img(this.glow('#ffd23f'), z.x, z.y, 0, 1.2);
      }
      c.globalAlpha = 1;
    }
    // предупреждения об ударах
    for (const wn of w.warns) {
      const k = 1 - wn.t / wn.max, col = wn.kind === 1 ? '#ffd23f' : wn.kind === 2 ? '#ffd23f' : '#ff3048';
      if (wn.line) {
        const a = Math.atan2(wn.y2 - wn.y, wn.x2 - wn.x), len = Math.hypot(wn.x2 - wn.x, wn.y2 - wn.y);
        c.save(); c.translate(wn.x, wn.y); c.rotate(a);
        c.globalAlpha = 0.18 + 0.2 * k; c.fillStyle = col; c.fillRect(0, -wn.r / 2, len, wn.r);
        c.globalAlpha = 0.8; c.strokeStyle = col; c.lineWidth = 2; c.strokeRect(0, -wn.r / 2, len, wn.r);
        c.restore();
      } else {
        c.globalAlpha = 0.16; c.fillStyle = col; c.beginPath(); c.arc(wn.x, wn.y, wn.r, 0, TAU); c.fill();
        c.globalAlpha = 0.35; c.beginPath(); c.arc(wn.x, wn.y, wn.r * k, 0, TAU); c.fill();
        c.globalAlpha = 0.9; this.ring(wn.x, wn.y, wn.r, col, 2.5);
        if (wn.kind === 2) { c.fillStyle = col; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText('ГРУЗ', wn.x, wn.y + 5); }
      }
      c.globalAlpha = 1;
    }
    for (const p of w.portals) {
      const k = clamp(p.t / p.max, 0, 1);
      c.globalAlpha = 0.9 - k * 0.5;
      this.ring(p.x, p.y, 8 + 22 * k, '#c06bff', 3, t * 6, t * 6 + 4.5);
      this.ring(p.x, p.y, 4 + 12 * k, '#ff6bd5', 2, -t * 8, -t * 8 + 4);
      c.globalAlpha = 1;
    }

    // объекты
    c.textAlign = 'center';
    for (const pr of w.props.values()) {
      if (!vis(pr.x, pr.y, 60)) continue;
      const def = PROPS[pr.kind];
      if (pr.kind <= PROP.TOXIC) {
        this.img(this.sprite('pr' + pr.kind, 52, (q) => {
          q.shadowColor = def.col; q.shadowBlur = 10; q.fillStyle = '#12141f'; q.strokeStyle = def.col; q.lineWidth = 3;
          q.beginPath(); q.arc(0, 0, 15, 0, TAU); q.fill(); q.stroke(); q.shadowBlur = 0;
          q.globalAlpha = 0.35; q.fillStyle = def.col; q.fill(); q.globalAlpha = 1;
          q.fillStyle = def.col; q.font = 'bold 17px sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle';
          q.fillText(['♨', '❄', '⚡', '☣'][pr.kind], 0, 1);
        }), pr.x, pr.y, 0);
      } else if (pr.kind === PROP.CRATE) {
        this.img(this.sprite('crate', 48, (q) => {
          q.fillStyle = '#2a2118'; q.strokeStyle = def.col; q.lineWidth = 2.5; q.fillRect(-14, -14, 28, 28); q.strokeRect(-14, -14, 28, 28);
          q.beginPath(); q.moveTo(-14, -14); q.lineTo(14, 14); q.moveTo(14, -14); q.lineTo(-14, 14); q.stroke();
        }), pr.x, pr.y, 0);
      } else if (pr.kind === PROP.DROP) {
        this.img(this.glow('#ffd23f'), pr.x, pr.y, 0, 1.6 + 0.2 * Math.sin(t * 5));
        c.fillStyle = '#3a2f10'; c.strokeStyle = '#ffd23f'; c.lineWidth = 3; c.fillRect(pr.x - 18, pr.y - 18, 36, 36); c.strokeRect(pr.x - 18, pr.y - 18, 36, 36);
        c.fillStyle = '#ffd23f'; c.font = 'bold 20px sans-serif'; c.fillText('★', pr.x, pr.y + 7);
      } else if (pr.kind === PROP.ALTAR) {
        this.img(this.glow('#c06bff'), pr.x, pr.y, 0, 2 + 0.3 * Math.sin(t * 3));
        c.save(); c.translate(pr.x, pr.y); c.rotate(t * 0.8);
        c.strokeStyle = '#c06bff'; c.lineWidth = 3; c.fillStyle = '#1a1028'; ngon(c, 6, 22); c.fill(); c.stroke();
        c.rotate(-t * 1.6); ngon(c, 3, 12); c.stroke(); c.restore();
        if (pr.d) {
          c.font = 'bold 13px sans-serif';
          const y = pr.y - 62;
          c.fillStyle = 'rgba(8,8,18,0.8)'; c.fillRect(pr.x - 150, y - 16, 300, 42);
          c.fillStyle = '#ff7a8a'; c.fillText('Проклятие: ' + CURSES[pr.d[0]].text, pr.x, y);
          c.fillStyle = '#7dffb0'; c.fillText('Награда: ' + BOONS[pr.d[1]].text, pr.x, y + 18);
        }
      }
    }
    // подбираемое
    for (const pk of w.pickups.values()) {
      if (!vis(pk.x, pk.y)) continue;
      const bob = Math.sin(t * 4 + pk.id) * 2, def = PICKUPS[pk.kind], k = clamp((t - pk.born) * 5, 0.2, 1);
      if (pk.kind === 0) {
        c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(pk.x, pk.y + bob, 4.5 * k, 0, TAU); c.fill();
        c.fillStyle = '#fff6c9'; c.beginPath(); c.arc(pk.x - 1, pk.y + bob - 1, 1.8 * k, 0, TAU); c.fill();
      } else {
        this.img(this.glow(def.col), pk.x, pk.y, 0, 1 + 0.15 * Math.sin(t * 6));
        c.fillStyle = '#0c0e18'; c.strokeStyle = def.col; c.lineWidth = 2.5;
        c.beginPath(); c.arc(pk.x, pk.y + bob, 12 * k, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = def.col; c.font = 'bold 15px sans-serif'; c.fillText(def.icon, pk.x, pk.y + bob + 5);
      }
    }
    for (const f of w.flyers) { if (f.cx === undefined) continue; c.fillStyle = f.col; c.beginPath(); c.arc(f.cx, f.cy, f.kind === 0 ? 4 : 8, 0, TAU); c.fill(); }

    // союзные объекты
    for (const a of w.allies) {
      if (a.kind === 0) {
        const col = w.col(a.owner);
        c.fillStyle = '#12141f'; c.strokeStyle = col; c.lineWidth = 3;
        ngon(c, 6, 16); c.save(); c.translate(a.x, a.y); ngon(c, 6, 16); c.fill(); c.stroke(); c.rotate(a.ang); c.fillStyle = col; c.fillRect(0, -3, 22, 6); c.restore();
        c.globalAlpha = 0.7; this.ring(a.x, a.y, 22, col, 2, -Math.PI / 2, -Math.PI / 2 + TAU * a.hp); c.globalAlpha = 1;
      } else {
        c.globalAlpha = 0.45 + 0.25 * Math.sin(t * 20);
        this.img(this.playerSprite(w.cls(a.owner), false), a.x, a.y, a.ang);
        c.globalAlpha = 1;
        this.ring(a.x, a.y, 20 + 3 * Math.sin(t * 8), '#5ad1ff', 1.5);
      }
    }

    // враги
    const giant = g.mut >= 0 && MUTATIONS[g.mut].id === 'giant';
    const me = w.me;
    for (const e of w.enemies.values()) {
      const def = e.def;
      if (!vis(e.x, e.y, 120) && !(def.id === 'core')) continue;
      let scl = (e.affix ? 1.2 : 1) * (giant && !def.boss ? 1.3 : 1);
      const age = t - e.born; if (age < 0.25) scl *= 0.3 + 2.8 * age;
      const r = def.r * scl, fl = e.fl;
      let alpha = 1;
      if (e.st === ST.HIDDEN) alpha = 0.05 + 0.04 * Math.sin(t * 9 + e.id); else if (def.ai === 'phantom') alpha = 0.85;
      // телеграфы состояний
      if (def.ai === 'sniper' && (e.st === ST.AIM || e.st === ST.WINDUP)) {
        const dx = Math.cos(e.a), dy = Math.sin(e.a), len = w.map.ray(e.x, e.y, dx, dy, 1300), hot = e.st === ST.WINDUP;
        c.globalAlpha = hot ? 0.95 : 0.5; c.strokeStyle = hot ? '#ffffff' : '#ff2e63'; c.lineWidth = hot ? 4 : 1.5;
        c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(e.x + dx * len, e.y + dy * len); c.stroke(); c.globalAlpha = 1;
      }
      if (def.ai === 'banner') { c.globalAlpha = 0.07; c.fillStyle = '#ffe066'; c.beginPath(); c.arc(e.x, e.y, 210, 0, TAU); c.fill(); c.globalAlpha = 0.35; this.ring(e.x, e.y, 210, '#ffe066', 1.5); c.globalAlpha = 1; }
      if (def.ai === 'healer' && e.st === ST.CAST && e.aux) {
        const o = w.enemies.get(e.aux);
        if (o) { c.globalAlpha = 0.7 + 0.3 * Math.sin(t * 20); c.strokeStyle = '#7dffb0'; c.lineWidth = 3; c.beginPath(); c.moveTo(e.x, e.y); c.lineTo(o.x, o.y); c.stroke(); c.globalAlpha = 1; }
      }
      if (def.id === 'core' && e.st === ST.BEAM) {
        const nb = e.aux || 2;
        c.globalCompositeOperation = 'lighter';
        for (let i = 0; i < nb; i++) {
          const a = e.a + (i * TAU) / nb, dx = Math.cos(a), dy = Math.sin(a), len = w.map.ray(e.x, e.y, dx, dy, 1500);
          c.strokeStyle = '#b46bff'; c.lineWidth = 14; c.globalAlpha = 0.35; c.beginPath(); c.moveTo(e.x + dx * 40, e.y + dy * 40); c.lineTo(e.x + dx * len, e.y + dy * len); c.stroke();
          c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.globalAlpha = 0.9; c.stroke();
        }
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      }
      if (e.rage) this.img(this.glow('#ff3048'), e.x, e.y, 0, r / 14);
      c.globalAlpha = alpha;
      const flash = (fl & EF.FLASH) || (e.st === ST.FUSE && Math.sin(t * 40) > 0) || (e.st === ST.WINDUP && Math.sin(t * 30) > 0.3);
      const spr = this.enemySprite(def, !!flash);
      const wob = def.shape === 'blob' ? 1 + 0.06 * Math.sin(t * 8 + e.id) : 1;
      this.img(spr, e.x, e.y, def.id === 'crystal' ? 0 : e.a, scl * wob);
      c.globalAlpha = 1;
      if (e.st === ST.HIDDEN) continue;
      if (e.affix) { const af = AFFIX[e.affix]; c.setLineDash([8, 6]); c.lineDashOffset = -t * 30; this.ring(e.x, e.y, r + 7, af.col, 2.5); c.setLineDash([]); }
      if (e.marked) { c.save(); c.translate(e.x, e.y); c.rotate(t * 2); c.strokeStyle = '#ffd23f'; c.lineWidth = 3; for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); c.beginPath(); c.arc(0, 0, r + 16, -0.4, 0.4); c.stroke(); } c.restore(); }
      if (fl & EF.SHIELD) { c.globalAlpha = 0.25; c.fillStyle = '#6ba8ff'; c.beginPath(); c.arc(e.x, e.y, r + 5, 0, TAU); c.fill(); c.globalAlpha = 0.9; this.ring(e.x, e.y, r + 5, '#9cc6ff', 2); c.globalAlpha = 1; }
      if (fl & EF.GUARD) this.ring(e.x, e.y, r + 3, '#ffe066', 2, t * 3, t * 3 + 2);
      if (fl & EF.FROZEN) { c.globalAlpha = 0.55; c.fillStyle = '#bff0ff'; c.beginPath(); c.arc(e.x, e.y, r + 2, 0, TAU); c.fill(); c.globalAlpha = 1; this.ring(e.x, e.y, r + 2, '#ffffff', 2); }
      else if (fl & EF.CHILL) { c.globalAlpha = 0.5; this.ring(e.x, e.y, r + 2, '#7ad7ff', 2); c.globalAlpha = 1; }
      if (fl & EF.BURN && Math.random() < 0.3) w.part(e.x + (Math.random() - 0.5) * r, e.y + (Math.random() - 0.5) * r, 0, -50, 0.35, 5, '#ff9a3d', 0, 1);
      if (fl & EF.POISON && Math.random() < 0.2) w.part(e.x + (Math.random() - 0.5) * r, e.y + (Math.random() - 0.5) * r, 0, -25, 0.5, 4, '#7dff5a', 0, 1);
      if (fl & EF.SHOCK && Math.random() < 0.25) w.part(e.x + (Math.random() - 0.5) * r * 2, e.y + (Math.random() - 0.5) * r * 2, (Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200, 0.12, 3, '#ffe84d', 0, 0);
      if (e.st === ST.STUN || e.st === ST.VULN) { c.fillStyle = '#ffe84d'; for (let i = 0; i < 3; i++) { const a = t * 5 + (i * TAU) / 3; c.beginPath(); c.arc(e.x + Math.cos(a) * (r * 0.7), e.y - r - 6 + Math.sin(a) * 4, 3, 0, TAU); c.fill(); } }
      if (!def.boss && e.hpShow < 0.995) {
        const bw = Math.max(20, r * 2), by = e.y - r - 10;
        c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(e.x - bw / 2, by, bw, 4);
        c.fillStyle = e.affix ? AFFIX[e.affix].col : '#ff4d6d'; c.fillRect(e.x - bw / 2, by, bw * e.hpShow, 4);
      }
    }

    // игроки
    for (const p of w.players.values()) {
      const mine = p.id === w.myId, x = mine ? w.x : p.sx, y = mine ? w.y : p.sy, aim = mine ? w.aim : p.saim, cls = w.cls(p.id), col = CLASSES[cls].col;
      if (p.state === 2) continue;
      if (p.state === 1) {
        c.globalAlpha = 0.75; this.img(this.playerSprite(cls, true), x, y, aim); c.globalAlpha = 1;
        const bl = p.bleed / 100, blink = bl < 0.3 && Math.sin(t * 12) > 0;
        this.ring(x, y, 24, blink ? '#ffffff' : '#ff3048', 4, -Math.PI / 2, -Math.PI / 2 + TAU * bl);
        if (p.revAuto > 0) this.ring(x, y, 30, '#4dff9a', 4, -Math.PI / 2, -Math.PI / 2 + TAU * (p.revAuto / 100));
        c.fillStyle = '#ff3048'; c.font = 'bold 18px sans-serif'; c.fillText('✚', x, y - 30 + Math.sin(t * 6) * 3);
        if (!mine) { c.fillStyle = '#ffb0b8'; c.font = 'bold 12px sans-serif'; c.fillText(w.name(p.id), x, y + 36); }
        continue;
      }
      const fl = p.fl;
      if (fl & BUFF.QUAD) this.img(this.glow('#ff4d6d'), x, y, 0, 1.5 + 0.2 * Math.sin(t * 15));
      if (fl & BUFF.ABIL) this.img(this.glow(col), x, y, 0, 1.6);
      if (fl & BUFF.HASTE && Math.random() < 0.5) w.part(x, y, 0, 0, 0.25, 8, '#5ad1ff', 0, 1);
      if (fl & BUFF.DASH) c.globalAlpha = 0.55;
      this.img(this.playerSprite(cls, false), x, y, aim);
      c.globalAlpha = 1;
      if (p.flash > 0) { c.globalAlpha = 0.6; c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, PLAYER_R + 1, 0, TAU); c.fill(); c.globalAlpha = 1; }
      if (p.muzzle > 0) { const def = WEAPONS[p.w]; this.img(this.glow(def.col), x + Math.cos(aim) * 26, y + Math.sin(aim) * 26, 0, 0.7); }
      if (fl & BUFF.INVULN) { c.globalAlpha = 0.5 + 0.3 * Math.sin(t * 20); this.ring(x, y, PLAYER_R + 7, '#ffe066', 3); c.globalAlpha = 1; }
      if (fl & BUFF.SLOW) this.ring(x, y, PLAYER_R + 4, '#7ad7ff', 2, t * 4, t * 4 + 3);
      if (fl & BUFF.CHARGED) this.ring(x, y, PLAYER_R + 5, '#ffe84d', 2, -t * 9, -t * 9 + 1.5);
      if (p.shield > 0) { c.globalAlpha = 0.6; this.ring(x, y, PLAYER_R + 4, '#6ba8ff', 2); c.globalAlpha = 1; }
      if (p.use > 0) this.ring(x, y, 28, '#ffffff', 4, -Math.PI / 2, -Math.PI / 2 + (TAU * p.use) / 100);
      if (p.orbit) {
        for (let i = 0; i < p.orbit; i++) {
          const a = gt * 3.2 + (i * TAU) / p.orbit, bx = x + Math.cos(a) * 62, by = y + Math.sin(a) * 62;
          c.save(); c.translate(bx, by); c.rotate(a * 3); c.fillStyle = '#d0d6ff'; c.strokeStyle = '#ffffff'; c.lineWidth = 1.5; SHAPES.star(c, 8); c.fill(); c.stroke(); c.restore();
        }
      }
      if (p.drone) {
        const dx = x + Math.cos(gt * 1.4) * 42, dy = y + Math.sin(gt * 1.4) * 42;
        c.fillStyle = '#12141f'; c.strokeStyle = col; c.lineWidth = 2; c.save(); c.translate(dx, dy); ngon(c, 4, 8, t * 2); c.fill(); c.stroke(); c.restore();
      }
      if (!mine) {
        c.fillStyle = col; c.font = 'bold 12px sans-serif'; c.fillText(w.name(p.id), x, y - 26);
        c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(x - 18, y + 20, 36, 4);
        c.fillStyle = '#4dff9a'; c.fillRect(x - 18, y + 20, 36 * clamp(p.hp / p.maxHp, 0, 1), 4);
      }
      if (p.reload >= 0 && !mine) { c.fillStyle = 'rgba(255,255,255,0.7)'; c.fillRect(x - 18, y + 26, 36 * (p.reload / 100), 2); }
    }

    // снаряды и частицы — аддитивно
    c.globalCompositeOperation = 'lighter';
    for (const b of w.bullets.values()) {
      if (!vis(b.x, b.y)) continue;
      const k = b.k, kd = BK[k];
      const col = b.owner < 0 ? (k === 9 ? '#7ad7ff' : '#ff3355') : b.el ? EL_COL[b.el] : '#ffe9a0';
      if (k === 4 || k === 5) {
        const a = clamp(b.life / b.max, 0, 1), s = (1.3 - a) * 1.1;
        c.globalAlpha = a * 0.75; this.img(this.glow(k === 4 ? '#ff7a1f' : '#7ad7ff'), b.x, b.y, 0, s); c.globalAlpha = 1;
      } else if (k === 6) {
        b.rot += 0.5; c.save(); c.translate(b.x, b.y); c.rotate(b.rot); c.strokeStyle = '#d0d6ff'; c.fillStyle = '#5a6080'; c.lineWidth = 2; SHAPES.star(c, 10); c.fill(); c.stroke(); c.restore();
      } else if (k === 3 || k === 13) {
        c.fillStyle = Math.sin(t * 30) > 0 ? '#ffffff' : '#b6ff6b'; c.beginPath(); c.arc(b.x, b.y, kd.r, 0, TAU); c.fill();
      } else if (k === 2) {
        const a = Math.atan2(b.vy, b.vx); c.save(); c.translate(b.x, b.y); c.rotate(a); c.fillStyle = '#ffd0a0'; c.fillRect(-9, -3, 16, 6); c.restore();
        this.img(this.glow('#ff9a3d'), b.x, b.y, 0, 0.6);
      } else if (k >= 8 && k <= 10) {
        this.img(this.glow(col), b.x, b.y, 0, kd.r / 9);
        c.fillStyle = '#ffffff'; c.beginPath(); c.arc(b.x, b.y, kd.r * 0.45, 0, TAU); c.fill();
      } else {
        const l = Math.hypot(b.vx, b.vy) || 1, tl = k === 12 ? 26 : 18;
        c.strokeStyle = col; c.lineWidth = k === 12 ? 4 : k === 7 ? 2 : 3; c.lineCap = 'round';
        c.beginPath(); c.moveTo(b.x, b.y); c.lineTo(b.x - (b.vx / l) * tl, b.y - (b.vy / l) * tl); c.stroke();
      }
    }
    for (const p of w.parts) {
      const a = p.life / p.max;
      c.globalAlpha = a; c.fillStyle = p.col;
      if (p.kind === 1) { const s = p.size * (0.5 + a); c.beginPath(); c.arc(p.x, p.y, s, 0, TAU); c.fill(); }
      else { const s = p.size * (0.4 + 0.6 * a); c.fillRect(p.x - s / 2, p.y - s / 2, s, s); }
    }
    c.globalAlpha = 1;
    for (const r of w.rings) {
      const k = 1 - r.life / r.max;
      if (r.fill) { c.globalAlpha = (1 - k) * 0.5; c.fillStyle = r.col; c.beginPath(); c.arc(r.x, r.y, r.r * (0.4 + 0.6 * k), 0, TAU); c.fill(); }
      c.globalAlpha = 1 - k; this.ring(r.x, r.y, r.r * (0.3 + 0.7 * k), r.col, 3);
    }
    c.lineCap = 'round';
    for (const l of w.lines) {
      const a = l.life / l.max;
      const col = l.kind === 0 ? '#9ff' : l.kind === 1 ? '#ff5a8a' : l.kind === 2 ? '#ff3048' : '#5ad1ff';
      c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = (l.kind === 1 ? 4 : 9) * a + 1;
      c.beginPath(); c.moveTo(l.x1, l.y1); c.lineTo(l.x2, l.y2); c.stroke();
      c.strokeStyle = '#ffffff'; c.lineWidth = 2 * a + 0.5; c.stroke();
    }
    for (const b of w.bolts) {
      c.globalAlpha = b.life / b.max; c.strokeStyle = b.col; c.lineWidth = 3;
      const pts = b.pts;
      c.beginPath(); c.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) {
        const x0 = pts[i - 2], y0 = pts[i - 1], x1 = pts[i], y1 = pts[i + 1];
        for (let s = 1; s <= 3; s++) { const f = s / 4; c.lineTo(x0 + (x1 - x0) * f + (Math.random() - 0.5) * 22, y0 + (y1 - y0) * f + (Math.random() - 0.5) * 22); }
        c.lineTo(x1, y1);
      }
      c.stroke(); c.strokeStyle = '#ffffff'; c.lineWidth = 1; c.stroke();
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';

    // всплывающие числа
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const tx of w.texts) {
      const a = clamp(tx.life / tx.max * 2, 0, 1);
      c.globalAlpha = a; c.font = `bold ${tx.size}px sans-serif`;
      c.strokeStyle = 'rgba(0,0,0,0.8)'; c.lineWidth = 3; c.strokeText(tx.s, tx.x, tx.y);
      c.fillStyle = tx.col; c.fillText(tx.s, tx.x, tx.y);
    }
    c.globalAlpha = 1;
    for (const pg of w.pings) {
      const k = (4 - pg.life) % 1;
      c.globalAlpha = clamp(pg.life, 0, 1); this.ring(pg.x, pg.y, 10 + 30 * k, w.col(pg.id), 3);
      c.fillStyle = w.col(pg.id); c.font = 'bold 13px sans-serif'; c.fillText('▼ ' + w.name(pg.id), pg.x, pg.y - 16);
      c.globalAlpha = 1;
    }
    // подсказка взаимодействия
    const hint = ui.hint;
    if (hint) {
      c.font = 'bold 14px sans-serif';
      const tw = c.measureText(hint.text).width + 20;
      c.fillStyle = 'rgba(8,8,18,0.85)'; c.fillRect(hint.x - tw / 2, hint.y + 34, tw, 24);
      c.fillStyle = '#ffffff'; c.fillText(hint.text, hint.x, hint.y + 51);
    }

    // ───── экранные элементы ─────
    c.setTransform(1, 0, 0, 1, 0, 0);
    const d = this.dpr;
    if (g.mut >= 0 && MUTATIONS[g.mut].id === 'fog' && g.phase === 'wave') {
      const px = W / 2 + (w.x - camx) * sc, py = H / 2 + (w.y - camy) * sc, R = 400 * sc;
      const gr = c.createRadialGradient(px, py, R * 0.45, px, py, R);
      gr.addColorStop(0, 'rgba(6,8,14,0)'); gr.addColorStop(1, 'rgba(6,8,14,0.96)');
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
    }
    // краснеющие края при уроне и малом здоровье
    let vg = w.hurt * 0.7;
    if (me && me.state === 0 && me.hp < me.maxHp * 0.3) vg = Math.max(vg, 0.25 + 0.15 * Math.sin(t * 6));
    if (me && me.state === 1) vg = 0.6;
    if (vg > 0.01) {
      const gr = c.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8);
      gr.addColorStop(0, 'rgba(255,0,30,0)'); gr.addColorStop(1, `rgba(255,0,30,${Math.min(0.8, vg)})`);
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
    }
    // указатели на то, что за экраном
    const arrow = (x, y, col, label, blink) => {
      const dx = (x - camx) * sc, dy = (y - camy) * sc, hw = W / 2 - 46 * d, hh = H / 2 - 46 * d;
      if (Math.abs(dx) < hw && Math.abs(dy) < hh) return;
      if (blink && Math.sin(t * 10) < 0) return;
      const k = Math.min(hw / Math.abs(dx || 1), hh / Math.abs(dy || 1)), ax = W / 2 + dx * k, ay = H / 2 + dy * k, a = Math.atan2(dy, dx);
      c.save(); c.translate(ax, ay); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(14 * d, 0); c.lineTo(-8 * d, 9 * d); c.lineTo(-8 * d, -9 * d); c.closePath(); c.fill(); c.restore();
      if (label) { c.fillStyle = col; c.font = `bold ${12 * d}px sans-serif`; c.textAlign = 'center'; c.fillText(label, ax - Math.cos(a) * 26 * d, ay - Math.sin(a) * 26 * d + 4 * d); }
    };
    for (const p of w.players.values()) if (p.id !== w.myId && p.state !== 2) arrow(p.sx, p.sy, p.state === 1 ? '#ff3048' : w.col(p.id), p.state === 1 ? '✚' : '', p.state === 1);
    for (const pr of w.props.values()) if (pr.kind === PROP.ALTAR) arrow(pr.x, pr.y, '#c06bff', 'ПАКТ'); else if (pr.kind === PROP.DROP) arrow(pr.x, pr.y, '#ffd23f', 'ГРУЗ');
    if (g.obj && !g.obj.state && g.obj.kind !== 2) arrow(g.obj.x, g.obj.y, '#ffd23f', g.obj.kind === 0 ? 'МАЯК' : 'ЦЕЛЬ');
    for (const pk of w.pickups.values()) if (pk.kind >= 2) arrow(pk.x, pk.y, PICKUPS[pk.kind].col, PICKUPS[pk.kind].icon);
    for (const pg of w.pings) arrow(pg.x, pg.y, w.col(pg.id), '▼');
    let shown = 0;
    const few = g.phase === 'wave' && g.left > 0 && g.left <= 6;
    for (const e of w.enemies.values()) {
      if (e.def.boss || e.def.id === 'crystal' || e.def.id === 'thief') arrow(e.x, e.y, e.def.col, e.def.boss ? '☠' : e.def.id === 'thief' ? '$' : '◆');
      else if (few && shown < 8 && e.st !== ST.HIDDEN) { arrow(e.x, e.y, '#ff4d6d', ''); shown++; }
    }

    // миникарта
    if (ui.minimap) {
      const mw = MW * 4 * d, mh = MH * 4 * d, mx = W - mw - 14 * d, my = 14 * d, ms = mw / WORLD_W;
      c.globalAlpha = 0.92; c.drawImage(this.miniCv, mx, my, mw, mh); c.globalAlpha = 1;
      c.strokeStyle = th.edge; c.lineWidth = 1.5 * d; c.strokeRect(mx, my, mw, mh);
      c.fillStyle = '#ff4d6d';
      for (const e of w.enemies.values()) { if (e.st === ST.HIDDEN) continue; const s = e.def.boss ? 4 * d : e.def.id === 'thief' ? 3 * d : 1.6 * d; if (e.def.boss || e.def.id === 'thief' || e.def.id === 'crystal') c.fillStyle = e.def.col; c.fillRect(mx + e.x * ms - s / 2, my + e.y * ms - s / 2, s, s); c.fillStyle = '#ff4d6d'; }
      for (const pr of w.props.values()) if (pr.kind >= PROP.DROP) { c.fillStyle = PROPS[pr.kind].col; c.fillRect(mx + pr.x * ms - 3 * d, my + pr.y * ms - 3 * d, 6 * d, 6 * d); }
      if (g.obj && !g.obj.state) { c.strokeStyle = '#ffd23f'; c.lineWidth = 2 * d; c.beginPath(); c.arc(mx + g.obj.x * ms, my + g.obj.y * ms, 5 * d, 0, TAU); c.stroke(); }
      for (const p of w.players.values()) {
        if (p.state === 2) continue;
        const x = p.id === w.myId ? w.x : p.sx, y = p.id === w.myId ? w.y : p.sy;
        c.fillStyle = p.state === 1 ? '#ff3048' : w.col(p.id); c.beginPath(); c.arc(mx + x * ms, my + y * ms, (p.id === w.myId ? 3.5 : 3) * d, 0, TAU); c.fill();
        if (p.id === w.myId) { c.strokeStyle = '#fff'; c.lineWidth = d; c.stroke(); }
      }
    }

    // прицел и полоса перезарядки
    if (ui.cursor && me && me.state === 0) {
      const cx = ui.mx * d, cy = ui.my * d;
      c.strokeStyle = '#ffffff'; c.lineWidth = 2 * d; c.globalAlpha = 0.9;
      c.beginPath(); c.arc(cx, cy, 10 * d, 0, TAU); c.stroke();
      c.fillStyle = '#fff'; c.fillRect(cx - d, cy - d, 2 * d, 2 * d);
      if (me.reload < 0) {
        const f = me.mag ? me.ammo / me.mag : 0;
        c.strokeStyle = f < 0.25 ? '#ff6b6b' : '#ffd23f'; c.lineWidth = 3 * d;
        c.beginPath(); c.arc(cx, cy, 15 * d, -Math.PI / 2, -Math.PI / 2 + TAU * f); c.stroke();
      } else {
        const bw = 120 * d, bh = 10 * d, bx = cx - bw / 2, by = cy + 24 * d, f = me.reload / 100;
        c.globalAlpha = 0.9; c.fillStyle = 'rgba(8,8,18,0.85)'; c.fillRect(bx - 2 * d, by - 2 * d, bw + 4 * d, bh + 4 * d);
        c.fillStyle = '#39405a'; c.fillRect(bx, by, bw, bh);
        c.fillStyle = '#4dff9a'; c.fillRect(bx + bw * PERFECT_A, by, bw * (PERFECT_B - PERFECT_A), bh);
        c.fillStyle = '#ffffff'; c.fillRect(bx + bw * f - 2 * d, by - 4 * d, 4 * d, bh + 8 * d);
        c.font = `bold ${11 * d}px sans-serif`; c.textAlign = 'center'; c.fillStyle = '#cfe'; c.fillText('R — в зелёной зоне', cx, by + bh + 14 * d);
      }
      c.globalAlpha = 1;
    }
  }
}
