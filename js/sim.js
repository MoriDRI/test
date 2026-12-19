// Авторитетная симуляция мира. Работает только у хоста. Никакого DOM — можно гонять в Node.
import {
  CLASSES, CLASS_IDS, WEAPONS, WMAP, MAX_WLVL, weaponStats, upgradeCost, ENEMIES, EMAP, ST, AFFIX, EL, RX,
  PERKS, PMAP, RARITY, computeStats, activeSets, PROPS, PROP, ZONE, ITEMS, BK, unlockedWeapons,
} from './data.js';
import { GameMap, TILE, WORLD_W, WORLD_H, PLAYER_R, advanceBullet, DASH_TIME } from './map.js';
import { TAU, clamp, dist, dist2, angDiff, rand, randInt, pick, chance, shuffle, weighted, segDist2 } from './util.js';
import { aiMethods } from './ai.js';
import { directorMethods } from './director.js';

const CELL = 96, GW = Math.ceil(WORLD_W / CELL), GH = Math.ceil(WORLD_H / CELL);
export const DASH_CD = 1.7;
export const PERFECT_A = 0.42, PERFECT_B = 0.64;
export const REVIVE_TIME = 2.6, BLEED_TIME = 25;
const AF = { FAST: 1, ARMORED: 2, VAMPIRE: 3, VOLATILE: 4, MOLTEN: 5, FROST: 6, SHIELDED: 7 };

export class Sim {
  constructor(seed, threat = 0) {
    this.seed = seed >>> 0; this.threat = threat;
    this.sector = 0;
    this.map = new GameMap(this.seed, 0);
    this.players = []; this.pmap = {};
    this.enemies = []; this.bullets = []; this.pickups = []; this.props = []; this.zones = []; this.allies = [];
    this.events = []; this.sched = []; this.pending = [];
    this.eid = 0; this.bid = 0; this.oid = 0;
    this.time = 0; this.tick = 0;
    this.phase = 'inter'; this.wave = 0; this.timer = 8; this.waveT = 0;
    this.queue = []; this.mut = null; this.mutIdx = -1; this.curse = null; this.nextCurse = null;
    this.obj = null; this.altar = null;
    this.xp = 0; this.level = 0;
    this.combo = 0; this.comboT = 0; this.bestCombo = 0;
    this.bossKills = 0; this.overT = 0; this.flowT = 0; this.auraT = 0;
    this.grid = []; for (let i = 0; i < GW * GH; i++) this.grid.push([]);
    this.started = false; this.pendingSector = false;
    this.V = [0, 0];
    this.spawnProps();
  }
  // ───────── базовые помощники ─────────
  ev(...a) { this.events.push(a); }
  after(t, fn) { this.sched.push({ t, fn }); }
  msg(text, kind = 0) { this.ev('msg', text, kind); }
  hpScale(n = this.wave) { const k = Math.max(0, n - 1); return (1 + 0.08 * k + 0.004 * k * k) * (1 + 0.2 * this.threat); }
  dmgScale(n = this.wave) { return (1 + 0.045 * Math.max(0, n - 1)) * (1 + 0.15 * this.threat); }
  get es() { return 1 + 0.5 * (this.hpScale() - 1); } // масштаб «стихийного» и умений
  alive() { return this.players.filter((p) => p.state === 0); }
  nearestPlayer(x, y, maxD = 1e9) {
    let best = null, bd = maxD * maxD;
    for (const p of this.players) { if (p.state !== 0) continue; const d = dist2(x, y, p.x, p.y); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  buildGrid() {
    const g = this.grid;
    for (let i = 0; i < g.length; i++) g[i].length = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const cx = clamp((e.x / CELL) | 0, 0, GW - 1), cy = clamp((e.y / CELL) | 0, 0, GH - 1);
      g[cy * GW + cx].push(e);
    }
  }
  near(x, y, r, fn) {
    const x0 = clamp(((x - r) / CELL) | 0, 0, GW - 1), x1 = clamp(((x + r) / CELL) | 0, 0, GW - 1);
    const y0 = clamp(((y - r) / CELL) | 0, 0, GH - 1), y1 = clamp(((y + r) / CELL) | 0, 0, GH - 1);
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const c = this.grid[j * GW + i];
      for (let k = 0; k < c.length; k++) { const e = c[k]; if (!e.dead) fn(e); }
    }
  }

  // ───────── игроки ─────────
  addPlayer(id, prof = {}) {
    const cls = CLASSES[prof.cls] ? prof.cls : 'assault';
    const t = prof.talents || {};
    const ang = (id / 4) * TAU;
    const p = {
      id, name: String(prof.name || 'Игрок').slice(0, 16), cls,
      x: this.map.cx + Math.cos(ang) * 50, y: this.map.cy + Math.sin(ang) * 50, aim: 0,
      hp: 1, maxHp: 0, bonusHp: 0, shield: 0, maxShield: 0, plate: 0, state: 0, bleed: 0, downT: 0, revT: -9, revAuto: 0,
      use: 0, useRef: null,
      weapons: [], cur: 0, fireCd: 0, reloadT: 0, reloadDur: 1, reloadTried: false, perfect: false, firstShot: false, shotN: 0, spin: 0,
      dashN: 1, dashCd: 0, dashT: 0, abilCd: 0, abilT: 0,
      coins: 30 * (t.coins || 0), grenades: 2 + (t.gren || 0), maxGren: 3, tokens: t.life ? 1 : 0,
      perks: {}, st: null, pickQ: [], offer: null, rerolls: 0, freeRerolls: t.reroll || 0, shop: null,
      bq: 0, bh: 0, bi: 0, ba: 0, invT: 0, slowT: 0, burnT: 0, hazT: 0, adrT: 0,
      btn: 0, mx: 0, my: 0, tpSeq: 0, lx: 0, ly: 0, moved: 0, moving: false,
      kills: 0, dmgDone: 0, taken: 0, revives: 0, downs: 0, earned: 0, perfects: 0, evos: 0,
      ready: false, dirty: true, secondUsed: false, auraDmg: 0, teamRegen: 0, lastHit: 9, orbT: 0, droneT: 0, auraT: 0,
      talents: t, pool: Array.isArray(prof.weapons) ? prof.weapons.filter((w) => WMAP[w]) : unlockedWeapons({}),
    };
    p.lx = p.x; p.ly = p.y;
    p.weapons.push(this.mkWeapon('pistol'));
    this.recalc(p);
    p.hp = p.maxHp; p.dashN = p.st.dashN;
    if (t.pick) this.grantPick(p, 0);
    if (this.started && this.wave > 1) { // догоняющий бонус для опоздавших
      const others = this.players;
      if (others.length) {
        p.coins += Math.round(others.reduce((a, o) => a + o.earned, 0) / others.length * 0.7);
        for (let i = 0; i < this.level; i++) this.grantPick(p, 0);
      }
      const a = this.alive()[0]; if (a) { p.x = a.x; p.y = a.y; }
    }
    if (this.phase === 'inter') this.makeShop(p);
    this.players.push(p); this.pmap[id] = p;
    this.players.sort((a, b) => a.id - b.id);
    return p;
  }
  removePlayer(id) {
    const p = this.pmap[id]; if (!p) return;
    delete this.pmap[id];
    this.players = this.players.filter((q) => q !== p);
    this.allies = this.allies.filter((a) => a.p !== p);
  }
  mkWeapon(id, lvl = 1) { return { id, lvl, s: null, ammo: 0, mag: 0, fresh: true }; }
  refreshWeapon(p, w) {
    w.s = weaponStats(WMAP[w.id], w.lvl);
    w.mag = Math.max(1, Math.round(w.s.mag * p.st.mag));
    if (w.fresh) { w.ammo = w.mag; w.fresh = false; }
    if (w.ammo > w.mag) w.ammo = w.mag;
  }
  recalc(p) {
    const oldMax = p.maxHp;
    p.st = computeStats(p.cls, p.perks, p.talents);
    p.maxHp = p.st.hp + p.bonusHp;
    if (oldMax && p.maxHp > oldMax && p.state === 0) p.hp += p.maxHp - oldMax;
    p.hp = Math.min(p.hp, p.maxHp);
    p.maxShield = p.st.shield;
    p.maxGren = 3 + p.st.gren;
    for (const w of p.weapons) this.refreshWeapon(p, w);
    p.dirty = true;
  }
  dmgMul(p) {
    let m = p.st.dmg;
    if (p.bq > 0) m *= 2;
    if (p.perfect) m *= p.perks.reloader ? 1.4 : 1.15;
    if (p.perks.berserk) m *= 1 + 0.4 * p.perks.berserk * (1 - p.hp / p.maxHp);
    if (p.perks.flow) m *= 1 + Math.min(0.25, (this.combo / 3) * 0.01);
    if (p.perks.midas) m *= 1 + Math.min(0.4, (p.coins / 50) * 0.01);
    return m * (1 + p.auraDmg);
  }
  moveSpeed(p) {
    if (p.state === 1) return 55;
    let s = 230 * p.st.speed;
    const w = p.weapons[p.cur];
    if (w.s.moveMul && (p.btn & 1) && p.reloadT <= 0) s *= w.s.moveMul;
    if (p.bh > 0) s *= 1.35;
    if (p.adrT > 0) s *= 1.2;
    if (p.slowT > 0) s *= 0.6;
    return s;
  }
  // Ввод: позицию ведёт сам клиент (так управление не лагает), хост проверяет стены
  setInput(id, x, y, aim, btn, mx, my, tpSeq) {
    const p = this.pmap[id]; if (!p) return;
    if (tpSeq === p.tpSeq && p.state !== 2 && Number.isFinite(x) && Number.isFinite(y)) {
      if (!this.map.boxSolid(x, y, PLAYER_R * 0.6)) { p.x = x; p.y = y; }
    }
    if (Number.isFinite(aim)) p.aim = aim;
    p.btn = btn | 0; p.mx = +mx || 0; p.my = +my || 0;
  }
  teleport(p, x, y) { p.x = x; p.y = y; p.lx = x; p.ly = y; p.tpSeq++; this.ev('tp', p.id, x | 0, y | 0, p.tpSeq); }
  knockPlayer(p, vx, vy) { this.ev('kb', p.id, vx | 0, vy | 0); }
  action(id, a, x, y) {
    const p = this.pmap[id]; if (!p) return;
    switch (a) {
      case 'dash': this.dash(p, +x || 0, +y || 0); break;
      case 'reload': this.reloadPress(p); break;
      case 'abil': this.useAbility(p); break;
      case 'gren': this.throwGrenade(p); break;
      case 'swap': this.swapWeapon(p, x); break;
      case 'ready': if (this.phase === 'inter') { p.ready = !p.ready; } break;
      case 'ping': this.ev('ping', p.id, x | 0, y | 0); break;
      case 'pick': this.pickPerk(p, x | 0); break;
      case 'reroll': this.rerollOffer(p); break;
      case 'skip': this.skipOffer(p); break;
      case 'buy': this.buy(p, x, y); break;
      default: break;
    }
  }
  swapWeapon(p, slot) {
    if (p.state !== 0 || p.weapons.length < 2) return;
    const n = slot === 0 || slot === 1 ? slot : 1 - p.cur;
    if (n === p.cur || !p.weapons[n]) return;
    p.cur = n; p.reloadT = 0; p.fireCd = Math.max(p.fireCd, 0.2); p.perfect = false; p.spin = 0;
    p.dirty = true;
  }
  dash(p, dx, dy) {
    if (p.state !== 0 || p.dashN <= 0) return;
    if (p.dashN >= p.st.dashN) p.dashCd = DASH_CD * p.st.dashCd;
    p.dashN--; p.dashT = DASH_TIME + 0.1; p.dashHit = null;
    const l = Math.hypot(dx, dy) || 1; p.ddx = dx / l; p.ddy = dy / l;
    this.ev('dash', p.id);
    if (p.perks.roll) {
      const w = p.weapons[p.cur];
      w.ammo = Math.min(w.mag, w.ammo + Math.ceil(w.mag * 0.3 * p.perks.roll));
      if (p.reloadT > 0 && w.ammo >= w.mag) p.reloadT = 0;
    }
    if (p.perks.trail) {
      for (let i = 0; i < 3; i++) this.addZone(ZONE.FIRE, p.x + p.ddx * i * 55, p.y + p.ddy * i * 55, 42, 3, p, 1);
    }
  }
  reloadPress(p) {
    if (p.state !== 0) return;
    const w = p.weapons[p.cur];
    if (p.reloadT <= 0) { if (w.ammo < w.mag) this.startReload(p); return; }
    if (p.reloadTried) return;
    const f = 1 - p.reloadT / p.reloadDur;
    const wide = activeSets(p.perks).tech ? 0.05 : 0;
    if (f >= PERFECT_A - 0.07 - wide && f <= PERFECT_B + 0.07 + wide) {
      this.finishReload(p, true);
    } else {
      p.reloadTried = true; p.reloadT = Math.min(p.reloadDur, p.reloadT + 0.4);
      this.ev('rl', p.id, 2);
    }
  }
  startReload(p) {
    const w = p.weapons[p.cur];
    if (p.reloadT > 0 || w.ammo >= w.mag) return;
    p.reloadDur = w.s.reload / p.st.reload; p.reloadT = p.reloadDur; p.reloadTried = false;
    this.ev('rl', p.id, 0);
  }
  finishReload(p, perfect) {
    const w = p.weapons[p.cur];
    w.ammo = w.mag; p.reloadT = 0; p.perfect = perfect; p.firstShot = true;
    if (perfect) { p.perfects++; this.ev('rl', p.id, 1); }
  }

  updatePlayers(dt) {
    this.auraT -= dt;
    if (this.auraT <= 0) {
      this.auraT = 0.5;
      let tr = 0;
      for (const p of this.players) tr = Math.max(tr, p.st.teamRegen);
      for (const p of this.players) {
        p.teamRegen = tr; p.auraDmg = 0;
        for (const q of this.players) {
          if (q !== p && q.perks.commander && q.state === 0 && dist2(p.x, p.y, q.x, q.y) < 280 * 280) p.auraDmg += 0.12 * q.perks.commander;
        }
      }
    }
    for (const p of this.players) this.updatePlayer(p, dt);
  }
  updatePlayer(p, dt) {
    const st = p.st;
    if (p.invT > 0) p.invT -= dt;
    if (p.dashT > 0) p.dashT -= dt;
    if (p.bq > 0) p.bq -= dt; if (p.bh > 0) p.bh -= dt; if (p.bi > 0) p.bi -= dt; if (p.ba > 0) p.ba -= dt;
    if (p.slowT > 0) p.slowT -= dt; if (p.adrT > 0) p.adrT -= dt;
    p.lastHit += dt;
    const mv = dist(p.x, p.y, p.lx, p.ly);
    p.moving = mv > 0.5; if (mv < 60) p.moved += mv;
    p.lx = p.x; p.ly = p.y;
    if (p.state === 2) return;
    if (p.state === 1) {
      const helped = this.time - p.revT < 0.15;
      if (!helped) { p.bleed -= dt; p.revAuto = Math.max(0, p.revAuto - dt * 0.3); }
      p.downT += dt;
      if (p.tokens > 0 && p.downT > 2.2) {
        p.tokens--; this.revive(p, 0.5, null); this.msg(p.name + ': дефибриллятор сработал!', 1);
        this.explode(p.x, p.y, 150, 40 * this.es, p, 0);
        p.dirty = true;
      } else if (p.bleed <= 0) { p.state = 2; this.ev('dead', p.id); this.msg(p.name + ' выбыл до конца волны', 2); }
      return;
    }
    // регенерация
    if (this.curse !== 'noheal') {
      const rg = st.regen + p.teamRegen;
      if (rg > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + rg * dt);
    }
    if (p.maxShield > 0 && p.lastHit > 4 && p.shield < p.maxShield) p.shield = Math.min(p.maxShield, p.shield + 15 * dt);
    if (p.dashN < st.dashN) { p.dashCd -= dt; if (p.dashCd <= 0) { p.dashN++; p.dashCd = DASH_CD * st.dashCd; } }
    if (p.abilCd > 0) p.abilCd -= dt;
    if (p.abilT > 0) p.abilT -= dt;
    // опасные лужи
    p.hazT -= dt;
    if (p.hazT <= 0 && this.map.hazardAt(p.x, p.y) && p.dashT <= 0) {
      p.hazT = 0.4;
      const hz = this.map.theme.hazard;
      if (hz === 'lava') { if (p.cls !== 'pyro') this.hurtPlayer(p, 6 * this.dmgScale(), null); }
      else if (hz === 'acid') { this.hurtPlayer(p, 3 * this.dmgScale(), null); p.slowT = 0.6; }
      else if (hz === 'volt' && this.voltOn()) this.hurtPlayer(p, 9 * this.dmgScale(), null);
    }
    // рывок: таран и зеркало
    if (p.dashT > 0) {
      if (p.perks.ram) {
        if (!p.dashHit) p.dashHit = new Set();
        this.near(p.x, p.y, 85, (e) => {
          if (p.dashHit.has(e.id) || dist2(p.x, p.y, e.x, e.y) > (e.r + 26) * (e.r + 26)) return;
          p.dashHit.add(e.id);
          this.hurtEnemy(e, 40 * p.perks.ram * this.es * st.dmg, p, false, 3);
          if (!e.def.boss) { e.kx += p.ddx * 420; e.ky += p.ddy * 420; }
        });
      }
      if (p.perks.mirror) {
        for (const b of this.bullets) {
          if (!b.enemy || b.gone || dist2(b.x, b.y, p.x, p.y) > 85 * 85) continue;
          b.gone = true; this.ev('x', b.id, 1);
          const a = Math.atan2(-b.vy, -b.vx);
          this.spawnBullet({ k: 12, x: b.x, y: b.y, vx: Math.cos(a) * 800, vy: Math.sin(a) * 800, life: 0.8, dmg: 35 * this.es * st.dmg, p, pierce: 1 });
        }
      }
    }
    this.interact(p, dt);
    this.updateWeapon(p, dt);
    // орбитальные клинки
    if (p.perks.orbit) {
      p.orbT -= dt;
      if (p.orbT <= 0) {
        p.orbT = 0.1;
        const n = p.perks.orbit + 1, d = 12 * this.es * st.dmg;
        for (let i = 0; i < n; i++) {
          const a = this.time * 3.2 + (i * TAU) / n, bx = p.x + Math.cos(a) * 62, by = p.y + Math.sin(a) * 62;
          this.near(bx, by, 70, (e) => {
            if (e.orbCd > this.time || dist2(bx, by, e.x, e.y) > (e.r + 13) * (e.r + 13)) return;
            e.orbCd = this.time + 0.35;
            this.strike(p, e, d, { kind: 3 });
          });
        }
      }
    }
    if (p.perks.frostaura) {
      p.auraT -= dt;
      if (p.auraT <= 0) { p.auraT = 0.3; this.near(p.x, p.y, 140, (e) => { if (dist2(p.x, p.y, e.x, e.y) < 140 * 140) this.applyEl(e, EL.ICE, p, 0.22); }); }
    }
    if (p.perks.drone) {
      p.droneT -= dt;
      if (p.droneT <= 0) {
        p.droneT = 0.75 / p.perks.drone;
        const dx = p.x + Math.cos(this.time * 1.4) * 42, dy = p.y + Math.sin(this.time * 1.4) * 42;
        let best = null, bd = 400 * 400;
        this.near(dx, dy, 400, (e) => { const d = dist2(dx, dy, e.x, e.y); if (d < bd && e.st !== ST.HIDDEN) { bd = d; best = e; } });
        if (best && this.map.los(dx, dy, best.x, best.y)) {
          const a = Math.atan2(best.y - dy, best.x - dx);
          this.spawnBullet({ k: 11, x: dx, y: dy, vx: Math.cos(a) * 900, vy: Math.sin(a) * 900, life: 0.5, dmg: 10 * this.es * st.dmg, p });
          this.ev('f', p.id, -1);
        }
      }
    }
  }
  // Взаимодействие (E): поднять союзника, вскрыть груз, принять пакт
  interact(p, dt) {
    if (!(p.btn & 2)) { p.use = 0; p.useRef = null; return; }
    let ref = null, bd = 70 * 70, dur = 1;
    for (const q of this.players) {
      if (q === p || q.state !== 1) continue;
      const d = dist2(p.x, p.y, q.x, q.y);
      if (d < bd) { bd = d; ref = q; dur = REVIVE_TIME / p.st.revive; }
    }
    if (!ref) for (const pr of this.props) {
      if (pr.kind !== PROP.DROP && pr.kind !== PROP.ALTAR) continue;
      const d = dist2(p.x, p.y, pr.x, pr.y);
      if (d < bd) { bd = d; ref = pr; dur = 1.3; }
    }
    if (!ref) { p.use = 0; p.useRef = null; return; }
    if (p.useRef !== ref) { p.useRef = ref; p.use = 0; }
    p.use += dt / dur;
    if (ref.bleed !== undefined) ref.revT = this.time;
    if (p.use >= 1) {
      p.use = 0; p.useRef = null;
      if (ref.bleed !== undefined) {
        this.revive(ref, p.perks.fieldmedic ? 0.6 : 0.35, p);
        p.revives++;
      } else if (ref.kind === PROP.DROP) this.openDrop(ref, p);
      else if (ref.kind === PROP.ALTAR) this.acceptPact(ref, p);
    }
  }
  revive(p, frac, by) {
    p.state = 0; p.hp = Math.max(1, p.maxHp * frac); p.invT = 2; p.bleed = 0; p.revAuto = 0; p.downT = 0;
    this.ev('rev', p.id, by ? by.id : -1);
  }
  heal(p, amt) {
    if (this.curse === 'noheal' || p.state !== 0 || amt <= 0) return;
    const before = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + amt);
    if (p.hp - before >= 5) this.ev('t', p.x | 0, (p.y - 20) | 0, '+' + Math.round(p.hp - before), '#4dff9a');
  }
  hurtPlayer(p, dmg, src) {
    if (p.state !== 0 || p.dashT > 0 || p.invT > 0 || p.bi > 0) return false;
    dmg *= p.st.armor;
    if (this.curse === 'frail') dmg *= 1.4;
    for (const z of this.zones) if (z.kind === ZONE.DOME && dist2(p.x, p.y, z.x, z.y) < z.r * z.r) { dmg *= 0.5; break; }
    p.lastHit = 0;
    let left = dmg;
    if (p.shield > 0) { const a = Math.min(p.shield, left); p.shield -= a; left -= a; }
    if (left > 0 && p.plate > 0) { const a = Math.min(p.plate, left); p.plate -= a; left -= a; }
    p.taken += dmg;
    this.ev('h', p.id, Math.round(dmg), left > 0 ? 1 : 0);
    if (src && !src.dead) {
      if (p.st.thorns) this.hurtEnemy(src, p.st.thorns * this.es, p, false, 3);
      if (src.affix === AF.VAMPIRE) src.hp = Math.min(src.maxHp, src.hp + src.maxHp * 0.15);
      if (src.affix === AF.FROST) p.slowT = 1.5;
    }
    if (left <= 0) { p.invT = 0.15; return true; }
    p.hp -= left;
    if (p.hp <= 0) {
      if (p.perks.second && !p.secondUsed) {
        p.secondUsed = true; p.hp = p.maxHp * 0.5; p.invT = 1.5;
        this.explode(p.x, p.y, 180, 60 * this.es, p, 0);
        this.msg(p.name + ': второе дыхание!', 1);
      } else {
        p.state = 1; p.hp = 0; p.bleed = BLEED_TIME; p.downT = 0; p.downs++; p.reloadT = 0; p.use = 0; p.abilT = 0;
        this.ev('down', p.id);
      }
    } else p.invT = 0.2;
    return true;
  }

  // ───────── оружие ─────────
  updateWeapon(p, dt) {
    const w = p.weapons[p.cur], s = w.s;
    p.fireCd -= dt;
    const firing = (p.btn & 1) !== 0 && p.use <= 0;
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) this.finishReload(p, false); }
    if (s.spinup) p.spin = clamp(p.spin + (firing && p.reloadT <= 0 && w.ammo > 0 ? dt / s.spinup : -dt * 1.5), 0, 1);
    if (p.reloadT > 0) return;
    if (w.ammo <= 0) { this.startReload(p); return; }
    if (firing && p.fireCd <= 0 && (!s.spinup || p.spin > 0.3)) this.fire(p, w);
  }
  rollEl(p, s) {
    if (s.el && Math.random() < s.elCh) return s.el;
    const el = p.st.el, o = randInt(1, 4);
    for (let i = 0; i < 4; i++) { const k = ((o + i) % 4) + 1; if (el[k] > 0 && Math.random() < el[k]) return k; }
    return 0;
  }
  fire(p, w) {
    const s = w.s, st = p.st;
    let rate = s.rate * st.rate;
    if (p.abilT > 0 && p.cls === 'assault') rate *= 1.6;
    if (p.bh > 0) rate *= 1.3;
    if (s.spinup) rate *= 0.35 + 0.65 * p.spin;
    p.fireCd = 1 / rate;
    const free = p.ba > 0 || (p.cls === 'assault' && p.abilT > 0);
    let dmg = s.dmg * this.dmgMul(p);
    if (p.firstShot) { if (p.perks.first) dmg *= 3; p.firstShot = false; }
    if (w.ammo === 1 && p.perks.last && !free) dmg *= 3;
    if (!free) w.ammo--;
    p.shotN++;
    let exR = s.exR, bonusEx = false;
    if ((s.exEvery && p.shotN % s.exEvery === 0) || (p.perks.exrounds && p.shotN % 6 === 0)) { if (!exR) { exR = 55; bonusEx = true; } }
    if (s.kind === 'ray' && s.exR) bonusEx = true;
    const ca = Math.cos(p.aim), sa = Math.sin(p.aim);
    let mx = p.x + ca * 18, my = p.y + sa * 18;
    if (this.map.solidAt(mx, my)) { mx = p.x; my = p.y; }
    this.ev('f', p.id, WMAP[w.id].idx);
    if (p.perks.static && p.moved >= 400) {
      p.moved = 0;
      this.chain(p, mx, my, p.aim, 30 * this.es * st.dmg, 4 + st.chainAdd, 360, EL.SHOCK, 1, 0);
    }
    if (s.kind === 'proj') {
      const n = s.pellets + st.multi, spread = s.spread * st.spread, drag = BK[s.bk].drag;
      for (let i = 0; i < n; i++) {
        const a = p.aim + (s.pellets > 1 ? 0 : (i - (n - 1) / 2) * 0.09) + (Math.random() - 0.5) * spread;
        const sp = s.speed * (drag ? 1 : st.bspeed) * (s.pellets > 2 || drag ? rand(0.85, 1.1) : 1);
        this.spawnBullet({
          k: s.bk, x: mx, y: my, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: s.life * (drag ? st.bspeed : 1), dmg, p,
          pierce: s.pierce + (exR && !bonusEx ? 0 : st.pierce), bounce: s.bounce + (drag && s.bk !== 3 ? 0 : st.bounce),
          el: this.rollEl(p, s), elPow: s.elPow, exR, exD: bonusEx ? dmg * 0.7 : dmg, direct: bonusEx || !exR,
          knock: s.knock, crit: s.crit, exEnd: s.exEnd, cluster: s.cluster, cloud: s.cloud,
        });
      }
    } else if (s.kind === 'ray') {
      this.fireRay(p, s, dmg, mx, my, ca, sa);
    } else {
      this.chain(p, mx, my, p.aim, dmg, s.chains + st.chainAdd, s.range, this.rollEl(p, s), s.elPow, s.stun || 0);
    }
  }
  fireRay(p, s, dmg, x, y, dx, dy) {
    let len = this.map.ray(x, y, dx, dy, s.range * p.st.bspeed);
    const hits = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      const t = (e.x - x) * dx + (e.y - y) * dy;
      if (t < -e.r || t > len + e.r) continue;
      const px = x + dx * t, py = y + dy * t;
      if (dist2(px, py, e.x, e.y) < (e.r + 5) * (e.r + 5)) hits.push([t, e]);
    }
    for (const pr of this.props) {
      if (pr.kind > PROP.CRATE) continue;
      const t = (pr.x - x) * dx + (pr.y - y) * dy;
      if (t < 0 || t > len) continue;
      if (dist2(x + dx * t, y + dy * t, pr.x, pr.y) < pr.r * pr.r) hits.push([t, pr]);
    }
    hits.sort((a, b) => a[0] - b[0]);
    let left = s.pierce + p.st.pierce + 1;
    for (const [t, h] of hits) {
      if (left <= 0) { len = t; break; }
      if (h.kind !== undefined && !h.def) { this.hurtProp(h, dmg, p); left--; continue; }
      if (this.shieldBlocks(h, -dx, -dy)) { len = t; this.ev('blk', h.x | 0, h.y | 0); break; }
      this.strike(p, h, dmg, { el: this.rollEl(p, s), elPow: s.elPow, crit: s.crit, knock: s.knock, dx, dy });
      if (s.exR) this.explode(h.x, h.y, s.exR, dmg * 0.5, p, 0);
      left--;
    }
    this.ev('l', x | 0, y | 0, (x + dx * len) | 0, (y + dy * len) | 0, s.id === 'laser' ? 1 : 0);
  }
  // Цепная молния: от точки по направлению ang к ближайшему врагу и далее по соседям
  chain(p, x, y, ang, dmg, jumps, range, el, elPow, stun) {
    let cur = null, bd = range * range;
    this.near(x, y, range, (e) => {
      const d = dist2(x, y, e.x, e.y);
      if (d < bd && Math.abs(angDiff(Math.atan2(e.y - y, e.x - x), ang)) < 0.55 && this.map.los(x, y, e.x, e.y)) { bd = d; cur = e; }
    });
    const pts = [x | 0, y | 0];
    if (!cur) { pts.push((x + Math.cos(ang) * 120) | 0, (y + Math.sin(ang) * 120) | 0); this.ev('z', pts); return; }
    this.chainFrom(p, cur, dmg, jumps, el, elPow, stun, pts);
  }
  chainFrom(p, cur, dmg, jumps, el, elPow, stun, pts = null) {
    const seen = new Set();
    pts = pts || [cur.x | 0, cur.y | 0];
    while (cur) {
      seen.add(cur.id); pts.push(cur.x | 0, cur.y | 0);
      const cx = cur.x, cy = cur.y;
      if (stun && !cur.def.boss) cur.stun = Math.max(cur.stun, stun);
      this.strike(p, cur, dmg, { el, elPow, kind: 3 });
      dmg *= 0.88;
      if (jumps-- <= 0) break;
      let nx = null, nd = 190 * 190;
      this.near(cx, cy, 190, (e) => { if (seen.has(e.id)) return; const d = dist2(cx, cy, e.x, e.y); if (d < nd) { nd = d; nx = e; } });
      cur = nx;
    }
    this.ev('z', pts);
  }
  shieldBlocks(e, fx, fy) { // (fx,fy) — направление от врага к источнику выстрела
    if (e.def.ai !== 'shield' || e.frz > 0 || e.stun > 0) return false;
    return Math.abs(angDiff(Math.atan2(fy, fx), e.ang)) < 1.0;
  }
  spawnBullet(o) {
    this.bid = (this.bid % 60000) + 1;
    const b = { id: this.bid, pierce: 0, bounce: 0, el: 0, exR: 0, hit: null, enemy: false, r: BK[o.k].r, ...o };
    this.bullets.push(b);
    this.ev('b', b.id, b.k, b.x | 0, b.y | 0, b.vx | 0, b.vy | 0, Math.round(b.life * 100), b.p ? b.p.id : -1, b.bounce, b.el);
    return b;
  }
  enemyShot(x, y, ang, speed, dmg, k = 8, life = 3.5, extra = null) {
    return this.spawnBullet({ k, x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life, dmg, enemy: true, ...extra });
  }
  throwGrenade(p) {
    if (p.state !== 0 || p.grenades <= 0) return;
    p.grenades--;
    const dx = p.mx - p.x, dy = p.my - p.y, d = clamp(Math.hypot(dx, dy), 60, 480), a = Math.atan2(dy, dx);
    const T = 0.75, drag = BK[3].drag, v0 = (d * drag) / (1 - Math.exp(-drag * T));
    this.spawnBullet({ k: 3, x: p.x, y: p.y, vx: Math.cos(a) * v0, vy: Math.sin(a) * v0, life: T, dmg: 0, p, noHit: true, bounce: 3, exR: 120, exD: 85 * this.es * p.st.dmg, exEnd: true });
    this.ev('s', 'throw', p.x | 0, p.y | 0);
  }
  updateBullets(dt) {
    const bs = this.bullets, map = this.map;
    for (let i = bs.length - 1; i >= 0; i--) {
      const b = bs[i];
      let dead = b.gone ? 3 : 0;
      if (!dead) {
        const px = b.x, py = b.y;
        const r = advanceBullet(map, b, dt);
        if (b.enemy) {
          for (const z of this.zones) {
            if (z.kind === ZONE.DOME && dist2(b.x, b.y, z.x, z.y) < z.r * z.r && dist2(px, py, z.x, z.y) >= z.r * z.r * 0.9) { dead = 3; this.ev('x', b.id, 1); break; }
          }
          if (!dead) for (const p of this.players) {
            if (p.state !== 0) continue;
            if (segDist2(p.x, p.y, px, py, b.x, b.y) < (PLAYER_R + b.r - 3) * (PLAYER_R + b.r - 3)) {
              if (this.hurtPlayer(p, b.dmg, null)) { if (b.slow) p.slowT = b.slow; dead = 3; this.ev('x', b.id, 3); break; }
            }
          }
          if (!dead) for (const a of this.allies) {
            if (segDist2(a.x, a.y, px, py, b.x, b.y) < (16 + b.r) * (16 + b.r)) { a.hp -= b.dmg; dead = 3; this.ev('x', b.id, 2); break; }
          }
        } else if (!b.noHit) {
          const rr = 85;
          let consumed = false;
          this.near((px + b.x) / 2, (py + b.y) / 2, rr, (e) => {
            if (consumed || e.dead || (b.hit && b.hit.has(e.id))) return;
            const rad = e.r + b.r;
            if (segDist2(e.x, e.y, px, py, b.x, b.y) < rad * rad) consumed = this.bulletHit(b, e);
          });
          if (!consumed) for (const pr of this.props) {
            if (pr.kind > PROP.CRATE || pr.dead) continue;
            const rad = pr.r + b.r;
            if (segDist2(pr.x, pr.y, px, py, b.x, b.y) < rad * rad) {
              this.hurtProp(pr, b.dmg || 30, b.p);
              if (b.exR) this.bulletExplode(b);
              consumed = true; break;
            }
          }
          if (consumed) { dead = 3; this.ev('x', b.id, 2); }
        }
        if (!dead && r) {
          dead = r;
          if (b.exR && (r === 1 || b.exEnd)) this.bulletExplode(b);
        }
      }
      if (dead) { bs[i] = bs[bs.length - 1]; bs.pop(); }
    }
  }
  bulletExplode(b) {
    this.explode(b.x, b.y, b.exR, b.exD !== undefined ? b.exD : b.dmg, b.p, b.el, b.elPow);
    if (b.cloud) this.addZone(ZONE.POISON, b.x, b.y, 80, 5, b.p, 1);
    if (b.cluster) {
      for (let i = 0; i < b.cluster; i++) {
        const a = rand(TAU), sp = rand(200, 380);
        this.spawnBullet({ k: 13, x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.35, 0.6), dmg: 0, p: b.p, noHit: true, bounce: 2, exR: 55, exD: b.exD * 0.4, exEnd: true });
      }
    }
  }
  bulletHit(b, e) {
    const p = b.p;
    if (!b.exR && this.shieldBlocks(e, -b.vx, -b.vy)) { this.ev('blk', b.x | 0, b.y | 0); return true; }
    if (b.direct !== false) this.strike(p, e, b.dmg, { el: b.el, elPow: b.elPow, knock: b.knock, dx: b.vx, dy: b.vy, crit: b.crit });
    if (b.exR) { this.bulletExplode(b); return true; }
    if (b.pierce > 0) { b.pierce--; (b.hit || (b.hit = new Set())).add(e.id); if (b.pierce < 50) b.dmg *= 0.85; return false; }
    return true;
  }

  // ───────── урон по врагам ─────────
  strike(p, e, dmg, o) {
    if (e.dead) return;
    const crit = !!p && Math.random() < p.st.crit + (o.crit || 0);
    if (o.el) this.applyEl(e, o.el, p, o.elPow || 1);
    if (e.dead) return;
    this.hurtEnemy(e, dmg, p, crit, o.kind || 0);
    if (o.knock && !e.def.boss && e.spd > 0) {
      const l = Math.hypot(o.dx, o.dy) || 1;
      e.kx += (o.dx / l) * o.knock; e.ky += (o.dy / l) * o.knock;
    }
  }
  rx(e, id) { e.rcd = 0.7; this.ev('rx', id, e.x | 0, e.y | 0); this.rxCount = (this.rxCount || 0) + 1; }
  applyEl(e, el, p, pow = 1) {
    if (e.dead || e.inv) return;
    const sp = p ? p.st.statusPow : 1, rp = (p ? p.st.rxPow : 1) * sp;
    const eb = this.es * (p ? p.st.dmg : 1) * sp;
    const boss = !!e.def.boss, can = e.rcd <= 0 && pow >= 0.2;
    const cold = e.cold > 30 || e.frz > 0;
    if (el === EL.FIRE) {
      if (e.affix === AF.MOLTEN) return;
      if (can && cold) { e.cold = 0; e.frz = 0; this.rx(e, RX.THERMO); this.hurtEnemy(e, (70 * eb + e.maxHp * (boss ? 0.02 : 0.1)) * rp / sp, p, false, 2); return; }
      if (can && e.pois > 0) { const st = e.poisS; e.pois = 0; e.poisS = 0; this.rx(e, RX.GAS); this.explode(e.x, e.y, 110, (30 + 9 * st) * eb * rp / sp, p, 0); return; }
      if (can && e.shock > 0) { e.shock = 0; e.plasma = 5; this.rx(e, RX.PLASMA); }
      e.burn = 4; e.burnD = Math.max(e.burnD, 10 * eb * (p ? p.st.burnMul : 1)); e.burnP = p;
    } else if (el === EL.ICE) {
      if (e.affix === AF.FROST) return;
      if (can && e.burn > 0) { e.burn = 0; this.rx(e, RX.THERMO); this.hurtEnemy(e, (70 * eb + e.maxHp * (boss ? 0.02 : 0.1)) * rp / sp, p, false, 2); return; }
      if (can && e.shock > 0) { e.shock = 0; this.rx(e, RX.SUPER); this.chainFrom(p, e, 32 * eb * rp / sp, 5, 0, 1, 0); }
      if (can && e.pois > 0 && e.frzImm <= 0) { this.rx(e, RX.CRYST); e.cold = 100; }
      else e.cold = Math.min(100, e.cold + 34 * pow * (p ? p.st.iceMul : 1) * (boss ? 0.35 : 1));
      if (e.cold >= 100 && e.frzImm <= 0) { e.frz = boss ? 0.9 : 2.4; e.frzImm = boss ? 8 : 4.5; e.cold = 0; }
    } else if (el === EL.SHOCK) {
      if (e.sh > 0) { e.sh = 0; e.shT = 6; this.ev('t', e.x | 0, (e.y - e.r) | 0, 'ЩИТ СБИТ', '#6ba8ff'); }
      if (can && cold) { this.rx(e, RX.SUPER); this.chainFrom(p, e, 32 * eb * rp / sp, 5, 0, 1, 0); return; }
      if (can && e.burn > 0) { e.burn = 0; e.plasma = 5; this.rx(e, RX.PLASMA); return; }
      if (can && e.pois > 0) { this.rx(e, RX.PARA); e.stun = Math.max(e.stun, boss ? 0.6 : 2); }
      if (e.shock <= 0) {
        // разряд на соседей
        let n = 1 + (p ? p.st.chainAdd : 0);
        const pts = [e.x | 0, e.y | 0];
        this.near(e.x, e.y, 130, (o) => {
          if (n <= 0 || o === e || dist2(e.x, e.y, o.x, o.y) > 130 * 130) return;
          n--; pts.push(o.x | 0, o.y | 0, e.x | 0, e.y | 0);
          this.hurtEnemy(o, 9 * eb, p, false, 2);
        });
        if (pts.length > 2) this.ev('z', pts);
      }
      e.shock = 4;
    } else if (el === EL.POISON) {
      if (can && e.burn > 0) { e.burn = 0; this.rx(e, RX.GAS); this.explode(e.x, e.y, 110, 40 * eb * rp / sp, p, 0); return; }
      if (can && e.shock > 0) { e.shock = 0; this.rx(e, RX.PARA); e.stun = Math.max(e.stun, boss ? 0.6 : 2); }
      if (can && cold && e.frz <= 0 && e.frzImm <= 0) { this.rx(e, RX.CRYST); e.cold = 0; e.frz = boss ? 0.9 : 2.4; e.frzImm = boss ? 8 : 4.5; }
      e.poisS = Math.min(8, e.poisS + 1); e.pois = 5; e.poisD = 4.5 * eb * (p ? p.st.poisMul : 1); e.poisP = p;
      if (p && p.perks.plague) e.plague = true;
    }
  }
  // kind: 0 пуля, 1 взрыв, 2 стихия/периодический, 3 прочее
  hurtEnemy(e, dmg, p, crit, kind) {
    if (e.dead || dmg <= 0) return;
    if (e.inv) { if (kind !== 2 && Math.random() < 0.2) this.ev('t', e.x | 0, (e.y - e.r) | 0, 'НЕУЯЗВИМ', '#b46bff'); return; }
    let m = 1;
    if (e.shock > 0) m += 0.2;
    if (e.plasma > 0) m += 0.4;
    if (e.guard > 0 && e.def.ai !== 'banner') m *= 0.5;
    if (e.affix === AF.ARMORED && kind === 0 && !crit) m *= 0.4;
    if (e.frz > 0 && kind !== 2 && (kind === 1 || dmg >= e.maxHp * 0.07 || dmg >= 40 * this.es)) { m *= 2.5; e.frz = 0; this.rx(e, RX.SHATTER); }
    if (p && p.perks.pyro && e.burn > 0) m *= 1.25;
    if (crit) m *= p.st.critMul;
    dmg *= m;
    e.reveal = 1.5;
    if (e.sh > 0) {
      e.sh -= dmg; e.shT = 4; e.flash = 0.08;
      if (e.sh <= 0) this.ev('t', e.x | 0, (e.y - e.r) | 0, 'ЩИТ СБИТ', '#6ba8ff');
      return;
    }
    e.hp -= dmg; e.flash = 0.1; e.dn += dmg; if (crit) e.dnc = 1;
    e.lastHurt = this.time;
    if (p) p.dmgDone += dmg;
    if (p && p.perks.exec && !e.def.boss && e.hp > 0 && e.hp < e.maxHp * 0.15) { e.hp = 0; this.ev('t', e.x | 0, (e.y - e.r) | 0, 'КАЗНЬ', '#ffd23f'); }
    if (e.hp <= 0) this.killEnemy(e, p);
  }
  flushDn(e) {
    if (e.dn >= 1) this.ev('d', e.x | 0, (e.y - e.r) | 0, Math.round(e.dn), e.dnc);
    e.dn = 0; e.dnc = 0; e.dnT = 0.14;
  }
  killEnemy(e, p) {
    if (e.dead) return;
    e.dead = true; this.flushDn(e);
    const def = e.def, n = this.wave;
    this.ev('k', e.type, e.x | 0, e.y | 0, e.affix, p ? p.id : -1);
    const mut = this.mut;
    if (e.summoned) { /* призванные мелкие не дают награды */ }
    else if (def.id === 'thief') {
      for (let i = 0; i < 6; i++) this.dropPickup(0, e.x + rand(-30, 30), e.y + rand(-30, 30), Math.round((30 + 8 * n) / 6));
      if (chance(0.5)) this.dropPickup(randInt(2, 8), e.x, e.y, 0);
      this.thieves = (this.thieves || 0) + 1; this.ev('thief');
      this.msg('Барахольщик пойман!', 1);
    } else {
      const base = def.boss ? 60 + 10 * n : Math.max(def.cost, 0.25);
      let val = base * (e.affix ? 3 : 1) * (mut && mut.coin ? mut.coin : 1) * (1 + Math.min(this.combo, 100) * 0.01);
      if (e.affix && p && p.perks.midas) val *= 1.5;
      const whole = Math.floor(val + Math.random());
      if (whole > 0) this.dropPickup(0, e.x, e.y, whole);
      this.addXp((def.boss ? 25 : Math.max(def.cost, 0.3)) * (e.affix ? 2.5 : 1));
      // бонусы
      let scav = 1; for (const q of this.players) if (q.perks.scav) scav = 2;
      if (def.boss) { this.dropPickup(1, e.x + 30, e.y, 0); this.dropPickup(randInt(2, 5), e.x - 30, e.y, 0); }
      else if (e.affix && chance(0.22 * scav)) this.dropPickup(randInt(2, 8), e.x, e.y, 0);
      else if (def.cost >= 1 && chance(0.012 * scav)) this.dropPickup(randInt(2, 8), e.x, e.y, 0);
      else if (def.cost >= 1 && chance(0.03 * scav)) this.dropPickup(1, e.x, e.y, 0);
    }
    this.combo++; this.comboT = 3.2; if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    if (p) {
      p.kills++;
      if (p.st.vamp) this.heal(p, p.st.vamp);
      if (p.perks.adrenal) p.adrT = 2;
      if (p.perks.chainkill && !def.boss) {
        const d = Math.min(e.maxHp * 0.3, 60 * this.es * p.st.dmg), x = e.x, y = e.y;
        this.after(0.12, () => this.explode(x, y, 75, d, p, 0));
      }
    }
    if (def.split) for (let i = 0; i < 2; i++) this.spawnEnemy(def.split, e.x + rand(-12, 12), e.y + rand(-12, 12), { summoned: false, nocount: false });
    if (def.id === 'spawner') for (let i = 0; i < 4; i++) this.spawnEnemy('larva', e.x + rand(-20, 20), e.y + rand(-20, 20), { summoned: true });
    if (def.id === 'bomber' && !e.blown) {
      const x = e.x, y = e.y, d = e.dmg;
      this.ev('w', x | 0, y | 0, 95, 0.35, 0);
      this.after(0.35, () => this.enemyExplode(x, y, 95, d, true));
    }
    if (e.affix === AF.VOLATILE || (mut && mut.id === 'volatile' && !def.boss && def.cost >= 1)) {
      const x = e.x, y = e.y, d = 16 * this.dmgScale(), r = e.affix === AF.VOLATILE ? 110 : 70;
      this.ev('w', x | 0, y | 0, r, 0.6, 0);
      this.after(0.6, () => this.enemyExplode(x, y, r, d, false));
    }
    if (e.affix === AF.FROST) for (const q of this.players) if (q.state === 0 && dist2(q.x, q.y, e.x, e.y) < 130 * 130) q.slowT = 2;
    if (e.pois > 0 && e.plague) {
      const pp = e.poisP;
      this.near(e.x, e.y, 140, (o) => { if (o !== e && dist2(o.x, o.y, e.x, e.y) < 140 * 140) this.applyEl(o, EL.POISON, pp, 1); });
    }
    if (e.burn > 0 && e.burnP && e.burnP.perks.pyro) {
      const pp = e.burnP;
      this.near(e.x, e.y, 100, (o) => { if (o !== e && dist2(o.x, o.y, e.x, e.y) < 100 * 100) this.applyEl(o, EL.FIRE, pp, 1); });
    }
    this.onEnemyKilled(e, p);
  }
  // Взрыв от игрока (или нейтральный, если p == null): бьёт врагов и объекты
  explode(x, y, r, dmg, p, el = 0, elPow = 1) {
    if (p) { r *= p.st.exR; dmg *= p.st.exD; }
    this.ev('ex', x | 0, y | 0, r | 0, el);
    this.near(x, y, r + 50, (e) => {
      const d = dist(x, y, e.x, e.y);
      if (d > r + e.r) return;
      if (el) this.applyEl(e, el, p, elPow);
      if (e.dead) return;
      if (dmg > 0) this.hurtEnemy(e, dmg * (1 - 0.5 * Math.min(1, d / r)), p, false, 1);
      if (!e.def.boss && e.spd > 0 && d > 1) { const k = 200 * (1 - Math.min(1, d / (r + e.r))); e.kx += ((e.x - x) / d) * k; e.ky += ((e.y - y) / d) * k; }
    });
    for (const pr of this.props) {
      if (pr.dead || pr.kind > PROP.CRATE) continue;
      if (dist2(x, y, pr.x, pr.y) < (r + pr.r) * (r + pr.r)) { const q = pr; this.after(0.12, () => this.hurtProp(q, 999, p)); }
    }
  }
  // Вражеский взрыв: бьёт игроков (и, если friendly, самих врагов)
  enemyExplode(x, y, r, dmg, friendly) {
    this.ev('ex', x | 0, y | 0, r | 0, 5);
    for (const p of this.players) {
      if (p.state !== 0) continue;
      const d = dist(x, y, p.x, p.y);
      if (d < r + PLAYER_R) {
        if (this.hurtPlayer(p, dmg * (1 - 0.4 * Math.min(1, d / r)), null) && d > 1) this.knockPlayer(p, ((p.x - x) / d) * 300, ((p.y - y) / d) * 300);
      }
    }
    for (const a of this.allies) if (dist2(x, y, a.x, a.y) < r * r) a.hp -= dmg;
    if (friendly) {
      const ed = 45 * this.hpScale();
      this.near(x, y, r + 50, (e) => { if (dist2(x, y, e.x, e.y) < (r + e.r) * (r + e.r)) this.hurtEnemy(e, ed, null, false, 1); });
    }
    for (const pr of this.props) {
      if (pr.dead || pr.kind > PROP.CRATE) continue;
      if (dist2(x, y, pr.x, pr.y) < (r + pr.r) * (r + pr.r)) { const q = pr; this.after(0.12, () => this.hurtProp(q, 999, null)); }
    }
  }

  // ───────── объекты, зоны, подбираемое ─────────
  addProp(kind, x, y, d = null) {
    const def = PROPS[kind];
    const pr = { id: ++this.oid, kind, x, y, r: def.r, hp: def.hp, d };
    this.props.push(pr);
    this.ev('p+', pr.id, kind, x | 0, y | 0, d);
    return pr;
  }
  removeProp(pr, fx = 0) {
    if (pr.dead) return;
    pr.dead = true;
    this.props = this.props.filter((q) => q !== pr);
    this.ev('p-', pr.id, fx);
  }
  spawnProps() {
    // добиваем количество бочек и ящиков до нормы
    const want = 12, have = this.props.filter((p) => p.kind <= PROP.CRATE).length;
    for (let i = have; i < want; i++) {
      for (let tries = 0; tries < 20; tries++) {
        const [x, y] = this.map.randomFloor();
        if (dist(x, y, this.map.cx, this.map.cy) < 200) continue;
        if (this.props.some((p) => dist2(p.x, p.y, x, y) < 120 * 120)) continue;
        if (this.players.some((p) => dist2(p.x, p.y, x, y) < 150 * 150)) continue;
        const kind = chance(0.3) ? PROP.CRATE : chance(0.4) ? PROP.BARREL : randInt(1, 3);
        this.addProp(kind, x, y);
        break;
      }
    }
  }
  hurtProp(pr, dmg, p) {
    if (pr.dead || pr.kind > PROP.CRATE) return;
    pr.hp -= dmg;
    if (pr.hp > 0) return;
    this.removeProp(pr, 1);
    const es = this.es * (p ? p.st.dmg : 1), x = pr.x, y = pr.y;
    switch (pr.kind) {
      case PROP.BARREL: this.explode(x, y, 125, 75 * es, p, EL.FIRE); this.addZone(ZONE.FIRE, x, y, 70, 4, p, 1); break;
      case PROP.CRYO: this.explode(x, y, 135, 25 * es, p, EL.ICE, 3); break;
      case PROP.VOLT:
        this.explode(x, y, 135, 45 * es, p, EL.SHOCK);
        this.near(x, y, 135, (e) => { if (!e.def.boss && dist2(x, y, e.x, e.y) < 135 * 135) e.stun = Math.max(e.stun, 1.5); });
        break;
      case PROP.TOXIC: this.explode(x, y, 125, 25 * es, p, EL.POISON); this.addZone(ZONE.POISON, x, y, 100, 6, p, 1); break;
      default:
        this.dropPickup(0, x, y, 8 + 2 * this.wave);
        if (chance(0.35)) this.dropPickup(1, x + 14, y, 0); else if (chance(0.15)) this.dropPickup(randInt(2, 8), x + 14, y, 0);
    }
  }
  addZone(kind, x, y, r, t, p, pow = 1) {
    const z = { id: ++this.oid, kind, x, y, r, t, p, pow, tick: 0 };
    this.zones.push(z);
    this.ev('z+', z.id, kind, x | 0, y | 0, r | 0, Math.round(t * 10) / 10);
    return z;
  }
  updateZones(dt) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t -= dt; z.tick -= dt;
      if (z.t <= 0) { this.zones.splice(i, 1); if (z.kind === ZONE.BEACON) this.ev('z-', z.id); continue; }
      if (z.tick > 0) continue;
      z.tick = 0.25;
      const r2 = z.r * z.r, p = z.p, es = this.es * (p ? p.st.dmg * p.st.statusPow : 1);
      if (z.kind === ZONE.HEAL) {
        for (const q of this.players) {
          if (dist2(q.x, q.y, z.x, z.y) > r2) continue;
          if (q.state === 0) this.heal(q, 3 * z.pow);
          else if (q.state === 1) { q.revT = this.time; q.revAuto += 0.25 / 2.5; if (q.revAuto >= 1) { this.revive(q, 0.4, p); if (p && p !== q) p.revives++; } }
        }
      } else if (z.kind === ZONE.FIRE) {
        this.near(z.x, z.y, z.r + 55, (e) => { if (dist2(e.x, e.y, z.x, z.y) < (z.r + e.r) * (z.r + e.r)) { this.applyEl(e, EL.FIRE, p, 1); this.hurtEnemy(e, 3.5 * es * z.pow, p, false, 2); } });
      } else if (z.kind === ZONE.POISON) {
        this.near(z.x, z.y, z.r + 55, (e) => { if (dist2(e.x, e.y, z.x, z.y) < (z.r + e.r) * (z.r + e.r)) this.applyEl(e, EL.POISON, p, 1); });
      } else if (z.kind === ZONE.FROST) {
        this.near(z.x, z.y, z.r + 55, (e) => { if (dist2(e.x, e.y, z.x, z.y) < (z.r + e.r) * (z.r + e.r)) this.applyEl(e, EL.ICE, p, 0.5); });
      } else if (z.kind === ZONE.EFIRE) {
        for (const q of this.players) if (q.state === 0 && q.cls !== 'pyro' && dist2(q.x, q.y, z.x, z.y) < r2) this.hurtPlayer(q, 5 * this.dmgScale(), null);
      }
    }
  }
  dropPickup(kind, x, y, val) {
    if (this.map.solidAt(x, y)) { x = clamp(x, TILE * 1.5, WORLD_W - TILE * 1.5); y = clamp(y, TILE * 1.5, WORLD_H - TILE * 1.5); }
    if (kind === 0 && this.pickups.length > 150) { // слишком много монет на земле — сливаем в ближайшую
      for (const o of this.pickups) if (o.kind === 0 && dist2(o.x, o.y, x, y) < 200 * 200) { o.val += val; return o; }
    }
    const pk = { id: ++this.oid, kind, x, y, val, t: 50 };
    this.pickups.push(pk);
    this.ev('k+', pk.id, kind, x | 0, y | 0);
    return pk;
  }
  giveCoins(val) {
    for (const p of this.players) { const c = Math.max(1, Math.round(val * p.st.coin)); p.coins += c; p.earned += c; }
  }
  collect(pk, p) {
    this.ev('k-', pk.id, p ? p.id : -1);
    pk.dead = true;
    if (!p) return;
    const k = pk.kind;
    if (k === 0) this.giveCoins(pk.val);
    else if (k === 1) {
      const amt = 30 + p.maxHp * 0.1;
      this.heal(p, amt);
      if (p.perks.potluck) for (const q of this.players) if (q !== p) this.heal(q, amt * 0.6);
    } else {
      this.ev('pw', k, p.id);
      if (k === 2) for (const q of this.players) q.bq = 10;
      else if (k === 3) for (const q of this.players) q.bh = 10;
      else if (k === 4) for (const q of this.players) q.bi = 6;
      else if (k === 5) for (const q of this.players) q.ba = 10;
      else if (k === 6) {
        const d = 350 * this.es;
        for (const e of this.enemies) if (!e.dead && !e.inv) this.hurtEnemy(e, e.def.boss ? e.maxHp * 0.08 : d, p, false, 1);
      } else if (k === 7) {
        for (const e of this.enemies) if (!e.dead) { e.frz = e.def.boss ? 1.5 : 4; e.cold = 0; }
      } else if (k === 8) {
        for (const o of this.pickups) if (o.kind === 0 && !o.dead) this.collect(o, p);
      }
    }
  }
  updatePickups(dt) {
    const pks = this.pickups;
    for (const pk of pks) {
      if (pk.dead) continue;
      pk.t -= dt;
      if (pk.t <= 0) { this.collect(pk, null); continue; }
      for (const p of this.players) {
        if (p.state !== 0) continue;
        const r = (pk.kind === 0 ? 75 : 40) * p.st.pickup;
        if (dist2(pk.x, pk.y, p.x, p.y) < r * r) {
          if (pk.kind === 1 && p.hp >= p.maxHp && !p.perks.potluck) continue;
          this.collect(pk, p); break;
        }
      }
    }
    if (pks.some((p) => p.dead)) this.pickups = pks.filter((p) => !p.dead);
  }
  addXp(v) {
    this.xp += v;
    let need = this.xpNeed();
    while (this.xp >= need) {
      this.xp -= need; this.level++;
      for (const p of this.players) this.grantPick(p, 0);
      this.ev('lvl', this.level);
      need = this.xpNeed();
    }
  }
  xpNeed() { const l = this.level; return 10 + 8 * l + 0.8 * l * l; }

  // ───────── умения и союзные объекты ─────────
  useAbility(p) {
    if (p.state !== 0 || p.abilCd > 0) return;
    const c = CLASSES[p.cls].abil, pow = p.st.abilPow, es = this.es * p.st.dmg;
    p.abilCd = c.cd * p.st.abilCd;
    this.ev('abil', p.id);
    switch (p.cls) {
      case 'assault': p.abilT = c.dur * pow; if (p.reloadT > 0) this.finishReload(p, false); break;
      case 'medic': this.addZone(ZONE.HEAL, p.x, p.y, 150, c.dur * pow, p, pow); break;
      case 'engineer':
        this.allies = this.allies.filter((a) => !(a.p === p && a.kind === 0));
        this.allies.push({ id: ++this.oid, kind: 0, x: p.x, y: p.y, ang: p.aim, hp: 150 * this.dmgScale(), maxHp: 150 * this.dmgScale(), t: c.dur * pow, p, cd: 0, tg: null, tgT: 0, pow });
        break;
      case 'scout': {
        const d = Math.min(400, dist(p.x, p.y, p.mx, p.my)), a = Math.atan2(p.my - p.y, p.mx - p.x);
        const [nx, ny] = this.map.clampPath(p.x, p.y, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, PLAYER_R * 0.7);
        this.allies.push({ id: ++this.oid, kind: 1, x: p.x, y: p.y, ang: p.aim, hp: 90 * this.dmgScale(), maxHp: 90 * this.dmgScale(), t: c.dur, p, pow });
        this.ev('blink', p.x | 0, p.y | 0, nx | 0, ny | 0);
        this.teleport(p, nx, ny); p.invT = Math.max(p.invT, 0.4);
        break;
      }
      case 'guardian': this.addZone(ZONE.DOME, p.x, p.y, 140, c.dur * pow, p, pow); break;
      case 'pyro':
        this.explode(p.x, p.y, 220, 55 * es * pow, p, EL.FIRE);
        this.near(p.x, p.y, 240, (e) => { const d = dist(p.x, p.y, e.x, e.y); if (d < 220 && d > 1 && !e.def.boss) { e.kx += ((e.x - p.x) / d) * 380; e.ky += ((e.y - p.y) / d) * 380; } });
        break;
      case 'demo': {
        const a = p.aim + Math.PI / 2, tx = p.mx, ty = p.my;
        for (let i = 0; i < 5; i++) {
          const o = (i - 2) * 70, x = tx + Math.cos(a) * o + rand(-15, 15), y = ty + Math.sin(a) * o + rand(-15, 15), t = 0.9 + i * 0.13;
          this.ev('w', x | 0, y | 0, 100, t, 1);
          this.after(t, () => this.explode(x, y, 100, 90 * es * pow, p, 0));
        }
        break;
      }
      default: break;
    }
  }
  updateAllies(dt) {
    for (let i = this.allies.length - 1; i >= 0; i--) {
      const a = this.allies[i];
      a.t -= dt;
      if (a.t <= 0 || a.hp <= 0) {
        this.allies.splice(i, 1); a.dead = true;
        if (a.kind === 1) this.explode(a.x, a.y, 130, 60 * this.es * a.p.st.dmg * a.pow, a.p, 0);
        else this.ev('ex', a.x | 0, a.y | 0, 30, 0);
        continue;
      }
      if (a.kind !== 0) continue;
      a.cd -= dt; a.tgT -= dt;
      if (a.tgT <= 0 || !a.tg || a.tg.dead) {
        a.tgT = 0.25; a.tg = null; let bd = 440 * 440;
        this.near(a.x, a.y, 440, (e) => { const d = dist2(a.x, a.y, e.x, e.y); if (d < bd && e.st !== ST.HIDDEN && this.map.los(a.x, a.y, e.x, e.y)) { bd = d; a.tg = e; } });
      }
      if (a.tg) {
        a.ang = Math.atan2(a.tg.y - a.y, a.tg.x - a.x);
        if (a.cd <= 0) {
          a.cd = 0.2;
          const an = a.ang + rand(-0.04, 0.04);
          this.spawnBullet({ k: 11, x: a.x + Math.cos(an) * 16, y: a.y + Math.sin(an) * 16, vx: Math.cos(an) * 950, vy: Math.sin(an) * 950, life: 0.5, dmg: 9 * this.es * a.p.st.dmg * a.pow, p: a.p });
          this.ev('f', -1, -2, a.x | 0, a.y | 0);
        }
      }
    }
  }
  voltOn() { return this.time % 4 < 1.2; }

  // ───────── перки и магазин ─────────
  grantPick(p, floor) { p.pickQ.push(floor); if (!p.offer) this.makeOffer(p); p.dirty = true; }
  makeOffer(p) {
    p.dirty = true;
    if (!p.pickQ.length) { p.offer = null; return; }
    const floor = p.pickQ[0];
    let pool = PERKS.filter((k) => (p.perks[k.id] || 0) < k.max && k.r >= floor);
    if (pool.length < 3) pool = PERKS.filter((k) => (p.perks[k.id] || 0) < k.max);
    let luck = 0; for (const id in p.perks) if (PMAP[id].tags.includes('luck')) luck++;
    const offer = [];
    for (let i = 0; i < p.st.cards && pool.length; i++) {
      const k = weighted(pool, (q) => RARITY[q.r].w * (q.r > 0 ? 1 + 0.2 * luck : 1));
      offer.push(k.id); pool = pool.filter((q) => q !== k);
    }
    p.offer = offer.length ? offer : null;
    if (!p.offer) p.pickQ.length = 0;
  }
  pickPerk(p, i) {
    if (!p.offer || !p.offer[i]) return;
    const id = p.offer[i];
    p.perks[id] = (p.perks[id] || 0) + 1;
    p.pickQ.shift(); p.offer = null;
    this.recalc(p);
    if (id === 'grenadier') p.grenades = Math.min(p.maxGren, p.grenades + 1);
    this.ev('perk', p.id, id);
    this.makeOffer(p);
  }
  rerollCost(p) { return p.freeRerolls > 0 ? 0 : 15 + 10 * p.rerolls; }
  rerollOffer(p) {
    if (!p.offer) return;
    const c = this.rerollCost(p);
    if (p.coins < c) return;
    if (p.freeRerolls > 0) p.freeRerolls--; else { p.coins -= c; p.rerolls++; }
    this.makeOffer(p);
  }
  skipOffer(p) {
    if (!p.offer) return;
    p.pickQ.shift(); p.offer = null; p.coins += 20;
    this.makeOffer(p);
  }
  makeShop(p) {
    const owned = p.weapons.map((w) => w.id);
    const pool = shuffle(p.pool.filter((id) => id !== 'pistol' && !owned.includes(id)));
    p.shop = { w: pool.slice(0, 3), rr: 0 };
    p.dirty = true;
  }
  price(p, c) { return Math.max(0, Math.round(c * p.st.price)); }
  buy(p, kind, id) {
    if (this.phase !== 'inter' || !p.shop) return;
    let ok = false;
    if (kind === 'w') {
      const def = WMAP[id];
      if (!def || !p.shop.w.includes(id) || p.weapons.some((w) => w.id === id)) return;
      const c = this.price(p, def.cost);
      if (p.coins < c) return;
      p.coins -= c;
      const nw = this.mkWeapon(id);
      if (p.weapons.length < 2) { p.weapons.push(nw); p.cur = p.weapons.length - 1; }
      else {
        const old = p.weapons[p.cur], od = WMAP[old.id];
        let refund = od.cost * 0.5; for (let l = 1; l < old.lvl; l++) refund += upgradeCost(od, l) * 0.5;
        p.coins += Math.round(refund);
        p.weapons[p.cur] = nw;
      }
      p.reloadT = 0; p.perfect = false;
      this.refreshWeapon(p, nw);
      p.shop.w = p.shop.w.filter((w) => w !== id);
      ok = true;
    } else if (kind === 'u') {
      const w = p.weapons[id | 0];
      if (!w || w.lvl >= MAX_WLVL) return;
      const c = this.price(p, upgradeCost(WMAP[w.id], w.lvl));
      if (p.coins < c) return;
      p.coins -= c; w.lvl++; this.refreshWeapon(p, w);
      if (w.lvl >= MAX_WLVL) { p.evos++; this.msg(p.name + ': ' + WMAP[w.id].name + ' → «' + WMAP[w.id].evo.name + '»', 1); }
      ok = true;
    } else if (kind === 'i') {
      const it = ITEMS.find((q) => q.id === id); if (!it) return;
      const c = this.price(p, it.cost);
      if (p.coins < c) return;
      if (id === 'heal') { if (p.hp >= p.maxHp || p.state !== 0) return; p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.5); }
      else if (id === 'gren') { if (p.grenades >= p.maxGren) return; p.grenades++; }
      else if (id === 'plate') { if (p.plate >= 50) return; p.plate = Math.min(50, p.plate + 25); }
      else if (id === 'defib') { if (p.tokens >= 1) return; p.tokens = 1; }
      p.coins -= c; ok = true;
    } else if (kind === 'r') {
      const c = 10 + 10 * p.shop.rr;
      if (p.coins < c) return;
      p.coins -= c; const rr = p.shop.rr + 1;
      this.makeShop(p); p.shop.rr = rr; ok = true;
    }
    if (ok) { p.dirty = true; this.ev('buy', p.id); }
  }
  // Личное состояние игрока — отправляется только ему, когда что-то изменилось
  privateState(p) {
    return {
      t: 'me', w: p.weapons.map((w) => [w.id, w.lvl]), cur: p.cur, perks: p.perks, offer: p.offer, floor: p.pickQ[0] || 0,
      picks: p.pickQ.length, rc: this.rerollCost(p), shop: p.shop, tokens: p.tokens, plate: Math.round(p.plate),
      run: { kills: p.kills, taken: Math.round(p.taken), perfect: p.perfects, revives: p.revives, evos: p.evos, earned: p.earned, dmg: Math.round(p.dmgDone), downs: p.downs },
    };
  }

  // ───────── главный шаг ─────────
  step(dt) {
    if (this.phase === 'over') return;
    this.time += dt; this.tick++;
    if (this.sched.length) {
      const s = this.sched; this.sched = [];
      for (const it of s) { it.t -= dt; if (it.t <= 0) it.fn(); else this.sched.push(it); }
    }
    this.buildGrid();
    this.flowT -= dt;
    if (this.flowT <= 0) {
      this.flowT = 0.2;
      const src = this.players.filter((p) => p.state !== 2);
      this.map.computeFlow(src.length ? src : [{ x: this.map.cx, y: this.map.cy }]);
    }
    this.updatePlayers(dt);
    this.updateAllies(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    this.updateZones(dt);
    this.updatePickups(dt);
    this.updateDirector(dt);
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    let anyDead = false;
    for (const e of this.enemies) if (e.dead) { anyDead = true; break; }
    if (anyDead) this.enemies = this.enemies.filter((e) => !e.dead);
    // поражение: никто не на ногах и некому себя поднять
    if (this.started && this.players.length) {
      const hope = this.players.some((p) => p.state === 0 || (p.state === 1 && p.tokens > 0));
      if (!hope) { this.overT += dt; if (this.overT > 1.6) this.gameOver(); } else this.overT = 0;
    }
  }
  gameOver() {
    this.phase = 'over';
    for (const p of this.players) p.dirty = true;
    this.ev('over', this.wave, Math.round(this.time), this.bossKills);
  }
  summary() {
    return this.players.map((p) => ({ id: p.id, name: p.name, cls: p.cls, kills: p.kills, dmg: Math.round(p.dmgDone), revives: p.revives, downs: p.downs, earned: p.earned }));
  }
  // Полная синхронизация для только что подключившегося
  fullState() {
    return {
      t: 'full', seed: this.seed, sector: this.sector, threat: this.threat,
      props: this.props.map((p) => [p.id, p.kind, p.x | 0, p.y | 0, p.d]),
      pickups: this.pickups.map((p) => [p.id, p.kind, p.x | 0, p.y | 0]),
      zones: this.zones.map((z) => [z.id, z.kind, z.x | 0, z.y | 0, z.r | 0, Math.round(z.t * 10) / 10]),
    };
  }
}
for (const m of [aiMethods, directorMethods]) Object.defineProperties(Sim.prototype, Object.getOwnPropertyDescriptors(m));
export { AF, CLASS_IDS, WEAPONS, ENEMIES, EMAP, AFFIX, pick };
