// Постоянный прогресс игрока (хранится в localStorage этого браузера): ядра, таланты, достижения, кодекс.
import { ACHIEVEMENTS, TALENTS, CLASSES, unlockedWeapons, classUnlocked, activeSets, PMAP, TIPS } from './data.js';

const KEY = 'volnorez_save_v1';
const fresh = () => ({
  name: '', cls: 'assault', threat: 0, cores: 0, talents: {}, ach: {}, threatMax: 0, threatBest: {},
  stats: { kills: 0, bosses: 0, coreKills: 0, taken: 0, reactions: 0, bestWave: 0, bestCombo: 0, perfect: 0, revives: 0, objectives: 0, pacts: 0, thieves: 0, evos: 0, bestSets: 0, legends: 0, coopWaves: 0, runs: 0, waves: 0, time: 0 },
  classBest: {},
  codex: { en: {}, af: {}, pk: {}, wp: {}, rx: {}, mu: {} },
  tips: {}, settings: { vol: 0.6, music: 0.35, shake: 1, dmg: true },
});

export class Meta {
  constructor() {
    this.d = fresh();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const o = JSON.parse(raw), f = fresh();
        this.d = { ...f, ...o, stats: { ...f.stats, ...(o.stats || {}) }, codex: { ...f.codex, ...(o.codex || {}) }, settings: { ...f.settings, ...(o.settings || {}) } };
      }
    } catch (e) { /* повреждённое сохранение — начинаем заново */ }
    this.run = null; this.onUnlock = () => {}; this.saveT = 0;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (e) { /* ignore */ } }
  saveSoon() { if (this.saveT) return; this.saveT = setTimeout(() => { this.saveT = 0; this.save(); }, 800); }
  get s() { return this.d.stats; }
  profile() {
    const d = this.d;
    if (!classUnlocked(d.cls, d.ach)) d.cls = 'assault';
    return { name: d.name || 'Игрок', cls: d.cls, talents: d.talents, weapons: unlockedWeapons(d.ach) };
  }
  // ───── таланты ─────
  talentCost(t) { const l = this.d.talents[t.id] || 0; return l >= t.max ? null : t.cost[l]; }
  buyTalent(id) {
    const t = TALENTS.find((q) => q.id === id), c = t && this.talentCost(t);
    if (c == null || this.d.cores < c) return false;
    this.d.cores -= c; this.d.talents[id] = (this.d.talents[id] || 0) + 1; this.save();
    return true;
  }
  // ───── кодекс ─────
  seen(cat, id) {
    const c = this.d.codex[cat];
    if (c[id]) return false;
    c[id] = 1; this.saveSoon();
    return true;
  }
  tip(id) {
    if (this.d.tips[id] || !TIPS[id]) return null;
    this.d.tips[id] = 1; this.saveSoon();
    return TIPS[id];
  }
  // ───── учёт забега ─────
  beginRun(threat, coop, cls) { this.run = { threat, coop, cls, last: { kills: 0, taken: 0, perfect: 0, revives: 0, evos: 0 }, wave: 0, cores: 0, newAch: [] }; this.d.stats.runs++; this.save(); }
  // дельты личных счётчиков из сообщения хоста
  applyPrivate(m) {
    const r = this.run; if (!r || !m.run) return;
    const s = this.s, l = r.last, n = m.run;
    s.kills += Math.max(0, n.kills - l.kills); s.taken += Math.max(0, n.taken - l.taken); s.perfect += Math.max(0, n.perfect - l.perfect);
    s.revives += Math.max(0, n.revives - l.revives); s.evos += Math.max(0, n.evos - l.evos);
    r.last = { kills: n.kills, taken: n.taken, perfect: n.perfect, revives: n.revives, evos: n.evos };
    let legends = 0;
    for (const id in m.perks) { this.seen('pk', id); if (PMAP[id] && PMAP[id].r === 3) legends++; }
    if (legends > (r.legends || 0)) { s.legends += legends - (r.legends || 0); r.legends = legends; }
    s.bestSets = Math.max(s.bestSets, Object.keys(activeSets(m.perks)).length);
    for (const w of m.w) this.seen('wp', w[0]);
    this.check();
  }
  count(key, n = 1) { this.s[key] = (this.s[key] || 0) + n; this.check(); this.saveSoon(); }
  best(key, v) { if (v > (this.s[key] || 0)) { this.s[key] = v; this.check(); this.saveSoon(); } }
  waveCleared(n, boss) {
    const r = this.run; if (!r) return 0;
    const d = this.d, s = d.stats;
    r.wave = n; s.waves++;
    if (n > s.bestWave) s.bestWave = n;
    if (r.coop) s.coopWaves++;
    d.classBest[r.cls] = Math.max(d.classBest[r.cls] || 0, n);
    d.threatBest[r.threat] = Math.max(d.threatBest[r.threat] || 0, n);
    if (n >= 10 && d.threatMax < r.threat + 1 && r.threat < 5) d.threatMax = r.threat + 1;
    // ядра: за каждую волну, больше за боссов и высокую угрозу
    const mult = [1, 1.25, 1.5, 1.75, 2, 2.5][r.threat] || 1;
    const gain = Math.max(1, Math.round((boss ? 4 : n >= 10 ? 1.5 : 1) * mult + (r.acc || 0)));
    r.acc = ((boss ? 4 : n >= 10 ? 1.5 : 1) * mult + (r.acc || 0)) - gain;
    if (r.acc < 0) r.acc = 0;
    d.cores += gain; r.cores += gain;
    this.check(); this.save();
    return gain;
  }
  check() {
    const d = this.d;
    for (const a of ACHIEVEMENTS) {
      if (d.ach[a.id]) continue;
      let ok = false;
      try { ok = a.test(d.stats, d); } catch (e) { ok = false; }
      if (ok) { d.ach[a.id] = Date.now(); d.cores += a.cores; if (this.run) { this.run.newAch.push(a.id); this.run.cores += a.cores; } this.onUnlock(a); this.saveSoon(); }
    }
  }
  completion() {
    const d = this.d;
    return { ach: Object.keys(d.ach).length, achMax: ACHIEVEMENTS.length, cls: Object.keys(CLASSES).filter((c) => classUnlocked(c, d.ach)).length };
  }
  reset() { this.d = fresh(); this.save(); }
}
