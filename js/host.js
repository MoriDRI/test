// Хост: лобби, запуск симуляции, рассылка снапшотов. Локальный игрок хоста — такой же клиент, только без сети.
import { Sim } from './sim.js';
import { encodeSnapshot } from './proto.js';
import { CLASSES, THREATS, VERSION } from './data.js';

const STEP = 1 / 60, MAX_PLAYERS = 4;

export class Host {
  constructor(profile, deliverLocal) {
    this.local = deliverLocal;
    this.net = null; this.code = null;
    this.slots = [{ id: 0, conn: 0, prof: this.cleanProf(profile), ready: true, evq: [] }];
    this.byConn = new Map(); // connId -> slot
    this.threat = 0; this.sim = null; this.paused = false;
    this.acc = 0; this.last = 0; this.n = 0; this.overSent = false; this.hbT = 0;
  }
  cleanProf(p) {
    p = p || {};
    return {
      name: String(p.name || 'Игрок').slice(0, 16), cls: CLASSES[p.cls] ? p.cls : 'assault',
      talents: p.talents && typeof p.talents === 'object' ? p.talents : {}, weapons: Array.isArray(p.weapons) ? p.weapons.slice(0, 40) : undefined,
    };
  }
  get solo() { return this.slots.length === 1; }
  lobbyMsg() {
    return { t: 'lobby', code: this.code, threat: this.threat, started: !!this.sim, players: this.slots.map((s) => ({ id: s.id, name: s.prof.name, cls: s.prof.cls, ready: s.ready })) };
  }
  sendTo(s, data) {
    if (s.conn === 0) { this.local(data); return; }
    if (!this.net) return;
    this.net.send(s.conn, data instanceof ArrayBuffer || typeof data === 'string' ? data : JSON.stringify(data));
  }
  broadcast(obj) {
    const str = JSON.stringify(obj);
    for (const s of this.slots) { if (s.conn === 0) this.local(obj); else if (this.net) this.net.send(s.conn, str); }
  }
  pushLobby() { this.broadcast(this.lobbyMsg()); }

  // ───── сеть ─────
  onJoin(conn) { /* ждём hello */ void conn; }
  onLeave(conn) {
    const s = this.byConn.get(conn); if (!s) return;
    this.byConn.delete(conn);
    this.slots = this.slots.filter((q) => q !== s);
    if (this.sim) { this.sim.removePlayer(s.id); this.sim.msg(s.prof.name + ' отключился', 2); }
    this.pushLobby();
  }
  onData(conn, data) {
    let m;
    try { m = typeof data === 'string' ? JSON.parse(data) : null; } catch (e) { return; }
    if (!m) return;
    let s = this.byConn.get(conn);
    if (!s) {
      if (m.t !== 'hello') return;
      if (m.ver !== VERSION) { this.net.send(conn, JSON.stringify({ t: 'deny', why: 'У хоста другая версия игры. Обновите страницу.' })); return; }
      if (this.slots.length >= MAX_PLAYERS) { this.net.send(conn, JSON.stringify({ t: 'deny', why: 'Комната заполнена (максимум 4 игрока).' })); return; }
      let id = 1; while (this.slots.some((q) => q.id === id)) id++;
      s = { id, conn, prof: this.cleanProf(m.prof), ready: false, evq: [] };
      this.slots.push(s); this.slots.sort((a, b) => a.id - b.id);
      this.byConn.set(conn, s);
      this.sendTo(s, { t: 'welcome', id });
      this.pushLobby();
      if (this.sim) this.joinRunning(s);
      return;
    }
    this.handle(s, m);
  }
  // ───── сообщения от игроков ─────
  handle(s, m) {
    const sim = this.sim;
    if (Array.isArray(m)) {
      if (!sim) return;
      if (m[0] === 'i') sim.setInput(s.id, +m[1], +m[2], +m[3], m[4] | 0, +m[5], +m[6], m[7] | 0);
      else if (m[0] === 'a' && typeof m[1] === 'string') sim.action(s.id, m[1], m[2], m[3]);
      return;
    }
    switch (m.t) {
      case 'prof':
        if (!sim) { s.prof = this.cleanProf(m.prof); this.pushLobby(); }
        break;
      case 'ready': if (!sim) { s.ready = !s.ready; this.pushLobby(); } break;
      case 'chat': if (typeof m.s === 'string' && m.s.trim()) this.broadcast({ t: 'chat', id: s.id, s: m.s.slice(0, 140) }); break;
      case 'threat': if (s.id === 0 && !sim) { this.threat = Math.max(0, Math.min(THREATS.length - 1, m.v | 0)); this.pushLobby(); } break;
      case 'start': if (s.id === 0 && !sim) this.start(); break;
      case 'lobby': if (s.id === 0 && sim) this.toLobby(); break;
      case 'pause': if (s.id === 0 && this.solo) this.paused = !!m.v; break;
      default: break;
    }
  }
  start() {
    const seed = (Math.random() * 0x7fffffff) | 0;
    this.sim = new Sim(seed, this.threat);
    this.overSent = false; this.paused = false; this.acc = 0; this.last = 0;
    for (const s of this.slots) { this.sim.addPlayer(s.id, s.prof); s.evq = []; }
    this.sim.start();
    for (const s of this.slots) this.sendTo(s, { t: 'start', you: s.id, seed, sector: 0, threat: this.threat });
    this.pushLobby();
  }
  joinRunning(s) {
    const sim = this.sim;
    sim.addPlayer(s.id, s.prof);
    s.evq = [];
    this.sendTo(s, { t: 'start', you: s.id, seed: sim.seed, sector: sim.sector, threat: sim.threat });
    this.sendTo(s, sim.fullState());
    sim.msg(s.prof.name + ' присоединился', 1);
  }
  toLobby() {
    this.sim = null;
    for (const s of this.slots) s.ready = s.id === 0;
    this.pushLobby();
  }
  // ───── такт ─────
  tick(now) {
    const sim = this.sim;
    if (!sim) {
      this.last = now;
      // в лобби шлём «пульс», чтобы гости заметили, если хост пропал
      if (this.net && now - this.hbT > 1000) { this.hbT = now; for (const s of this.slots) if (s.conn !== 0) this.net.send(s.conn, '{"t":"hb"}'); }
      return;
    }
    if (!this.last) this.last = now;
    this.acc += Math.min(0.25, (now - this.last) / 1000); this.last = now;
    let steps = 0;
    while (this.acc >= STEP && steps < 6) { if (!this.paused) sim.step(STEP); this.acc -= STEP; steps++; }
    if (this.acc > STEP * 6) this.acc = 0;
    if (!steps) return;
    const evs = sim.events; sim.events = [];
    this.n++;
    for (const s of this.slots) {
      if (evs.length) for (const e of evs) s.evq.push(e);
      const remote = s.conn !== 0;
      if (remote && this.n % 3 !== 0) continue;
      if (remote && this.net && this.net.buffered(s.conn) > 400000) {
        if (s.evq.length > 20000) this.net.kick(s.conn); // безнадёжно отстал
        continue;
      }
      const buf = encodeSnapshot(sim, s.evq);
      s.evq = [];
      this.sendTo(s, buf);
    }
    for (const p of sim.players) {
      if (!p.dirty) continue;
      p.dirty = false;
      const s = this.slots.find((q) => q.id === p.id);
      if (s) this.sendTo(s, sim.privateState(p));
    }
    if (sim.phase === 'over' && !this.overSent) {
      this.overSent = true;
      this.broadcast({ t: 'over', wave: sim.wave, time: Math.round(sim.time), bosses: sim.bossKills, threat: sim.threat, coop: this.slots.length > 1, players: sim.summary(), combo: sim.bestCombo });
    }
  }
  close() {
    if (this.net) { for (const s of this.slots) if (s.conn !== 0) this.net.send(s.conn, '{"t":"bye"}'); this.net.close(); }
    this.sim = null;
  }
}
