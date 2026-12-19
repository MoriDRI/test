// Мелкие помощники для работы с DOM
export const $ = (s, r = document) => r.querySelector(s);
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => MAP[c]);
export const KEYS = [
  ['W A S D', 'бег'], ['ЛКМ', 'огонь'], ['ПРОБЕЛ / ПКМ', 'рывок — во время рывка ты неуязвим'], ['R', 'перезарядка; нажми ещё раз в зелёной зоне — бонус к урону'],
  ['Q', 'умение класса'], ['G', 'граната'], ['E', 'удерживать: поднять союзника, вскрыть груз, принять пакт'], ['1 2 / колёсико', 'смена оружия'],
  ['B', 'магазин (в передышке)'], ['C', 'выбрать перк'], ['F', 'готов к следующей волне'], ['TAB', 'сборка и отряд'],
  ['СКМ / V', 'метка для союзников'], ['ENTER', 'чат'], ['M', 'звук вкл/выкл'], ['ESC', 'меню'],
];
export const keysHtml = () => '<div class="keys">' + KEYS.map(([k, d]) => `<div>${k.split(' ').map((x) => (x === '/' ? '/' : `<kbd>${x}</kbd>`)).join(' ')}</div><div>${d}</div>`).join('') + '</div>';
export function toast(title, text) {
  const d = document.createElement('div');
  d.className = 'toast'; d.innerHTML = `<small>${esc(title)}</small>${esc(text)}`;
  $('#toasts').appendChild(d);
  setTimeout(() => d.remove(), 6000);
}
