// Главное меню, лобби и энциклопедия.
import { CLASSES, CLASS_IDS, WEAPONS, ENEMIES, AFFIX, REACTIONS, MUTATIONS, PERKS, TAGS, RARITY, TALENTS, THREATS, ACHIEVEMENTS, classUnlocked, weaponStats } from './data.js';
import { $, esc, keysHtml } from './dom.js';
import { wepLine } from './hud.js';
import { normCode, isLocalMode } from './net.js';

const achOf = (id) => ACHIEVEMENTS.find((a) => a.id === id);

export class Menu {
  constructor(app) {
    this.app = app; this.el = $('#screen'); this.tab = 'class'; this.cx = 'en'; this.err = ''; this.mode = null; this.busy = '';
    this.joinCode = normCode(new URLSearchParams(location.search).get('join'));
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('input', (e) => this.input(e));
    this.el.addEventListener('keydown', (e) => { if (e.code === 'Enter' && e.target.id === 'm-code') this.join(); });
  }
  hide() { this.mode = null; this.el.innerHTML = ''; }
  // ───── главное меню ─────
  showMain(err) {
    if (err !== undefined) this.err = err;
    this.mode = 'main'; this.busy = '';
    const m = this.app.meta, d = m.d, c = m.completion();
    const nav = [['class', 'Боец и угроза', CLASSES[d.cls].icon + ' ' + CLASSES[d.cls].name], ['talents', 'Таланты', '⬢ ' + d.cores], ['ach', 'Достижения', c.ach + ' / ' + c.achMax], ['codex', 'Энциклопедия', this.codexPct() + '%'], ['keys', 'Управление', ''], ['settings', 'Настройки', '']];
    this.el.innerHTML = `<div class="wrap"><div class="col left">
      <div class="logo">ВОЛНОРЕЗ</div><div class="tag">Кооперативный шутер · бесконечные волны · до 4 игроков</div>
      <input type="text" id="m-name" maxlength="16" placeholder="Твоё имя" value="${esc(d.name)}">
      <button class="primary" data-act="solo">Играть одному</button>
      <button data-act="host">Создать комнату для друзей</button>
      <div class="row"><input type="text" id="m-code" maxlength="5" placeholder="Код комнаты" value="${esc(this.joinCode)}" style="text-transform:uppercase;letter-spacing:3px;min-width:0"><button class="fix" data-act="join">Войти</button></div>
      <div class="err" id="m-err">${esc(this.err)}</div><div class="sep"></div>
      ${nav.map(([id, name, badge]) => `<button class="menu-btn${this.tab === id ? ' primary' : ''}" data-tab="${id}"><span>${name}</span><span class="badge">${badge}</span></button>`).join('')}
      <div class="dim" style="margin-top:auto;font-size:12px">Прогресс хранится в этом браузере. Игра идёт напрямую между игроками — сервера нет.</div>
      </div><div class="col right" id="m-panel">${this.panel()}</div></div>`;
  }
  codexPct() {
    const cx = this.app.meta.d.codex;
    const have = Object.keys(cx.en).length + Object.keys(cx.af).length + Object.keys(cx.rx).length + Object.keys(cx.mu).length + Object.keys(cx.pk).length + Object.keys(cx.wp).length;
    const all = ENEMIES.length + (AFFIX.length - 1) + REACTIONS.length + MUTATIONS.length + PERKS.length + WEAPONS.length;
    return Math.floor((have / all) * 100);
  }
  panel() {
    const t = this.tab;
    return t === 'class' ? this.classHtml(true) : t === 'talents' ? this.talentsHtml() : t === 'ach' ? this.achHtml() : t === 'codex' ? this.codexHtml() : t === 'keys' ? this.keysPanel() : this.settingsHtml();
  }
  classHtml(withThreat) {
    const d = this.app.meta.d;
    const cards = CLASS_IDS.map((id) => {
      const c = CLASSES[id], ok = classUnlocked(id, d.ach), a = c.unlock && achOf(c.unlock);
      return `<div class="card ${ok ? 'clickable' : 'locked'}${d.cls === id ? ' sel' : ''}" ${ok ? `data-cls="${id}"` : ''}>
        <div class="row"><div class="cls-ic fix" style="color:${c.col}">${ok ? c.icon : '🔒'}</div><div><h4 style="color:${c.col}">${c.name}</h4><p>${c.role}</p></div></div>
        ${ok ? `<p style="margin-top:8px"><b style="color:#dfe6ff">Q · ${c.abil.name}.</b> ${c.abil.desc}</p><p style="margin-top:4px">${c.passive}</p><p style="margin-top:4px">Здоровье ${c.hp}${d.classBest[id] ? ` · рекорд: волна ${d.classBest[id]}` : ''}</p>`
    : `<p style="margin-top:8px" class="gold">Откроется за достижение «${a.name}»: ${a.desc.toLowerCase()}</p>`}</div>`;
    }).join('');
    let h = `<div class="panel-title">БОЕЦ</div><div class="panel-sub">У каждого класса своё умение и особенность. Оружие и перки подбираются уже в бою.</div><div class="grid g2">${cards}</div>`;
    if (withThreat) h += `<div class="panel-title" style="margin-top:18px">УРОВЕНЬ УГРОЗЫ</div><div class="panel-sub">Пройди 10 волн, чтобы открыть следующий. Чем выше угроза — тем больше ядер.</div>${this.threatHtml(d.threat || 0, true)}`;
    return h;
  }
  threatHtml(cur, can) {
    const d = this.app.meta.d;
    return `<div class="grid g3">${THREATS.map((t, i) => {
      const ok = i <= d.threatMax;
      return `<div class="card ${ok && can ? 'clickable' : ''}${ok ? '' : ' locked'}${cur === i ? ' sel' : ''}" ${ok && can ? `data-threat="${i}"` : ''}><h4>${ok ? '' : '🔒 '}${i}. ${t.name}</h4><p>${t.desc}${d.threatBest[i] ? ` · рекорд: волна ${d.threatBest[i]}` : ''}</p></div>`;
    }).join('')}</div>`;
  }
  talentsHtml() {
    const m = this.app.meta, d = m.d;
    return `<div class="panel-title">ТАЛАНТЫ <span class="purple" style="float:right">⬢ ${d.cores} ядер</span></div><div class="panel-sub">Постоянные улучшения. Ядра дают за пройденные волны, боссов и достижения.</div>
      <div class="grid g3">${TALENTS.map((t) => {
      const l = d.talents[t.id] || 0, c = m.talentCost(t);
      return `<div class="card"><h4>${t.name}</h4><p>${t.desc}</p><div class="pips">${Array.from({ length: t.max }, (_, i) => `<div class="pip${i < l ? ' on' : ''}"></div>`).join('')}</div>
          ${c == null ? '<button class="small" disabled>Максимум</button>' : `<button class="small" data-talent="${t.id}" ${d.cores < c ? 'disabled' : ''}>Улучшить — <span class="purple">⬢ ${c}</span></button>`}</div>`;
    }).join('')}</div>`;
  }
  achHtml() {
    const d = this.app.meta.d, s = d.stats;
    return `<div class="panel-title">ДОСТИЖЕНИЯ</div><div class="panel-sub">Убито врагов: ${s.kills} · лучшая волна: ${s.bestWave} · боссов: ${s.bosses} · реакций: ${s.reactions} · забегов: ${s.runs}</div>
      <div class="grid g2">${ACHIEVEMENTS.map((a) => `<div class="card${d.ach[a.id] ? ' sel' : ''}"><h4>${d.ach[a.id] ? '🏆' : '▫'} ${a.name} <span class="purple" style="float:right">⬢ ${a.cores}</span></h4><p>${a.desc}${a.unlock ? `<br><span class="gold">Открывает: ${a.unlock}</span>` : ''}</p></div>`).join('')}</div>`;
  }
  codexHtml() {
    const d = this.app.meta.d, cx = d.codex, k = this.cx;
    const tabs = [['en', 'Враги', ENEMIES.length], ['af', 'Элита', AFFIX.length - 1], ['rx', 'Реакции', REACTIONS.length], ['mu', 'Мутации', MUTATIONS.length], ['pk', 'Перки', PERKS.length], ['wp', 'Оружие', WEAPONS.length], ['set', 'Наборы', 0]];
    const item = (known, col, name, text) => `<div class="codex-item${known ? '' : ' unk'}"><div class="dot" style="background:${known ? col : '#333'}"></div><div><b>${known ? name : '???'}</b>${known ? text : 'Ещё не встречалось'}</div></div>`;
    let body = '';
    if (k === 'en') body = ENEMIES.map((e) => item(cx.en[e.id], e.col, e.name + (e.boss ? ' <span class="red">· БОСС</span>' : ''), e.tip)).join('');
    else if (k === 'af') body = AFFIX.slice(1).map((a) => item(cx.af[a.id], a.col, a.name, a.tip)).join('');
    else if (k === 'rx') body = REACTIONS.map((r) => item(cx.rx[r.id], r.col, r.name, r.tip)).join('');
    else if (k === 'mu') body = MUTATIONS.map((m) => item(cx.mu[m.id], '#c06bff', m.name, m.desc)).join('');
    else if (k === 'pk') body = PERKS.map((p) => item(cx.pk[p.id], RARITY[p.r].col, `${p.name} <span style="color:${RARITY[p.r].col};font-weight:400">· ${RARITY[p.r].name}</span>`, p.desc + '<br>' + p.tags.map((t) => `<span style="color:${TAGS[t].col}">${TAGS[t].name}</span>`).join(' · '))).join('');
    else if (k === 'wp') body = WEAPONS.map((w) => {
      const locked = w.unlock && !d.ach[w.unlock];
      if (locked) { const a = achOf(w.unlock); return `<div class="codex-item unk"><div class="dot" style="background:#333"></div><div><b>🔒 ${w.name}</b><span class="gold">За достижение «${a.name}»: ${a.desc.toLowerCase()}</span></div></div>`; }
      return item(true, w.col, w.name, `${w.desc}<br>${wepLine(weaponStats(w, 1))}<br>` + (cx.wp[w.id] ? `Эволюция «${w.evo.name}»: ${w.evo.desc}` : '<span class="dim">Возьми в бою, чтобы узнать эволюцию</span>'));
    }).join('');
    else body = Object.values(TAGS).map((T) => item(true, T.col, `${T.name} <span style="font-weight:400">· нужно перков: ${T.need}</span>`, T.bonus)).join('');
    return `<div class="panel-title">ЭНЦИКЛОПЕДИЯ</div><div class="panel-sub">Заполняется сама, когда ты встречаешь что-то новое в бою.</div>
      <div class="tabs">${tabs.map(([id, name, n]) => `<button class="small${k === id ? ' on' : ''}" data-cx="${id}">${name}${n ? ` ${Object.keys(cx[id]).length}/${n}` : ''}</button>`).join('')}</div><div class="grid g2">${body}</div>`;
  }
  keysPanel() {
    return `<div class="panel-title">УПРАВЛЕНИЕ</div><div class="panel-sub">Клавиатура и мышь. Раскладка не важна.</div>${keysHtml()}
      <div class="panel-title" style="margin-top:18px">КАК ИГРАТЬ</div>
      <div class="card"><p>Отбивайся от волн. Каждая пятая — босс, после него отряд переходит в новый сектор со своими опасностями.<br><br>
      Опыт общий: когда отряд получает уровень, каждый выбирает перк. Перки с одинаковыми метками складываются в наборы.<br><br>
      Между волнами работает магазин: два слота оружия, каждое можно улучшить до эволюции.<br><br>
      Стихии — огонь, лёд, ток, яд — сочетаются в реакции. Экспериментируй: всё, что откроешь, попадёт в энциклопедию.</p></div>`;
  }
  settingsHtml() {
    const s = this.app.meta.d.settings;
    return `<div class="panel-title">НАСТРОЙКИ</div><div class="panel-sub">Сохраняются автоматически.</div>
      <div class="keys"><div>Звуки</div><div><input type="range" min="0" max="1" step="0.05" value="${s.vol}" data-set="vol"></div>
      <div>Музыка</div><div><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-set="music"></div>
      <div>Тряска экрана</div><div><input type="range" min="0" max="1.5" step="0.1" value="${s.shake}" data-set="shake"></div>
      <div>Числа урона</div><div><input type="checkbox" ${s.dmg ? 'checked' : ''} data-set="dmg"></div></div>
      <div class="sep" style="margin:18px 0"></div><button class="danger" data-act="reset">Стереть весь прогресс</button>`;
  }
  // ───── лобби ─────
  showBusy(text) { this.mode = 'busy'; this.busy = text; this.el.innerHTML = `<div class="col" style="text-align:center;min-width:360px"><div class="panel-title">${esc(text)}</div><div class="panel-sub">Обычно это занимает пару секунд</div><button data-act="leave">Отмена</button></div>`; }
  showLobby() {
    const app = this.app, L = app.lobby; if (!L) return;
    this.mode = 'lobby';
    const me = L.players.find((p) => p.id === app.myId);
    const slots = [0, 1, 2, 3].map((i) => {
      const p = L.players[i];
      if (!p) return '<div class="slot empty">Свободное место</div>';
      const c = CLASSES[p.cls] || CLASSES.assault;
      return `<div class="slot"><div class="cls-ic" style="color:${c.col};width:34px;height:34px;font-size:18px">${c.icon}</div><div><div class="nm">${esc(p.name)}${p.id === app.myId ? ' <span class="dim">(ты)</span>' : ''}</div><div class="dim" style="font-size:12px">${c.name}</div></div>
        <div class="st ${p.id === 0 ? 'gold' : p.ready ? 'green' : 'dim'}">${p.id === 0 ? '★ хост' : p.ready ? '✓ готов' : 'не готов'}</div></div>`;
    }).join('');
    const allReady = L.players.every((p) => p.id === 0 || p.ready);
    this.el.innerHTML = `<div class="wrap"><div class="col left">
      <div class="panel-title">КОМНАТА</div><div class="code">${esc(L.code || '·····')}</div>
      <button class="small" data-act="copy">Скопировать ссылку-приглашение</button>
      <div class="dim" style="font-size:12px">${isLocalMode() ? 'Локальный режим: открой игру в соседней вкладке этого браузера.' : 'Друзья вводят этот код в главном меню или открывают ссылку.'}</div>
      <div class="sep"></div>${slots}<div class="sep"></div>
      ${app.isHost ? `<button class="primary" data-act="start">${allReady ? 'Начать бой' : 'Начать бой (не все готовы)'}</button>` : `<button class="primary" data-act="ready">${me && me.ready ? 'Не готов' : 'Готов!'}</button>`}
      <button data-act="leave">Выйти</button><div class="err">${esc(this.err)}</div>
      </div><div class="col right">${this.classHtml(false)}
      <div class="panel-title" style="margin-top:18px">УРОВЕНЬ УГРОЗЫ</div><div class="panel-sub">${app.isHost ? 'Выбирает хост.' : 'Выбирает хост: ' + THREATS[L.threat].name + '.'}</div>${app.isHost ? this.threatHtml(L.threat, true) : `<div class="card sel"><h4>${L.threat}. ${THREATS[L.threat].name}</h4><p>${THREATS[L.threat].desc}</p></div>`}</div></div>`;
  }
  refresh() { if (this.mode === 'main') { const n = $('#m-name'); const foc = document.activeElement === n; this.showMain(); if (foc) { const x = $('#m-name'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); } } else if (this.mode === 'lobby') this.showLobby(); }
  // ───── события ─────
  input(e) {
    const t = e.target, m = this.app.meta;
    if (t.id === 'm-name') { m.d.name = t.value.slice(0, 16); m.saveSoon(); }
    else if (t.id === 'm-code') { this.joinCode = normCode(t.value); }
    else if (t.dataset.set) { m.d.settings[t.dataset.set] = t.type === 'checkbox' ? t.checked : +t.value; this.app.applySettings(); }
  }
  join() {
    const code = normCode(this.joinCode);
    if (code.length < 5) { this.err = 'Код комнаты — 5 символов.'; this.showMain(); return; }
    this.app.joinRoom(code);
  }
  click(e) {
    const app = this.app, m = app.meta, t = e.target.closest('button,[data-cls],[data-threat]');
    if (!t || t.disabled) return;
    app.initAudio(); app.sfx('click');
    const ds = t.dataset;
    if (ds.tab) { this.tab = ds.tab; this.showMain(); }
    else if (ds.cx) { this.cx = ds.cx; this.showMain(); }
    else if (ds.cls) { m.d.cls = ds.cls; m.save(); if (this.mode === 'lobby') app.send({ t: 'prof', prof: m.profile() }); this.refresh(); }
    else if (ds.threat) { const v = +ds.threat; m.d.threat = v; m.save(); if (this.mode === 'lobby') app.send({ t: 'threat', v }); this.refresh(); }
    else if (ds.talent) { if (m.buyTalent(ds.talent)) app.sfx('buy'); this.showMain(); }
    else if (ds.act === 'solo') app.playSolo();
    else if (ds.act === 'host') app.createRoom();
    else if (ds.act === 'join') this.join();
    else if (ds.act === 'leave') app.quit();
    else if (ds.act === 'start') app.send({ t: 'start' });
    else if (ds.act === 'ready') app.send({ t: 'ready' });
    else if (ds.act === 'copy') {
      const u = new URL(location.href); u.searchParams.set('join', app.lobby.code || '');
      const done = () => { t.textContent = 'Ссылка скопирована ✓'; };
      if (navigator.clipboard) navigator.clipboard.writeText(u.toString()).then(done, () => window.prompt('Ссылка-приглашение:', u.toString())); else window.prompt('Ссылка-приглашение:', u.toString());
    } else if (ds.act === 'reset') { if (window.confirm('Точно стереть все ядра, таланты, достижения и энциклопедию?')) { m.reset(); app.applySettings(); this.showMain(); } }
  }
}
