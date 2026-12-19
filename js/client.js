// Клиентское представление мира: принимает снапшоты и события хоста, сглаживает движение,
// сам ведёт своего игрока (управление без задержки) и порождает визуальные эффекты.
import { GameMap, PLAYER_R, DASH_SPEED, DASH_TIME, advanceBullet, WORLD_W, WORLD_H } from './map.js';
import { ENEMIES, WEAPONS, BK, EL_COL, REACTIONS, PICKUPS, PROPS, CLASSES, BUFF, MUTATIONS, CURSES, BOONS, OBJECTIVES, PMAP, AFFIX } from './data.js';
import { unpackPlayer, PHASES } from './proto.js';
import { TAU, clamp, rand, dist2 } from './util.js';

const MAX_PARTS = 1400;

export class World {
  constructor(myId, seed, sector, threat) {
    this.myId = myId; this.seed = seed; this.threat = threat;
    this.map = new GameMap(seed, sector); this.mapVer = 1;
    this.players = new Map(); this.enemies = new Map(); this.bullets = new Map(); this.pickups = new Map(); this.props = new Map(); this.zones = new Map();
    this.allies = [];
    this.parts = []; this.texts = []; this.lines = []; this.bolts = []; this.warns = []; this.portals = []; this.rings = []; this.flyers = []; this.pings = [];
    this.g = { phase: 'inter', wave: 0, timer: 0, left: 0, combo: 0, comboT: 0, level: 0, xp: 0, mut: -1, sector, time: 0, obj: null, nextSector: 0 };
    this.gt = 0; // время мира хоста с экстраполяцией
    this.priv = null; this.roster = {}; this.me = null;
    this.x = this.map.cx; this.y = this.map.cy; this.aim = 0; this.tpSeq = 0; this.kx = 0; this.ky = 0;
    this.dashT = 0; this.ddx = 0; this.ddy = 0; this.dashLock = 0; this.mx = this.x; this.my = this.y;
    this.sendT = 0; this.shake = 0; this.hurt = 0; this.time = 0; this.got = false; this.snapN = 0; this.instant = false;
    this.cam = { x: this.x, y: this.y }; this.view = { w: 1280, h: 720 };
    this.curse = -1; this.boss = false; this.over = null; this.sndT = {};
    this.send = () => {}; this.sfx = () => {}; this.on = () => {};
    this.dmgNums = true; this.shakeMul = 1;
  }
  name(id) { const r = this.roster[id]; return r ? r.name : 'Игрок'; }
  cls(id) { const r = this.roster[id]; return r && CLASSES[r.cls] ? r.cls : 'assault'; }
  col(id) { return CLASSES[this.cls(id)].col; }
  // звук с ограничением частоты
  snd(name, x, y, gap = 0.05, vol = 1) {
    const t = this.sndT[name] || 0;
    if (this.time - t < gap) return;
    this.sndT[name] = this.time;
    this.sfx(name, x, y, vol);
  }

  // ───────── приём данных ─────────
  applyFull(m) {
    for (const a of m.props) this.props.set(a[0], { id: a[0], kind: a[1], x: a[2], y: a[3], d: a[4], born: this.time });
    for (const a of m.pickups) this.pickups.set(a[0], { id: a[0], kind: a[1], x: a[2], y: a[3], born: this.time - 1 });
    for (const a of m.zones) this.zones.set(a[0], { id: a[0], kind: a[1], x: a[2], y: a[3], r: a[4], end: this.time + a[5], born: this.time });
  }
  applySnapshot(s) {
    const g = this.g, a = s.g;
    g.phase = PHASES[a[0]]; g.wave = a[1]; g.timer = a[2]; g.left = a[3]; g.combo = a[4]; g.comboT = a[5]; g.level = a[6]; g.xp = a[7];
    g.mut = a[8]; g.time = a[10]; this.gt = a[10];
    g.obj = a[11] ? { kind: a[11][0], x: a[11][1], y: a[11][2], prog: a[11][3] / 100, state: a[11][4] } : null;
    g.nextSector = a[12];
    this.snapN++;
    const n = this.snapN;
    for (const arr of s.p) {
      const u = unpackPlayer(arr);
      let p = this.players.get(u.id);
      if (!p) { p = { sx: u.x, sy: u.y, saim: u.aim, flash: 0, muzzle: 0 }; this.players.set(u.id, p); }
      Object.assign(p, u); p.seen = n;
    }
    for (const [id, p] of this.players) if (p.seen !== n) this.players.delete(id);
    this.me = this.players.get(this.myId) || null;
    if (this.me && !this.got) { this.x = this.me.x; this.y = this.me.y; this.cam.x = this.x; this.cam.y = this.y; this.got = true; }
    for (const r of s.en) {
      let e = this.enemies.get(r.id);
      if (!e || e.type !== r.type) { e = { x: r.x, y: r.y, a: r.ang, born: this.time, def: ENEMIES[r.type], hpShow: r.hp }; this.enemies.set(r.id, e); this.on('seen', ENEMIES[r.type].id, r.affix); }
      e.id = r.id; e.type = r.type; e.tx = r.x; e.ty = r.y; e.ta = r.ang; e.hp = r.hp; e.fl = r.fl; e.affix = r.affix; e.marked = r.marked; e.rage = r.rage; e.st = r.st; e.aux = r.aux;
      e.seen = n;
    }
    for (const [id, e] of this.enemies) if (e.seen !== n) this.enemies.delete(id);
    this.allies = s.a.map((q) => ({ id: q[0], kind: q[1], x: q[2], y: q[3], ang: q[4], hp: q[5] / 100, owner: q[6] }));
    for (const ev of s.e) this.event(ev);
  }
  setPrivate(m) { this.priv = m; this.on('priv', m); }

  // ───────── эффекты ─────────
  part(x, y, vx, vy, life, size, col, drag = 3, kind = 0) {
    if (this.parts.length >= MAX_PARTS) return;
    this.parts.push({ x, y, vx, vy, life, max: life, size, col, drag, kind });
  }
  burst(x, y, col, n, speed, life = 0.4, size = 3) {
    for (let i = 0; i < n; i++) { const a = rand(TAU), s = rand(speed * 0.2, speed); this.part(x, y, Math.cos(a) * s, Math.sin(a) * s, rand(life * 0.5, life), rand(size * 0.6, size * 1.3), col); }
  }
  text(x, y, s, col, size = 16, life = 0.8) {
    if (this.texts.length > 90) this.texts.shift();
    this.texts.push({ x: x + rand(-8, 8), y, s, col, size, life, max: life, vy: -55 });
  }
  addShake(v, x, y) {
    if (x !== undefined) { const d2 = dist2(x, y, this.cam.x, this.cam.y); v *= clamp(1 - d2 / (900 * 900), 0, 1); }
    this.shake = Math.min(18, this.shake + v * this.shakeMul);
  }
  event(e) {
    const t = e[0];
    switch (t) {
      case 'b': {
        const k = e[2];
        this.bullets.set(e[1], { id: e[1], k, x: e[3], y: e[4], vx: e[5], vy: e[6], life: e[7] / 100, max: e[7] / 100, owner: e[8], bounce: e[9], el: e[10], px: e[3], py: e[4], rot: rand(TAU) });
        break;
      }
      case 'x': {
        const b = this.bullets.get(e[1]);
        if (b) {
          this.bullets.delete(e[1]);
          const col = b.owner < 0 ? '#ff5a6d' : b.el ? EL_COL[b.el] : '#fff2a8';
          if (BK[b.k].r < 9) this.burst(b.x, b.y, col, 3, 160, 0.18, 2.5);
          if (e[2] === 2) this.snd('hit', b.x, b.y, 0.04, 0.5);
        }
        break;
      }
      case 'f': {
        const pid = e[1], w = e[2];
        if (w === -2) { this.snd('turret', e[3], e[4], 0.08, 0.5); break; }
        const p = this.players.get(pid); if (!p) break;
        const px = pid === this.myId ? this.x : p.sx, py = pid === this.myId ? this.y : p.sy;
        if (w === -1) { this.snd('turret', px, py, 0.08, 0.4); break; }
        p.muzzle = 0.06;
        const def = WEAPONS[w];
        this.snd(def.sfx, px, py, def.rate > 12 ? 0.045 : 0.03, pid === this.myId ? 1 : 0.6);
        if (pid === this.myId) this.addShake(def.kind === 'ray' && def.dmg > 50 ? 4 : def.exR ? 3 : def.pellets ? 3 : 0.7);
        break;
      }
      case 'ex': {
        const x = e[1], y = e[2], r = e[3], el = e[4];
        const col = el === 5 ? '#ff4d5a' : el ? EL_COL[el] : '#ffb070';
        this.rings.push({ x, y, r, life: 0.35, max: 0.35, col, fill: true });
        this.burst(x, y, col, Math.min(26, 6 + r / 6), r * 3.2, 0.45, 4);
        this.burst(x, y, '#ffffff', 5, r * 2, 0.25, 3);
        this.addShake(r / 16, x, y);
        this.snd(r > 60 ? 'boom' : 'pop', x, y, 0.06, clamp(r / 110, 0.4, 1));
        break;
      }
      case 'd':
        if (this.dmgNums) this.text(e[1], e[2], String(e[3]), e[4] ? '#ffd23f' : '#ffffff', e[4] ? 22 : 14, e[4] ? 0.9 : 0.6);
        break;
      case 'k': {
        const def = ENEMIES[e[1]], x = e[2], y = e[3];
        this.burst(x, y, def.col, def.boss ? 60 : Math.min(18, 5 + def.r / 2), def.boss ? 500 : 260, def.boss ? 0.9 : 0.45, def.boss ? 6 : 3.5);
        if (e[4]) this.burst(x, y, AFFIX[e[4]].col, 10, 300, 0.5, 4);
        this.rings.push({ x, y, r: def.r * 1.6, life: 0.2, max: 0.2, col: def.col, fill: false });
        this.snd(def.boss ? 'bossdie' : 'kill', x, y, 0.04, 0.7);
        if (def.boss) this.addShake(16);
        this.on('kill', def.id, e[5], e[4]);
        break;
      }
      case 'z': {
        const pts = e[1];
        this.bolts.push({ pts, life: 0.16, max: 0.16, col: '#ffe84d' });
        this.snd('zap', pts[0], pts[1], 0.07, 0.6);
        break;
      }
      case 'l': {
        const kind = e[5];
        this.lines.push({ x1: e[1], y1: e[2], x2: e[3], y2: e[4], kind, life: kind === 1 ? 0.07 : 0.28, max: kind === 1 ? 0.07 : 0.28 });
        if (kind === 2) { this.snd('esnipe', e[1], e[2], 0.05, 0.8); }
        break;
      }
      case 'w': this.warns.push({ x: e[1], y: e[2], r: e[3], t: e[4], max: e[4], kind: e[5] }); if (e[5] === 0) this.snd('warn', e[1], e[2], 0.15, 0.5); break;
      case 'wl': this.warns.push({ line: true, x: e[1], y: e[2], x2: e[3], y2: e[4], r: e[5], t: e[6], max: e[6], kind: 0 }); this.snd('warn', e[1], e[2], 0.15, 0.6); break;
      case 'sp': this.portals.push({ x: e[1], y: e[2], t: e[3], max: e[3] }); break;
      case 'k+': this.pickups.set(e[1], { id: e[1], kind: e[2], x: e[3], y: e[4], born: this.time }); break;
      case 'k-': {
        const pk = this.pickups.get(e[1]);
        if (pk) {
          this.pickups.delete(e[1]);
          if (e[2] >= 0) {
            this.flyers.push({ x: pk.x, y: pk.y, to: e[2], t: 0, col: PICKUPS[pk.kind].col, kind: pk.kind });
            if (pk.kind === 0) this.snd('coin', pk.x, pk.y, 0.05, 0.5); else if (pk.kind === 1) this.snd('heal', pk.x, pk.y, 0.1);
          }
        }
        break;
      }
      case 'p+': this.props.set(e[1], { id: e[1], kind: e[2], x: e[3], y: e[4], d: e[5], born: this.time }); break;
      case 'p-': {
        const pr = this.props.get(e[1]);
        if (pr) { this.props.delete(e[1]); if (e[2]) this.burst(pr.x, pr.y, PROPS[pr.kind].col, 12, 240, 0.5, 4); }
        break;
      }
      case 'z+': this.zones.set(e[1], { id: e[1], kind: e[2], x: e[3], y: e[4], r: e[5], end: this.time + e[6], born: this.time }); break;
      case 'z-': this.zones.delete(e[1]); break;
      case 't': this.text(e[1], e[2], e[3], e[4], 15, 0.9); break;
      case 'rx': {
        const r = REACTIONS[e[1]];
        this.text(e[2], e[3] - 24, r.name, r.col, 19, 1.1);
        this.rings.push({ x: e[2], y: e[3], r: 46, life: 0.3, max: 0.3, col: r.col, fill: false });
        this.snd('react', e[2], e[3], 0.08, 0.8);
        this.on('rx', r.id);
        break;
      }
      case 'msg': this.on('msg', e[1], e[2]); break;
      case 's': this.snd(e[1], e[2], e[3], 0.05); break;
      case 'tp':
        if (e[1] === this.myId) { this.x = e[2]; this.y = e[3]; this.tpSeq = e[4]; this.kx = this.ky = 0; this.dashT = 0; }
        else { const p = this.players.get(e[1]); if (p) { p.sx = e[2]; p.sy = e[3]; } }
        break;
      case 'kb': if (e[1] === this.myId) { this.kx += e[2]; this.ky += e[3]; } break;
      case 'h': {
        const p = this.players.get(e[1]);
        if (p) p.flash = 0.15;
        if (e[1] === this.myId) { this.hurt = Math.min(1, this.hurt + 0.25 + e[2] / 60); this.addShake(3 + e[2] / 8); this.snd(e[3] ? 'hurt' : 'shieldhit', this.x, this.y, 0.08); }
        break;
      }
      case 'down': {
        const p = this.players.get(e[1]);
        if (p) this.burst(p.sx, p.sy, '#ff4d5a', 20, 260, 0.6, 4);
        this.snd('down', this.x, this.y, 0.1);
        this.on('down', e[1]);
        break;
      }
      case 'rev': {
        const p = this.players.get(e[1]);
        if (p) { const x = e[1] === this.myId ? this.x : p.sx, y = e[1] === this.myId ? this.y : p.sy; this.rings.push({ x, y, r: 70, life: 0.5, max: 0.5, col: '#4dff9a', fill: false }); this.burst(x, y, '#4dff9a', 16, 200, 0.6, 3); }
        this.snd('revive', this.x, this.y, 0.1);
        this.on('rev', e[1], e[2]);
        break;
      }
      case 'dead': this.on('dead', e[1]); break;
      case 'dash': {
        const p = this.players.get(e[1]);
        if (p) { const x = e[1] === this.myId ? this.x : p.sx, y = e[1] === this.myId ? this.y : p.sy; this.burst(x, y, this.col(e[1]), 8, 120, 0.3, 3); this.snd('dash', x, y, 0.05, 0.6); }
        break;
      }
      case 'abil': {
        const p = this.players.get(e[1]);
        if (p) { const x = e[1] === this.myId ? this.x : p.sx, y = e[1] === this.myId ? this.y : p.sy; this.rings.push({ x, y, r: 90, life: 0.4, max: 0.4, col: this.col(e[1]), fill: false }); this.snd('abil', x, y, 0.05); }
        break;
      }
      case 'rl':
        if (e[1] === this.myId) {
          if (e[2] === 0) this.snd('reload', this.x, this.y, 0.1, 0.6);
          else if (e[2] === 1) { this.snd('perfect', this.x, this.y, 0.1); this.text(this.x, this.y - 30, 'ИДЕАЛЬНО!', '#4dff9a', 18, 0.9); this.on('perfect'); }
          else { this.snd('jam', this.x, this.y, 0.1); this.text(this.x, this.y - 30, 'ОСЕЧКА', '#ff6b6b', 15, 0.8); }
        }
        break;
      case 'pw': this.snd('powerup', this.x, this.y, 0.1); this.on('banner', PICKUPS[e[1]].name, PICKUPS[e[1]].col, 1); break;
      case 'lvl': this.snd('levelup', this.x, this.y, 0.1); this.on('lvl', e[1]); break;
      case 'perk': this.on('perk', e[1], e[2]); break;
      case 'buy': if (e[1] === this.myId) this.snd('buy', this.x, this.y, 0.05); break;
      case 'wave': this.curse = e[4]; this.boss = !!e[3]; this.snd(e[3] ? 'bosswave' : 'wave', this.x, this.y, 0.1); this.on('wave', e[1], e[2], e[3], e[4]); break;
      case 'wend': this.curse = -1; this.boss = false; this.snd('wend', this.x, this.y, 0.1); this.on('wend', e[1], e[2], e[3]); break;
      case 'inter': this.on('inter'); break;
      case 'obj': this.on('obj', e[1], e[2]); this.snd(e[2] === 1 ? 'levelup' : e[2] === 2 ? 'jam' : 'ping', this.x, this.y, 0.1); break;
      case 'pact': this.snd('pact', this.x, this.y, 0.1); this.on('pact', e[1], e[2], e[3]); break;
      case 'boss': this.on('boss', ENEMIES[e[1]].id); break;
      case 'thief': this.on('thief'); break;
      case 'map':
        this.map = new GameMap(this.seed, e[1]); this.mapVer++; this.g.sector = e[1];
        this.bullets.clear(); this.pickups.clear(); this.zones.clear(); this.props.clear(); this.warns.length = 0; this.portals.length = 0;
        this.on('sector', e[1]);
        break;
      case 'over': this.on('overEv', e[1], e[2], e[3]); break;
      case 'ping': this.pings.push({ x: e[2], y: e[3], id: e[1], life: 4 }); this.snd('ping', e[2], e[3], 0.1); break;
      case 'poof': this.burst(e[1], e[2], '#c9d3ff', 10, 150, 0.4, 3); break;
      case 'blk': this.burst(e[1], e[2], '#9fe8ff', 4, 220, 0.2, 2.5); this.snd('ting', e[1], e[2], 0.06, 0.5); break;
      case 'blink': this.lines.push({ x1: e[1], y1: e[2], x2: e[3], y2: e[4], kind: 3, life: 0.3, max: 0.3 }); this.burst(e[1], e[2], '#5ad1ff', 12, 200, 0.4, 3); this.burst(e[3], e[4], '#5ad1ff', 12, 200, 0.4, 3); break;
      default: break;
    }
  }

  // ───────── действия игрока ─────────
  act(name, a, b) { this.send(['a', name, a, b]); }
  tryDash(mvx, mvy) {
    const me = this.me;
    if (!me || me.state !== 0 || me.dashN <= 0 || this.dashLock > 0) return;
    let dx = mvx, dy = mvy;
    if (!dx && !dy) { dx = Math.cos(this.aim); dy = Math.sin(this.aim); }
    const l = Math.hypot(dx, dy) || 1;
    this.ddx = dx / l; this.ddy = dy / l; this.dashT = DASH_TIME; this.dashLock = 0.28;
    me.dashN--; // оптимистично, до следующего снапшота
    this.act('dash', this.ddx, this.ddy);
  }

  // ───────── кадр ─────────
  update(dt, inp) {
    this.time += dt; this.gt += dt;
    const me = this.me, map = this.map;
    if (this.dashLock > 0) this.dashLock -= dt;
    this.mx = inp.wx; this.my = inp.wy;
    if (me && me.state !== 2 && this.got) {
      let vx = 0, vy = 0;
      if (this.dashT > 0 && me.state === 0) { this.dashT -= dt; vx = this.ddx * DASH_SPEED; vy = this.ddy * DASH_SPEED; if (Math.random() < 0.7) this.part(this.x, this.y, 0, 0, 0.25, 9, this.col(this.myId), 0, 1); }
      else if (!inp.block) {
        const l = Math.hypot(inp.mvx, inp.mvy);
        if (l > 0) { vx = (inp.mvx / l) * me.spd; vy = (inp.mvy / l) * me.spd; }
      }
      if (this.kx || this.ky) {
        vx += this.kx; vy += this.ky;
        const f = Math.exp(-6 * dt); this.kx *= f; this.ky *= f;
        if (Math.abs(this.kx) + Math.abs(this.ky) < 5) this.kx = this.ky = 0;
      }
      if (vx || vy) map.move(this, vx * dt, vy * dt, PLAYER_R);
      this.x = clamp(this.x, 30, WORLD_W - 30); this.y = clamp(this.y, 30, WORLD_H - 30);
      this.aim = Math.atan2(inp.wy - this.y, inp.wx - this.x);
      this.sendT -= dt;
      if (this.sendT <= 0 || this.instant) {
        this.sendT = 1 / 30;
        const btn = inp.block ? 0 : (inp.fire ? 1 : 0) | (inp.use ? 2 : 0);
        this.send(['i', Math.round(this.x * 10) / 10, Math.round(this.y * 10) / 10, Math.round(this.aim * 1000) / 1000, btn, Math.round(inp.wx), Math.round(inp.wy), this.tpSeq]);
      }
    }
    // сглаживание чужих игроков и врагов
    const k = this.instant ? 1 : 1 - Math.exp(-16 * dt), kp = this.instant ? 1 : 1 - Math.exp(-20 * dt);
    for (const p of this.players.values()) {
      p.sx += (p.x - p.sx) * kp; p.sy += (p.y - p.sy) * kp;
      let d = p.aim - p.saim; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
      p.saim += d * kp;
      if (p.flash > 0) p.flash -= dt; if (p.muzzle > 0) p.muzzle -= dt;
    }
    for (const e of this.enemies.values()) {
      const dx = e.tx - e.x, dy = e.ty - e.y;
      if (dx * dx + dy * dy > 200 * 200) { e.x = e.tx; e.y = e.ty; } else { e.x += dx * k; e.y += dy * k; }
      let d = e.ta - e.a; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
      e.a += d * k;
      e.hpShow += (e.hp - e.hpShow) * Math.min(1, dt * 10);
    }
    // снаряды летят локально по тем же правилам, что и у хоста
    for (const b of this.bullets.values()) {
      b.px = b.x; b.py = b.y;
      const r = advanceBullet(map, b, dt);
      const kd = BK[b.k];
      if (b.k === 2 && Math.random() < 0.8) this.part(b.x, b.y, rand(-20, 20), rand(-20, 20), 0.3, 5, '#ffb070', 1, 1);
      if (r) {
        this.bullets.delete(b.id);
        if (r === 1 && kd.r < 9) this.burst(b.x, b.y, b.owner < 0 ? '#ff5a6d' : '#fff2a8', 3, 140, 0.15, 2);
      }
    }
    // частицы и прочее
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; }
    }
    this.tickList(this.texts, dt, (t) => { t.y += t.vy * dt; t.vy *= Math.exp(-3 * dt); });
    this.tickList(this.lines, dt); this.tickList(this.bolts, dt); this.tickList(this.rings, dt); this.tickList(this.pings, dt);
    for (let i = this.warns.length - 1; i >= 0; i--) { this.warns[i].t -= dt; if (this.warns[i].t <= 0) this.warns.splice(i, 1); }
    for (let i = this.portals.length - 1; i >= 0; i--) { this.portals[i].t -= dt; if (this.portals[i].t <= 0) this.portals.splice(i, 1); }
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i], p = this.players.get(f.to);
      f.t += dt * 5;
      if (!p || f.t >= 1) { this.flyers.splice(i, 1); continue; }
      const tx = f.to === this.myId ? this.x : p.sx, ty = f.to === this.myId ? this.y : p.sy;
      f.cx = f.x + (tx - f.x) * f.t * f.t; f.cy = f.y + (ty - f.y) * f.t * f.t;
    }
    for (const [id, z] of this.zones) if (z.end <= this.time && z.kind !== 5) this.zones.delete(id);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 40 - this.shake * dt * 6);
    if (this.hurt > 0) this.hurt = Math.max(0, this.hurt - dt * 1.6);
    // камера
    let cx = this.x, cy = this.y;
    if (me && me.state === 2) { for (const p of this.players.values()) if (p.state === 0) { cx = p.sx; cy = p.sy; break; } }
    else if (!inp.block) { cx += (inp.wx - this.x) * 0.14; cy += (inp.wy - this.y) * 0.14; }
    const ck = 1 - Math.exp(-12 * dt);
    this.cam.x += (cx - this.cam.x) * ck; this.cam.y += (cy - this.cam.y) * ck;
  }
  tickList(list, dt, fn) {
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i];
      it.life -= dt;
      if (it.life <= 0) list.splice(i, 1); else if (fn) fn(it);
    }
  }
  // Что рядом можно сделать по кнопке E (для подсказки)
  interactHint() {
    const me = this.me; if (!me || me.state !== 0) return null;
    let best = null, bd = 70 * 70;
    for (const p of this.players.values()) {
      if (p.id === this.myId || p.state !== 1) continue;
      const d = dist2(this.x, this.y, p.sx, p.sy);
      if (d < bd) { bd = d; best = { x: p.sx, y: p.sy, text: 'Удерживай E — поднять ' + this.name(p.id) }; }
    }
    if (!best) for (const pr of this.props.values()) {
      if (pr.kind < 5) continue;
      const d = dist2(this.x, this.y, pr.x, pr.y);
      if (d < bd) { bd = d; best = { x: pr.x, y: pr.y, text: pr.kind === 5 ? 'Удерживай E — вскрыть груз' : 'Удерживай E — принять пакт' }; }
    }
    return best;
  }
}
export { MUTATIONS, CURSES, BOONS, OBJECTIVES, PMAP, BUFF };
