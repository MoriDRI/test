// Точка входа: связывает меню, сеть, хост-симуляцию, клиентский мир, отрисовку и звук.
import { VERSION, EMAP, AFFIX, MUTATIONS, CURSES, BOONS, OBJECTIVES, PMAP, RARITY, REACTIONS } from './data.js';
import { THEMES } from './map.js';
import { World } from './client.js';
import { Host } from './host.js';
import { Meta } from './meta.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Menu } from './menu.js';
import { decodeSnapshot } from './proto.js';
import { createHostNet, createClientNet } from './net.js';
import { initAudio, sfx, setVolume, toggleMute, setIntensity } from './audio.js';
import { esc, toast } from './dom.js';

const cv = document.getElementById('game');
const meta = new Meta();
const R = new Renderer(cv);
const input = new Input(cv);

const app = {
  meta, world: null, host: null, net: null, myId: 0, lobby: null, isHost: false, online: false, paused: false, mode: 'menu',
  initAudio() { initAudio(); },
  sfx(name, v) { sfx(name, v); },
  applySettings() {
    const s = meta.d.settings;
    setVolume(s.vol, s.music);
    if (app.world) { app.world.dmgNums = s.dmg; app.world.shakeMul = s.shake; }
    meta.saveSoon();
  },
  // сообщение хосту (если хост — мы сами, то напрямую)
  send(m) {
    if (app.host) app.host.handle(app.host.slots[0], m);
    else if (app.net) app.net.send(JSON.stringify(m));
  },
  playSolo() {
    cleanup();
    app.isHost = true; app.online = false; app.myId = 0;
    app.host = new Host(meta.profile(), onServer);
    app.host.threat = Math.min(meta.d.threat || 0, meta.d.threatMax);
    app.host.start();
  },
  again() { if (app.host) { app.host.toLobby(); app.host.slots[0].prof = app.host.cleanProf(meta.profile()); app.host.start(); } },
  createRoom() {
    cleanup();
    app.isHost = true; app.online = true; app.myId = 0;
    const host = (app.host = new Host(meta.profile(), onServer));
    host.threat = Math.min(meta.d.threat || 0, meta.d.threatMax);
    menu.showBusy('Создаём комнату…');
    host.net = createHostNet({
      onOpen(code) { if (app.host !== host) return; host.code = code; menu.err = ''; host.pushLobby(); },
      onJoin(id) { host.onJoin(id); },
      onData(id, d) { host.onData(id, d); },
      onLeave(id) { host.onLeave(id); },
      onError(text, fatal) { if (app.host !== host) return; if (fatal) toMenu(text); else toast('Сеть', text); },
    });
  },
  joinRoom(code) {
    cleanup();
    app.isHost = false; app.online = true; app.joined = false;
    menu.showBusy('Подключаемся к комнате ' + code + '…');
    const net = (app.net = createClientNet(code, {
      onOpen() { app.lastRx = performance.now(); app.joined = true; if (app.net === net) net.send(JSON.stringify({ t: 'hello', ver: VERSION, prof: meta.profile() })); },
      onData(d) { if (app.net !== net) return; app.lastRx = performance.now(); onServer(typeof d === 'string' ? JSON.parse(d) : d); },
      onClose() { if (app.net === net) toMenu('Соединение с хостом потеряно.'); },
      onError(text) { if (app.net === net) toMenu(text); },
    }));
  },
  quit() { toMenu(''); },
  onModal() {
    const m = hud.modal;
    const p = !!(app.host && app.host.solo && m && m !== 'over');
    if (p !== app.paused) { app.paused = p; if (app.host) app.send({ t: 'pause', v: p }); }
  },
};
const hud = new Hud(app);
const menu = new Menu(app);
meta.onUnlock = (a) => { toast('ДОСТИЖЕНИЕ · +' + a.cores + ' ядер', a.name + (a.unlock ? ' — открыто: ' + a.unlock : '')); sfx('ach'); };

function cleanup() {
  if (app.host) { app.host.close(); app.host = null; }
  if (app.net) { const n = app.net; app.net = null; n.close(); }
  app.world = null; app.lobby = null; app.paused = false; app.mode = 'menu';
  hud.show(false); meta.run = null; meta.save();
  setIntensity(0);
}
function toMenu(err) { cleanup(); menu.showMain(err || ''); }

// ───── сообщения от хоста ─────
function onServer(m) {
  if (m instanceof ArrayBuffer) { if (app.world) app.world.applySnapshot(decodeSnapshot(m)); return; }
  if (ArrayBuffer.isView(m)) { if (app.world) app.world.applySnapshot(decodeSnapshot(m.buffer.slice(m.byteOffset, m.byteOffset + m.byteLength))); return; }
  switch (m.t) {
    case 'welcome': app.myId = m.id; break;
    case 'deny': toMenu(m.why); break;
    case 'bye': toMenu('Хост закрыл комнату.'); break;
    case 'hb': break;
    case 'lobby': {
      app.lobby = m;
      const roster = {}; for (const p of m.players) roster[p.id] = { name: p.name, cls: p.cls };
      app.roster = roster;
      if (app.world) app.world.roster = roster;
      if (!m.started) { if (app.mode === 'game') { app.world = null; app.mode = 'menu'; hud.show(false); setIntensity(0); meta.run = null; } menu.showLobby(); }
      break;
    }
    case 'start': startGame(m); break;
    case 'full': if (app.world) app.world.applyFull(m); break;
    case 'me': if (app.world) { app.world.setPrivate(m); meta.applyPrivate(m); hud.refresh(); } break;
    case 'chat': hud.feed(`<b style="color:${app.world ? app.world.col(m.id) : '#fff'}">${esc(app.world ? app.world.name(m.id) : '')}:</b> ${esc(m.s)}`); sfx('click'); break;
    case 'over': if (app.world) { meta.best('bestCombo', m.combo || 0); meta.save(); hud.showOver(m); sfx('over'); setIntensity(0); } break;
    default: break;
  }
}

function startGame(m) {
  const w = (app.world = new World(m.you, m.seed, m.sector, m.threat));
  app.myId = m.you; app.mode = 'game'; app.paused = false;
  w.roster = app.roster || { [m.you]: { name: meta.d.name || 'Игрок', cls: meta.d.cls } };
  w.send = (arr) => app.send(arr);
  w.sfx = (name, x, y, vol = 1) => {
    const d = Math.hypot(x - w.cam.x, y - w.cam.y);
    if (d < 1100) sfx(name, vol * (1 - d / 1300));
  };
  w.on = (ev, a, b, c, d) => onGame(w, ev, a, b, c, d);
  menu.hide(); hud.reset(); hud.show(true);
  app.applySettings();
  const coop = !!(app.lobby && app.lobby.players.length > 1);
  meta.beginRun(m.threat, coop, w.cls(m.you));
  hud.tip('move');
  setIntensity(0);
}

// ───── игровые события → интерфейс, подсказки, прогресс ─────
function onGame(w, ev, a, b, c, d) {
  if (w !== app.world) return;
  switch (ev) {
    case 'seen': {
      const def = EMAP[a];
      if (meta.seen('en', a)) hud.intro(def.boss ? 'БОСС' : 'НОВЫЙ ВРАГ', def.name, def.tip, def.col);
      if (b && meta.seen('af', AFFIX[b].id)) { hud.intro('ЭЛИТА', AFFIX[b].name, AFFIX[b].tip, AFFIX[b].col); hud.tip('elite'); }
      break;
    }
    case 'priv': break;
    case 'rx': {
      meta.count('reactions');
      const r = REACTIONS.find((q) => q.id === a);
      if (meta.seen('rx', a)) { hud.intro('НОВАЯ РЕАКЦИЯ', r.name, r.tip, r.col); meta.check(); }
      break;
    }
    case 'msg': hud.feed(esc(a), b); break;
    case 'down': if (a === w.myId) hud.tip('downed', () => w.me && w.me.state === 1); else { hud.feed(`<b>${esc(w.name(a))}</b> ранен!`, 2); hud.tip('revive', () => [...w.players.values()].some((p) => p.state === 1)); } break;
    case 'rev': if (b >= 0 && b !== a) hud.feed(`<b>${esc(w.name(b))}</b> поднял <b>${esc(w.name(a))}</b>`, 1); break;
    case 'dead': hud.feed(`<b>${esc(w.name(a))}</b> погиб`, 2); break;
    case 'banner': hud.banner(a, '', b, true); break;
    case 'lvl': hud.banner('УРОВЕНЬ ОТРЯДА ' + (a + 1), 'Каждый выбирает перк — нажми C', '#c06bff', true); hud.tip('perk'); if (app.host && app.host.solo) setTimeout(() => { if (app.world === w && !hud.modal) hud.open('perk'); }, 450); break;
    case 'perk': if (a !== w.myId && PMAP[b]) hud.feed(`<b>${esc(w.name(a))}</b> взял <span style="color:${RARITY[PMAP[b].r].col}">«${PMAP[b].name}»</span>`); break;
    case 'wave': {
      const mut = b >= 0 ? MUTATIONS[b] : null;
      if (mut) meta.seen('mu', mut.id);
      const sub = (mut ? `Мутация «${mut.name}»: ${mut.desc}` : '') + (d >= 0 ? (mut ? ' · ' : '') + 'Пакт: ' + CURSES[d].text : '');
      hud.banner(c ? 'БОСС' : 'ВОЛНА ' + a, sub, c ? '#ff4d6d' : '#ffffff');
      if (hud.modal === 'shop') hud.close();
      if (c) hud.tip('boss'); else if (a === 2) hud.tip('abil'); else if (a === 3) hud.tip('barrel'); else if (a === 4) hud.tip('elem'); else if (a === 5) hud.tip('combo');
      break;
    }
    case 'wend': {
      const cores = meta.waveCleared(a, !!c);
      hud.banner('ВОЛНА ' + a + ' ПРОЙДЕНА', `+${b} монет каждому · +${cores} ⬢`, '#4dff9a');
      hud.tip('shop', () => w.g.phase === 'inter');
      break;
    }
    case 'inter':
      setTimeout(() => { if (app.world === w && !hud.modal && w.priv && w.priv.offer && w.g.phase === 'inter') hud.open('perk'); }, 900);
      break;
    case 'obj': {
      const o = OBJECTIVES[a];
      if (b === 0) { hud.banner('ЗАДАЧА: ' + o.name, o.desc, '#ffd23f', true); hud.tip('objective'); }
      else if (b === 1) { hud.banner('ЗАДАЧА ВЫПОЛНЕНА', '', '#4dff9a', true); meta.count('objectives'); }
      else hud.banner('ЗАДАЧА ПРОВАЛЕНА', '', '#ff6b6b', true);
      break;
    }
    case 'pact': hud.feed(`<b>${esc(w.name(c))}</b> заключил пакт: ${CURSES[a].text} → ${BOONS[b].text}`, 3); meta.count('pacts'); break;
    case 'boss': meta.count('bosses'); if (a === 'core') meta.count('coreKills'); break;
    case 'thief': meta.count('thieves'); break;
    case 'sector': { const th = THEMES[a % 4]; hud.banner('СЕКТОР: ' + th.name.toUpperCase(), th.hazard ? 'Осторожно: светящиеся лужи опасны' : '', '#5ad1ff'); if (th.hazard) hud.tip('hazard'); break; }
    default: break;
  }
}

// ───── управление ─────
input.active = () => app.mode === 'game';
input.onKey = (code) => {
  const w = app.world;
  if (app.mode !== 'game' || !w) return false;
  initAudio();
  if (code === 'KeyM') { toast('Звук', toggleMute() ? 'выключен' : 'включён'); return true; }
  if (hud.modal) {
    if (hud.key(code)) return true;
    if (hud.modal === 'pause' || hud.modal === 'over' || hud.modal === 'shop') return true;
  }
  switch (code) {
    case 'Escape': hud.open('pause'); return true;
    case 'Tab': hud.toggle('build'); return true;
    case 'KeyC': hud.toggle('perk'); return true;
    case 'KeyB': hud.toggle('shop'); return true;
    case 'Enter': case 'NumpadEnter': if (app.online) hud.chat(true); return true;
    case 'Space': w.tryDash(input.mvx(), input.mvy()); return true;
    case 'KeyR': w.act('reload'); return true;
    case 'KeyQ': w.act('abil'); return true;
    case 'KeyG': w.act('gren'); return true;
    case 'KeyF': w.act('ready'); return true;
    case 'KeyV': ping(); return true;
    case 'Digit1': w.act('swap', 0); return true;
    case 'Digit2': w.act('swap', 1); return true;
    default: return false;
  }
};
function ping() { const w = app.world; if (!w) return; const [x, y] = R.toWorld(w.cam, input.mx, input.my); w.act('ping', Math.round(x), Math.round(y)); }
input.onMouse = (btn) => {
  const w = app.world; if (app.mode !== 'game' || !w || hud.modal) return;
  initAudio();
  if (btn === 2) w.tryDash(input.mvx(), input.mvy());
  else if (btn === 1) ping();
};
let wheelT = 0;
input.onWheel = () => { const w = app.world, now = performance.now(); if (w && !hud.modal && now - wheelT > 200) { wheelT = now; w.act('swap'); } };
window.addEventListener('resize', () => R.resize());
window.addEventListener('beforeunload', () => meta.save());
// При закрытии вкладки вежливо прощаемся, чтобы остальные не ждали
window.addEventListener('pagehide', () => { meta.save(); if (app.host) app.host.close(); if (app.net) app.net.close(); });
// Сторож связи: если от хоста давно ничего нет — он пропал
setInterval(() => { if (app.net && app.joined && performance.now() - app.lastRx > 8000) toMenu('Соединение с хостом потеряно.'); }, 1000);

// ───── такты ─────
// Симуляция хоста идёт от таймера в воркере: он не замирает, когда вкладка в фоне, и друзья не зависают.
function hostTick() { if (app.host) app.host.tick(performance.now()); }
try {
  const wk = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},1000/60)'], { type: 'text/javascript' })));
  wk.onmessage = hostTick;
} catch (e) { setInterval(hostTick, 1000 / 60); }

let last = performance.now();
const inp = { wx: 0, wy: 0, mvx: 0, mvy: 0, fire: false, use: false, block: false };
const view = { hint: null, minimap: true, cursor: true, mx: 0, my: 0 };
let altarTip = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const w = app.world;
  if (!w || app.mode !== 'game') { cv.style.cursor = 'default'; return; }
  const block = !!hud.modal || hud.chatting;
  const [wx, wy] = R.toWorld(w.cam, input.mx, input.my);
  inp.wx = wx; inp.wy = wy; inp.block = block;
  inp.mvx = block ? 0 : input.mvx(); inp.mvy = block ? 0 : input.mvy();
  inp.fire = !block && input.fire; inp.use = !block && input.down('KeyE');
  if (!app.paused) w.update(dt, inp);
  view.hint = block ? null : w.interactHint(); view.cursor = !block; view.mx = input.mx; view.my = input.my;
  cv.style.cursor = block ? 'default' : 'none';
  R.draw(w, view);
  hud.update(w, dt);
  // подсказки по ситуации
  const me = w.me;
  if (me) {
    if (me.reload >= 0) hud.tip('reload', () => w.g.phase === 'wave');
    if ((altarTip += dt) > 1) { altarTip = 0; for (const pr of w.props.values()) if (pr.kind === 6) { hud.tip('altar'); break; } }
  }
  setIntensity(w.g.phase !== 'wave' ? 0 : w.boss ? 2 : 1);
}
requestAnimationFrame(frame);

app.applySettings();
menu.showMain();
window.addEventListener('pointerdown', () => initAudio(), { once: true });
// для отладки и автотестов
window.__app = app; window.__hud = hud; window.__input = input; window.__R = R;
