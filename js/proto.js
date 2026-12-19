// Формат снапшота: [u32 длина JSON][JSON: общее состояние, игроки, события][u16 N][N × 14 байт врагов]
import { ST, EF, WMAP, CLASSES, BUFF } from './data.js';
import { DASH_CD } from './sim.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const ESZ = 14;
const PHASES = ['inter', 'wave', 'over'];
const A2B = 256 / (Math.PI * 2);

function packPlayer(sim, p) {
  const w = p.weapons[p.cur], c = CLASSES[p.cls].abil;
  let fl = 0;
  if (p.bq > 0) fl |= BUFF.QUAD; if (p.bh > 0) fl |= BUFF.HASTE; if (p.bi > 0 || p.invT > 0.3) fl |= BUFF.INVULN; if (p.ba > 0) fl |= BUFF.AMMO;
  if (p.abilT > 0) fl |= BUFF.ABIL; if (p.dashT > 0) fl |= BUFF.DASH; if (p.perfect) fl |= BUFF.PERFECT; if (p.slowT > 0) fl |= BUFF.SLOW;
  if (p.perks.static && p.moved >= 400) fl |= BUFF.CHARGED;
  const maxBuff = Math.max(p.bq, p.bh, p.bi, p.ba, 0);
  return [
    p.id, Math.round(p.x), Math.round(p.y), Math.round(p.aim * 100) / 100, Math.ceil(p.hp), p.maxHp, Math.ceil(p.shield + p.plate), p.state,
    WMAP[w.id].idx, w.ammo, w.mag, p.reloadT > 0 ? Math.round((1 - p.reloadT / p.reloadDur) * 100) : -1,
    p.dashN, p.dashN >= p.st.dashN ? 0 : Math.round(clamp01(p.dashCd / (DASH_CD * p.st.dashCd)) * 100),
    p.abilCd > 0 ? Math.round(clamp01(p.abilCd / (c.cd * p.st.abilCd)) * 100) : 0,
    fl, p.coins, p.grenades, p.kills, Math.round(p.use * 100),
    p.state === 1 ? Math.round(Math.max(p.bleed / 25, 0) * 100) : 0, p.pickQ.length, p.ready ? 1 : 0, Math.round(sim.moveSpeed(p)),
    p.perks.orbit ? p.perks.orbit + 1 : 0, p.perks.drone ? 1 : 0, p.st.dashN, Math.round(maxBuff * 10), Math.round(p.revAuto * 100), w.lvl,
  ];
}
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export function unpackPlayer(a) {
  return {
    id: a[0], x: a[1], y: a[2], aim: a[3], hp: a[4], maxHp: a[5], shield: a[6], state: a[7], w: a[8], ammo: a[9], mag: a[10], reload: a[11],
    dashN: a[12], dashCd: a[13], abilCd: a[14], fl: a[15], coins: a[16], gren: a[17], kills: a[18], use: a[19], bleed: a[20], picks: a[21],
    ready: a[22], spd: a[23], orbit: a[24], drone: a[25], dashMax: a[26], buffT: a[27], revAuto: a[28], wlvl: a[29],
  };
}

export function encodeSnapshot(sim, events) {
  const o = sim.obj;
  const json = {
    k: sim.tick,
    g: [
      PHASES.indexOf(sim.phase), sim.wave, Math.ceil(Math.max(0, sim.timer)), sim.phase === 'wave' ? sim.countLeft() : 0,
      sim.combo, Math.round(clamp01(sim.comboT / 3.2) * 100), sim.level, Math.round((sim.xp / sim.xpNeed()) * 100),
      sim.mutIdx, sim.sector, Math.round(sim.time * 100) / 100,
      o ? [o.kind, o.x | 0, o.y | 0, Math.round(o.prog * 100), o.state] : 0,
      sim.pendingSector ? 1 : 0,
    ],
    p: sim.players.map((p) => packPlayer(sim, p)),
    a: sim.allies.map((a) => [a.id, a.kind, a.x | 0, a.y | 0, Math.round(a.ang * 100) / 100, Math.round((a.hp / a.maxHp) * 100), a.p.id]),
    e: events,
  };
  const jb = enc.encode(JSON.stringify(json));
  const es = sim.enemies;
  let n = 0; for (const e of es) if (!e.dead) n++;
  const buf = new ArrayBuffer(4 + jb.length + 2 + n * ESZ);
  const dv = new DataView(buf);
  dv.setUint32(0, jb.length, true);
  new Uint8Array(buf, 4, jb.length).set(jb);
  let off = 4 + jb.length;
  dv.setUint16(off, n, true); off += 2;
  for (const e of es) {
    if (e.dead) continue;
    let fl = 0;
    if (e.burn > 0) fl |= EF.BURN; if (e.cold > 15) fl |= EF.CHILL; if (e.frz > 0) fl |= EF.FROZEN; if (e.shock > 0 || e.plasma > 0) fl |= EF.SHOCK;
    if (e.pois > 0) fl |= EF.POISON; if (e.guard > 0) fl |= EF.GUARD; if (e.flash > 0) fl |= EF.FLASH; if (e.sh > 0 || e.inv) fl |= EF.SHIELD;
    dv.setUint16(off, e.id, true);
    dv.setUint8(off + 2, e.type);
    dv.setUint16(off + 3, clamp16(e.x * 8), true);
    dv.setUint16(off + 5, clamp16(e.y * 8), true);
    dv.setUint8(off + 7, (e.ang * A2B) & 255);
    dv.setUint8(off + 8, Math.max(e.hp > 0 ? 1 : 0, Math.round(clamp01(e.hp / e.maxHp) * 255)));
    dv.setUint8(off + 9, fl);
    dv.setUint8(off + 10, e.affix | (e.marked ? 128 : 0) | (e.rage ? 64 : 0));
    dv.setUint8(off + 11, e.stun > 0 && e.frz <= 0 ? ST.STUN : e.st);
    dv.setUint16(off + 12, e.aux & 65535, true);
    off += ESZ;
  }
  return buf;
}
const clamp16 = (v) => (v < 0 ? 0 : v > 65535 ? 65535 : v | 0);

export function decodeSnapshot(buf) {
  const dv = new DataView(buf);
  const jl = dv.getUint32(0, true);
  const json = JSON.parse(dec.decode(new Uint8Array(buf, 4, jl)));
  let off = 4 + jl;
  const n = dv.getUint16(off, true); off += 2;
  const en = new Array(n);
  for (let i = 0; i < n; i++) {
    const af = dv.getUint8(off + 10);
    en[i] = {
      id: dv.getUint16(off, true), type: dv.getUint8(off + 2), x: dv.getUint16(off + 3, true) / 8, y: dv.getUint16(off + 5, true) / 8,
      ang: dv.getUint8(off + 7) / A2B, hp: dv.getUint8(off + 8) / 255, fl: dv.getUint8(off + 9), affix: af & 15, marked: (af & 128) !== 0, rage: (af & 64) !== 0,
      st: dv.getUint8(off + 11), aux: dv.getUint16(off + 12, true),
    };
    off += ESZ;
  }
  json.en = en;
  return json;
}
export { PHASES };
