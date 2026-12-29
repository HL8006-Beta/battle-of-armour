/* ==========================================================================
   Battle of Armour — Per-Tank 50-Char Base62 Preset Codes & Armor History
   WARNING: NEVER reorder or delete entries in the locked lookup arrays below!
            ONLY append new IDs at the end in future updates so existing
            saved Base62 preset codes remain permanently backwards-compatible.
   ========================================================================== */

import { ProfanityFilter } from './account.js';

const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// PERMANENTLY LOCKED LOOKUP TABLES — APPEND ONLY!
export const LOCKED_TANKS = Object.freeze([
  'm1a2',        // 0
  't90a',        // 1
  'leopard2a7',  // 2
  'challenger2', // 3
  'type99a'      // 4
]);

export const LOCKED_CAMOS = Object.freeze([
  'factory', 'desert', 'woodland', 'arctic', 'urban',
  'vanguard', 't99_digital', 't99_olive', 't99_arid'
]);

export const LOCKED_TRACKS = Object.freeze([
  'composite_rubber', 'standard_padded', 'wide_mud_sand', 'armoured_link'
]);

export const LOCKED_CANNONS = Object.freeze([
  'cn_76_l62_auto', 'cn_90_l52_cock', 'cn_100_l56_rifled', 'cn_105_l52_m68',
  'cn_120_l30_short', 'cn_120_l44_smooth', 'cn_120_l55_rifled', 'cn_120_l55_smooth',
  'cn_125_l48_smooth', 'cn_130_l51_heavy'
]);

export const LOCKED_SECONDARIES = Object.freeze([
  'mg_762_m240', 'mg_762_twin', 'mg_556_rotary', 'hmg_127_m2hb', 'hmg_127_kord',
  'hmg_127_twin', 'ac_20_rh202', 'ac_20_m693', 'ac_30_mk44', 'ac_30_2a42'
]);

export const LOCKED_SMOKES = Object.freeze([
  'smoke_default', 'smoke_heat', 'smoke_wide', 'smoke_deep', 'smoke_high'
]);

export const LOCKED_EQUIP = Object.freeze([
  '', 'rammer', 'stabilizer', 'optics', 'spall', 'camonet'
]);

export const LOCKED_CONS = Object.freeze([
  '', 'small_repair', 'small_firstaid', 'manual_ext', 'fuel_ration', 'smoke_canister',
  'track_patch', 'breech_oil', 'spotting_optics', 'large_repair', 'large_firstaid',
  'auto_ext', 'high_octane', 'combat_rations', 'adrenaline'
]);

export const LOCKED_ARMOR_PARTS = Object.freeze([
  '',
  'rect_steel', 'rect_composite', 'rect_era', 'rect_wood', 'rect_sandbag', 'rect_rubber',
  'wedge_steel', 'wedge_composite', 'wedge_era', 'wedge_wood', 'wedge_sandbag', 'wedge_rubber'
]);

export const GENERIC_ARMOR_ZONES = Object.freeze([
  'lower_front', 'front_hull', 'front_turret', 'side_left', 'side_right', 'rear_hull'
]);

const CODE_VERSION = 'B1';
const PRESET_CODE_LEN = 50; // 2 (B1) + 1 (tank) + 15 (gear/ammo) + 30 (6 zones x 5) + 2 (checksum) = 50
export const MAX_ARMOR_HISTORY = 8;
export const MAX_CUSTOM_PRESETS = 3;

function idxOf(arr, id, fallback = 0) {
  const i = arr.indexOf(id);
  return i >= 0 && i < 62 ? i : fallback;
}

function ch(n) {
  const v = Math.max(0, Math.min(61, Math.floor(Number(n) || 0)));
  return B62[v];
}

function val(c) {
  const i = B62.indexOf(c);
  return i >= 0 ? i : -1;
}

function computeChecksum(body48) {
  let h1 = 2166136261 >>> 0;
  let h2 = 5381 >>> 0;
  for (let i = 0; i < body48.length; i++) {
    const cc = body48.charCodeAt(i);
    h1 ^= cc;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 = ((h2 << 5) + h2 + cc + i * 17) >>> 0;
  }
  return ch(h1 % 62) + ch(h2 % 62);
}

/**
 * Summarize a tank's modular armor loadout map ({ [slotId]: [{ partId }] })
 * into the 6 canonical zone stacks (up to 4 layers per zone).
 */
export function extractZoneLayersFromLoadout(loadoutMap) {
  const out = {};
  GENERIC_ARMOR_ZONES.forEach((z) => { out[z] = []; });
  if (!loadoutMap || typeof loadoutMap !== 'object') return out;

  const zoneForSlot = (slotId) => {
    const s = String(slotId || '');
    if (s.startsWith('lower_glacis')) return 'lower_front';
    if (s.startsWith('front_hull')) return 'front_hull';
    if (s.startsWith('front_turret')) return 'front_turret';
    if (s.startsWith('side_left')) return 'side_left';
    if (s.startsWith('side_right')) return 'side_right';
    if (s.startsWith('rear_hull')) return 'rear_hull';
    return null;
  };

  Object.entries(loadoutMap).forEach(([slotId, layers]) => {
    const z = zoneForSlot(slotId);
    if (!z || !Array.isArray(layers) || layers.length === 0) return;
    if (layers.length > out[z].length) {
      out[z] = layers
        .slice(0, 4)
        .map((ly) => (typeof ly === 'string' ? ly : ly?.partId || ''))
        .filter((pid) => LOCKED_ARMOR_PARTS.indexOf(pid) > 0);
    }
  });
  return out;
}

/**
 * Encode a tank configuration into an exact 50-character Base62 preset code.
 */
export function encodePresetCode(cfg = {}) {
  const tankIdx = idxOf(LOCKED_TANKS, cfg.tankId, 0);
  const camoIdx = idxOf(LOCKED_CAMOS, cfg.camoId, 0);

  const up = cfg.upgrades || {};
  const upBits =
    (up.gun === 'Mk.II' ? 1 : 0) |
    (up.turret === 'Mk.II' ? 2 : 0) |
    (up.engine === 'Mk.II' ? 4 : 0) |
    (up.tracks === 'Mk.II' ? 8 : 0);

  const trackIdx = idxOf(LOCKED_TRACKS, cfg.trackId, 1);
  const cannonIdx = idxOf(LOCKED_CANNONS, cfg.cannonId, 5);
  const secIdx = idxOf(LOCKED_SECONDARIES, cfg.secondaryId, 3);
  const smokeIdx = idxOf(LOCKED_SMOKES, cfg.smokeId, 0);

  const eqArr = Array.isArray(cfg.equipment) ? cfg.equipment : [];
  const eq0 = idxOf(LOCKED_EQUIP, eqArr[0] || '', 0);
  const eq1 = idxOf(LOCKED_EQUIP, eqArr[1] || '', 0);
  const eq2 = idxOf(LOCKED_EQUIP, eqArr[2] || '', 0);

  const coArr = Array.isArray(cfg.consumables) ? cfg.consumables : [];
  const co0 = idxOf(LOCKED_CONS, coArr[0] || '', 0);
  const co1 = idxOf(LOCKED_CONS, coArr[1] || '', 0);
  const co2 = idxOf(LOCKED_CONS, coArr[2] || '', 0);

  const amArr = Array.isArray(cfg.ammoCounts) ? cfg.ammoCounts : [24, 12, 6];
  const a0 = Math.max(0, Math.min(61, Math.round(amArr[0] ?? 24)));
  const a1 = Math.max(0, Math.min(61, Math.round(amArr[1] ?? 12)));
  const a2 = Math.max(0, Math.min(61, Math.round(amArr[2] ?? 6)));

  const zones = cfg.armorZones || extractZoneLayersFromLoadout(cfg.armorLoadout);
  let armorStr = '';
  for (let zi = 0; zi < GENERIC_ARMOR_ZONES.length; zi++) {
    const zKey = GENERIC_ARMOR_ZONES[zi];
    const list = Array.isArray(zones[zKey]) ? zones[zKey].slice(0, 4) : [];
    armorStr += ch(Math.min(4, list.length));
    for (let li = 0; li < 4; li++) {
      armorStr += ch(idxOf(LOCKED_ARMOR_PARTS, list[li] || '', 0));
    }
  }

  const body =
    CODE_VERSION +
    ch(tankIdx) +
    ch(camoIdx) +
    ch(upBits) +
    ch(trackIdx) +
    ch(cannonIdx) +
    ch(secIdx) +
    ch(smokeIdx) +
    ch(eq0) + ch(eq1) + ch(eq2) +
    ch(co0) + ch(co1) + ch(co2) +
    ch(a0) + ch(a1) + ch(a2) +
    armorStr;

  const checksum = computeChecksum(body);
  return body + checksum;
}

/**
 * Decode and strictly validate a 50-char Base62 preset code.
 */
export function decodePresetCode(rawCode) {
  const code = String(rawCode ?? '').trim();
  if (!code.startsWith(CODE_VERSION)) {
    return { ok: false, reason: 'BAD_VERSION', message: 'Invalid preset code header (expected B1).' };
  }
  if (code.length !== PRESET_CODE_LEN) {
    return { ok: false, reason: 'BAD_LENGTH', message: `Preset code must be exactly ${PRESET_CODE_LEN} characters (got ${code.length}).` };
  }
  for (let i = 0; i < code.length; i++) {
    if (val(code[i]) < 0) {
      return { ok: false, reason: 'BAD_CHAR', message: `Invalid Base62 character "${code[i]}" at position ${i + 1}.` };
    }
  }
  const body = code.slice(0, PRESET_CODE_LEN - 2);
  const sum = code.slice(PRESET_CODE_LEN - 2);
  if (computeChecksum(body) !== sum) {
    return { ok: false, reason: 'BAD_CHECKSUM', message: 'Preset checksum mismatch — check for a copy/paste typo.' };
  }

  const tankIdx = val(body[2]);
  if (tankIdx < 0 || tankIdx >= LOCKED_TANKS.length) {
    return { ok: false, reason: 'BAD_TANK', message: 'Unknown tank ID in preset code.' };
  }

  const upBits = val(body[4]);
  const armorZones = {};
  let cursor = 18;
  for (let zi = 0; zi < GENERIC_ARMOR_ZONES.length; zi++) {
    const zKey = GENERIC_ARMOR_ZONES[zi];
    const cnt = Math.min(4, val(body[cursor++]));
    const list = [];
    for (let li = 0; li < 4; li++) {
      const pi = val(body[cursor++]);
      if (li < cnt && pi > 0 && LOCKED_ARMOR_PARTS[pi]) {
        list.push(LOCKED_ARMOR_PARTS[pi]);
      }
    }
    armorZones[zKey] = list;
  }

  return {
    ok: true,
    code,
    tankId: LOCKED_TANKS[tankIdx],
    camoId: LOCKED_CAMOS[val(body[3])] || 'factory',
    upgrades: {
      gun: (upBits & 1) ? 'Mk.II' : 'Mk.I',
      turret: (upBits & 2) ? 'Mk.II' : 'Mk.I',
      engine: (upBits & 4) ? 'Mk.II' : 'Mk.I',
      tracks: (upBits & 8) ? 'Mk.II' : 'Mk.I'
    },
    trackId: LOCKED_TRACKS[val(body[5])] || 'standard_padded',
    cannonId: LOCKED_CANNONS[val(body[6])] || 'cn_120_l44_smooth',
    secondaryId: LOCKED_SECONDARIES[val(body[7])] || 'hmg_127_m2hb',
    smokeId: LOCKED_SMOKES[val(body[8])] || 'smoke_default',
    equipment: [LOCKED_EQUIP[val(body[9])] || '', LOCKED_EQUIP[val(body[10])] || '', LOCKED_EQUIP[val(body[11])] || ''].filter(Boolean),
    consumables: [LOCKED_CONS[val(body[12])] || '', LOCKED_CONS[val(body[13])] || '', LOCKED_CONS[val(body[14])] || ''].filter(Boolean),
    ammoCounts: [val(body[15]), val(body[16]), val(body[17])],
    armorZones
  };
}

/**
 * Push a code onto a tank's newest-first Armor History (strict cap = 8, skips duplicate of newest).
 */
export function pushArmorHistory(tankEntry, code, label = 'Modified Build') {
  if (!tankEntry || typeof tankEntry !== 'object') return [];
  if (!Array.isArray(tankEntry.armorHistory)) tankEntry.armorHistory = [];
  if (tankEntry.armorHistory.length > 0 && tankEntry.armorHistory[0].code === code) {
    return tankEntry.armorHistory;
  }
  const cleanLabel = ProfanityFilter.sanitizeDisplay(label, 28) || 'Saved Build';
  tankEntry.armorHistory.unshift({
    code,
    label: cleanLabel,
    savedAt: new Date().toISOString()
  });
  if (tankEntry.armorHistory.length > MAX_ARMOR_HISTORY) {
    tankEntry.armorHistory = tankEntry.armorHistory.slice(0, MAX_ARMOR_HISTORY);
  }
  tankEntry.activePresetCode = code;
  return tankEntry.armorHistory;
}

/**
 * Validate & save a Custom Preset slot (0..2) with formula-prefix blocking & ProfanityFilter.
 */
export function saveCustomPresetSlot(tankEntry, slotIndex, rawLabel, code) {
  const idx = Math.max(0, Math.min(MAX_CUSTOM_PRESETS - 1, Math.floor(Number(slotIndex) || 0)));
  const cleanLabel = ProfanityFilter.sanitizeDisplay(rawLabel, 24);
  if (!cleanLabel) return { ok: false, message: 'Enter a preset name (1–24 chars).' };
  const pf = ProfanityFilter.check(cleanLabel);
  if (!pf.ok) return pf;
  const dec = decodePresetCode(code);
  if (!dec.ok) return dec;
  if (!Array.isArray(tankEntry.customPresets)) tankEntry.customPresets = [];
  while (tankEntry.customPresets.length <= idx) tankEntry.customPresets.push(null);
  tankEntry.customPresets[idx] = { label: cleanLabel, code };
  return { ok: true, slot: tankEntry.customPresets[idx] };
}
