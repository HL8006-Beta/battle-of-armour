// Battle of Armour — Ranks (16 Tiers), Medals & Badges (36), and Per-Tank Mastery Catalog
import { getRankSlideSvg, getBadge2DSvg } from '../graphics/awards3d.js';

export const RANKS_CATALOG = Object.freeze([
  { tier: 1,  name: 'Recruit',            abbr: 'RCT', xp: 0,      color: '#94a3b8' },
  { tier: 2,  name: 'Private',            abbr: 'PVT', xp: 500,    color: '#cbd5e1' },
  { tier: 3,  name: 'Corporal',           abbr: 'CPL', xp: 1500,   color: '#cbd5e1' },
  { tier: 4,  name: 'Sergeant',           abbr: 'SGT', xp: 3000,   color: '#e2e8f0' },
  { tier: 5,  name: 'Staff Sergeant',     abbr: 'SSG', xp: 5000,   color: '#e2e8f0' },
  { tier: 6,  name: 'Warrant Officer',    abbr: 'WO',  xp: 10000,  color: '#f59e0b' },
  { tier: 7,  name: 'Second Lieutenant',  abbr: '2LT', xp: 20000,  color: '#e2e8f0' },
  { tier: 8,  name: 'First Lieutenant',   abbr: '1LT', xp: 30000,  color: '#e2e8f0' },
  { tier: 9,  name: 'Captain',            abbr: 'CPT', xp: 50000,  color: '#f8fafc' },
  { tier: 10, name: 'Major',              abbr: 'MAJ', xp: 75000,  color: '#f59e0b' },
  { tier: 11, name: 'Lieutenant Colonel', abbr: 'LTC', xp: 100000, color: '#f59e0b' },
  { tier: 12, name: 'Colonel',            abbr: 'COL', xp: 125000, color: '#fbbf24' },
  { tier: 13, name: 'Brigadier General',  abbr: 'BG',  xp: 150000, color: '#fbbf24' },
  { tier: 14, name: 'Major General',      abbr: 'MG',  xp: 225000, color: '#fbbf24' },
  { tier: 15, name: 'General',            abbr: 'GEN', xp: 300000, color: '#fde047' },
  { tier: 16, name: 'Marshal of Armour',  abbr: 'MOA', xp: 500000, color: '#f59e0b' }
]);

export function getRankForXp(totalXp = 0) {
  const xp = Math.max(0, Math.floor(Number(totalXp) || 0));
  let idx = 0;
  for (let i = 0; i < RANKS_CATALOG.length; i++) {
    if (xp >= RANKS_CATALOG[i].xp) idx = i;
    else break;
  }
  const current = RANKS_CATALOG[idx];
  const next = RANKS_CATALOG[idx + 1] || null;
  if (!next) {
    return { current, next: null, tierIndex: idx, progressPct: 100, xpInTier: xp - current.xp, xpNeeded: 0, totalXp: xp };
  }
  const span = Math.max(1, next.xp - current.xp);
  const done = Math.max(0, xp - current.xp);
  return {
    current,
    next,
    tierIndex: idx,
    progressPct: Math.min(100, Math.round((done / span) * 100)),
    xpInTier: done,
    xpNeeded: next.xp - xp,
    totalXp: xp
  };
}

export function getRankInsigniaSvg(tier, size = 46) {
  const widthPx = Math.max(44, Math.round((Number(size) || 46) * 1.68));
  return getRankSlideSvg(tier, widthPx);
}

export const BADGE_CATEGORIES = Object.freeze([
  { id: 'kills',    label: 'Kill & Elimination' },
  { id: 'armour',   label: 'Armour & Survival' },
  { id: 'gunnery',  label: 'Gunnery & Mastery' },
  { id: 'tactical', label: 'Map & Tactical' },
  { id: 'mastery',  label: 'Tank Mastery' }
]);

export const BADGES_CATALOG = Object.freeze([
  // 1. Kill & Elimination Medals (Per Match)
  { id: 'first_blood',      initials: 'FB', name: 'First Blood',      category: 'kills', rarity: 'Common',    silverBonus: 300,  desc: 'Score the opening kill of the match' },
  { id: 'double_tap',       initials: 'DT', name: 'Double Tap',       category: 'kills', rarity: 'Common',    silverBonus: 400,  desc: 'Destroy 2 enemy tanks in one match' },
  { id: 'hat_trick',        initials: 'HT', name: 'Hat Trick',        category: 'kills', rarity: 'Uncommon',  silverBonus: 800,  desc: 'Destroy 3 enemy tanks in one match' },
  { id: 'heavy_reaper',     initials: 'HR', name: 'Heavy Reaper',     category: 'kills', rarity: 'Rare',      silverBonus: 1500, desc: 'Destroy 4 enemy tanks in one match' },
  { id: 'apex_predator',    initials: 'AP', name: 'Apex Predator',    category: 'kills', rarity: 'Epic',      silverBonus: 2500, desc: 'Destroy 5 enemy tanks in one match' },
  { id: 'master_destroyer', initials: 'MD', name: 'Master Destroyer', category: 'kills', rarity: 'Legendary', silverBonus: 5000, desc: 'Destroy 6 or more enemy tanks in a single match (or wipe the enemy team in 1v9)' },
  { id: 'executioner',      initials: 'EX', name: 'Executioner',      category: 'kills', rarity: 'Uncommon',  silverBonus: 750,  desc: 'Finish off 3 damaged enemies (under 25% HP)' },
  { id: 'one_man_army',     initials: 'OM', name: 'One Man Army',     category: 'kills', rarity: 'Epic',      silverBonus: 2500, desc: 'Win a match while being the last surviving tank on your team' },
  { id: 'giant_slayer',     initials: 'GS', name: 'Giant Slayer',     category: 'kills', rarity: 'Rare',      silverBonus: 1200, desc: 'Destroy an enemy tank that had more remaining HP than you when the duel started' },

  // 2. Armour, Ricochet & Survival Medals (Per Match)
  { id: 'iron_curtain',     initials: 'IC', name: 'Iron Curtain',     category: 'armour', rarity: 'Uncommon', silverBonus: 800,  desc: 'Block/ricochet at least 2,000 damage in a single match' },
  { id: 'aegis_wall',       initials: 'AW', name: 'Aegis Wall',       category: 'armour', rarity: 'Rare',     silverBonus: 1500, desc: "Block/ricochet more total damage than your tank's maximum HP" },
  { id: 'unbreakable',      initials: 'UB', name: 'Unbreakable',      category: 'armour', rarity: 'Epic',     silverBonus: 2500, desc: 'Survive a winning match with zero HP lost' },
  { id: 'on_a_thread',      initials: 'OT', name: 'On a Thread',      category: 'armour', rarity: 'Rare',     silverBonus: 1200, desc: 'Survive and win a match with less than 10% HP remaining' },
  { id: 'deflector',        initials: 'DF', name: 'Deflector',        category: 'armour', rarity: 'Rare',     silverBonus: 1400, desc: 'Ricochet 5 consecutive incoming main-gun shells without taking penetration damage' },
  { id: 'still_rolling',    initials: 'SR', name: 'Still Rolling',    category: 'armour', rarity: 'Uncommon', silverBonus: 750,  desc: 'Destroy an enemy tank while at least one track is broken or damaged' },
  { id: 'field_medic',      initials: 'FM', name: 'Field Medic',      category: 'armour', rarity: 'Common',   silverBonus: 400,  desc: 'Use a repair/consumable kit and go on to score a kill in the same match' },
  { id: 'ashes_and_steel',  initials: 'AS', name: 'Ashes & Steel',    category: 'armour', rarity: 'Uncommon', silverBonus: 800,  desc: 'Extinguish a fuel/engine fire and survive until the end of the match' },

  // 3. Gunnery, Precision & Weapon Mastery (Per Match)
  { id: 'deadeye',          initials: 'DE', name: 'Deadeye',          category: 'gunnery', rarity: 'Uncommon', silverBonus: 800,  desc: 'Land 5 consecutive penetrating shots without a miss or bounce' },
  { id: 'long_shot',        initials: 'LS', name: 'Long Shot',        category: 'gunnery', rarity: 'Rare',     silverBonus: 1400, desc: 'Destroy an enemy tank from over 400 m away' },
  { id: 'point_blank',      initials: 'PB', name: 'Point Blank',      category: 'gunnery', rarity: 'Common',   silverBonus: 350,  desc: 'Destroy an enemy tank from under 40 m away' },
  { id: 'ammo_rack',        initials: 'AR', name: 'Ammo Rack!',       category: 'gunnery', rarity: 'Epic',     silverBonus: 2500, desc: 'Score a one-shot kill via an internal ammo rack detonation' },
  { id: 'surgical_strike',  initials: 'SS', name: 'Surgical Strike',  category: 'gunnery', rarity: 'Rare',     silverBonus: 1500, desc: 'Achieve 80%+ hit accuracy across at least 8 shots fired in a match' },
  { id: 'shredder',         initials: 'SH', name: 'Shredder',         category: 'gunnery', rarity: 'Rare',     silverBonus: 1200, desc: 'Destroy an enemy tank (or deal 400+ damage) using a 20 mm to 30 mm secondary weapon' },
  { id: 'hull_down_ace',    initials: 'HD', name: 'Hull Down Ace',    category: 'gunnery', rarity: 'Rare',     silverBonus: 1500, desc: 'Deal 1,500+ damage while taking zero hull penetration hits' },
  { id: 'through_smoke',    initials: 'TS', name: 'Through the Smoke',category: 'gunnery', rarity: 'Epic',     silverBonus: 2500, desc: 'Hit or destroy an enemy tank concealed or obscured by smoke' },
  { id: 'demolitionist',    initials: 'DM', name: 'Demolitionist',    category: 'gunnery', rarity: 'Common',   silverBonus: 400,  desc: 'Destroy 3 destructible buildings, walls, or wooden bridges in a single match' },

  // 4. Map & Tactical Mode Medals (Per Match)
  { id: 'bridge_guardian',  initials: 'BG', name: 'Bridge Guardian',  category: 'tactical', rarity: 'Uncommon',  silverBonus: 800,  desc: 'Score 2 kills near or on a bridge in European Forest' },
  { id: 'urban_ghost',      initials: 'UG', name: 'Urban Ghost',      category: 'tactical', rarity: 'Rare',      silverBonus: 1400, desc: 'Destroy 2 enemies in Classic City without losing more than 25% HP' },
  { id: 'dune_hunter',      initials: 'DH', name: 'Dune Hunter',      category: 'tactical', rarity: 'Uncommon',  silverBonus: 800,  desc: 'Score 3 long-range hits in Arid Desert Ridge & Wadi' },
  { id: 'lone_wolf',        initials: 'LW', name: 'Lone Wolf',        category: 'tactical', rarity: 'Legendary', silverBonus: 5000, desc: 'Win a 1v9 match on any map' },
  { id: 'high_command',     initials: 'HC', name: 'High Command',     category: 'tactical', rarity: 'Rare',      silverBonus: 1500, desc: 'Deal the highest total damage in a 7v7 or 9v9 match' },
  { id: 'clutch_capture',   initials: 'CC', name: 'Clutch Capture',   category: 'tactical', rarity: 'Uncommon',  silverBonus: 750,  desc: 'Destroy an enemy tank holding or flanking a key objective/restock zone' },

  // 5. Per-Tank Lifetime Mastery Badges (Permanent)
  { id: 'bronze_crew',      initials: 'BC', name: 'Bronze Crew',      category: 'mastery', rarity: 'Common',    silverBonus: 2500,  perTank: true, rewardLabel: 'Bronze crest + 2,500 Silver', desc: 'Complete 10 matches in this tank' },
  { id: 'silver_veteran',   initials: 'SV', name: 'Silver Veteran',   category: 'mastery', rarity: 'Uncommon',  silverBonus: 7500,  perTank: true, rewardLabel: 'Silver crest + 7,500 Silver', desc: 'Score 25 total kills in this tank' },
  { id: 'gold_ace',         initials: 'GA', name: 'Gold Ace',         category: 'mastery', rarity: 'Rare',      silverBonus: 20000, perTank: true, rewardLabel: 'Gold crest + 20,000 Silver',  desc: 'Score 100 total kills or 50,000+ total damage in this tank' },
  { id: 'tank_legend',      initials: 'TL', name: 'Tank Legend',      category: 'mastery', rarity: 'Legendary', silverBonus: 50000, perTank: true, rewardLabel: 'Animated gold crest + 50,000 Silver', desc: 'Earn Master Destroyer and Aegis Wall in this tank' }
]);

export const BADGE_BY_ID = Object.fromEntries(BADGES_CATALOG.map((b) => [b.id, b]));

export function getBadgeInitialHtml(badge, earned = false, count = 0, size = 'md') {
  const rarCls = String(badge.rarity || 'Common').toLowerCase();
  const px = size === 'sm' ? 30 : (size === 'lg' ? 68 : 54);
  const svg = getBadge2DSvg(badge.id, badge.rarity, px, size !== 'sm');
  const cntVal = Math.max(0, Math.floor(Number(count) || 0));
  const cntHtml = cntVal > 0 ? `<span class="boa-badge-cnt">${cntVal}</span>` : '';
  return `<span class="boa-badge-crest boa-badge-2d size-${size} rar-${rarCls}${earned ? ' earned' : ' locked'}" data-badge-id="${badge.id}" title="${badge.name} — ${badge.desc}">${svg}${cntHtml}</span>`;
}

export function evaluateMatchBadges(ctx = {}) {
  const out = [];
  const push = (id) => {
    const b = BADGE_BY_ID[id];
    if (b) out.push(b);
  };
  const kills = Number(ctx.kills) || 0;
  const dmg = Number(ctx.damage) || 0;
  const blk = Number(ctx.damageBlocked) || 0;
  const maxHp = Math.max(1, Number(ctx.maxHp) || 2000);
  const hpLeft = Math.max(0, Number(ctx.hpRemaining) || 0);
  const shots = Number(ctx.shots) || 0;
  const hits = Number(ctx.hits) || 0;
  const win = !!ctx.victory;
  const survived = !!ctx.survived;

  // Kills
  if (ctx.firstBlood) push('first_blood');
  if (kills >= 2) push('double_tap');
  if (kills >= 3) push('hat_trick');
  if (kills >= 4) push('heavy_reaper');
  if (kills >= 5) push('apex_predator');
  if (kills >= 6 || (ctx.is1v9 && win)) push('master_destroyer');
  if (ctx.lowHpKills >= 3) push('executioner');
  if (win && survived && ctx.lastAlive) push('one_man_army');
  if (ctx.giantSlayer) push('giant_slayer');

  // Armour & Survival
  if (blk >= 2000) push('iron_curtain');
  if (blk > maxHp) push('aegis_wall');
  if (win && survived && hpLeft >= maxHp) push('unbreakable');
  if (win && survived && hpLeft > 0 && hpLeft < maxHp * 0.1) push('on_a_thread');
  if ((Number(ctx.maxConsecBounces) || 0) >= 5) push('deflector');
  if (ctx.damagedTrackKill) push('still_rolling');
  if (ctx.usedConsumable && kills >= 1) push('field_medic');
  if (ctx.extinguishedFire && survived) push('ashes_and_steel');

  // Gunnery
  if ((Number(ctx.maxConsecPens) || 0) >= 5) push('deadeye');
  if (ctx.longShotKill) push('long_shot');
  if (ctx.pointBlankKill) push('point_blank');
  if (ctx.ammoRackKill) push('ammo_rack');
  if (shots >= 8 && (hits / shots) >= 0.8) push('surgical_strike');
  if (ctx.mgKill || (Number(ctx.mgDamage) || 0) >= 400) push('shredder');
  if (dmg >= 1500 && (Number(ctx.hullPensTaken) || 0) === 0) push('hull_down_ace');
  if (ctx.smokeHitOrKill) push('through_smoke');
  if ((Number(ctx.destructiblesDestroyed) || 0) >= 3) push('demolitionist');

  // Map & Tactical
  if (ctx.mapId === 'map1' && (Number(ctx.bridgeKills) || 0) >= 2) push('bridge_guardian');
  if (ctx.mapId === 'map2' && kills >= 2 && hpLeft >= maxHp * 0.75) push('urban_ghost');
  if (ctx.mapId === 'map3' && (Number(ctx.longRangeHits) || 0) >= 3) push('dune_hunter');
  if (ctx.is1v9 && win) push('lone_wolf');
  if ((ctx.teamSize === 7 || ctx.teamSize === 9) && ctx.topDamage) push('high_command');
  if (ctx.clutchCapture) push('clutch_capture');

  return out;
}

export function evaluateTankMastery(tankStats = {}, earnedTankBadgeMap = {}) {
  const matches = Number(tankStats.matches) || 0;
  const kills = Number(tankStats.kills) || 0;
  const dmg = Number(tankStats.damage) || 0;
  return {
    bronze_crew: matches >= 10,
    silver_veteran: kills >= 25,
    gold_ace: kills >= 100 || dmg >= 50000,
    tank_legend: !!(earnedTankBadgeMap.master_destroyer && earnedTankBadgeMap.aegis_wall)
  };
}
