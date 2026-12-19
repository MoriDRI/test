// Режиссёр: волны, мутации, боссы, доп. задачи, алтари, смена секторов. Подмешивается в Sim.prototype.
import { ENEMIES, EMAP, BOSS_ORDER, MUTATIONS, CURSES, BOONS, PROP, ZONE, WMAP, MAX_WLVL } from './data.js';
import { GameMap } from './map.js';
import { TAU, dist, dist2, rand, randInt, chance, pick, shuffle, weighted } from './util.js';

export const directorMethods = {
  start() {
    this.started = true; this.phase = 'inter'; this.timer = 8; this.wave = 0;
    for (const p of this.players) { this.makeShop(p); p.dirty = true; }
    this.ev('inter', 0, this.timer);
  },
  get capAlive() { return 70 + 15 * this.players.length; },
  get bulletMul() { return 1 + 0.06 * this.threat; },
  countLeft() {
    let n = this.queue.length + this.pending.length;
    for (const e of this.enemies) if (!e.dead && !e.nocount && !e.summoned) n++;
    return n;
  },
  // Точка появления: не слишком близко к игрокам, но и не на другом конце карты
  spawnPoint(minD = 420, maxD = 1000) {
    const ps = this.players.filter((p) => p.state !== 2);
    for (let k = 0; k < 40; k++) {
      const [x, y] = this.map.randomFloor();
      if (this.map.flowDist(x, y) === 65535) continue;
      let near = 1e9;
      for (const p of ps) near = Math.min(near, dist(x, y, p.x, p.y));
      const lim = k < 25 ? maxD : 1e9, mn = k < 32 ? minD : 250;
      if (near >= mn && near <= lim) return [x, y];
    }
    return this.map.randomFloor();
  },
  eliteChance(n) {
    if (n < 6) return 0;
    let c = Math.min(0.3, 0.03 + (n - 6) * 0.012) + 0.02 * this.threat;
    if (this.curse === 'elite') c += 0.3;
    return c;
  },
  buildQueue(n, boss) {
    const P = Math.max(1, this.players.length), mut = this.mut;
    let budget = (8 + 5 * n + 0.35 * n * n) * (1 + 0.7 * (P - 1)) * (1 + 0.08 * this.threat);
    if (mut && mut.count) budget *= mut.count;
    if (this.curse === 'count') budget *= 1.4;
    if (boss) budget *= 0.4;
    const pool = ENEMIES.filter((e) => e.cost > 0 && e.wave <= n);
    const debut = pool.filter((e) => e.wave === n);
    const k = Math.min(pool.length, 2 + (n > 5 ? 1 : 0) + (n > 11 ? 1 : 0) + (n > 18 ? 1 : 0));
    const feat = [...debut];
    const rest = shuffle(pool.filter((e) => !debut.includes(e)));
    // недавно открытые типы встречаются чаще
    rest.sort((a, b) => (b.wave + rand(8)) - (a.wave + rand(8)));
    while (feat.length < k && rest.length) feat.push(rest.shift());
    if (!feat.some((e) => e.cost <= 1.2)) feat.push(EMAP.grunt);
    const ec = this.eliteChance(n), allElite = mut && mut.allElite;
    const list = [];
    let guard = 0;
    while (budget > 0 && guard++ < 500) {
      const def = weighted(feat, (e) => (debut.includes(e) ? 2.2 : 1) / Math.pow(e.cost, 0.7));
      const elite = def.cost >= 1 && (allElite || chance(ec));
      const cost = def.cost * (elite ? 3 : 1);
      list.push({ id: def.id, affix: elite ? randInt(1, 7) : 0 });
      budget -= cost;
    }
    shuffle(list);
    // группы появляются порциями
    const groups = Math.max(1, Math.ceil(list.length / (4 + P)));
    const dur = Math.min(55, 14 + n * 1.3), iv = Math.max(0.9, Math.min(4, dur / groups));
    const q = [];
    let t = 1.2, gi = 0;
    for (let i = 0; i < list.length; i++) {
      const g = Math.floor((i * groups) / list.length);
      if (g !== gi) { gi = g; t += iv * rand(0.7, 1.3); }
      q.push({ t, g, ...list[i] });
    }
    return q;
  },
  startWave() {
    const n = ++this.wave, boss = n % 5 === 0;
    this.phase = 'wave'; this.waveT = 0; this.gpos = null; this.gcur = -1;
    this.curse = this.nextCurse; this.nextCurse = null;
    this.mut = null; this.mutIdx = -1;
    if (!boss && n >= 6 && chance(0.3 + 0.1 * this.threat)) { this.mutIdx = randInt(0, MUTATIONS.length - 1); this.mut = MUTATIONS[this.mutIdx]; }
    if (this.altar) { this.removeProp(this.altar); this.altar = null; }
    for (const pr of this.props.filter((p) => p.kind === PROP.DROP)) this.removeProp(pr);
    this.spawnProps();
    this.queue = this.buildQueue(n, boss);
    this.obj = null; this.meteorT = 3; this.thiefQ = [];
    if (boss) {
      const idx = (n / 5 - 1) % BOSS_ORDER.length, loop = Math.floor((n / 5 - 1) / BOSS_ORDER.length);
      const hpMul = 1 + 0.5 * loop;
      BOSS_ORDER[idx].forEach((id, i) => {
        let x = this.map.cx, y = this.map.cy;
        if (id !== 'core') { const a = rand(TAU) + i * Math.PI; [x, y] = this.map.clampPath(x, y, x + Math.cos(a) * 420, y + Math.sin(a) * 300, 20); }
        this.portal(id, x, y, 2, { hpMul });
      });
      if (BOSS_ORDER[idx][0] === 'core') {
        // игроков отодвигаем от центра, где появится Страж
        for (const p of this.players) if (p.state !== 2 && dist(p.x, p.y, this.map.cx, this.map.cy) < 130) {
          const a = rand(TAU); const [x, y] = this.map.clampPath(this.map.cx, this.map.cy, this.map.cx + Math.cos(a) * 200, this.map.cy + Math.sin(a) * 160, 12);
          this.teleport(p, x, y);
        }
      }
    } else {
      if (n >= 3 && chance(0.4)) this.setupObjective(randInt(0, 2));
      const thieves = this.mut && this.mut.id === 'gold' ? 3 : (n >= 3 && chance(0.18) ? 1 : 0);
      for (let i = 0; i < thieves; i++) this.thiefQ.push(6 + i * 7 + rand(4));
    }
    for (const p of this.players) { p.ready = false; p.secondUsed = false; }
    this.ev('wave', n, this.mutIdx, boss ? 1 : 0, this.curse ? CURSES.findIndex((c) => c.id === this.curse) : -1);
  },
  setupObjective(kind) {
    const [x, y] = this.spawnPoint(350, 800);
    if (kind === 0) {
      const z = this.addZone(ZONE.BEACON, x, y, 115, 9999, null);
      this.obj = { kind, x, y, prog: 0, need: 9, state: 0, zone: z, t: 0 };
    } else if (kind === 1) {
      this.obj = { kind, x, y, prog: 0, state: 0, t: 40, target: null, delay: 5 };
    } else {
      this.obj = { kind, x, y, prog: 0, state: 0, t: 0, delay: 4, prop: null };
      this.ev('w', x | 0, y | 0, 60, 4, 2);
    }
    this.ev('obj', kind, 0);
  },
  finishObjective(ok) {
    const o = this.obj; if (!o || o.state) return;
    o.state = ok ? 1 : 2;
    if (o.zone) { this.zones = this.zones.filter((z) => z !== o.zone); this.ev('z-', o.zone.id); o.zone = null; }
    this.ev('obj', o.kind, o.state);
    if (!ok) return;
    this.objDone = (this.objDone || 0) + 1;
    const n = this.wave;
    if (o.kind === 0) { for (const p of this.players) this.grantPick(p, 1); this.msg('Маяк заряжен: всем редкий перк!', 1); }
    else if (o.kind === 1) { this.giveCoins(50 + 10 * n); this.dropPickup(randInt(2, 5), o.x, o.y, 0); this.msg('Цель уничтожена: +' + (50 + 10 * n) + ' монет', 1); }
  },
  updateObjective(dt) {
    const o = this.obj; if (!o || o.state) return;
    if (o.kind === 0) {
      let inside = 0;
      for (const p of this.players) if (p.state === 0 && dist2(p.x, p.y, o.x, o.y) < 115 * 115) inside++;
      if (inside) o.prog += dt * (1 + 0.35 * (inside - 1)) / o.need;
      if (o.prog >= 1) this.finishObjective(true);
    } else if (o.kind === 1) {
      if (o.delay > 0) {
        o.delay -= dt;
        if (o.delay <= 0) {
          const pool = ENEMIES.filter((e) => e.cost >= 2 && e.wave <= this.wave && e.melee);
          const def = pool.length ? pick(pool) : EMAP.grunt;
          const [x, y] = this.spawnPoint(380, 700);
          this.portal(def.id, x, y, 1, { affix: randInt(1, 7), marked: true, hpMul: 1.6, nocount: true, cb: (e) => { o.target = e; } });
        }
        return;
      }
      if (o.target) {
        o.x = o.target.x; o.y = o.target.y; o.t -= dt; o.prog = Math.max(0, o.t / 40);
        if (o.t <= 0 && !o.target.dead) { o.target.dead = true; this.ev('poof', o.x | 0, o.y | 0); this.finishObjective(false); this.msg('Цель сбежала…', 2); }
      }
    } else if (o.kind === 2) {
      if (o.delay > 0) {
        o.delay -= dt;
        if (o.delay <= 0) { o.prop = this.addProp(PROP.DROP, o.x, o.y); this.ev('ex', o.x | 0, o.y | 0, 50, 0); }
      }
    }
  },
  openDrop(pr, p) {
    this.removeProp(pr, 1);
    const n = this.wave, c = 40 + 8 * n;
    this.giveCoins(c);
    this.dropPickup(1, pr.x - 20, pr.y, 0);
    this.dropPickup(randInt(2, 7), pr.x + 20, pr.y, 0);
    for (const q of this.players) q.grenades = Math.min(q.maxGren, q.grenades + 1);
    this.msg(p.name + ' вскрыл груз: +' + c + ' монет, гранаты и бонус', 1);
    if (this.obj && this.obj.kind === 2 && !this.obj.state) { this.obj.prop = null; this.finishObjective(true); }
  },
  spawnAltar() {
    for (let k = 0; k < 30; k++) {
      const [x, y] = this.map.randomFloor(), d = dist(x, y, this.map.cx, this.map.cy);
      if (d < 150 || d > 520) continue;
      if (this.props.some((p) => dist2(p.x, p.y, x, y) < 90 * 90)) continue;
      this.altar = this.addProp(PROP.ALTAR, x, y, [randInt(0, CURSES.length - 1), randInt(0, BOONS.length - 1)]);
      return;
    }
  },
  acceptPact(pr, p) {
    const [ci, bi] = pr.d;
    this.removeProp(pr, 1); this.altar = null;
    this.nextCurse = CURSES[ci].id;
    this.pacts = (this.pacts || 0) + 1;
    const boon = BOONS[bi].id, n = this.wave;
    if (boon === 'coins') this.giveCoins(80 + 15 * n);
    else if (boon === 'perk') for (const q of this.players) this.grantPick(q, 2);
    else if (boon === 'vital') for (const q of this.players) { q.bonusHp += 15; this.recalc(q); if (q.state === 0) q.hp = q.maxHp; }
    else if (boon === 'up') for (const q of this.players) {
      const w = q.weapons[q.cur];
      if (w.lvl < MAX_WLVL) { w.lvl++; this.refreshWeapon(q, w); if (w.lvl >= MAX_WLVL) q.evos++; }
      else q.coins += 100;
      q.dirty = true;
    }
    this.ev('pact', ci, bi, p.id);
  },
  onEnemyKilled(e) {
    const def = e.def;
    if (def.boss) {
      this.bossKills++;
      this.ev('boss', e.type);
      if (def.id === 'twinF' || def.id === 'twinI') {
        const other = this.enemies.find((o) => !o.dead && (o.def.id === 'twinF' || o.def.id === 'twinI'));
        if (other) { other.rage = true; other.hp = Math.min(other.maxHp, other.hp + other.maxHp * 0.3); this.msg(other.def.name + ' в ярости!', 2); }
      }
      if (def.id === 'core') for (const o of this.enemies) if (o.def.id === 'crystal') o.dead = true;
    }
    if (this.obj && this.obj.kind === 1 && this.obj.target === e) this.finishObjective(true);
  },
  endWave() {
    const n = this.wave, boss = n % 5 === 0;
    this.phase = 'inter'; this.timer = boss ? 30 : 22;
    const bonus = 20 + 4 * n + (boss ? 100 + 10 * n : 0);
    if (this.obj && !this.obj.state && this.obj.kind !== 2) this.finishObjective(false);
    for (const e of this.enemies) if (!e.dead) { e.dead = true; this.ev('poof', e.x | 0, e.y | 0); }
    this.pending.length = 0;
    for (const b of this.bullets) if (b.enemy) { b.gone = true; this.ev('x', b.id, 1); }
    for (const p of this.players) {
      p.coins += bonus; p.earned += bonus;
      if (p.state !== 0) { p.state = 0; p.hp = p.maxHp * 0.5; p.invT = 2; this.ev('rev', p.id, -1); const a = this.alive().find((q) => q !== p); if (a && dist(a.x, a.y, p.x, p.y) > 600) this.teleport(p, a.x, a.y); }
      else if (this.curse !== 'noheal') p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.15);
      p.grenades = Math.min(p.maxGren, p.grenades + 1 + (p.st.gren > 0 ? 1 : 0));
      p.ready = false; p.use = 0;
      if (boss) this.grantPick(p, 2);
      this.makeShop(p);
    }
    for (const pk of this.pickups) if (pk.kind === 0 && !pk.dead) this.collect(pk, this.players[0]);
    this.curse = null; this.mut = null; this.mutIdx = -1;
    if (boss) this.pendingSector = true;
    else if (n >= 3 && chance(0.45)) this.spawnAltar();
    this.ev('wend', n, bonus, boss ? 1 : 0);
  },
  nextSector() {
    this.sector++;
    this.map = new GameMap(this.seed, this.sector);
    for (const pr of this.props) this.ev('p-', pr.id, 0);
    this.props = []; this.pickups = []; this.zones = []; this.allies = []; this.bullets = []; this.altar = null; this.obj = null;
    this.ev('map', this.sector);
    this.players.forEach((p, i) => { const a = (i / 4) * TAU; this.teleport(p, this.map.cx + Math.cos(a) * 60, this.map.cy + Math.sin(a) * 60); });
    this.flowT = 0;
  },
  updateDirector(dt) {
    if (!this.started) return;
    if (this.phase === 'inter') {
      this.timer -= dt;
      const ps = this.players;
      if (ps.length && ps.every((p) => p.ready) && this.timer > 3) this.timer = 3;
      if (this.timer <= 0) {
        if (this.pendingSector) { this.pendingSector = false; this.nextSector(); }
        this.startWave();
      }
      return;
    }
    if (this.phase !== 'wave') return;
    this.waveT += dt;
    // появление очереди врагов группами
    const q = this.queue;
    let alive = 0; for (const e of this.enemies) if (!e.dead) alive++;
    while (q.length && q[0].t <= this.waveT && alive + this.pending.length < this.capAlive) {
      const it = q.shift();
      if (it.g !== this.gcur || !this.gpos) { this.gcur = it.g; this.gpos = this.spawnPoint(); }
      let x = this.gpos[0] + rand(-40, 40), y = this.gpos[1] + rand(-40, 40);
      if (this.map.solidAt(x, y)) { x = this.gpos[0]; y = this.gpos[1]; }
      this.portal(it.id, x, y, 0.9 + rand(0.3), { affix: it.affix });
    }
    // если все ждут из-за задержки, а врагов не осталось — ускоряем очередь
    if (q.length && alive === 0 && this.pending.length === 0 && q[0].t > this.waveT + 1) {
      const d = q[0].t - this.waveT - 1; for (const it of q) it.t -= d;
    }
    while (this.thiefQ.length && this.thiefQ[0] <= this.waveT) {
      this.thiefQ.shift();
      const [x, y] = this.spawnPoint(250, 500);
      this.portal('thief', x, y, 0.8, { life: 16, hpMul: 1 });
      this.msg('Барахольщик! Лови, пока не сбежал', 0);
    }
    if (this.mut && this.mut.id === 'meteor') {
      this.meteorT -= dt;
      if (this.meteorT <= 0) {
        this.meteorT = rand(0.8, 1.6);
        const p = pick(this.players);
        if (p) {
          const x = p.x + rand(-260, 260), y = p.y + rand(-260, 260), d = 20 * this.dmgScale();
          this.ev('w', x | 0, y | 0, 80, 1.2, 0);
          this.after(1.2, () => this.enemyExplode(x, y, 80, d, true));
        }
      }
    }
    this.updateObjective(dt);
    const left = this.countLeft();
    // страховка от зависшей волны: если пара врагов где-то застряла — убираем их
    if (!q.length && left > 0 && left <= 3 && !this.enemies.some((e) => e.def.boss && !e.dead)) {
      this.stallT = (this.stallT || 0) + dt;
      if (this.stallT > 50) for (const e of this.enemies) if (!e.dead) this.killEnemy(e, null);
    } else this.stallT = 0;
    if (!q.length && this.countLeft() === 0) this.endWave();
  },
};
