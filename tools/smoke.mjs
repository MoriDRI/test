// Прогон симуляции ботами без браузера: node tools/smoke.mjs [игроков] [волн] [угроза] [класс]
import { Sim } from '../js/sim.js';
import { encodeSnapshot, decodeSnapshot } from '../js/proto.js';
import { CLASS_IDS, WEAPONS, WMAP, MAX_WLVL, upgradeCost, ITEMS } from '../js/data.js';
import { PLAYER_R, GameMap } from '../js/map.js';

const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const N = +ARGS[0] || 1, WAVES = +ARGS[1] || 12, THREAT = +ARGS[2] || 0, CLS = ARGS[3];
const GOD = process.argv.includes('--god'), QUIET = process.argv.includes('--quiet');
const sim = new Sim((Math.random() * 1e9) | 0, THREAT);
const all = WEAPONS.map((w) => w.id);
for (let i = 0; i < N; i++) sim.addPlayer(i, { name: 'Бот' + i, cls: CLS || CLASS_IDS[i % CLASS_IDS.length], weapons: all });
sim.start();
const dt = 1 / 60;
let bmap = new GameMap(sim.seed, 0), bmapT = 0; const BV = [0, 0];
let bytes = 0, snaps = 0, maxEn = 0, maxBul = 0, evCount = 0, lastWave = 0, t0 = Date.now();
const evTypes = {};
function bot(p, i) {
  if (GOD && p.state === 0) { p.hp = p.maxHp; }
  let fx = 0, fy = 0, best = null, bd = 1e18, close = 0;
  for (const e of sim.enemies) {
    if (e.dead) continue;
    const dx = p.x - e.x, dy = p.y - e.y, d2 = dx * dx + dy * dy;
    if (d2 < 320 * 320) { const d = Math.sqrt(d2) || 1; fx += dx / d * (320 - d); fy += dy / d * (320 - d); if (d < 120) close++; }
    if (d2 < bd && !e.inv && sim.map.los(p.x, p.y, e.x, e.y)) { bd = d2; best = e; }
  }
  for (const b of sim.bullets) if (b.enemy) { const dx = p.x - b.x, dy = p.y - b.y, d2 = dx * dx + dy * dy; if (d2 < 150 * 150) { fx += -b.vy * 0.5; fy += b.vx * 0.5; } }
  fx += (sim.map.cx - p.x) * 0.15 + Math.cos(sim.time * 0.7 + i) * 60; fy += (sim.map.cy - p.y) * 0.15 + Math.sin(sim.time * 0.7 + i) * 60;
  p.noT = best ? 0 : (p.noT || 0) + dt;
  if (p.noT > 1.5 && bmap.flow(p.x, p.y, BV)) { fx = BV[0]; fy = BV[1]; }
  const l = Math.hypot(fx, fy) || 1, sp = sim.moveSpeed(p);
  const pos = { x: p.x, y: p.y };
  if (p.state !== 2) sim.map.move(pos, fx / l * sp * dt, fy / l * sp * dt, PLAYER_R);
  const aim = best ? Math.atan2(best.y - p.y, best.x - p.x) : p.aim;
  let btn = best ? 1 : 0;
  const downed = sim.players.find((q) => q !== p && q.state === 1);
  if (downed && p.state === 0) { const d = Math.hypot(downed.x - p.x, downed.y - p.y); if (d < 60) btn |= 2; else { pos.x = p.x; pos.y = p.y; sim.map.move(pos, (downed.x - p.x) / d * sp * dt, (downed.y - p.y) / d * sp * dt, PLAYER_R); } }
  sim.setInput(p.id, pos.x, pos.y, aim, btn, best ? best.x : p.x, best ? best.y : p.y, p.tpSeq);
  if (close > 2 && p.dashN > 0 && Math.random() < 0.1) sim.action(p.id, 'dash', fx, fy);
  if (close > 1 && p.abilCd <= 0) sim.action(p.id, 'abil');
  if (close > 3 && Math.random() < 0.02) sim.action(p.id, 'gren');
  if (p.reloadT > 0 && !p.reloadTried && Math.random() < 0.05) sim.action(p.id, 'reload');
  if (p.offer && Math.random() < 0.05) sim.action(p.id, Math.random() < 0.1 ? 'reroll' : 'pick', (Math.random() * p.offer.length) | 0);
  if (Math.random() < 0.01) sim.action(p.id, 'swap');
  if (sim.phase === 'inter' && p.shop) {
    if (Math.random() < 0.03) {
      const w = p.weapons[p.cur];
      if (p.weapons.length < 2 && p.shop.w.length) sim.action(p.id, 'buy', 'w', p.shop.w[0]);
      else if (w.lvl < MAX_WLVL && p.coins >= upgradeCost(WMAP[w.id], w.lvl)) sim.action(p.id, 'buy', 'u', p.cur);
      else if (p.hp < p.maxHp * 0.6) sim.action(p.id, 'buy', 'i', 'heal');
      else if (p.coins > 400 && p.shop.w.length && Math.random() < 0.3) sim.action(p.id, 'buy', 'w', p.shop.w[0]);
      else if (p.coins > 300) sim.action(p.id, 'buy', 'i', ['plate', 'defib', 'gren'][(Math.random() * 3) | 0]);
    }
    if (sim.timer < 15 && !p.ready) sim.action(p.id, 'ready');
    const al = sim.altar; if (al && i === 0) { sim.setInput(p.id, al.x, al.y + 30, aim, 2, 0, 0, p.tpSeq); }
  }
}
let frames = 0;
while (sim.phase !== 'over' && sim.wave <= WAVES && frames < 60 * 60 * 60) {
  bmapT -= dt;
  if (bmapT <= 0) { bmapT = 0.3; if (bmap.sector !== sim.sector) bmap = new GameMap(sim.seed, sim.sector); const src = sim.enemies.filter((e) => !e.dead && !e.inv); bmap.computeFlow(src.length ? src : [{ x: bmap.cx, y: bmap.cy }]); }
  sim.players.forEach(bot);
  sim.step(dt); frames++;
  const ev = sim.events; sim.events = [];
  for (const e of ev) evTypes[e[0]] = (evTypes[e[0]] || 0) + 1;
  evCount += ev.length;
  if (frames % 3 === 0 || true) {
    const buf = encodeSnapshot(sim, frames % 3 === 0 ? ev : []);
    if (frames % 3 === 0) { bytes += buf.byteLength; snaps++; }
    const s = decodeSnapshot(buf);
    if (s.en.length !== sim.enemies.filter((e) => !e.dead).length) throw new Error('enemy count mismatch');
    for (const p of sim.players) if (!Number.isFinite(p.x + p.y + p.hp + p.coins)) throw new Error('NaN in player ' + JSON.stringify(p.perks));
    for (const e of sim.enemies) if (!Number.isFinite(e.x + e.y + e.hp)) throw new Error('NaN in enemy ' + e.def.id);
  }
  for (const p of sim.players) if (p.dirty) { JSON.stringify(sim.privateState(p)); p.dirty = false; }
  maxEn = Math.max(maxEn, sim.enemies.length); maxBul = Math.max(maxBul, sim.bullets.length);
  if (sim.wave !== lastWave) {
    lastWave = sim.wave;
    if (!QUIET) console.log(`wave ${sim.wave} t=${sim.time.toFixed(0)}s lvl=${sim.level} mut=${sim.mut ? sim.mut.id : '-'} sector=${sim.sector} q=${sim.queue.length} | ` +
      sim.players.map((p) => `${p.cls}:${p.weapons.map((w) => w.id + w.lvl).join('/')} hp${p.hp | 0}/${p.maxHp} $${p.coins} k${p.kills} perks${Object.keys(p.perks).length} d${p.downs}`).join(' | '));
  }
}
if (sim.phase === 'wave') console.log('left:', sim.countLeft(), 'queue', sim.queue.length, 'pending', sim.pending.length, sim.enemies.map((e) => e.def.id + ':' + (e.hp | 0) + '/' + (e.maxHp | 0) + (e.inv ? 'INV' : '') + '@' + (e.x | 0) + ',' + (e.y | 0)).slice(0, 12).join(' '));
console.log(`END phase=${sim.phase} wave=${sim.wave} time=${sim.time.toFixed(0)}s frames=${frames} real=${Date.now() - t0}ms  maxEnemies=${maxEn} maxBullets=${maxBul}`);
console.log(`net: ${(bytes / snaps).toFixed(0)} B/snapshot avg, ${(bytes / sim.time / 1024).toFixed(1)} KB/s at 20Hz; events/s=${(evCount / sim.time).toFixed(0)}`);
console.log('events:', JSON.stringify(evTypes));
console.log('summary:', JSON.stringify(sim.summary()), 'rx', sim.rxCount, 'obj', sim.objDone, 'pacts', sim.pacts, 'boss', sim.bossKills, 'combo', sim.bestCombo);
