// Весь игровой контент: классы, оружие, враги, перки, мутации, таланты, достижения.
// Файл общий для хоста и клиентов — никаких обращений к DOM.

export const VERSION = 1;
export const EL = { NONE: 0, FIRE: 1, ICE: 2, SHOCK: 3, POISON: 4 };
export const EL_COL = ['#ffffff', '#ff7a2b', '#7ad7ff', '#ffe84d', '#7dff5a'];
export const EL_NAME = ['', 'Огонь', 'Лёд', 'Ток', 'Яд'];

// ───────────────────────── Классы ─────────────────────────
export const CLASSES = {
  assault: {
    name: 'Штурмовик', icon: '⚔', col: '#ff5a4d', hp: 100, speed: 1,
    role: 'Простой и надёжный. Лучший выбор для первого забега.',
    abil: { name: 'Форсаж', desc: '6 сек: +60% к скорострельности, патроны не тратятся.', cd: 22, dur: 6 },
    passive: '+10% к урону.',
  },
  medic: {
    name: 'Медик', icon: '✚', col: '#4dff9a', hp: 90, speed: 1,
    role: 'Держит команду на ногах.',
    abil: { name: 'Поле регенерации', desc: 'Зона на 8 сек: лечит всех внутри и сама поднимает упавших.', cd: 24, dur: 8 },
    passive: 'Поднимает союзников вдвое быстрее. Сам понемногу восстанавливает здоровье.',
  },
  engineer: {
    name: 'Инженер', icon: '⚙', col: '#ffc94d', hp: 100, speed: 1,
    role: 'Ставит турель и экономит монеты.',
    abil: { name: 'Турель', desc: 'Автотурель на 20 сек. Стреляет по ближайшим врагам и отвлекает их.', cd: 26, dur: 20 },
    passive: 'Цены в магазине −15%.',
  },
  scout: {
    name: 'Разведчик', icon: '➹', col: '#5ad1ff', hp: 75, speed: 1.15,
    role: 'Быстрый и хрупкий. Для тех, кто любит рисковать.',
    abil: { name: 'Скачок', desc: 'Телепорт к курсору. На старом месте остаётся приманка, которая потом взрывается.', cd: 13, dur: 4 },
    passive: '+15% скорость, +10% шанс крита, +1 заряд рывка.',
    unlock: 'wave10',
  },
  guardian: {
    name: 'Страж', icon: '⛨', col: '#8f9dff', hp: 150, speed: 0.92,
    role: 'Принимает удар на себя.',
    abil: { name: 'Купол', desc: 'Купол на 6 сек: не пропускает вражеские снаряды, внутри урон по союзникам −50%.', cd: 24, dur: 6 },
    passive: 'Враги чаще выбирают целью тебя. −15% получаемого урона.',
    unlock: 'tank',
  },
  pyro: {
    name: 'Пиромант', icon: '♨', col: '#ff8a2b', hp: 95, speed: 1,
    role: 'Мастер стихийных реакций.',
    abil: { name: 'Огненное кольцо', desc: 'Взрывная волна вокруг: урон, поджог и отбрасывание.', cd: 15, dur: 0 },
    passive: 'Иммунитет к огню и лаве. +20% шанс поджога.',
    unlock: 'react25',
  },
  demo: {
    name: 'Подрывник', icon: '✹', col: '#ff5ad1', hp: 100, speed: 1,
    role: 'Взрывы. Много взрывов.',
    abil: { name: 'Авиаудар', desc: 'Через секунду по курсору прилетает серия из 5 взрывов.', cd: 20, dur: 0 },
    passive: '+1 граната в запасе и каждую волну. Радиус взрывов +20%.',
    unlock: 'boss4',
  },
};
export const CLASS_IDS = Object.keys(CLASSES);

// ───────────────────────── Снаряды (общая таблица для симуляции и отрисовки) ─────────────────────────
export const BK = [
  { id: 'bullet', r: 4, drag: 0 },      // 0
  { id: 'pellet', r: 3, drag: 0 },      // 1
  { id: 'rocket', r: 7, drag: 0 },      // 2
  { id: 'grenade', r: 7, drag: 1.7 },   // 3
  { id: 'flame', r: 13, drag: 2.4 },    // 4
  { id: 'ice', r: 12, drag: 2.4 },      // 5
  { id: 'saw', r: 10, drag: 0 },        // 6
  { id: 'needle', r: 3, drag: 0 },      // 7
  { id: 'eorb', r: 6, drag: 0 },        // 8  вражеский
  { id: 'eice', r: 6, drag: 0 },        // 9  вражеский ледяной
  { id: 'ebig', r: 11, drag: 0 },       // 10 вражеский крупный
  { id: 'turret', r: 3, drag: 0 },      // 11
  { id: 'heavy', r: 5, drag: 0 },       // 12
  { id: 'bomblet', r: 5, drag: 2.0 },   // 13
];

// ───────────────────────── Оружие ─────────────────────────
// kind: proj — снаряды, ray — мгновенный луч, chain — цепная молния
export const WEAPONS = [
  { id: 'pistol', name: 'Пистолет', desc: 'Надёжный. Всегда с тобой.', cost: 0, kind: 'proj', bk: 0, dmg: 14, rate: 4.5, mag: 12, reload: 1.0, spread: 0.04, speed: 900, life: 0.7, col: '#fff2a8', sfx: 'pistol',
    evo: { name: 'Дуэт', desc: 'Две пули за выстрел', f: (s) => { s.pellets = 2; s.spread = 0.07; } } },
  { id: 'smg', name: 'ПП «Оса»', desc: 'Поливает свинцом вблизи.', cost: 90, kind: 'proj', bk: 0, dmg: 8, rate: 14, mag: 36, reload: 1.3, spread: 0.13, speed: 850, life: 0.5, col: '#ffe08a', sfx: 'smg',
    evo: { name: 'Оса-Э', desc: '25% шанс удара током', f: (s) => { s.el = EL.SHOCK; s.elCh = 0.25; } } },
  { id: 'shotgun', name: 'Дробовик', desc: 'Веер дроби. Отбрасывает.', cost: 100, kind: 'proj', bk: 1, dmg: 9, pellets: 7, rate: 1.4, mag: 6, reload: 1.6, spread: 0.32, speed: 800, life: 0.34, knock: 170, col: '#ffd0a0', sfx: 'shotgun',
    evo: { name: 'Дыхание дракона', desc: 'Дробь поджигает, +2 дробины', f: (s) => { s.el = EL.FIRE; s.elCh = 1; s.pellets = 9; } } },
  { id: 'rifle', name: 'Винтовка', desc: 'Точная и универсальная.', cost: 140, kind: 'proj', bk: 0, dmg: 16, rate: 8, mag: 30, reload: 1.5, spread: 0.045, speed: 1000, life: 0.75, col: '#c8f7ff', sfx: 'rifle',
    evo: { name: 'Подствольник', desc: 'Каждый 5-й выстрел взрывается', f: (s) => { s.exEvery = 5; } } },
  { id: 'sniper', name: 'Рельса', desc: 'Луч прошивает всех на линии.', cost: 160, kind: 'ray', dmg: 95, rate: 0.9, mag: 5, reload: 1.8, range: 1400, pierce: 99, crit: 0.2, col: '#9ff', sfx: 'rail',
    evo: { name: 'Гаусс', desc: 'Каждое попадание взрывается', f: (s) => { s.exR = 60; } } },
  { id: 'rocket', name: 'Ракетница', desc: 'Большой взрыв по площади.', cost: 220, kind: 'proj', bk: 2, dmg: 85, rate: 1.0, mag: 3, reload: 2.0, spread: 0.02, speed: 560, life: 1.6, exR: 95, col: '#ffb070', sfx: 'rocket',
    evo: { name: 'Кассета', desc: 'Взрыв разбрасывает 5 бомбочек', f: (s) => { s.cluster = 5; } } },
  { id: 'flamer', name: 'Огнемёт', desc: 'Струя пламени сквозь толпу.', cost: 170, kind: 'proj', bk: 4, dmg: 6, rate: 18, mag: 90, reload: 2.0, spread: 0.22, speed: 520, life: 0.5, pierce: 99, el: EL.FIRE, elCh: 0.5, col: '#ff8a2b', sfx: 'flame',
    evo: { name: 'Синее пламя', desc: '+60% урона и дальности', f: (s) => { s.dmg *= 1.6; s.life *= 1.3; } } },
  { id: 'tesla', name: 'Тесла-пушка', desc: 'Молния скачет между врагами.', cost: 200, kind: 'chain', dmg: 22, rate: 3, mag: 18, reload: 1.7, chains: 4, range: 330, el: EL.SHOCK, elCh: 0.6, col: '#ffe84d', sfx: 'tesla', unlock: 'boss3',
    evo: { name: 'Шторм', desc: '+4 скачка, оглушает', f: (s) => { s.chains += 4; s.stun = 0.5; } } },
  { id: 'minigun', name: 'Миниган', desc: 'Раскручивается и косит. Замедляет тебя.', cost: 260, kind: 'proj', bk: 0, dmg: 9, rate: 22, mag: 150, reload: 3.0, spread: 0.1, speed: 950, life: 0.6, spinup: 1.2, moveMul: 0.7, col: '#ffcf6b', sfx: 'smg', unlock: 'kills3000',
    evo: { name: 'Мясорубка', desc: 'Пули пробивают, раскрутка мгновенная', f: (s) => { s.pierce = 1; s.spinup = 0.25; } } },
  { id: 'glauncher', name: 'Гранатомёт', desc: 'Гранаты отскакивают от стен.', cost: 190, kind: 'proj', bk: 3, dmg: 65, rate: 1.6, mag: 6, reload: 2.0, spread: 0.03, speed: 640, life: 1.1, exR: 85, bounce: 3, exEnd: true, col: '#b6ff6b', sfx: 'thump', unlock: 'wave5',
    evo: { name: 'Химзаряд', desc: 'Взрыв оставляет ядовитое облако', f: (s) => { s.el = EL.POISON; s.elCh = 1; s.cloud = true; } } },
  { id: 'laser', name: 'Лазер', desc: 'Идеально точный непрерывный луч.', cost: 210, kind: 'ray', dmg: 7, rate: 15, mag: 80, reload: 1.6, range: 700, pierce: 2, col: '#ff5a8a', sfx: 'laser', unlock: 'wave15',
    evo: { name: 'Призма', desc: 'Пробивает всех, +50% урона', f: (s) => { s.pierce = 99; s.dmg *= 1.5; } } },
  { id: 'cryo', name: 'Криомёт', desc: 'Замедляет и замораживает.', cost: 160, kind: 'proj', bk: 5, dmg: 4, rate: 18, mag: 90, reload: 2.0, spread: 0.25, speed: 500, life: 0.5, pierce: 99, el: EL.ICE, elCh: 1, elPow: 0.3, col: '#7ad7ff', sfx: 'cryo', unlock: 'react10',
    evo: { name: 'Абсолютный ноль', desc: 'Замораживает вдвое быстрее', f: (s) => { s.elPow = 0.6; } } },
  { id: 'saw', name: 'Дискомёт', desc: 'Диски рикошетят и режут насквозь.', cost: 180, kind: 'proj', bk: 6, dmg: 28, rate: 2, mag: 8, reload: 1.8, spread: 0.02, speed: 520, life: 3, pierce: 6, bounce: 5, col: '#d0d6ff', sfx: 'saw', unlock: 'kills1500',
    evo: { name: 'Циркулярка', desc: 'Два диска, больше рикошетов', f: (s) => { s.pellets = 2; s.spread = 0.2; s.bounce = 8; } } },
  { id: 'needler', name: 'Игломёт', desc: 'Каждая игла отравляет. Яд накапливается.', cost: 150, kind: 'proj', bk: 7, dmg: 6, rate: 9, mag: 40, reload: 1.4, spread: 0.07, speed: 900, life: 0.6, el: EL.POISON, elCh: 1, col: '#7dff5a', sfx: 'needle', unlock: 'wave10',
    evo: { name: 'Споры', desc: 'Иглы лопаются ядовитым взрывом', f: (s) => { s.exR = 42; } } },
  { id: 'revolver', name: 'Револьвер', desc: 'Мощно, метко, часто критует.', cost: 120, kind: 'proj', bk: 12, dmg: 46, rate: 2.2, mag: 6, reload: 1.5, spread: 0.02, speed: 1100, life: 0.7, pierce: 1, crit: 0.2, knock: 90, col: '#ffffff', sfx: 'revolver', unlock: 'kills300',
    evo: { name: 'Ганфайтер', desc: '+30% шанс крита', f: (s) => { s.crit += 0.3; } } },
];
export const WMAP = {};
WEAPONS.forEach((w, i) => { w.idx = i; WMAP[w.id] = w; });
export const MAX_WLVL = 4;
export function weaponStats(def, lvl) {
  const s = { pellets: 1, spread: 0, pierce: 0, bounce: 0, exR: 0, knock: 0, el: 0, elCh: 0, elPow: 1, crit: 0, chains: 0, ...def };
  s.dmg = def.dmg * (1 + 0.22 * (lvl - 1));
  if (lvl >= MAX_WLVL && def.evo) def.evo.f(s);
  return s;
}
export const upgradeCost = (def, lvl) => Math.round(40 * lvl + def.cost * 0.45 * lvl);

// ───────────────────────── Враги ─────────────────────────
export const ENEMIES = [
  { id: 'grunt', name: 'Пехотинец', tip: 'Просто идёт на тебя. Опасен толпой.', hp: 30, spd: 95, dmg: 8, r: 14, cost: 1, wave: 1, ai: 'chase', melee: 1, col: '#ff4d6d', shape: 'tri' },
  { id: 'runner', name: 'Гончая', tip: 'Быстрая и хрупкая. Не дай окружить.', hp: 16, spd: 185, dmg: 6, r: 10, cost: 1.2, wave: 2, ai: 'chase', melee: 1, zig: 1, col: '#ff9f43', shape: 'dart' },
  { id: 'spitter', name: 'Плевун', tip: 'Стреляет издалека и держит дистанцию.', hp: 26, spd: 80, dmg: 9, r: 13, cost: 2, wave: 3, ai: 'ranged', col: '#b25dff', shape: 'diamond' },
  { id: 'bomber', name: 'Смертник', tip: 'Взрывается рядом с тобой. Взрыв ранит и других врагов!', hp: 22, spd: 150, dmg: 30, r: 12, cost: 2, wave: 4, ai: 'bomber', col: '#ffd23f', shape: 'circle' },
  { id: 'brute', name: 'Громила', tip: 'Разгоняется по прямой. Увернись — врежется в стену и оглушится.', hp: 170, spd: 70, dmg: 20, r: 24, cost: 6, wave: 6, ai: 'charger', melee: 1, col: '#ff3b3b', shape: 'square' },
  { id: 'slime', name: 'Слизень', tip: 'После смерти делится надвое.', hp: 60, spd: 85, dmg: 10, r: 18, cost: 3, wave: 7, ai: 'chase', melee: 1, split: 'slimelet', col: '#3ddc84', shape: 'blob' },
  { id: 'slimelet', name: 'Слизнячок', tip: 'Осколок слизня.', hp: 18, spd: 125, dmg: 6, r: 10, cost: 0, wave: 99, ai: 'chase', melee: 1, col: '#3ddc84', shape: 'blob' },
  { id: 'shielder', name: 'Щитоносец', tip: 'Щит спереди отражает пули. Заходи сбоку или взрывай.', hp: 90, spd: 65, dmg: 14, r: 17, cost: 5, wave: 8, ai: 'shield', melee: 1, col: '#4dc3ff', shape: 'shield' },
  { id: 'swarm', name: 'Мошка', tip: 'Летит роем. Хороша против неё любая площадь.', hp: 7, spd: 170, dmg: 4, r: 7, cost: 0.4, wave: 9, ai: 'chase', melee: 1, zig: 1, col: '#ff7ae0', shape: 'dot' },
  { id: 'healer', name: 'Жрец', tip: 'Лечит других врагов лучом. Убей первым!', hp: 70, spd: 90, dmg: 0, r: 14, cost: 6, wave: 11, ai: 'healer', col: '#7dffb0', shape: 'cross' },
  { id: 'spawner', name: 'Матка', tip: 'Плодит личинок, пока жива.', hp: 190, spd: 45, dmg: 0, r: 26, cost: 9, wave: 12, ai: 'spawner', col: '#c084fc', shape: 'hex' },
  { id: 'larva', name: 'Личинка', tip: 'Потомство Матки.', hp: 10, spd: 150, dmg: 5, r: 8, cost: 0, wave: 99, ai: 'chase', melee: 1, col: '#c084fc', shape: 'dot' },
  { id: 'sniper', name: 'Снайпер', tip: 'Целится красным лучом. Уйди с линии или за стену.', hp: 45, spd: 75, dmg: 28, r: 13, cost: 6, wave: 13, ai: 'sniper', col: '#ff2e63', shape: 'arrow' },
  { id: 'phantom', name: 'Фантом', tip: 'Невидим, пока не подойдёт вплотную.', hp: 55, spd: 150, dmg: 18, r: 13, cost: 5, wave: 14, ai: 'phantom', melee: 1, col: '#9ad1ff', shape: 'ghost' },
  { id: 'mortar', name: 'Мортира', tip: 'Бьёт навесом через стены — уходи из красных кругов.', hp: 110, spd: 40, dmg: 26, r: 20, cost: 8, wave: 16, ai: 'mortar', col: '#ff8c42', shape: 'oct' },
  { id: 'banner', name: 'Знаменосец', tip: 'Враги в его ауре получают вдвое меньше урона.', hp: 120, spd: 80, dmg: 0, r: 16, cost: 8, wave: 17, ai: 'banner', col: '#ffe066', shape: 'star' },
  { id: 'thief', name: 'Барахольщик', tip: 'Убегает с мешком монет. Успей догнать!', hp: 80, spd: 175, dmg: 0, r: 13, cost: 0, wave: 99, ai: 'thief', col: '#ffd700', shape: 'bag', nocount: 1 },
  // Боссы
  { id: 'colossus', name: 'Колосс', tip: 'Таранит и бьёт по земле. Рывок спасает от ударной волны.', hp: 2000, spd: 85, dmg: 26, r: 44, cost: 0, wave: 99, ai: 'colossus', melee: 1, boss: 1, col: '#ff3b3b', shape: 'boss1' },
  { id: 'hive', name: 'Улей', tip: 'Спирали снарядов и рои мошек. Двигайся по кругу.', hp: 2600, spd: 40, dmg: 20, r: 48, cost: 0, wave: 99, ai: 'hive', boss: 1, col: '#c084fc', shape: 'boss2' },
  { id: 'twinF', name: 'Близнец Пламя', tip: 'Таранит, оставляя огонь. Когда один близнец гибнет — второй звереет.', hp: 1500, spd: 110, dmg: 24, r: 34, cost: 0, wave: 99, ai: 'twinF', melee: 1, boss: 1, col: '#ff7a2b', shape: 'boss3' },
  { id: 'twinI', name: 'Близнец Лёд', tip: 'Стреляет веером льда и замедляет.', hp: 1500, spd: 90, dmg: 18, r: 34, cost: 0, wave: 99, ai: 'twinI', boss: 1, col: '#7ad7ff', shape: 'boss3' },
  { id: 'core', name: 'Страж Ядра', tip: 'Неуязвим, пока целы генераторы. Не попадай под вращающиеся лучи.', hp: 3200, spd: 0, dmg: 24, r: 50, cost: 0, wave: 99, ai: 'core', boss: 1, col: '#b46bff', shape: 'boss4' },
  { id: 'crystal', name: 'Генератор', tip: 'Питает щит Стража. Уничтожь все.', hp: 200, spd: 0, dmg: 0, r: 18, cost: 0, wave: 99, ai: 'static', col: '#b46bff', shape: 'crystal', nocount: 1 },
];
export const EMAP = {};
ENEMIES.forEach((e, i) => { e.idx = i; EMAP[e.id] = e; });
export const BOSS_ORDER = [['colossus'], ['hive'], ['twinF', 'twinI'], ['core']];

// Состояния ИИ (для визуализации у клиента)
export const ST = { NORMAL: 0, WINDUP: 1, CHARGE: 2, STUN: 3, AIM: 4, HIDDEN: 5, FUSE: 6, CAST: 7, VULN: 8, BEAM: 9 };
// Флаги статусов врага в снапшоте
export const EF = { BURN: 1, CHILL: 2, FROZEN: 4, SHOCK: 8, POISON: 16, GUARD: 32, FLASH: 64, SHIELD: 128 };

// Аффиксы элиты
export const AFFIX = [
  null,
  { id: 'fast', name: 'Быстрый', col: '#fff36b', tip: 'Двигается в полтора раза быстрее.' },
  { id: 'armored', name: 'Бронированный', col: '#b8c4d6', tip: 'Обычные пули наносят на 60% меньше. Криты, взрывы и стихии — в полную силу.' },
  { id: 'vampire', name: 'Вампир', col: '#ff3d7f', tip: 'Лечится, когда ранит тебя.' },
  { id: 'volatile', name: 'Взрывной', col: '#ff9d2b', tip: 'Взрывается после смерти.' },
  { id: 'molten', name: 'Огненный', col: '#ff5a1f', tip: 'Оставляет огненный след. Не горит.' },
  { id: 'frost', name: 'Ледяной', col: '#8fe3ff', tip: 'Удары замедляют. Не замерзает.' },
  { id: 'shielded', name: 'Со щитом', col: '#6ba8ff', tip: 'Энергощит восстанавливается. Ток сбивает его мгновенно.' },
];

// ───────────────────────── Реакции стихий ─────────────────────────
export const REACTIONS = [
  { id: 'thermo', name: 'ТЕРМОШОК', col: '#ffffff', tip: 'Огонь + Лёд: мощный мгновенный урон.' },
  { id: 'gas', name: 'ВЗРЫВ ГАЗА', col: '#c8ff3d', tip: 'Огонь + Яд: взрыв по площади.' },
  { id: 'plasma', name: 'ПЛАЗМА', col: '#ff9df0', tip: 'Огонь + Ток: враг получает +40% урона.' },
  { id: 'super', name: 'СВЕРХПРОВОДНИК', col: '#9df3ff', tip: 'Лёд + Ток: молния бьёт по пятерым.' },
  { id: 'para', name: 'ПАРАЛИЧ', col: '#e4ff6b', tip: 'Ток + Яд: враг оглушён.' },
  { id: 'cryst', name: 'КРИСТАЛЛИЗАЦИЯ', col: '#6bffd8', tip: 'Лёд + Яд: мгновенная заморозка.' },
  { id: 'shatter', name: 'РАСКОЛ', col: '#d6f6ff', tip: 'Сильный удар или взрыв по замороженному: урон ×2.5.' },
];
export const RX = { THERMO: 0, GAS: 1, PLASMA: 2, SUPER: 3, PARA: 4, CRYST: 5, SHATTER: 6 };

// ───────────────────────── Перки ─────────────────────────
export const TAGS = {
  power: { name: 'Огневая мощь', need: 3, bonus: '+10% урона', col: '#ff6b6b' },
  tech: { name: 'Техника', need: 3, bonus: '+20% скорость перезарядки', col: '#9fb4ff' },
  mob: { name: 'Мобильность', need: 3, bonus: '+8% скорость, рывок восстанавливается на 15% быстрее', col: '#5ad1ff' },
  vital: { name: 'Живучесть', need: 3, bonus: '+30 здоровья, +1 регенерация', col: '#4dff9a' },
  crit: { name: 'Крит', need: 3, bonus: '+50% критический урон', col: '#ffd23f' },
  luck: { name: 'Удача', need: 3, bonus: 'На выбор дают 4 карты вместо 3', col: '#ffe066' },
  fire: { name: 'Огонь', need: 2, bonus: 'Горение наносит +50% урона', col: '#ff7a2b' },
  ice: { name: 'Лёд', need: 2, bonus: 'Враги замерзают в полтора раза быстрее', col: '#7ad7ff' },
  shock: { name: 'Ток', need: 2, bonus: 'Разряд перескакивает ещё на 2 врагов', col: '#ffe84d' },
  poison: { name: 'Яд', need: 2, bonus: 'Яд наносит +50% урона', col: '#7dff5a' },
  blast: { name: 'Взрыв', need: 2, bonus: '+20% радиус взрывов', col: '#ffb070' },
  team: { name: 'Команда', need: 2, bonus: 'Вся команда получает +1.5 регенерации', col: '#ff9df0' },
  skill: { name: 'Умение', need: 2, bonus: 'Умение восстанавливается на 15% быстрее', col: '#b46bff' },
};
export const RARITY = [
  { name: 'Обычный', col: '#aab4c8', w: 100 },
  { name: 'Редкий', col: '#4da6ff', w: 42 },
  { name: 'Эпический', col: '#c06bff', w: 14 },
  { name: 'Легендарный', col: '#ffb02e', w: 4 },
];
// f(s, n) — модифицирует статы s при n стаках. Перки без f работают через хуки в симуляции (p.perks[id]).
export const PERKS = [
  // — обычные —
  { id: 'dmg', name: 'Тяжёлые пули', desc: '+12% урона', r: 0, max: 5, tags: ['power'], f: (s, n) => { s.dmg *= 1 + 0.12 * n; } },
  { id: 'rate', name: 'Лёгкий спуск', desc: '+10% скорострельности', r: 0, max: 5, tags: ['power'], f: (s, n) => { s.rate *= 1 + 0.1 * n; } },
  { id: 'reload', name: 'Ловкие руки', desc: '+18% скорость перезарядки', r: 0, max: 5, tags: ['tech'], f: (s, n) => { s.reload *= 1 + 0.18 * n; } },
  { id: 'mag', name: 'Большой магазин', desc: '+25% патронов в магазине', r: 0, max: 4, tags: ['tech'], f: (s, n) => { s.mag *= 1 + 0.25 * n; } },
  { id: 'speed', name: 'Кроссовки', desc: '+7% скорость бега', r: 0, max: 5, tags: ['mob'], f: (s, n) => { s.speed *= 1 + 0.07 * n; } },
  { id: 'hp', name: 'Бронежилет', desc: '+20 к здоровью', r: 0, max: 6, tags: ['vital'], f: (s, n) => { s.hp += 20 * n; } },
  { id: 'regen', name: 'Регенерация', desc: '+1 здоровья в секунду', r: 0, max: 4, tags: ['vital'], f: (s, n) => { s.regen += n; } },
  { id: 'crit', name: 'Меткий глаз', desc: '+7% шанс крита', r: 0, max: 5, tags: ['crit'], f: (s, n) => { s.crit += 0.07 * n; } },
  { id: 'critmul', name: 'Слабые места', desc: '+35% критический урон', r: 0, max: 4, tags: ['crit'], f: (s, n) => { s.critMul += 0.35 * n; } },
  { id: 'pickup', name: 'Магнит', desc: '+50% радиус подбора', r: 0, max: 3, tags: ['luck'], f: (s, n) => { s.pickup *= 1 + 0.5 * n; } },
  { id: 'coin', name: 'Жадность', desc: '+12% монет', r: 0, max: 5, tags: ['luck'], f: (s, n) => { s.coin *= 1 + 0.12 * n; } },
  { id: 'dashcd', name: 'Лёгкие ноги', desc: 'Рывок восстанавливается на 15% быстрее', r: 0, max: 4, tags: ['mob'], f: (s, n) => { s.dashCd *= Math.pow(0.85, n); } },
  { id: 'barrel', name: 'Длинный ствол', desc: '+20% скорость и дальность пуль', r: 0, max: 3, tags: ['tech'], f: (s, n) => { s.bspeed *= 1 + 0.2 * n; } },
  { id: 'armor', name: 'Толстая кожа', desc: '−7% получаемого урона', r: 0, max: 5, tags: ['vital'], f: (s, n) => { s.armor *= Math.pow(0.93, n); } },
  // — редкие —
  { id: 'pierce', name: 'Бронебойные', desc: 'Пули пробивают ещё одного врага', r: 1, max: 3, tags: ['power'], f: (s, n) => { s.pierce += n; } },
  { id: 'bounce', name: 'Рикошет', desc: 'Пули отскакивают от стен (+1 раз)', r: 1, max: 3, tags: ['tech'], f: (s, n) => { s.bounce += n; } },
  { id: 'fire', name: 'Зажигательные', desc: '+15% шанс поджечь врага', r: 1, max: 3, tags: ['fire'], f: (s, n) => { s.el[1] += 0.15 * n; } },
  { id: 'ice', name: 'Криопатроны', desc: '+15% шанс охладить врага', r: 1, max: 3, tags: ['ice'], f: (s, n) => { s.el[2] += 0.15 * n; } },
  { id: 'shock', name: 'Электропатроны', desc: '+15% шанс ударить током', r: 1, max: 3, tags: ['shock'], f: (s, n) => { s.el[3] += 0.15 * n; } },
  { id: 'poison', name: 'Отравленные пули', desc: '+15% шанс отравить врага', r: 1, max: 3, tags: ['poison'], f: (s, n) => { s.el[4] += 0.15 * n; } },
  { id: 'vamp', name: 'Вампиризм', desc: '+1.5 здоровья за убийство', r: 1, max: 3, tags: ['vital'], f: (s, n) => { s.vamp += 1.5 * n; } },
  { id: 'thorns', name: 'Шипы', desc: 'Ударивший тебя враг получает урон', r: 1, max: 3, tags: ['vital'], f: (s, n) => { s.thorns += 25 * n; } },
  { id: 'ram', name: 'Таран', desc: 'Рывок сквозь врагов ранит и отбрасывает их', r: 1, max: 3, tags: ['mob'] },
  { id: 'roll', name: 'Перекат', desc: 'Рывок досылает 30% магазина', r: 1, max: 2, tags: ['mob', 'tech'] },
  { id: 'bigboom', name: 'Большой бум', desc: '+25% радиус взрывов', r: 1, max: 3, tags: ['blast'], f: (s, n) => { s.exR *= 1 + 0.25 * n; } },
  { id: 'tnt', name: 'Тротил', desc: '+30% урон взрывов', r: 1, max: 3, tags: ['blast'], f: (s, n) => { s.exD *= 1 + 0.3 * n; } },
  { id: 'grenadier', name: 'Гренадёр', desc: '+1 граната в запасе и каждую волну', r: 1, max: 2, tags: ['blast'], f: (s, n) => { s.gren += n; } },
  { id: 'first', name: 'Первый выстрел', desc: 'Первая пуля после перезарядки бьёт ×3', r: 1, max: 1, tags: ['crit'] },
  { id: 'last', name: 'Последний патрон', desc: 'Последняя пуля в магазине бьёт ×3', r: 1, max: 1, tags: ['tech'] },
  { id: 'catalyst', name: 'Катализатор', desc: 'Стихийные эффекты и реакции +35% урона', r: 1, max: 3, tags: ['fire', 'ice', 'shock', 'poison'], f: (s, n) => { s.statusPow *= 1 + 0.35 * n; } },
  { id: 'fieldmedic', name: 'Полевой медик', desc: 'Поднимаешь вдвое быстрее, поднятый получает больше здоровья', r: 1, max: 1, tags: ['team'], f: (s) => { s.revive *= 2; } },
  { id: 'commander', name: 'Командир', desc: 'Союзники рядом наносят +12% урона', r: 1, max: 2, tags: ['team'] },
  { id: 'potluck', name: 'Общий котёл', desc: 'Подобранные аптечки лечат и союзников', r: 1, max: 1, tags: ['team'] },
  { id: 'abilcd', name: 'Быстрая зарядка', desc: 'Умение восстанавливается на 15% быстрее', r: 1, max: 3, tags: ['skill'], f: (s, n) => { s.abilCd *= Math.pow(0.85, n); } },
  { id: 'abilpow', name: 'Усилитель', desc: '+25% сила и длительность умения', r: 1, max: 3, tags: ['skill'], f: (s, n) => { s.abilPow *= 1 + 0.25 * n; } },
  { id: 'berserk', name: 'Берсерк', desc: 'Чем меньше здоровья, тем больше урон (до +40%)', r: 1, max: 2, tags: ['power', 'vital'] },
  { id: 'flow', name: 'В ударе', desc: 'Серия убийств даёт урон: +1% за каждые 3 (до +25%)', r: 1, max: 1, tags: ['luck'] },
  { id: 'adrenal', name: 'Адреналин', desc: 'Убийство даёт +20% скорости на 2 сек', r: 1, max: 1, tags: ['mob'] },
  // — эпические —
  { id: 'multi', name: 'Двойной выстрел', desc: '+1 снаряд за выстрел, −15% урона', r: 2, max: 2, tags: ['power'], f: (s, n) => { s.multi += n; s.dmg *= Math.pow(0.85, n); } },
  { id: 'orbit', name: 'Орбитальные клинки', desc: 'Вокруг тебя кружат 2 клинка (+1 за стак)', r: 2, max: 3, tags: ['tech'] },
  { id: 'exrounds', name: 'Разрывные', desc: 'Каждый 6-й выстрел взрывается', r: 2, max: 1, tags: ['blast'] },
  { id: 'chainkill', name: 'Цепная реакция', desc: 'Убитые тобой враги взрываются', r: 2, max: 1, tags: ['blast'] },
  { id: 'eshield', name: 'Энергощит', desc: 'Щит на 30 урона, восстанавливается вне боя', r: 2, max: 2, tags: ['vital'], f: (s, n) => { s.shield += 30 * n; } },
  { id: 'dash2', name: 'Двойной рывок', desc: '+1 заряд рывка', r: 2, max: 2, tags: ['mob'], f: (s, n) => { s.dashN += n; } },
  { id: 'trail', name: 'Огненный след', desc: 'Рывок оставляет полосу огня', r: 2, max: 1, tags: ['fire', 'mob'] },
  { id: 'frostaura', name: 'Морозная аура', desc: 'Враги рядом с тобой постепенно замерзают', r: 2, max: 1, tags: ['ice'] },
  { id: 'static', name: 'Статика', desc: 'Бег копит заряд: после 400 шагов выстрел бьёт цепной молнией', r: 2, max: 1, tags: ['shock'] },
  { id: 'plague', name: 'Чума', desc: 'Яд замедляет и после смерти перекидывается на соседей', r: 2, max: 1, tags: ['poison'] },
  { id: 'pyro', name: 'Пироман', desc: 'Горящие враги получают +25% урона, огонь перекидывается после смерти', r: 2, max: 1, tags: ['fire'] },
  { id: 'exec', name: 'Палач', desc: 'Враги с здоровьем ниже 15% умирают сразу (кроме боссов)', r: 2, max: 1, tags: ['crit'] },
  { id: 'reloader', name: 'Мастер перезарядки', desc: 'Идеальная перезарядка даёт +40% урона вместо +15%', r: 2, max: 1, tags: ['tech'] },
  { id: 'scav', name: 'Мародёр', desc: 'Бонусы и аптечки выпадают вдвое чаще', r: 2, max: 1, tags: ['luck'] },
  { id: 'drone', name: 'Дрон-напарник', desc: 'Летает рядом и стреляет по врагам', r: 2, max: 2, tags: ['tech'] },
  // — легендарные —
  { id: 'second', name: 'Второе дыхание', desc: 'Раз за волну смертельный удар вместо этого лечит до 50% и отбрасывает врагов', r: 3, max: 1, tags: ['vital'] },
  { id: 'glass', name: 'Стеклянная пушка', desc: '+60% урона, −35% здоровья', r: 3, max: 1, tags: ['power'], f: (s) => { s.dmg *= 1.6; s.hpMul *= 0.65; } },
  { id: 'mirror', name: 'Зеркальный рывок', desc: 'Рывок отражает вражеские снаряды обратно', r: 3, max: 1, tags: ['mob', 'skill'] },
  { id: 'echo', name: 'Эхо', desc: 'Умение восстанавливается на 40% быстрее', r: 3, max: 1, tags: ['skill'], f: (s) => { s.abilCd *= 0.6; } },
  { id: 'midas', name: 'Мидас', desc: '+1% урона за каждые 50 монет в кармане (до +40%)', r: 3, max: 1, tags: ['luck'] },
  { id: 'elemental', name: 'Повелитель стихий', desc: '+6% шанс каждой стихии, реакции вдвое сильнее', r: 3, max: 1, tags: ['fire', 'ice', 'shock', 'poison'], f: (s) => { for (let i = 1; i <= 4; i++) s.el[i] += 0.06; s.rxPow *= 2; } },
  { id: 'storm', name: 'Свинцовый шторм', desc: '+40% скорострельности, но разброс больше', r: 3, max: 1, tags: ['power'], f: (s) => { s.rate *= 1.4; s.spread *= 1.5; } },
];
export const PMAP = {};
PERKS.forEach((p) => { PMAP[p.id] = p; });

export function baseStats() {
  return {
    dmg: 1, rate: 1, reload: 1, mag: 1, speed: 1, hp: 100, hpMul: 1, regen: 0, crit: 0.05, critMul: 2,
    pickup: 1, coin: 1, dashCd: 1, dashN: 1, bspeed: 1, armor: 1, pierce: 0, bounce: 0, multi: 0, spread: 1,
    el: [0, 0, 0, 0, 0], vamp: 0, thorns: 0, exR: 1, exD: 1, gren: 0, statusPow: 1, rxPow: 1, revive: 1,
    abilCd: 1, abilPow: 1, shield: 0, price: 1, cards: 3, burnMul: 1, poisMul: 1, iceMul: 1, chainAdd: 0, teamRegen: 0,
  };
}
// Считает итоговые статы игрока из класса, перков, наборов и талантов
export function computeStats(cls, perks, talents) {
  const s = baseStats();
  const c = CLASSES[cls];
  s.hp = c.hp; s.speed = c.speed;
  if (cls === 'assault') s.dmg *= 1.1;
  if (cls === 'medic') { s.revive *= 2; s.regen += 0.5; }
  if (cls === 'engineer') s.price *= 0.85;
  if (cls === 'scout') { s.crit += 0.1; s.dashN += 1; }
  if (cls === 'guardian') s.armor *= 0.85;
  if (cls === 'pyro') s.el[1] += 0.2;
  if (cls === 'demo') { s.gren += 1; s.exR *= 1.2; }
  const t = talents || {};
  s.hp += 5 * (t.hp || 0);
  s.dmg *= 1 + 0.03 * (t.dmg || 0);
  s.price *= 1 - 0.04 * (t.price || 0);
  s.speed *= 1 + 0.015 * (t.speed || 0);
  for (const id in perks) { const pk = PMAP[id]; if (pk && pk.f) pk.f(s, perks[id]); }
  const sets = activeSets(perks);
  if (sets.power) s.dmg *= 1.1;
  if (sets.tech) s.reload *= 1.2;
  if (sets.mob) { s.speed *= 1.08; s.dashCd *= 0.85; }
  if (sets.vital) { s.hp += 30; s.regen += 1; }
  if (sets.crit) s.critMul += 0.5;
  if (sets.luck) s.cards = 4;
  if (sets.fire) s.burnMul *= 1.5;
  if (sets.ice) s.iceMul *= 1.5;
  if (sets.shock) s.chainAdd += 2;
  if (sets.poison) s.poisMul *= 1.5;
  if (sets.blast) s.exR *= 1.2;
  if (sets.team) s.teamRegen = 1.5;
  if (sets.skill) s.abilCd *= 0.85;
  s.hp = Math.round(s.hp * s.hpMul);
  return s;
}
export function tagCounts(perks) {
  const c = {};
  for (const id in perks) { const pk = PMAP[id]; if (pk) for (const t of pk.tags) c[t] = (c[t] || 0) + 1; }
  return c;
}
export function activeSets(perks) {
  const c = tagCounts(perks), a = {};
  for (const t in c) if (c[t] >= TAGS[t].need) a[t] = true;
  return a;
}

// ───────────────────────── Подбираемые бонусы ─────────────────────────
// 0 — монеты, 1 — аптечка, далее временные бонусы (действуют на всю команду)
export const PICKUPS = [
  { id: 'coin', name: 'Монеты', col: '#ffd23f' },
  { id: 'health', name: 'Аптечка', col: '#4dff9a', icon: '✚' },
  { id: 'quad', name: 'ЯРОСТЬ: урон ×2', col: '#ff4d6d', icon: '⚡', dur: 10 },
  { id: 'haste', name: 'УСКОРЕНИЕ', col: '#5ad1ff', icon: '»', dur: 10 },
  { id: 'invuln', name: 'НЕУЯЗВИМОСТЬ', col: '#ffe066', icon: '⛨', dur: 6 },
  { id: 'ammo', name: 'БЕСКОНЕЧНЫЙ МАГАЗИН', col: '#ffb070', icon: '∞', dur: 10 },
  { id: 'nuke', name: 'БОМБА', col: '#ff9d2b', icon: '☢' },
  { id: 'freeze', name: 'ЗАМОРОЗКА', col: '#7ad7ff', icon: '❄' },
  { id: 'magnet', name: 'МАГНИТ', col: '#c06bff', icon: '◎' },
];
export const BUFF = { QUAD: 1, HASTE: 2, INVULN: 4, AMMO: 8, ABIL: 16, DASH: 32, PERFECT: 64, SLOW: 128, BURN: 256, CHARGED: 512 };

// Объекты на карте
export const PROPS = [
  { id: 'barrel', name: 'Бочка', col: '#ff5a2b', hp: 20, r: 15, el: 1 },
  { id: 'cryo', name: 'Криобаллон', col: '#7ad7ff', hp: 20, r: 15, el: 2 },
  { id: 'volt', name: 'Батарея', col: '#ffe84d', hp: 20, r: 15, el: 3 },
  { id: 'toxic', name: 'Токсичная бочка', col: '#7dff5a', hp: 20, r: 15, el: 4 },
  { id: 'crate', name: 'Ящик', col: '#c9a26b', hp: 30, r: 16, el: 0 },
  { id: 'drop', name: 'Груз', col: '#ffd23f', hp: 0, r: 20, el: 0 },
  { id: 'altar', name: 'Алтарь', col: '#c06bff', hp: 0, r: 22, el: 0 },
];
export const PROP = { BARREL: 0, CRYO: 1, VOLT: 2, TOXIC: 3, CRATE: 4, DROP: 5, ALTAR: 6 };

// Зоны на земле
export const ZONE = { HEAL: 0, DOME: 1, FIRE: 2, POISON: 3, FROST: 4, BEACON: 5, EFIRE: 6 };

// ───────────────────────── Мутации волн ─────────────────────────
export const MUTATIONS = [
  { id: 'fog', name: 'Туман', desc: 'Видно только вблизи' },
  { id: 'horde', name: 'Орда', desc: 'Врагов почти вдвое больше, но они слабее', count: 1.8, hp: 0.55 },
  { id: 'elite', name: 'Элитный отряд', desc: 'Мало врагов, но все — элита', count: 0.4, allElite: 1 },
  { id: 'blood', name: 'Кровавая луна', desc: 'Враги быстрее, монет вдвое больше', spd: 1.25, coin: 2 },
  { id: 'volatile', name: 'Нестабильность', desc: 'Все враги взрываются после смерти' },
  { id: 'giant', name: 'Гиганты', desc: 'Враги крупнее, толще и медленнее', count: 0.6, hp: 1.9, spd: 0.8, size: 1.3 },
  { id: 'meteor', name: 'Метеоритный дождь', desc: 'С неба падают метеоры — следи за красными кругами' },
  { id: 'regen', name: 'Живучие', desc: 'Враги восстанавливают здоровье' },
  { id: 'gold', name: 'Золотая лихорадка', desc: 'Больше монет и трое барахольщиков', coin: 1.5 },
];

// Пакты алтаря: проклятие на следующую волну в обмен на награду
export const CURSES = [
  { id: 'hp', text: 'у врагов +40% здоровья' },
  { id: 'spd', text: 'враги на 25% быстрее' },
  { id: 'elite', text: 'гораздо больше элиты' },
  { id: 'frail', text: 'вы получаете +40% урона' },
  { id: 'count', text: 'врагов на 40% больше' },
  { id: 'noheal', text: 'лечение не работает' },
];
export const BOONS = [
  { id: 'coins', text: 'куча монет' },
  { id: 'perk', text: 'эпический перк' },
  { id: 'vital', text: 'полное лечение и +15 к здоровью навсегда' },
  { id: 'up', text: 'бесплатное улучшение оружия в руках' },
];
export const OBJECTIVES = [
  { id: 'beacon', name: 'МАЯК', desc: 'Стой в зоне маяка, пока он не зарядится' },
  { id: 'hunt', name: 'ОХОТА', desc: 'Убей отмеченную цель, пока она не сбежала' },
  { id: 'drop', name: 'ГРУЗ', desc: 'Доберись до груза и вскрой его (E)' },
];

// Товары магазина
export const ITEMS = [
  { id: 'heal', name: 'Аптечка', desc: 'Восстанавливает 50% здоровья', cost: 30, icon: '✚' },
  { id: 'gren', name: 'Граната', desc: '+1 граната (G)', cost: 25, icon: '●' },
  { id: 'plate', name: 'Бронепластина', desc: '+25 брони (поглощает урон, максимум 50)', cost: 40, icon: '⛨' },
  { id: 'defib', name: 'Дефибриллятор', desc: 'Один раз сам поднимет тебя на ноги', cost: 150, icon: '♥' },
];

// ───────────────────────── Мета-прогрессия ─────────────────────────
export const TALENTS = [
  { id: 'hp', name: 'Закалка', desc: '+5 здоровья за уровень', max: 5, cost: [3, 6, 10, 15, 22] },
  { id: 'dmg', name: 'Оружейник', desc: '+3% урона за уровень', max: 5, cost: [4, 8, 13, 19, 27] },
  { id: 'coins', name: 'Заначка', desc: '+30 монет на старте за уровень', max: 5, cost: [3, 6, 10, 15, 22] },
  { id: 'price', name: 'Торгаш', desc: '−4% цены в магазине за уровень', max: 4, cost: [5, 10, 16, 24] },
  { id: 'speed', name: 'Выносливость', desc: '+1.5% скорость за уровень', max: 4, cost: [4, 8, 13, 19] },
  { id: 'gren', name: 'Подсумок', desc: '+1 граната на старте', max: 2, cost: [6, 14] },
  { id: 'reroll', name: 'Чутьё', desc: '+1 бесплатная замена карт за забег', max: 3, cost: [5, 11, 18] },
  { id: 'life', name: 'Запасная жизнь', desc: 'Начинаешь забег с дефибриллятором', max: 1, cost: [30] },
  { id: 'pick', name: 'Фора', desc: 'Начинаешь забег с одним перком на выбор', max: 1, cost: [40] },
];
export const THREATS = [
  { name: 'Учения', desc: 'Обычная сложность' },
  { name: 'Тревога', desc: 'Враги крепче и злее. +25% ядер' },
  { name: 'Осада', desc: 'Больше элиты и мутаций. +50% ядер' },
  { name: 'Прорыв', desc: 'Для собранных команд. +75% ядер' },
  { name: 'Катастрофа', desc: 'Больно. +100% ядер' },
  { name: 'Конец света', desc: 'Удачи. +150% ядер' },
];
// Достижения: s — накопленная статистика игрока (meta.stats)
export const ACHIEVEMENTS = [
  { id: 'wave5', name: 'Боевое крещение', desc: 'Пройти 5-ю волну', cores: 3, test: (s) => s.bestWave >= 5, unlock: 'Гранатомёт' },
  { id: 'wave10', name: 'Ветеран', desc: 'Пройти 10-ю волну', cores: 6, test: (s) => s.bestWave >= 10, unlock: 'Класс «Разведчик», Игломёт' },
  { id: 'wave15', name: 'Несгибаемый', desc: 'Пройти 15-ю волну', cores: 10, test: (s) => s.bestWave >= 15, unlock: 'Лазер' },
  { id: 'wave20', name: 'Волнорез', desc: 'Пройти 20-ю волну', cores: 15, test: (s) => s.bestWave >= 20 },
  { id: 'wave30', name: 'Легенда', desc: 'Пройти 30-ю волну', cores: 30, test: (s) => s.bestWave >= 30 },
  { id: 'kills300', name: 'Разминка', desc: 'Убить 300 врагов', cores: 2, test: (s) => s.kills >= 300, unlock: 'Револьвер' },
  { id: 'kills1500', name: 'Чистильщик', desc: 'Убить 1500 врагов', cores: 5, test: (s) => s.kills >= 1500, unlock: 'Дискомёт' },
  { id: 'kills3000', name: 'Мясорубка', desc: 'Убить 3000 врагов', cores: 8, test: (s) => s.kills >= 3000, unlock: 'Миниган' },
  { id: 'kills10000', name: 'Геноцид', desc: 'Убить 10 000 врагов', cores: 20, test: (s) => s.kills >= 10000 },
  { id: 'boss1', name: 'Давид и Голиаф', desc: 'Убить босса', cores: 3, test: (s) => s.bosses >= 1 },
  { id: 'boss3', name: 'Охотник на боссов', desc: 'Убить 3 боссов', cores: 6, test: (s) => s.bosses >= 3, unlock: 'Тесла-пушка' },
  { id: 'boss4', name: 'Гроза титанов', desc: 'Убить 6 боссов', cores: 10, test: (s) => s.bosses >= 6, unlock: 'Класс «Подрывник»' },
  { id: 'allboss', name: 'Полный круг', desc: 'Убить Стража Ядра', cores: 15, test: (s) => s.coreKills >= 1 },
  { id: 'tank', name: 'Живой щит', desc: 'Получить суммарно 2500 урона', cores: 4, test: (s) => s.taken >= 2500, unlock: 'Класс «Страж»' },
  { id: 'react10', name: 'Лаборант', desc: 'Вызвать 10 стихийных реакций', cores: 3, test: (s) => s.reactions >= 10, unlock: 'Криомёт' },
  { id: 'react25', name: 'Алхимик', desc: 'Вызвать 60 стихийных реакций', cores: 6, test: (s) => s.reactions >= 60, unlock: 'Класс «Пиромант»' },
  { id: 'rxall', name: 'Таблица Менделеева', desc: 'Открыть все 7 реакций', cores: 10, test: (s, m) => Object.keys(m.codex.rx).length >= 7 },
  { id: 'combo50', name: 'В потоке', desc: 'Серия из 50 убийств', cores: 4, test: (s) => s.bestCombo >= 50 },
  { id: 'combo150', name: 'Неудержимый', desc: 'Серия из 150 убийств', cores: 10, test: (s) => s.bestCombo >= 150 },
  { id: 'perfect30', name: 'Ловкость рук', desc: '30 идеальных перезарядок', cores: 4, test: (s) => s.perfect >= 30 },
  { id: 'revive10', name: 'Своих не бросаем', desc: 'Поднять союзников 10 раз', cores: 6, test: (s) => s.revives >= 10 },
  { id: 'obj10', name: 'Сверх плана', desc: 'Выполнить 10 дополнительных задач', cores: 6, test: (s) => s.objectives >= 10 },
  { id: 'pact5', name: 'Сделка с дьяволом', desc: 'Заключить 5 пактов у алтаря', cores: 5, test: (s) => s.pacts >= 5 },
  { id: 'thief3', name: 'Держи вора', desc: 'Поймать 3 барахольщиков', cores: 4, test: (s) => s.thieves >= 3 },
  { id: 'evo', name: 'Эволюция', desc: 'Улучшить оружие до максимума', cores: 4, test: (s) => s.evos >= 1 },
  { id: 'set3', name: 'Комплект', desc: 'Собрать 3 набора перков за один забег', cores: 6, test: (s) => s.bestSets >= 3 },
  { id: 'legend', name: 'Коллекционер', desc: 'Взять 5 легендарных перков', cores: 6, test: (s) => s.legends >= 5 },
  { id: 'coop', name: 'Плечом к плечу', desc: 'Пройти 10 волн в команде', cores: 6, test: (s) => s.coopWaves >= 10 },
  { id: 'threat2', name: 'Повышаем ставки', desc: 'Пройти 10 волн на угрозе «Осада»', cores: 12, test: (s, m) => m.threatMax >= 3 },
  { id: 'threat5', name: 'Конец света отменяется', desc: 'Пройти 10 волн на угрозе «Конец света»', cores: 40, test: (s, m) => (m.threatBest[5] || 0) >= 10 },
];
// Что по умолчанию закрыто и каким достижением открывается
export function unlockedWeapons(ach) {
  return WEAPONS.filter((w) => !w.unlock || ach[w.unlock]).map((w) => w.id);
}
export function classUnlocked(cls, ach) { const u = CLASSES[cls].unlock; return !u || !!ach[u]; }

// Подсказки (показываются один раз)
export const TIPS = {
  move: 'WASD — бег · ЛКМ — огонь · ПРОБЕЛ — рывок (во время рывка ты неуязвим)',
  reload: 'Во время перезарядки нажми R ещё раз, когда бегунок в зелёной зоне — идеальная перезарядка даст бонус к урону',
  shop: 'Передышка! B — магазин · F — «готов», чтобы не ждать таймер',
  perk: 'Новый уровень команды! Нажми C и выбери перк. Перки с одинаковыми метками складываются в наборы',
  revive: 'Союзник упал! Подойди и удерживай E, чтобы поднять',
  downed: 'Ты ранен. Ползи к союзникам — они могут тебя поднять',
  barrel: 'Бочки взрываются от выстрелов. Цвет бочки — стихия взрыва',
  abil: 'Q — умение класса · G — граната · колёсико или 1/2 — смена оружия',
  elem: 'Стихии сочетаются! Попробуй ударить током замёрзшего или поджечь отравленного',
  elite: 'Враг с цветным кольцом — элита. Он крепче, но из него падают бонусы',
  altar: 'Алтарь предлагает пакт: проклятие на следующую волну в обмен на награду. Удерживай E, чтобы согласиться',
  boss: 'Босс! Следи за красными метками — они показывают, куда придётся удар',
  combo: 'Убивай без пауз — серия увеличивает количество монет',
  objective: 'Дополнительная задача! Она необязательна, но за неё дают награду',
  hazard: 'Светящиеся лужи опасны и для тебя, и для врагов — заманивай их туда',
};
