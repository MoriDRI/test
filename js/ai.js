// Поведение врагов и боссов. Методы подмешиваются в Sim.prototype.
import { EMAP, ST, EL, ZONE } from './data.js';
import { PLAYER_R, WORLD_W, WORLD_H, TILE } from './map.js';
import { TAU, clamp, dist, dist2, angDiff, rand, randInt, chance, pick } from './util.js';

const AF = { FAST: 1, ARMORED: 2, VAMPIRE: 3, VOLATILE: 4, MOLTEN: 5, FROST: 6, SHIELDED: 7 };
const V = [0, 0];

function turn(a, target, step) {
  const d = angDiff(target, a);
  return Math.abs(d) <= step ? target : a + Math.sign(d) * step;
}
// шаг в направлении (dx,dy); возвращает true, если упёрся в стену
function go(sim, e, dx, dy, sp, dt, face = true) {
  const l = Math.hypot(dx, dy);
  if (l < 1e-4) return false;
  dx /= l; dy /= l;
  if (face) e.ang = turn(e.ang, Math.atan2(dy, dx), 9 * dt);
  return sim.map.move(e, dx * sp * dt, dy * sp * dt, e.r);
}
// идти к цели: напрямую, если её видно, иначе по полю путей
function approach(sim, e, sp, dt, zig = 0) {
  const t = e.tg;
  if (!t) return;
  if (e.los && e.flowT <= 0) {
    let dx = t.x - e.x, dy = t.y - e.y;
    if (zig) { const a = Math.sin(sim.time * 5 + e.id * 1.7) * 0.6, c = Math.cos(a), s = Math.sin(a); const nx = dx * c - dy * s; dy = dx * s + dy * c; dx = nx; }
    go(sim, e, dx, dy, sp, dt);
  } else if (sim.map.flow(e.x, e.y, V)) go(sim, e, V[0], V[1], sp, dt);
  else go(sim, e, t.x - e.x, t.y - e.y, sp, dt);
}
function retreat(sim, e, sp, dt) {
  const t = e.tg;
  if (sim.map.flow(e.x, e.y, V, -1)) go(sim, e, V[0], V[1], sp, dt, false);
  else go(sim, e, e.x - t.x, e.y - t.y, sp, dt, false);
}
// держать дистанцию keep до цели
function kite(sim, e, sp, dt, keep) {
  const t = e.tg; if (!t) return 1e9;
  const d = dist(e.x, e.y, t.x, t.y);
  if (!e.los || d > keep + 70) approach(sim, e, sp, dt);
  else if (d < keep - 90) retreat(sim, e, sp, dt);
  else { const s = e.id & 1 ? 1 : -1; go(sim, e, -(t.y - e.y) * s, (t.x - e.x) * s, sp * 0.6, dt, false); }
  e.ang = turn(e.ang, Math.atan2(t.y - e.y, t.x - e.x), 6 * dt);
  return d;
}
function aimAt(e, t) { return Math.atan2(t.y - e.y, t.x - e.x); }

// Общая логика тарана (громила, колосс, огненный близнец)
function charger(sim, e, dt, sp, o) {
  const t = e.tg; if (!t) return;
  if (e.st === ST.WINDUP) {
    e.t -= dt;
    if (e.t <= 0) { e.st = ST.CHARGE; e.t = o.time; e.hitp = null; }
    return;
  }
  if (e.st === ST.CHARGE) {
    e.t -= dt;
    const hit = sim.map.move(e, e.dx * o.speed * dt, e.dy * o.speed * dt, e.r);
    if (o.fire) { e.trailT -= dt; if (e.trailT <= 0) { e.trailT = 0.1; sim.addZone(ZONE.EFIRE, e.x, e.y, 36, 3.5, null); } }
    for (const p of sim.players) {
      if (p.state !== 0 || (e.hitp && e.hitp.has(p.id))) continue;
      if (dist2(p.x, p.y, e.x, e.y) < (e.r + PLAYER_R) * (e.r + PLAYER_R)) {
        if (sim.hurtPlayer(p, e.dmg * 1.5, e)) { (e.hitp || (e.hitp = new Set())).add(p.id); sim.knockPlayer(p, e.dx * 500, e.dy * 500); }
      }
    }
    for (const a of sim.allies) if (dist2(a.x, a.y, e.x, e.y) < (e.r + 16) * (e.r + 16)) a.hp -= e.dmg * 3 * dt * 10;
    if (hit) { e.st = ST.NORMAL; e.stun = o.stun; e.cd = o.cd; e.n = 0; sim.ev('s', 'slam', e.x | 0, e.y | 0); return; }
    if (e.t <= 0) {
      if (--e.n > 0) startCharge(sim, e, t, 0.45, o);
      else { e.st = ST.NORMAL; e.cd = o.cd; }
    }
    return;
  }
  approach(sim, e, sp, dt);
  e.cd -= dt;
  const d = dist(e.x, e.y, t.x, t.y);
  if (e.cd <= 0 && e.los && d < o.range && d > 80) { e.n = o.n || 1; startCharge(sim, e, t, o.windup, o); }
}
function startCharge(sim, e, t, windup, o) {
  const a = aimAt(e, t);
  e.st = ST.WINDUP; e.t = windup; e.ang = a; e.dx = Math.cos(a); e.dy = Math.sin(a);
  const len = Math.min(sim.map.ray(e.x, e.y, e.dx, e.dy, o.speed * o.time) + 20, o.speed * o.time);
  sim.ev('wl', e.x | 0, e.y | 0, (e.x + e.dx * len) | 0, (e.y + e.dy * len) | 0, e.r * 2, windup);
}
function ring(sim, e, n, speed, k, off = 0, dmgMul = 1) {
  for (let i = 0; i < n; i++) sim.enemyShot(e.x, e.y, off + (i * TAU) / n, speed, e.dmg * dmgMul, k, 4);
}
function summon(sim, e, types, n) {
  for (let i = 0; i < n; i++) {
    const a = rand(TAU), d = e.r + rand(40, 110);
    let x = e.x + Math.cos(a) * d, y = e.y + Math.sin(a) * d;
    if (sim.map.solidAt(x, y)) { x = e.x; y = e.y; }
    sim.portal(pick(types), x, y, 0.7, { summoned: true });
  }
}

const AI = {
  static() {},
  chase(sim, e, dt, sp) { approach(sim, e, sp, dt, e.def.zig); },
  ranged(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    if (e.st === ST.WINDUP) {
      e.t -= dt; e.ang = aimAt(e, t);
      if (e.t <= 0) { e.st = ST.NORMAL; sim.enemyShot(e.x, e.y, e.ang, 340 * sim.bulletMul, e.dmg); e.cd = rand(1.8, 2.6); }
      return;
    }
    const d = kite(sim, e, sp, dt, 330);
    e.cd -= dt;
    if (e.cd <= 0 && e.los && d < 560) { e.st = ST.WINDUP; e.t = 0.35; }
  },
  bomber(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    if (e.st === ST.FUSE) {
      e.t -= dt;
      if (e.t <= 0) { e.blown = true; sim.enemyExplode(e.x, e.y, 105, e.dmg, true); if (!e.dead) sim.killEnemy(e, null); }
      return;
    }
    approach(sim, e, sp, dt);
    if (dist2(e.x, e.y, t.x, t.y) < 62 * 62) { e.st = ST.FUSE; e.t = 0.5; sim.ev('w', e.x | 0, e.y | 0, 105, 0.5, 0); }
  },
  charger(sim, e, dt, sp) { charger(sim, e, dt, sp, { speed: 620, time: 0.85, windup: 0.65, stun: 1.4, cd: 3.5, range: 430 }); },
  shield(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    const a = e.ang;
    approach(sim, e, sp, dt);
    e.ang = turn(a, aimAt(e, t), 1.5 * dt); // щит поворачивается медленно — можно обойти
  },
  spawner(sim, e, dt, sp) {
    kite(sim, e, sp, dt, 420);
    e.cd -= dt;
    if (e.cd <= 0) {
      e.cd = 5;
      if (sim.enemies.length < sim.capAlive + 20) summon(sim, e, ['larva'], 2);
    }
  },
  healer(sim, e, dt, sp) {
    e.cd -= dt;
    if (e.cd <= 0 || (e.heal && e.heal.dead)) {
      e.cd = 0.5; e.heal = null;
      let best = 0.97;
      sim.near(e.x, e.y, 340, (o) => {
        if (o === e || o.def.ai === 'healer' || o.def.nocount) return;
        const f = o.hp / o.maxHp;
        if (f < best && dist2(e.x, e.y, o.x, o.y) < 340 * 340) { best = f; e.heal = o; }
      });
    }
    const h = e.heal, t = e.tg;
    if (h) {
      e.st = ST.CAST; e.aux = h.id;
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * (h.def.boss ? 0.012 : 0.08) * dt);
      if (dist2(e.x, e.y, h.x, h.y) > 220 * 220) go(sim, e, h.x - e.x, h.y - e.y, sp, dt);
      else if (t && dist2(e.x, e.y, t.x, t.y) < 280 * 280) retreat(sim, e, sp, dt);
    } else { e.st = ST.NORMAL; e.aux = 0; kite(sim, e, sp, dt, 380); }
  },
  sniper(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    if (e.st === ST.AIM) {
      e.t -= dt;
      e.ang = turn(e.ang, aimAt(e, t), 2.2 * dt);
      if (!e.los && e.t > 0.3) { e.st = ST.NORMAL; e.cd = 1; return; }
      if (e.t <= 0.35) { e.st = ST.WINDUP; }
      return;
    }
    if (e.st === ST.WINDUP) {
      e.t -= dt;
      if (e.t <= 0) {
        e.st = ST.NORMAL; e.cd = rand(2.6, 3.4);
        const dx = Math.cos(e.ang), dy = Math.sin(e.ang), len = sim.map.ray(e.x, e.y, dx, dy, 1300);
        for (const p of sim.players) {
          if (p.state !== 0) continue;
          const k = (p.x - e.x) * dx + (p.y - e.y) * dy;
          if (k > 0 && k < len && dist2(e.x + dx * k, e.y + dy * k, p.x, p.y) < (PLAYER_R + 5) * (PLAYER_R + 5)) sim.hurtPlayer(p, e.dmg, e);
        }
        sim.ev('l', e.x | 0, e.y | 0, (e.x + dx * len) | 0, (e.y + dy * len) | 0, 2);
      }
      return;
    }
    const d = kite(sim, e, sp, dt, 560);
    e.cd -= dt;
    if (e.cd <= 0 && e.los && d < 1100) { e.st = ST.AIM; e.t = 1.5; e.ang = aimAt(e, t) + rand(-0.5, 0.5); }
  },
  phantom(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    const d2 = dist2(e.x, e.y, t.x, t.y);
    if (e.reveal > 0) e.reveal -= dt;
    const hidden = d2 > 210 * 210 && e.reveal <= 0;
    e.st = hidden ? ST.HIDDEN : ST.NORMAL;
    approach(sim, e, hidden ? sp * 1.25 : sp, dt);
  },
  mortar(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    if (e.st === ST.WINDUP) {
      e.t -= dt;
      if (e.t <= 0) {
        e.st = ST.NORMAL; e.cd = rand(2.8, 3.6);
        const x = t.x + rand(-35, 35), y = t.y + rand(-35, 35), d = e.dmg;
        sim.ev('w', x | 0, y | 0, 88, 1.3, 0); sim.ev('s', 'mortar', e.x | 0, e.y | 0);
        sim.after(1.3, () => sim.enemyExplode(x, y, 88, d, false));
      }
      return;
    }
    const d = dist(e.x, e.y, t.x, t.y);
    if (d < 320) retreat(sim, e, sp, dt); else if (d > 700) approach(sim, e, sp, dt);
    e.ang = turn(e.ang, aimAt(e, t), 4 * dt);
    e.cd -= dt;
    if (e.cd <= 0 && d < 850) { e.st = ST.WINDUP; e.t = 0.4; }
  },
  banner(sim, e, dt, sp) {
    kite(sim, e, sp, dt, 260);
    e.cd -= dt;
    if (e.cd <= 0) {
      e.cd = 0.3;
      sim.near(e.x, e.y, 210, (o) => { if (o !== e && dist2(e.x, e.y, o.x, o.y) < 210 * 210) o.guard = 0.5; });
    }
  },
  thief(sim, e, dt, sp) {
    e.life -= dt;
    if (e.life <= 0) { e.dead = true; sim.ev('poof', e.x | 0, e.y | 0); sim.msg('Барахольщик сбежал…', 2); return; }
    if (sim.map.flow(e.x, e.y, V, -1)) go(sim, e, V[0], V[1], sp, dt);
    else { e.wa = (e.wa || rand(TAU)) + rand(-2, 2) * dt; if (go(sim, e, Math.cos(e.wa), Math.sin(e.wa), sp * 0.7, dt)) e.wa += 2; }
  },

  // ───── Боссы ─────
  colossus(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    const p2 = e.hp < e.maxHp * 0.5;
    if (e.act === 2) { // удар по земле
      e.t -= dt;
      if (e.t <= 0) {
        e.act = 0; e.st = ST.NORMAL; e.cd = p2 ? 2.2 : 3.2;
        sim.enemyExplode(e.x, e.y, 210, e.dmg * 1.3, false);
        ring(sim, e, p2 ? 22 : 14, 250 * sim.bulletMul, 10, rand(TAU), 0.7);
      }
      return;
    }
    if (e.st === ST.WINDUP || e.st === ST.CHARGE) {
      charger(sim, e, dt, sp, { speed: 660, time: 0.9, windup: 0.75, stun: 1.3, cd: p2 ? 2.2 : 3.2, range: 9999 });
      return;
    }
    approach(sim, e, p2 ? sp * 1.25 : sp, dt);
    e.cd -= dt;
    if (e.cd > 0) return;
    const r = Math.random();
    if (e.los && r < 0.45) { e.n = p2 ? 3 : 1; startCharge(sim, e, t, 0.75, { speed: 660, time: 0.9 }); }
    else if (r < 0.8) { e.act = 2; e.st = ST.CAST; e.t = 0.85; sim.ev('w', e.x | 0, e.y | 0, 210, 0.85, 0); }
    else { summon(sim, e, ['grunt', 'runner'], 3 + sim.players.length); e.cd = 2.5; }
  },
  hive(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    const p2 = e.hp < e.maxHp * 0.5;
    if (dist2(e.x, e.y, t.x, t.y) > 260 * 260) approach(sim, e, sp, dt);
    e.ang += dt * 0.8;
    if (e.act === 1) { // спираль
      e.t -= dt; e.sh2 -= dt;
      if (e.sh2 <= 0) {
        e.sh2 = 0.1; e.sa += 0.31 * e.sdir;
        const arms = p2 ? 3 : 2;
        for (let i = 0; i < arms; i++) sim.enemyShot(e.x, e.y, e.sa + (i * TAU) / arms, 230 * sim.bulletMul, e.dmg * 0.6, 8, 5);
      }
      if (e.t <= 0) { e.act = 0; e.st = ST.NORMAL; e.cd = p2 ? 1.2 : 2; }
      return;
    }
    e.cd -= dt;
    if (e.cd > 0) return;
    const r = Math.random();
    if (r < 0.45) { e.act = 1; e.st = ST.CAST; e.t = 3.5; e.sa = rand(TAU); e.sdir = chance(0.5) ? 1 : -1; e.sh2 = 0; }
    else if (r < 0.75) { summon(sim, e, ['swarm'], 6 + 2 * sim.players.length); e.cd = 2.5; }
    else {
      for (const p of sim.players) {
        if (p.state !== 0) continue;
        for (let i = 0; i < 3; i++) {
          const x = p.x + rand(-90, 90), y = p.y + rand(-90, 90), tt = 1.1 + i * 0.35, d = e.dmg;
          sim.ev('w', x | 0, y | 0, 85, tt, 0);
          sim.after(tt, () => sim.enemyExplode(x, y, 85, d, false));
        }
      }
      e.cd = 2.6;
    }
  },
  twinF(sim, e, dt, sp) {
    const rage = e.rage ? 1.4 : 1;
    charger(sim, e, dt, sp * rage, { speed: 600 * (e.rage ? 1.15 : 1), time: 0.8, windup: e.rage ? 0.45 : 0.65, stun: 0.9, cd: e.rage ? 1.3 : 2.6, range: 600, fire: true, n: e.rage ? 2 : 1 });
  },
  twinI(sim, e, dt, sp) {
    const t = e.tg; if (!t) return;
    const d = kite(sim, e, sp, dt, 380);
    e.cd -= dt; e.cd2 -= dt;
    if (e.cd <= 0 && e.los && d < 700) {
      e.cd = e.rage ? 1.0 : 1.7;
      const n = e.rage ? 7 : 5, a = aimAt(e, t);
      for (let i = 0; i < n; i++) sim.enemyShot(e.x, e.y, a + (i - (n - 1) / 2) * 0.16, 330 * sim.bulletMul, e.dmg * 0.8, 9, 4, { slow: 1.5 });
    }
    if (e.cd2 <= 0 && (d < 200 || !e.los)) {
      e.cd2 = e.rage ? 3.5 : 6;
      for (let k = 0; k < 20; k++) {
        const [x, y] = sim.map.randomFloor(), dd = dist(x, y, t.x, t.y);
        if (dd > 320 && dd < 650) { sim.ev('blink', e.x | 0, e.y | 0, x | 0, y | 0); e.x = x; e.y = y; break; }
      }
    }
  },
  core(sim, e, dt) {
    const p2 = e.hp < e.maxHp * 0.5;
    if (e.st === ST.VULN) {
      e.t -= dt;
      if (e.t <= 0) { sim.spawnCrystals(e); e.st = ST.BEAM; e.inv = true; e.bdir = -e.bdir; }
      return;
    }
    if (e.st !== ST.BEAM) { e.st = ST.BEAM; e.inv = true; e.bdir = 1; sim.spawnCrystals(e); e.cd = 3; e.cd2 = 7; }
    // генераторы
    e.cnt -= dt;
    if (e.cnt <= 0) {
      e.cnt = 0.3;
      if (!sim.enemies.some((o) => !o.dead && o.def.id === 'crystal')) {
        e.st = ST.VULN; e.t = 10; e.inv = false;
        sim.msg('Щит Стража снят — бей!', 1);
        return;
      }
    }
    const nb = p2 ? 3 : 2;
    e.aux = nb;
    e.ang += (p2 ? 0.62 : 0.5) * e.bdir * dt;
    for (const p of sim.players) {
      if (p.state !== 0) continue;
      const d = dist(e.x, e.y, p.x, p.y);
      if (d < e.r) continue;
      const pa = Math.atan2(p.y - e.y, p.x - e.x);
      for (let i = 0; i < nb; i++) {
        const ba = e.ang + (i * TAU) / nb;
        if (Math.abs(angDiff(pa, ba)) * d < PLAYER_R + 7 && d < sim.map.ray(e.x, e.y, Math.cos(ba), Math.sin(ba), 1500) + 10) {
          if (sim.hurtPlayer(p, e.dmg, null)) p.invT = 0.55;
        }
      }
    }
    e.cd -= dt; e.cd2 -= dt;
    if (e.cd <= 0) { e.cd = p2 ? 2.4 : 3.2; ring(sim, e, 12, 210 * sim.bulletMul, 8, rand(TAU), 0.6); }
    if (e.cd2 <= 0) { e.cd2 = 9; summon(sim, e, ['grunt', 'runner', 'spitter'], 2 + sim.players.length); }
  },
};

export const aiMethods = {
  spawnEnemy(typeId, x, y, o = {}) {
    const def = EMAP[typeId], n = this.wave, mut = this.mut, P = Math.max(1, this.players.length);
    let hp = def.hp * this.hpScale(n) * (o.hpMul || 1);
    hp *= def.boss ? 1 + 0.6 * (P - 1) : 1 + 0.12 * (P - 1);
    let spd = def.spd, r = def.r;
    if (!def.boss) {
      if (mut) { if (mut.hp) hp *= mut.hp; if (mut.spd) spd *= mut.spd; if (mut.size) r *= mut.size; }
      if (this.curse === 'hp') hp *= 1.4;
      if (this.curse === 'spd') spd *= 1.25;
    }
    let affix = o.affix || 0;
    if (affix) { hp *= 2.4; r *= 1.2; if (affix === AF.FAST) spd *= 1.5; }
    this.eid = (this.eid % 65000) + 1;
    const e = {
      id: this.eid, type: def.idx, def, x, y, ang: rand(TAU), hp, maxHp: hp, r, spd, dmg: def.dmg * this.dmgScale(n), affix,
      kx: 0, ky: 0, tg: null, tgT: rand(0.2), los: false, losT: rand(0.2), flowT: 0, lx: x, ly: y,
      atk: 0, st: ST.NORMAL, t: 0, cd: rand(1, 2.5), cd2: 4, act: 0, n: 0, dx: 1, dy: 0, aux: 0, trailT: 0, cnt: 0,
      burn: 0, burnD: 0, burnP: null, cold: 0, frz: 0, frzImm: 0, shock: 0, pois: 0, poisS: 0, poisD: 0, poisP: null, plasma: 0, stun: 0, rcd: 0,
      dot: rand(0.25), sh: 0, shMax: 0, shT: 0, guard: 0, flash: 0, dn: 0, dnc: 0, dnT: 0, reveal: 0, orbCd: 0, lastHurt: -9, hazT: rand(0.4),
      inv: false, dead: false, summoned: !!o.summoned, nocount: !!(def.nocount || o.nocount), marked: !!o.marked, life: o.life || 0, rage: false,
    };
    if (affix === AF.SHIELDED) { e.sh = e.shMax = hp * 0.35; }
    this.enemies.push(e);
    return e;
  },
  // Портал: предупреждение, затем появление врага
  portal(typeId, x, y, t, o) {
    this.ev('sp', x | 0, y | 0, t);
    const it = { t, typeId, x, y, o };
    this.pending.push(it);
    return it;
  },
  pickTarget(e) {
    let best = null, bs = 1e18;
    for (const p of this.players) {
      if (p.state === 2) continue;
      let s = dist2(e.x, e.y, p.x, p.y);
      if (p.state === 1) s *= 9; else if (p.cls === 'guardian') s *= 0.4;
      if (s < bs) { bs = s; best = p; }
    }
    for (const a of this.allies) {
      const s = dist2(e.x, e.y, a.x, a.y) * (a.kind === 1 ? 0.08 : 1.3);
      if (s < bs) { bs = s; best = a; }
    }
    return best;
  },
  spawnCrystals(boss) {
    let n = 0;
    for (let k = 0; k < 200 && n < 3; k++) {
      const [x, y] = this.map.randomFloor(), d = dist(x, y, boss.x, boss.y);
      if (d < 330 || d > 800) continue;
      if (this.enemies.some((o) => o.def.id === 'crystal' && !o.dead && dist2(o.x, o.y, x, y) < 300 * 300)) continue;
      this.spawnEnemy('crystal', x, y, { hpMul: boss.maxHp / (3200 * this.hpScale()) });
      this.ev('sp', x | 0, y | 0, 0.1);
      n++;
    }
    this.msg('Уничтожьте генераторы, чтобы снять щит!', 0);
  },
  tickStatus(e, dt) {
    if (e.frz > 0) e.frz -= dt;
    if (e.frzImm > 0) e.frzImm -= dt;
    if (e.stun > 0) e.stun -= dt;
    if (e.shock > 0) e.shock -= dt;
    if (e.plasma > 0) e.plasma -= dt;
    if (e.rcd > 0) e.rcd -= dt;
    if (e.guard > 0) e.guard -= dt;
    if (e.cold > 0 && e.frz <= 0) e.cold = Math.max(0, e.cold - 12 * dt);
    if (e.burn > 0) e.burn -= dt; else e.burnD = 0;
    if (e.pois > 0) { e.pois -= dt; if (e.pois <= 0) e.poisS = 0; }
    e.dot -= dt;
    if (e.dot <= 0) {
      e.dot += 0.25;
      if (e.burn > 0) this.hurtEnemy(e, e.burnD * 0.25, e.burnP, false, 2);
      if (!e.dead && e.pois > 0) this.hurtEnemy(e, e.poisD * e.poisS * 0.25, e.poisP, false, 2);
      if (e.dead) return;
      // аффиксы и мутации
      if (e.shMax > 0 && e.sh < e.shMax) { e.shT -= 0.25; if (e.shT <= 0) e.sh = Math.min(e.shMax, e.sh + e.shMax * 0.1); }
      if (this.mut && this.mut.id === 'regen' && !e.def.boss && this.time - e.lastHurt > 1.5) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.01);
      if (e.affix === AF.MOLTEN && e.spd > 0) this.addZone(ZONE.EFIRE, e.x, e.y, 30, 2.5, null);
    }
  },
  updateEnemies(dt) {
    const map = this.map, es = this.enemies;
    // появление из порталов
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const it = this.pending[i];
      it.t -= dt;
      if (it.t <= 0) { this.pending.splice(i, 1); const e = this.spawnEnemy(it.typeId, it.x, it.y, it.o || {}); if (it.o && it.o.cb) it.o.cb(e); }
    }
    const hz = map.theme.hazard, volt = this.voltOn();
    for (let i = 0; i < es.length; i++) {
      const e = es[i];
      if (e.dead) continue;
      this.tickStatus(e, dt);
      if (e.dead) continue;
      if (e.flash > 0) e.flash -= dt;
      e.dnT -= dt;
      if (e.dn >= 1 && e.dnT <= 0) this.flushDn(e);
      if (e.kx || e.ky) {
        map.move(e, e.kx * dt, e.ky * dt, e.r);
        const f = Math.exp(-7 * dt); e.kx *= f; e.ky *= f;
        if (Math.abs(e.kx) + Math.abs(e.ky) < 4) { e.kx = 0; e.ky = 0; }
      }
      if (e.atk > 0) e.atk -= dt;
      if (e.frz > 0 || e.stun > 0) continue;
      // цель и видимость
      e.tgT -= dt;
      const tg = e.tg;
      if (e.tgT <= 0 || !tg || tg.dead || tg.state === 2) { e.tg = this.pickTarget(e); e.tgT = 0.4 + Math.random() * 0.3; }
      e.losT -= dt;
      if (e.losT <= 0) {
        const iv = 0.22 + Math.random() * 0.1;
        e.losT = iv;
        e.los = e.tg ? map.los(e.x, e.y, e.tg.x, e.tg.y) : false;
        if (e.flowT > 0) e.flowT -= iv;
        else if (e.st === ST.NORMAL && e.spd > 0 && dist2(e.x, e.y, e.lx, e.ly) < 9) e.flowT = 1.2; // застрял — идём по полю путей
        e.lx = e.x; e.ly = e.y;
      }
      let sp = e.spd * (1 - 0.55 * Math.min(1, e.cold / 100));
      if (e.pois > 0 && e.plague) sp *= 0.75;
      const px = e.x, py = e.y;
      AI[e.def.ai](this, e, dt, sp);
      if (e.dead) continue;
      // расталкивание
      if (e.spd > 0 && !e.def.boss && e.st !== ST.CHARGE) {
        let ox = 0, oy = 0;
        this.near(e.x, e.y, e.r + 30, (o) => {
          if (o === e) return;
          const dx = e.x - o.x, dy = e.y - o.y, rr = e.r + o.r, d2 = dx * dx + dy * dy;
          if (d2 >= rr * rr * 0.81) return;
          const d = Math.sqrt(d2) || 0.01, k = (rr * 0.9 - d) / d * 0.5;
          ox += dx * k; oy += dy * k;
        });
        if (ox || oy) map.move(e, clamp(ox, -4, 4), clamp(oy, -4, 4), e.r);
      }
      void px; void py;
      // ближний бой
      const t = e.tg;
      if (e.def.melee && t && e.atk <= 0 && e.st !== ST.CHARGE && e.st !== ST.WINDUP) {
        const reach = e.r + (t.kind === undefined ? PLAYER_R : 16) + 5;
        if (dist2(e.x, e.y, t.x, t.y) < reach * reach) {
          e.atk = 0.9;
          if (t.kind === undefined) { if (t.state === 0) this.hurtPlayer(t, e.dmg, e); } else t.hp -= e.dmg;
          e.reveal = 1.2;
        }
      }
      // опасные лужи действуют и на врагов
      if (hz) {
        e.hazT -= dt;
        if (e.hazT <= 0) {
          e.hazT = 0.4;
          if (!e.def.boss && map.hazardAt(e.x, e.y)) {
            if (hz === 'lava') this.applyEl(e, EL.FIRE, null, 1);
            else if (hz === 'acid') this.applyEl(e, EL.POISON, null, 1);
            else if (volt) { this.applyEl(e, EL.SHOCK, null, 1); e.stun = Math.max(e.stun, 0.5); this.hurtEnemy(e, 12 * this.es, null, false, 2); }
          }
        }
      }
    }
  },
};
export { AI, randInt, WORLD_W, WORLD_H, TILE };
