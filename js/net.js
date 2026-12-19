// Сеть: P2P через WebRTC (PeerJS). Хост — один из игроков, остальные подключаются к нему напрямую по коду комнаты.
// Для проверки без интернета есть локальный режим (?local=1) — вкладки одного браузера общаются через BroadcastChannel.
const PREFIX = 'volnorez-v1-';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function makeCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += ALPHABET[(Math.random() * ALPHABET.length) | 0];
  return s;
}
export const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
const params = () => new URLSearchParams(location.search);
export const isLocalMode = () => params().has('local');

function peerOptions() {
  const o = {
    debug: 1,
    config: {
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'stun:stun.sipnet.ru:3478' },
        { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
      ],
    },
  };
  // ?peer=host[:port][/path] — свой сигнальный сервер PeerJS (npx peerjs --port 9000)
  const ps = params().get('peer');
  if (ps) {
    const m = /^(wss?:\/\/|https?:\/\/)?([^:/]+)(?::(\d+))?(\/.*)?$/.exec(ps);
    if (m) {
      const insecure = m[1] === 'ws://' || m[1] === 'http://' || (!m[1] && location.protocol === 'http:');
      o.host = m[2]; o.secure = !insecure; o.port = m[3] ? +m[3] : insecure ? 80 : 443; o.path = m[4] || '/';
      if (params().has('lan')) o.config = { iceServers: [] };
    }
  }
  return o;
}
const ERR = {
  'peer-unavailable': 'Комната не найдена. Проверь код.',
  network: 'Нет связи с сервером знакомств. Проверь интернет.',
  'server-error': 'Сервер знакомств недоступен. Попробуй позже.',
  'socket-error': 'Сервер знакомств недоступен. Попробуй позже.',
  'socket-closed': 'Соединение с сервером знакомств закрыто.',
  'browser-incompatible': 'Этот браузер не поддерживает WebRTC.',
  webrtc: 'Не удалось установить прямое соединение (мешает сеть или файрвол).',
};
const errText = (e) => ERR[e && e.type] || 'Ошибка сети: ' + ((e && (e.type || e.message)) || 'неизвестно');

// ───────── PeerJS ─────────
// Следит за состоянием прямого соединения: если оно оборвалось и не восстановилось — считаем, что собеседник ушёл.
function watchIce(c, bye) {
  const pc = c.peerConnection; if (!pc) return;
  let timer = 0;
  pc.addEventListener('iceconnectionstatechange', () => {
    const s = pc.iceConnectionState;
    clearTimeout(timer);
    if (s === 'failed' || s === 'closed') bye();
    else if (s === 'disconnected') timer = setTimeout(() => { if (pc.iceConnectionState !== 'connected' && pc.iceConnectionState !== 'completed') bye(); }, 8000);
  });
}
class PeerHost {
  constructor(h) {
    this.h = h; this.conns = new Map(); this.nextId = 1; this.closed = false; this.tries = 0;
    this.open(makeCode());
  }
  open(code) {
    this.code = code;
    const peer = (this.peer = new window.Peer(PREFIX + code, peerOptions()));
    peer.on('open', () => this.h.onOpen(code));
    peer.on('connection', (c) => {
      const id = this.nextId++;
      c.on('open', () => { this.conns.set(id, c); this.h.onJoin(id); });
      c.on('data', (d) => this.h.onData(id, d));
      const bye = () => { if (this.conns.delete(id)) this.h.onLeave(id); };
      c.on('close', bye); c.on('error', bye);
      watchIce(c, bye);
    });
    peer.on('disconnected', () => { if (!this.closed && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 1500); });
    peer.on('error', (e) => {
      if (e.type === 'unavailable-id' && this.tries++ < 5) { try { peer.destroy(); } catch (x) { /* ignore */ } this.open(makeCode()); return; }
      if (e.type === 'peer-unavailable') return;
      this.h.onError(errText(e), !peer.open);
    });
  }
  send(id, data) {
    const c = this.conns.get(id);
    if (!c || !c.open) return false;
    try { c.send(data); return true; } catch (e) { return false; }
  }
  buffered(id) { const c = this.conns.get(id); return c && c.dataChannel ? c.dataChannel.bufferedAmount : 0; }
  kick(id) { const c = this.conns.get(id); if (c) { try { c.close(); } catch (e) { /* ignore */ } } }
  close() { this.closed = true; try { this.peer.destroy(); } catch (e) { /* ignore */ } }
}
class PeerClient {
  constructor(code, h) {
    this.h = h; this.closed = false; this.opened = false;
    const peer = (this.peer = new window.Peer(peerOptions()));
    this.timer = setTimeout(() => { if (!this.opened && !this.closed) { h.onError('Не получилось подключиться за 20 секунд. Возможно, прямому соединению мешает сеть.'); this.close(); } }, 20000);
    peer.on('open', () => {
      const c = (this.conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' }));
      c.on('open', () => { this.opened = true; clearTimeout(this.timer); h.onOpen(); });
      c.on('data', (d) => h.onData(d));
      const bye = () => { if (!this.closed) { this.closed = true; h.onClose(); } };
      c.on('close', bye); c.on('error', bye);
      watchIce(c, bye);
    });
    peer.on('error', (e) => { if (!this.opened && !this.closed) { clearTimeout(this.timer); h.onError(errText(e)); this.close(); } });
  }
  send(data) { if (this.conn && this.conn.open) { try { this.conn.send(data); } catch (e) { /* ignore */ } } }
  close() { this.closed = true; clearTimeout(this.timer); try { this.peer.destroy(); } catch (e) { /* ignore */ } }
}

// ───────── Локальный режим (BroadcastChannel) ─────────
class LocalHost {
  constructor(h) {
    this.h = h; this.code = makeCode(); this.ids = new Map(); this.nextId = 1;
    this.ch = new BroadcastChannel(PREFIX + this.code);
    this.ch.onmessage = (ev) => {
      const m = ev.data;
      if (m.to !== 'host') return;
      if (m.k === 'hi') { const id = this.nextId++; this.ids.set(m.from, id); this.ch.postMessage({ to: m.from, k: 'ok' }); h.onJoin(id); }
      else if (m.k === 'bye') { const id = this.ids.get(m.from); if (id) { this.ids.delete(m.from); h.onLeave(id); } }
      else { const id = this.ids.get(m.from); if (id) h.onData(id, m.d); }
    };
    setTimeout(() => h.onOpen(this.code), 0);
  }
  addr(id) { for (const [k, v] of this.ids) if (v === id) return k; return null; }
  send(id, data) { const a = this.addr(id); if (!a) return false; this.ch.postMessage({ to: a, d: data }); return true; }
  buffered() { return 0; }
  kick(id) { const a = this.addr(id); if (a) { this.ch.postMessage({ to: a, k: 'bye' }); this.ids.delete(a); this.h.onLeave(id); } }
  close() { for (const a of this.ids.keys()) this.ch.postMessage({ to: a, k: 'bye' }); this.ch.close(); }
}
class LocalClient {
  constructor(code, h) {
    this.h = h; this.me = 'c' + Math.random().toString(36).slice(2); this.opened = false;
    this.ch = new BroadcastChannel(PREFIX + code);
    this.ch.onmessage = (ev) => {
      const m = ev.data;
      if (m.to !== this.me) return;
      if (m.k === 'ok') { this.opened = true; h.onOpen(); } else if (m.k === 'bye') h.onClose(); else h.onData(m.d);
    };
    this.ch.postMessage({ to: 'host', from: this.me, k: 'hi' });
    setTimeout(() => { if (!this.opened) h.onError('Комната не найдена. Проверь код.'); }, 1500);
    this.unload = () => this.close();
    window.addEventListener('pagehide', this.unload);
  }
  send(data) { this.ch.postMessage({ to: 'host', from: this.me, d: data }); }
  close() { try { this.ch.postMessage({ to: 'host', from: this.me, k: 'bye' }); this.ch.close(); } catch (e) { /* ignore */ } window.removeEventListener('pagehide', this.unload); }
}

export function createHostNet(handlers) {
  if (isLocalMode()) return new LocalHost(handlers);
  if (!window.Peer) { setTimeout(() => handlers.onError('Библиотека PeerJS не загрузилась.', true), 0); return null; }
  return new PeerHost(handlers);
}
export function createClientNet(code, handlers) {
  if (isLocalMode()) return new LocalClient(code, handlers);
  if (!window.Peer) { setTimeout(() => handlers.onError('Библиотека PeerJS не загрузилась.'), 0); return null; }
  return new PeerClient(code, handlers);
}
