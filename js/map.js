// Генерация арены и геометрия. Карта строится детерминированно из seed — одинаково у хоста и клиентов.
import { RNG } from './util.js';
import { BK } from './data.js';

export const TILE = 48, MW = 52, MH = 36;
export const WORLD_W = MW * TILE, WORLD_H = MH * TILE;
export const PLAYER_R = 14;
export const DASH_SPEED = 880, DASH_TIME = 0.17;

export const THEMES = [
  { name: 'Плац', floor: '#0b1020', grid: '#141b33', wall: '#24345f', edge: '#5b86ff', hazard: null },
  { name: 'Литейная', floor: '#140c0b', grid: '#22140f', wall: '#4d281e', edge: '#ff7a3d', hazard: 'lava' },
  { name: 'Лаборатория', floor: '#09140f', grid: '#0f2219', wall: '#1b4a3b', edge: '#3dffa0', hazard: 'acid' },
  { name: 'Реактор', floor: '#110b1b', grid: '#1b1230', wall: '#3d2a6b', edge: '#b97bff', hazard: 'volt' },
];
export const mapSeed = (seed, sector) => (seed + sector * 7919) >>> 0;

export class GameMap {
  constructor(seed, sector) {
    this.sector = sector;
    this.style = sector % 4;
    this.theme = THEMES[this.style];
    this.t = new Uint8Array(MW * MH); // 0 пол, 1 стена, 2 опасная лужа
    this.flowD = new Uint16Array(MW * MH).fill(65535);
    this.q = new Int32Array(MW * MH);
    this.cx = WORLD_W / 2; this.cy = WORLD_H / 2;
    this.generate(new RNG(mapSeed(seed, sector)));
  }
  generate(rng) {
    const t = this.t, hx = MW / 2, hy = MH / 2;
    const put = (x, y, w, h, v) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
        if (i < 1 || j < 1 || i >= MW - 1 || j >= MH - 1) continue;
        t[j * MW + i] = v;
      }
    };
    const sym = (x, y, w, h, v) => {
      put(x, y, w, h, v); put(MW - x - w, y, w, h, v);
      put(x, MH - y - h, w, h, v); put(MW - x - w, MH - y - h, w, h, v);
    };
    for (let i = 0; i < MW; i++) { t[i] = 1; t[(MH - 1) * MW + i] = 1; }
    for (let j = 0; j < MH; j++) { t[j * MW] = 1; t[j * MW + MW - 1] = 1; }
    const st = this.style;
    if (st === 0) {
      for (let k = 0; k < 8; k++) sym(rng.int(3, hx - 3), rng.int(3, hy - 3), rng.int(1, 3), rng.int(1, 3), 1);
    } else if (st === 1) {
      for (let k = 0; k < 5; k++) sym(rng.int(3, hx - 3), rng.int(3, hy - 3), rng.int(1, 3), rng.int(1, 2), 1);
      for (let k = 0; k < 4; k++) sym(rng.int(3, hx - 4), rng.int(3, hy - 4), rng.int(2, 4), rng.int(2, 3), 2);
    } else if (st === 2) {
      for (let k = 0; k < 6; k++) {
        if (rng.chance(0.5)) sym(rng.int(3, hx - 7), rng.int(3, hy - 2), rng.int(4, 7), 1, 1);
        else sym(rng.int(3, hx - 2), rng.int(3, hy - 6), 1, rng.int(3, 6), 1);
      }
      for (let k = 0; k < 3; k++) sym(rng.int(3, hx - 4), rng.int(3, hy - 4), rng.int(2, 3), rng.int(2, 3), 2);
    } else {
      // кольцо вокруг центра с проходами
      const rx = 12, ry = 8;
      for (let i = hx - rx; i < hx + rx; i++) { put(i, hy - ry, 1, 1, 1); put(i, hy + ry - 1, 1, 1, 1); }
      for (let j = hy - ry; j < hy + ry; j++) { put(hx - rx, j, 1, 1, 1); put(hx + rx - 1, j, 1, 1, 1); }
      put(hx - 2, hy - ry, 4, 1, 0); put(hx - 2, hy + ry - 1, 4, 1, 0);
      put(hx - rx, hy - 2, 1, 4, 0); put(hx + rx - 1, hy - 2, 1, 4, 0);
      put(hx - rx, hy - ry, 2, 2, 0); put(hx + rx - 2, hy - ry, 2, 2, 0);
      put(hx - rx, hy + ry - 2, 2, 2, 0); put(hx + rx - 2, hy + ry - 2, 2, 2, 0);
      for (let k = 0; k < 4; k++) sym(rng.int(3, hx - 3), rng.int(3, hy - 3), rng.int(1, 2), rng.int(1, 2), 1);
      for (let k = 0; k < 3; k++) sym(rng.int(3, hx - 4), rng.int(3, hy - 4), 2, 2, 2);
    }
    // центр всегда свободен — здесь появляются игроки
    for (let j = hy - 4; j < hy + 4; j++) for (let i = hx - 5; i < hx + 5; i++) t[j * MW + i] = 0;
    // недостижимые области замуровываем
    const seen = new Uint8Array(MW * MH), q = this.q;
    let qh = 0, qt = 0;
    const start = hy * MW + hx; seen[start] = 1; q[qt++] = start;
    while (qh < qt) {
      const c = q[qh++], x = c % MW, y = (c / MW) | 0;
      const nb = [c - 1, c + 1, c - MW, c + MW];
      for (const n of nb) {
        if (n < 0 || n >= MW * MH || seen[n] || t[n] === 1) continue;
        if (Math.abs((n % MW) - x) > 1) continue;
        seen[n] = 1; q[qt++] = n;
      }
      void y;
    }
    this.floor = [];
    for (let i = 0; i < MW * MH; i++) {
      if (t[i] !== 1 && !seen[i]) t[i] = 1;
      if (t[i] === 0) this.floor.push(i);
    }
  }
  tile(x, y) {
    const tx = (x / TILE) | 0, ty = (y / TILE) | 0;
    if (x < 0 || y < 0 || tx >= MW || ty >= MH) return 1;
    return this.t[ty * MW + tx];
  }
  solidAt(x, y) { return this.tile(x, y) === 1; }
  hazardAt(x, y) { return this.tile(x, y) === 2; }
  boxSolid(x, y, r) {
    const x0 = ((x - r) / TILE) | 0, x1 = ((x + r) / TILE) | 0, y0 = ((y - r) / TILE) | 0, y1 = ((y + r) / TILE) | 0;
    if (x - r < 0 || y - r < 0 || x1 >= MW || y1 >= MH) return true;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (this.t[j * MW + i] === 1) return true;
    return false;
  }
  // Двигает сущность со скольжением вдоль стен. Возвращает true, если упёрлась.
  move(e, dx, dy, r) {
    let hit = false;
    const rr = Math.min(r, 20) * 0.8;
    if (dx !== 0) { if (!this.boxSolid(e.x + dx, e.y, rr)) e.x += dx; else hit = true; }
    if (dy !== 0) { if (!this.boxSolid(e.x, e.y + dy, rr)) e.y += dy; else hit = true; }
    return hit;
  }
  // Луч до первой стены; возвращает пройденное расстояние
  ray(x, y, dx, dy, max) {
    const step = 8;
    let d = 0;
    while (d < max) {
      d += step;
      if (this.solidAt(x + dx * d, y + dy * d)) return d - step;
    }
    return max;
  }
  los(x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, d = Math.hypot(dx, dy);
    if (d < 1) return true;
    const n = Math.ceil(d / 16), sx = dx / n, sy = dy / n;
    for (let i = 1; i < n; i++) if (this.solidAt(x1 + sx * i, y1 + sy * i)) return false;
    return true;
  }
  // Поле расстояний до ближайшего игрока (BFS от нескольких источников)
  computeFlow(sources) {
    const d = this.flowD, q = this.q, t = this.t;
    d.fill(65535);
    let qh = 0, qt = 0;
    for (const s of sources) {
      const tx = (s.x / TILE) | 0, ty = (s.y / TILE) | 0;
      if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) continue;
      const c = ty * MW + tx;
      if (d[c] !== 0) { d[c] = 0; q[qt++] = c; }
    }
    while (qh < qt) {
      const c = q[qh++], nd = d[c] + 1, x = c % MW;
      if (x > 0 && t[c - 1] !== 1 && d[c - 1] > nd) { d[c - 1] = nd; q[qt++] = c - 1; }
      if (x < MW - 1 && t[c + 1] !== 1 && d[c + 1] > nd) { d[c + 1] = nd; q[qt++] = c + 1; }
      if (c >= MW && t[c - MW] !== 1 && d[c - MW] > nd) { d[c - MW] = nd; q[qt++] = c - MW; }
      if (c < MW * (MH - 1) && t[c + MW] !== 1 && d[c + MW] > nd) { d[c + MW] = nd; q[qt++] = c + MW; }
    }
  }
  flowDist(x, y) {
    const tx = (x / TILE) | 0, ty = (y / TILE) | 0;
    if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) return 65535;
    return this.flowD[ty * MW + tx];
  }
  // Направление к игрокам (sign=1) или от них (sign=-1). Пишет в out[0..1], возвращает false если пути нет.
  flow(x, y, out, sign = 1) {
    const tx = (x / TILE) | 0, ty = (y / TILE) | 0;
    if (tx < 1 || ty < 1 || tx >= MW - 1 || ty >= MH - 1) return false;
    const d = this.flowD, t = this.t, c = ty * MW + tx;
    let best = d[c] === 65535 ? (sign > 0 ? 65535 : -1) : d[c], bi = 0, bj = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      const n = c + j * MW + i;
      if (t[n] === 1 || d[n] === 65535) continue;
      if (i && j && (t[c + i] === 1 || t[c + j * MW] === 1)) continue; // не срезаем углы
      if (sign > 0 ? d[n] < best : d[n] > best) { best = d[n]; bi = i; bj = j; }
    }
    if (!bi && !bj) return false;
    const gx = (tx + bi + 0.5) * TILE - x, gy = (ty + bj + 0.5) * TILE - y, l = Math.hypot(gx, gy) || 1;
    out[0] = gx / l; out[1] = gy / l;
    return true;
  }
  randomFloor() {
    const c = this.floor[(Math.random() * this.floor.length) | 0];
    return [((c % MW) + 0.5) * TILE, (((c / MW) | 0) + 0.5) * TILE];
  }
  // Ближайшая свободная точка на отрезке от (x,y) к (tx,ty)
  clampPath(x, y, tx, ty, r) {
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
    const n = Math.max(1, Math.ceil(d / 12));
    let bx = x, by = y;
    for (let i = 1; i <= n; i++) {
      const px = x + (dx * i) / n, py = y + (dy * i) / n;
      if (!this.boxSolid(px, py, r)) { bx = px; by = py; }
    }
    return [bx, by];
  }
}

// Общий шаг полёта снаряда (одинаковый у хоста и клиента).
// Возвращает 0 — летит дальше, 1 — погас об стену, 2 — истёк срок жизни.
export function advanceBullet(map, b, dt) {
  const px = b.x, py = b.y;
  b.x += b.vx * dt; b.y += b.vy * dt;
  if (map.solidAt(b.x, b.y)) {
    if (b.bounce > 0) {
      b.bounce--;
      const sx = map.solidAt(b.x, py), sy = map.solidAt(px, b.y);
      if (sx && !sy) b.vx = -b.vx;
      else if (sy && !sx) b.vy = -b.vy;
      else { b.vx = -b.vx; b.vy = -b.vy; }
      b.x = px; b.y = py;
    } else if (!b.fly) {
      b.x = px; b.y = py;
      return 1;
    }
  }
  const drag = BK[b.k].drag;
  if (drag) { const f = Math.exp(-drag * dt); b.vx *= f; b.vy *= f; }
  b.life -= dt;
  return b.life <= 0 ? 2 : 0;
}
