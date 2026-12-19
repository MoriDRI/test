// Интерфейс во время боя: полоски, подсказки, магазин, выбор перков, итоги.
import { CLASSES, WMAP, PMAP, TAGS, RARITY, ITEMS, MUTATIONS, CURSES, OBJECTIVES, BUFF, ACHIEVEMENTS, THREATS, computeStats, tagCounts, weaponStats, upgradeCost, MAX_WLVL } from './data.js';
import { THEMES } from './map.js';
import { $, esc, keysHtml } from './dom.js';
import { fmt } from './util.js';

const IDS = ['wave', 'sub', 'mut', 'obj', 'boss', 'team', 'coins', 'lvlt', 'xp', 'combo', 'feed', 'buffs', 'hp', 'hpt', 'hpf', 'hps', 'sk0', 'sk1', 'sk2', 'ammo', 'weps', 'banner', 'tip', 'picks', 'intro', 'dead', 'chat', 'keys'];
const mmss = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
export const wepLine = (s) => `урон ${Math.round(s.dmg)}${s.pellets > 1 ? '×' + s.pellets : ''} · ${s.rate}/с · магазин ${s.mag}`;
export function tagChips(perk, counts, have) {
  return perk.tags.map((t) => {
    const T = TAGS[t], c = (counts[t] || 0) + (have ? 0 : 1), done = c >= T.need;
    return `<span class="chip${done ? ' done' : ''}" style="color:${T.col}" title="${esc(T.name)}: ${esc(T.bonus)}"><span>${T.name} ${Math.min(c, T.need)}/${T.need}</span></span>`;
  }).join('');
}

export class Hud {
  constructor(app) {
    this.app = app; this.root = $('#hud'); this.ov = $('#overlay');
    this.root.innerHTML = `
      <div id="h-top"><div id="h-wave"></div><div id="h-sub"></div><div id="h-mut" class="hidden"></div><div id="h-obj"></div><div id="h-boss"></div></div>
      <div id="h-team"></div>
      <div id="h-right"><div class="box"><div id="h-coins"></div><div id="h-lvl"><div class="lbl"><span id="h-lvlt"></span><span>опыт</span></div><div class="bar" style="height:7px"><i id="h-xp" style="background:#c06bff"></i></div></div></div><div id="h-combo"></div></div>
      <div id="h-feed"></div>
      <div id="h-bl"><div id="h-buffs"></div><div class="bar" id="h-hp"><i id="h-hpf"></i><u id="h-hps"></u><b id="h-hpt"></b></div>
        <div id="h-skills"><div class="skill" id="h-sk0"><span>»</span><i></i><em></em><kbd>␣</kbd></div><div class="skill" id="h-sk1"><span></span><i></i><em></em><kbd>Q</kbd></div><div class="skill" id="h-sk2"><span>●</span><i></i><em></em><kbd>G</kbd></div></div></div>
      <div id="h-keys"><kbd>B</kbd> магазин · <kbd>C</kbd> перки · <kbd>TAB</kbd> сборка · <kbd>ESC</kbd> меню</div>
      <div id="h-br"><div id="h-ammo"></div><div id="h-weps"></div></div>
      <div id="h-banner"></div><div id="h-tip" class="hidden"></div><div id="h-picks" class="hidden"></div><div id="h-intro" class="hidden"></div><div id="h-dead" class="hidden"></div>
      <div id="h-chat" class="hidden"><input type="text" maxlength="140" placeholder="Сообщение отряду… (Enter — отправить)"></div>`;
    this.e = {}; for (const id of IDS) this.e[id] = $('#h-' + id);
    this.c = {}; this.modal = null; this.tipQ = []; this.tipT = 0; this.introQ = []; this.introT = 0; this.over = null; this.lock = 0;
    this.ov.addEventListener('click', (ev) => this.click(ev));
    this.ov.addEventListener('input', (ev) => this.onInput(ev));
    this.e.picks.addEventListener('click', () => this.open('perk'));
    const ci = $('input', this.e.chat);
    ci.addEventListener('keydown', (ev) => {
      if (ev.code === 'Enter') { const s = ci.value.trim(); if (s) app.send({ t: 'chat', s }); ci.value = ''; this.chat(false); }
      else if (ev.code === 'Escape') { ci.value = ''; this.chat(false); }
      ev.stopPropagation();
    });
    ci.addEventListener('blur', () => this.chat(false));
  }
  reset() {
    this.c = {}; this.tipQ = []; this.tipT = 0; this.introQ = []; this.introT = 0; this.over = null;
    this.e.feed.innerHTML = ''; this.e.banner.innerHTML = ''; this.e.tip.classList.add('hidden'); this.e.intro.classList.add('hidden');
    this.close(true);
  }
  show(v) { this.root.classList.toggle('hidden', !v); if (!v) this.close(true); }
  txt(el, k, v) { if (this.c[k] !== v) { this.c[k] = v; el.textContent = v; } }
  html(el, k, v) { if (this.c[k] !== v) { this.c[k] = v; el.innerHTML = v; } }
  vis(el, k, v) { if (this.c[k] !== v) { this.c[k] = v; el.classList.toggle('hidden', !v); } }
  sty(el, k, prop, v) { if (this.c[k] !== v) { this.c[k] = v; el.style[prop] = v; } }
  chat(on) { const c = this.e.chat; c.classList.toggle('hidden', !on); if (on) $('input', c).focus(); else $('input', c).blur(); }
  get chatting() { return !this.e.chat.classList.contains('hidden'); }

  // ───── всплывающие сообщения ─────
  banner(text, sub, col = '#ffffff', small = false) {
    const d = document.createElement('div');
    if (small) d.className = 'sm';
    d.style.color = col; d.innerHTML = esc(text) + (sub ? `<small>${esc(sub)}</small>` : '');
    this.e.banner.innerHTML = ''; this.e.banner.appendChild(d);
    setTimeout(() => d.remove(), small ? 1800 : 2600);
  }
  feed(html, kind = 0) {
    const f = this.e.feed, d = document.createElement('div');
    d.className = 'k' + kind; d.innerHTML = html;
    f.appendChild(d);
    while (f.children.length > 7) f.firstChild.remove();
    setTimeout(() => d.remove(), 6000);
  }
  // ok — необязательная проверка «подсказка ещё к месту?»: устаревшие подсказки пропускаются и покажутся в другой раз
  tip(id, ok) { const m = this.app.meta; if (m.d.tips[id]) return; if (!this.tipQ.some((q) => q.id === id)) this.tipQ.push({ id, ok }); }
  intro(kind, name, text, col) { this.introQ.push({ kind, name, text, col }); }

  // ───── обновление каждый кадр ─────
  update(w, dt) {
    const g = w.g, me = w.me, e = this.e, app = this.app;
    if (this.lock > 0) this.lock -= dt;
    // подсказки и знакомство с врагами
    if (this.tipT > 0) { this.tipT -= dt; if (this.tipT <= 0) e.tip.classList.add('hidden'); }
    else if (this.tipQ.length) {
      const q = this.tipQ.shift(), text = !q.ok || q.ok() ? app.meta.tip(q.id) : null;
      if (text) { e.tip.textContent = text; e.tip.classList.remove('hidden'); this.tipT = 6.5; }
    }
    if (this.introT > 0) { this.introT -= dt; if (this.introT <= 0) e.intro.classList.add('hidden'); }
    else if (this.introQ.length) {
      const it = this.introQ.shift();
      e.intro.innerHTML = `<small>${esc(it.kind)}</small><b style="color:${it.col}">${esc(it.name)}</b><p>${esc(it.text)}</p>`;
      e.intro.style.borderColor = it.col; e.intro.classList.remove('hidden');
      e.intro.style.animation = 'none'; void e.intro.offsetWidth; e.intro.style.animation = '';
      this.introT = 5;
    }
    // верх
    this.txt(e.wave, 'wave', g.wave ? (w.boss && g.phase === 'wave' ? '☠ БОСС · ВОЛНА ' : 'ВОЛНА ') + g.wave : 'ПОДГОТОВКА');
    let sub;
    if (g.phase === 'wave') sub = 'Врагов осталось: ' + g.left;
    else if (g.phase === 'inter') {
      let rd = 0; for (const p of w.players.values()) if (p.ready) rd++;
      sub = `${g.nextSector ? 'Переход в новый сектор' : 'Передышка'}: ${g.timer} с · F — готов` + (w.players.size > 1 ? ` (${rd}/${w.players.size})` : '');
    } else sub = 'Отряд пал';
    this.txt(e.sub, 'sub', sub);
    let mut = '';
    if (g.phase === 'wave') {
      if (g.mut >= 0) mut = `☣ ${MUTATIONS[g.mut].name}: ${MUTATIONS[g.mut].desc}`;
      if (w.curse >= 0) mut += (mut ? ' · ' : '') + '⛧ Пакт: ' + CURSES[w.curse].text;
    }
    this.vis(e.mut, 'mutv', !!mut); this.txt(e.mut, 'mut', mut);
    const o = g.obj;
    this.txt(e.obj, 'obj', o && !o.state ? `★ ${OBJECTIVES[o.kind].name}: ${OBJECTIVES[o.kind].desc}${o.kind === 0 ? ' — ' + Math.round(o.prog * 100) + '%' : ''}` : '');
    // боссы
    let bk = '';
    const bosses = [];
    for (const en of w.enemies.values()) if (en.def.boss) { bosses.push(en); bk += en.id + ','; }
    if (this.c.bk !== bk) {
      this.c.bk = bk;
      e.boss.innerHTML = bosses.map((b) => `<div class="bossbar"><div class="nm" style="color:${b.def.col}">${b.def.name.toUpperCase()}</div><div class="bar"><i style="background:${b.def.col}"></i></div></div>`).join('');
      this.bossEls = [...e.boss.querySelectorAll('i')];
    }
    for (let i = 0; i < bosses.length; i++) if (this.bossEls[i]) this.bossEls[i].style.transform = `scaleX(${bosses[i].hpShow.toFixed(3)})`;
    // отряд
    let tk = '';
    for (const p of w.players.values()) if (p.id !== w.myId) tk += p.id + ':' + w.cls(p.id) + ':' + w.name(p.id) + ',';
    if (this.c.tk !== tk) {
      this.c.tk = tk;
      let h = '';
      for (const p of w.players.values()) {
        if (p.id === w.myId) continue;
        const col = w.col(p.id);
        h += `<div class="mate box" data-id="${p.id}"><div class="ic" style="color:${col}">${CLASSES[w.cls(p.id)].icon}</div><div class="inf"><div class="nm"><span style="color:${col}">${esc(w.name(p.id))}</span><span class="st"></span></div><div class="bar"><i style="background:#4dff9a"></i></div></div></div>`;
      }
      e.team.innerHTML = h;
    }
    for (const d of e.team.children) {
      const p = w.players.get(+d.dataset.id); if (!p) continue;
      const k = 'm' + p.id, st = p.state === 1 ? '✚ РАНЕН' : p.state === 2 ? '☠ ПОГИБ' : g.phase === 'inter' && p.ready ? '✓ готов' : p.picks ? '▲ перк' : '◉ ' + fmt(p.coins);
      const f = Math.max(0, Math.min(1, p.hp / p.maxHp)).toFixed(2);
      if (this.c[k] !== st) { this.c[k] = st; const s = d.querySelector('.st'); s.textContent = st; s.style.color = p.state ? '#ff6b7d' : '#c6cffa'; }
      if (this.c[k + 'h'] !== f) { this.c[k + 'h'] = f; d.querySelector('i').style.transform = `scaleX(${p.state ? 0 : f})`; }
    }
    this.txt(e.lvlt, 'lvl', 'Уровень отряда ' + (g.level + 1));
    this.sty(e.xp, 'xp', 'transform', `scaleX(${Math.min(1, g.xp / 100).toFixed(2)})`);
    this.html(e.combo, 'combo', g.combo >= 3 ? `×${g.combo}<small>серия · +${Math.min(100, g.combo)}% монет</small>` : '');
    if (g.combo >= 3) this.sty(e.combo, 'comboo', 'opacity', (0.35 + 0.65 * g.comboT / 100).toFixed(1));
    if (!me) return;
    const pv = w.priv;
    this.txt(e.coins, 'coins', '◉ ' + me.coins);
    // здоровье
    const hf = Math.max(0, Math.min(1, me.hp / me.maxHp));
    this.sty(e.hpf, 'hpf', 'transform', `scaleX(${hf.toFixed(3)})`);
    this.sty(e.hps, 'hps', 'width', Math.min(100, (me.shield / me.maxHp) * 100).toFixed(0) + '%');
    this.txt(e.hpt, 'hpt', me.state === 1 ? 'РАНЕН' : me.state === 2 ? 'ПОГИБ' : `${Math.max(0, me.hp)} / ${me.maxHp}` + (me.shield ? `  +${me.shield} 🛡` : ''));
    if (this.c.low !== hf < 0.3) { this.c.low = hf < 0.3; e.hp.classList.toggle('low', hf < 0.3); }
    // умения
    const cls = CLASSES[w.cls(w.myId)];
    this.skill(e.sk0, 0, me.dashN > 0, me.dashN >= me.dashMax ? 0 : me.dashCd, me.dashMax > 1 ? me.dashN : '');
    this.skill(e.sk1, 1, me.abilCd === 0, me.abilCd, '', cls.icon);
    this.skill(e.sk2, 2, me.gren > 0, me.gren > 0 ? 0 : 100, me.gren);
    // бонусы
    const fl = me.fl; let b = '';
    const chip = (t, col) => { b += `<span class="buff" style="color:${col}">${t}</span>`; };
    if (fl & BUFF.QUAD) chip('⚡ Урон ×2', '#ff4d6d'); if (fl & BUFF.HASTE) chip('» Ускорение', '#5ad1ff'); if (fl & BUFF.INVULN) chip('⛨ Неуязвимость', '#ffe066');
    if (fl & BUFF.AMMO) chip('∞ Патроны', '#ffb070'); if (fl & BUFF.ABIL) chip(cls.icon + ' ' + cls.abil.name, cls.col); if (fl & BUFF.PERFECT) chip('✔ Идеальная перезарядка', '#4dff9a');
    if (fl & BUFF.SLOW) chip('❄ Замедлен', '#7ad7ff'); if (fl & BUFF.CHARGED) chip('⚡ Статика заряжена', '#ffe84d');
    if (pv && pv.tokens) chip('♥ Дефибриллятор', '#ff9df0');
    this.html(e.buffs, 'buffs', b);
    // оружие
    this.html(e.ammo, 'ammo', me.reload >= 0 ? '<small>ПЕРЕЗАРЯДКА</small>' : `${me.ammo}<small> / ${me.mag}</small>`);
    if (pv) {
      this.html(e.weps, 'weps', pv.w.map((x, i) => {
        const def = WMAP[x[0]];
        return `<div class="wep${i === pv.cur ? ' on' : ''}"><b style="color:${def.col}">${i + 1}. ${x[1] >= MAX_WLVL ? def.evo.name : def.name}</b><small>${x[1] >= MAX_WLVL ? '★ эволюция' : 'уровень ' + x[1]}</small></div>`;
      }).join(''));
    }
    const picks = me.picks > 0 && this.modal !== 'perk' && g.phase !== 'over';
    this.vis(e.picks, 'pk', picks); if (picks) this.txt(e.picks, 'pkt', `C — выбрать перк${me.picks > 1 ? ' (' + me.picks + ')' : ''}`);
    const dead = g.phase === 'over' ? '' : me.state === 2 ? 'Ты погиб. Вернёшься в строй, если отряд дотянет до конца волны' : me.state === 1 ? (pv && pv.tokens ? 'Ты ранен — сейчас сработает дефибриллятор…' : w.players.size > 1 ? 'Ты ранен! Ползи к союзникам — они могут поднять тебя' : 'Ты ранен…') : '';
    this.vis(e.dead, 'deadv', !!dead); this.txt(e.dead, 'dead', dead);
  }
  skill(el, i, ready, cd, num, icon) {
    const k = 's' + i;
    if (this.c[k + 'r'] !== ready) { this.c[k + 'r'] = ready; el.classList.toggle('ready', ready); }
    const h = Math.round(cd) + '%';
    if (this.c[k + 'c'] !== h) { this.c[k + 'c'] = h; el.children[1].style.height = h; }
    if (this.c[k + 'n'] !== num) { this.c[k + 'n'] = num; el.children[2].textContent = num; }
    if (icon && this.c[k + 'i'] !== icon) { this.c[k + 'i'] = icon; el.children[0].textContent = icon; }
  }

  // ───── окна ─────
  open(name) {
    const w = this.app.world; if (!w) return;
    if (name === 'perk' && !(w.priv && w.priv.offer)) return;
    if (name === 'shop' && (w.g.phase !== 'inter' || !(w.priv && w.priv.shop))) { if (w.g.phase === 'wave') this.feed('Магазин открыт только в передышке между волнами', 2); return; }
    if (this.modal === 'over') return;
    this.modal = name; this.lock = name === 'perk' ? 0.35 : 0;
    this.ov.classList.remove('hidden');
    this.ov.classList.toggle('soft', name === 'perk' || name === 'build');
    this.app.onModal();
    this.render();
  }
  close(silent) {
    if (!this.modal && this.ov.classList.contains('hidden')) return;
    this.modal = null; this.ov.classList.add('hidden'); this.ov.innerHTML = '';
    if (!silent) this.app.onModal();
  }
  toggle(name) { if (this.modal === name) this.close(); else this.open(name); }
  refresh() {
    const w = this.app.world, m = this.modal; if (!m || !w) return;
    if (m === 'perk' && !(w.priv && w.priv.offer)) { this.close(); return; }
    if (m === 'shop' && w.g.phase !== 'inter') { this.close(); return; }
    if (m === 'perk' || m === 'shop' || m === 'build') this.render();
  }
  render() {
    const m = this.modal;
    this.ov.innerHTML = m === 'perk' ? this.perkHtml() : m === 'shop' ? this.shopHtml() : m === 'build' ? this.buildHtml() : m === 'pause' ? this.pauseHtml() : m === 'over' ? this.overHtml() : '';
  }
  stats() { const w = this.app.world; return computeStats(w.cls(w.myId), w.priv ? w.priv.perks : {}, this.app.meta.d.talents); }
  perkHtml() {
    const w = this.app.world, pv = w.priv, counts = tagCounts(pv.perks), me = w.me;
    const cards = pv.offer.map((id, i) => {
      const p = PMAP[id], r = RARITY[p.r], have = pv.perks[id] || 0;
      return `<div class="pcard" data-act="pick" data-i="${i}" style="color:${r.col}"><span class="num"><kbd>${i + 1}</kbd></span><div class="rar">${r.name}</div><h3>${p.name}</h3><p>${p.desc}</p>
        <div class="chips">${tagChips(p, counts, have)}</div><div class="stack">${have ? `уже есть: ${have} из ${p.max}` : p.max > 1 ? `можно взять до ${p.max} раз` : 'уникальный'}</div></div>`;
    }).join('');
    const coins = me ? me.coins : 0;
    return `<div class="ov" style="text-align:center"><h2>${pv.floor >= 2 ? 'НАГРАДА: РЕДКИЙ ПЕРК' : 'ВЫБЕРИ ПЕРК'}</h2>
      <div class="dim">Одинаковые метки складываются в наборы с бонусом${pv.picks > 1 ? ` · осталось выборов: <b class="gold">${pv.picks}</b>` : ''}</div>
      <div class="cards">${cards}</div>
      <div class="row" style="margin-top:16px;justify-content:center"><button class="fix" data-act="reroll" ${coins < pv.rc ? 'disabled' : ''}><kbd>R</kbd> Заменить карты — ${pv.rc ? `<span class="price">${pv.rc} ◉</span>` : '<span class="green">бесплатно</span>'}</button>
      <button class="fix" data-act="skip"><kbd>X</kbd> Пропустить: <span class="price">+20 ◉</span></button><button class="fix" data-act="close"><kbd>C</kbd> Позже</button></div></div>`;
  }
  shopHtml() {
    const w = this.app.world, pv = w.priv, me = w.me, st = this.stats(), coins = me ? me.coins : 0;
    const price = (c) => Math.max(0, Math.round(c * st.price));
    const btn = (act, a, c, label, off) => `<button class="small" data-act="${act}" data-a="${a}" ${coins < c || off ? 'disabled' : ''}>${label} — <span class="price">${c} ◉</span></button>`;
    const full = pv.w.length >= 2, cur = WMAP[pv.w[pv.cur][0]];
    const weps = pv.shop.w.map((id) => {
      const d = WMAP[id], s = weaponStats(d, 1);
      return `<div class="item"><h4><span style="color:${d.col}">${d.name}</span></h4><p>${d.desc}</p><div class="stats">${wepLine(s)}</div><div class="stats dim">Эволюция: «${d.evo.name}» — ${d.evo.desc}</div>
        ${btn('buyw', id, price(d.cost), full ? `Заменить «${cur.name}»` : 'Купить во 2-й слот')}</div>`;
    }).join('') || '<div class="item"><p>Всё раскупили. Обнови ассортимент.</p></div>';
    const ups = pv.w.map((x, i) => {
      const d = WMAP[x[0]], l = x[1];
      if (l >= MAX_WLVL) return `<div class="item"><h4><span style="color:${d.col}">${d.evo.name}</span><span class="gold">★ МАКС</span></h4><p>${d.evo.desc}</p></div>`;
      return `<div class="item"><h4><span style="color:${d.col}">${d.name}</span><span>ур. ${l} → ${l + 1}</span></h4><p>${l + 1 >= MAX_WLVL ? `<b class="gold">Эволюция «${d.evo.name}»:</b> ${d.evo.desc}` : '+22% урона'}</p>${btn('buyu', i, price(upgradeCost(d, l)), 'Улучшить')}</div>`;
    }).join('');
    const items = ITEMS.map((it) => {
      const off = !me || (it.id === 'heal' && (me.hp >= me.maxHp || me.state !== 0)) || (it.id === 'gren' && me.gren >= 3) || (it.id === 'defib' && pv.tokens >= 1) || (it.id === 'plate' && pv.plate >= 50);
      return `<div class="item"><h4><span>${it.icon} ${it.name}</span></h4><p>${it.desc}</p>${btn('buyi', it.id, price(it.cost), 'Купить', off)}</div>`;
    }).join('');
    const rr = 10 + 10 * pv.shop.rr;
    return `<div class="ov shop"><div class="row"><h2>МАГАЗИН</h2><div class="fix price" style="font-size:22px">◉ ${coins}</div></div>
      <div class="dim">Два слота оружия. При замене за старое вернётся половина цены.</div>
      <div class="sect">ОРУЖИЕ</div><div class="shop-grid">${weps}</div>
      <div class="sect">УЛУЧШЕНИЯ · 4-й уровень превращает оружие в новое</div><div class="shop-grid">${ups}</div>
      <div class="sect">ПРИПАСЫ</div><div class="shop-grid" style="grid-template-columns:repeat(4,1fr)">${items}</div>
      <div class="row"><button class="fix" data-act="buyr" ${coins < rr ? 'disabled' : ''}>Обновить оружие — <span class="price">${rr} ◉</span></button><span></span>
      <button class="fix primary" data-act="ready"><kbd>F</kbd> Готов к волне</button><button class="fix" data-act="close"><kbd>B</kbd> Закрыть</button></div></div>`;
  }
  buildHtml() {
    const w = this.app.world, pv = w.priv || { perks: {}, w: [] }, st = this.stats(), counts = tagCounts(pv.perks);
    const ids = Object.keys(pv.perks).sort((a, b) => PMAP[b].r - PMAP[a].r);
    const perks = ids.map((id) => { const p = PMAP[id]; return `<div class="pk" style="color:${RARITY[p.r].col}"><b>${p.name}${pv.perks[id] > 1 ? ' ×' + pv.perks[id] : ''}</b><span>${p.desc}</span></div>`; }).join('') || '<div class="dim" style="grid-column:1/-1">Пока нет перков. Убивай врагов — отряд получает опыт, и каждый выбирает перк.</div>';
    const sets = Object.keys(TAGS).map((t) => {
      const T = TAGS[t], c = counts[t] || 0;
      return `<div class="setrow${c >= T.need ? ' on' : ''}" style="color:${T.col}"><span>${T.name} <b>${Math.min(c, T.need)}/${T.need}</b></span><span style="color:${c >= T.need ? '#fff' : '#8d97bd'}">${T.bonus}</span></div>`;
    }).join('');
    const pct = (v) => (v >= 1 ? '+' : '') + Math.round((v - 1) * 100) + '%';
    const team = [...w.players.values()].map((p) => `<tr><td style="color:${w.col(p.id)}">${CLASSES[w.cls(p.id)].icon} ${esc(w.name(p.id))}</td><td>${p.kills}</td><td>${p.coins}</td></tr>`).join('');
    return `<div class="ov build"><div><h2>СБОРКА</h2><div class="dim" style="margin-bottom:8px">${CLASSES[w.cls(w.myId)].name} · урон ${pct(st.dmg)} · темп ${pct(st.rate)} · крит ${Math.round(st.crit * 100)}% ×${st.critMul.toFixed(1)} · скорость ${pct(st.speed)}</div>
      <div class="plist">${perks}</div>
      <table class="res"><tr><th>Отряд</th><th>Убийства</th><th>Монеты</th></tr>${team}</table>
      <div class="dim">Угроза: ${THREATS[w.threat].name} · сектор «${THEMES[w.g.sector % 4].name}» · время ${mmss(w.g.time)}</div></div>
      <div><h2>НАБОРЫ</h2><div class="dim" style="margin-bottom:8px">Собери нужное число разных перков с одной меткой</div>${sets}</div></div>`;
  }
  settingsHtml() {
    const s = this.app.meta.d.settings;
    return `<div class="keys" style="margin:10px 0"><div>Звуки</div><div><input type="range" min="0" max="1" step="0.05" value="${s.vol}" data-set="vol"></div>
      <div>Музыка</div><div><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-set="music"></div>
      <div>Тряска экрана</div><div><input type="range" min="0" max="1.5" step="0.1" value="${s.shake}" data-set="shake"></div>
      <div>Числа урона</div><div><input type="checkbox" ${s.dmg ? 'checked' : ''} data-set="dmg"></div></div>`;
  }
  pauseHtml() {
    const app = this.app;
    return `<div class="ov" style="width:min(640px,94vw)"><h2>${app.paused ? 'ПАУЗА' : 'МЕНЮ'}</h2><div class="dim">${app.paused ? 'Игра остановлена.' : 'В совместной игре бой не останавливается!'}</div>
      ${this.settingsHtml()}<div class="row" style="margin:12px 0 16px"><button class="primary" data-act="close">Продолжить</button><button class="danger" data-act="quit">Выйти в главное меню</button></div>
      <div class="sect" style="margin-bottom:8px">УПРАВЛЕНИЕ</div>${keysHtml()}</div>`;
  }
  showOver(m) { this.over = m; this.modal = 'over'; this.ov.classList.remove('hidden', 'soft'); this.render(); this.app.onModal(); }
  overHtml() {
    const m = this.over, app = this.app, w = app.world, run = app.meta.run || { cores: 0, newAch: [] };
    const rows = m.players.map((p) => `<tr><td style="color:${CLASSES[p.cls] ? CLASSES[p.cls].col : '#fff'}">${CLASSES[p.cls] ? CLASSES[p.cls].icon : ''} ${esc(p.name)}</td><td>${p.kills}</td><td>${fmt(p.dmg)}</td><td>${p.revives}</td><td>${p.downs}</td><td>${fmt(p.earned)}</td></tr>`).join('');
    const ach = run.newAch.map((id) => { const a = ACHIEVEMENTS.find((q) => q.id === id); return `<div class="pk" style="color:#ffd23f"><b>🏆 ${a.name} · +${a.cores} ядер</b><span>${a.desc}${a.unlock ? ' — открыто: ' + a.unlock : ''}</span></div>`; }).join('');
    const btns = app.isHost ? (app.online ? '<button class="primary" data-act="lobby">Вернуться в лобби</button>' : '<button class="primary" data-act="again">Ещё раз</button>') : '<button disabled>Ждём решения хоста…</button>';
    return `<div class="ov" style="width:min(760px,94vw);text-align:center"><h2 class="red">ОТРЯД ПАЛ</h2>
      <div style="font-size:18px;margin:6px 0">Волна <b class="gold">${m.wave}</b> · время ${mmss(m.time)} · боссов убито: ${m.bosses} · лучшая серия ×${m.combo || 0}</div>
      <div class="dim">Угроза: ${THREATS[m.threat].name}${w ? '' : ''}</div>
      <table class="res"><tr><th>Боец</th><th>Убийства</th><th>Урон</th><th>Поднял</th><th>Падал</th><th>Монеты</th></tr>${rows}</table>
      <div style="font-size:18px;margin:10px 0">Получено ядер: <b class="purple">⬢ ${run.cores}</b> <span class="dim">— трать их на таланты в главном меню</span></div>
      ${ach ? `<div class="plist" style="text-align:left;margin-bottom:12px">${ach}</div>` : ''}
      <div class="row">${btns}<button data-act="quit">В главное меню</button></div></div>`;
  }
  onInput(ev) {
    const k = ev.target.dataset.set; if (!k) return;
    const s = this.app.meta.d.settings;
    s[k] = ev.target.type === 'checkbox' ? ev.target.checked : +ev.target.value;
    this.app.applySettings();
  }
  click(ev) {
    const t = ev.target.closest('[data-act]'), app = this.app, w = app.world;
    if (!t) { if (ev.target === this.ov && (this.modal === 'build' || this.modal === 'shop')) this.close(); return; }
    if (t.disabled || !w) return;
    const a = t.dataset.act;
    if (a === 'pick') { if (this.lock > 0) return; this.pick(+t.dataset.i); }
    else if (a === 'reroll') { w.act('reroll'); app.sfx('click'); }
    else if (a === 'skip') { w.act('skip'); app.sfx('click'); }
    else if (a === 'close') this.close();
    else if (a === 'buyw') w.act('buy', 'w', t.dataset.a);
    else if (a === 'buyu') w.act('buy', 'u', +t.dataset.a);
    else if (a === 'buyi') w.act('buy', 'i', t.dataset.a);
    else if (a === 'buyr') w.act('buy', 'r');
    else if (a === 'ready') { if (w.me && !w.me.ready) w.act('ready'); this.close(); }
    else if (a === 'quit') app.quit();
    else if (a === 'lobby') app.send({ t: 'lobby' });
    else if (a === 'again') app.again();
  }
  pick(i) {
    const w = this.app.world;
    if (!w || !w.priv || !w.priv.offer || i >= w.priv.offer.length) return;
    w.act('pick', i); this.app.sfx('buy');
  }
  // Клавиши, пока открыто окно. Возвращает true, если клавиша обработана.
  key(code) {
    const m = this.modal, w = this.app.world;
    if (!m) return false;
    if (code === 'Escape') { if (m !== 'over') this.close(); return true; }
    if (m === 'perk') {
      if (code.startsWith('Digit')) { if (this.lock <= 0) this.pick(+code.slice(5) - 1); return true; }
      if (code === 'KeyR') { if (w.me && w.me.coins >= w.priv.rc) w.act('reroll'); return true; }
      if (code === 'KeyX') { w.act('skip'); return true; }
      if (code === 'KeyC') { this.close(); return true; }
    } else if (m === 'shop') {
      if (code === 'KeyB') { this.close(); return true; }
      if (code === 'KeyF') { if (w.me && !w.me.ready) w.act('ready'); this.close(); return true; }
    } else if (m === 'build') {
      if (code === 'Tab') { this.close(); return true; }
    }
    return m === 'pause' || m === 'over' || m === 'shop';
  }
}
