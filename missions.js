/* ==========================================================================
   Battle of Armour — Upgraded 3-Tier Live Missions & Rewards Engine
   Daily Ops (3 slots + 1 free Daily Reroll + 3/3 Supply Chest),
   Weekly Ops (3 slots, ISO week reset),
   Career Milestones (6 permanent Tier I -> II -> III operations).
   Synced cleanly inside saveJson.missions.
   ========================================================================== */

const DAILY_POOL = Object.freeze([
  { tplId: 'd_pens',       stat: 'pens',          target: 6,    title: 'Armor Breaker',      desc: 'Land 6 clean armor penetrations',           silver: 35000, gold: 40,  freexp: 650,  supply: 'small_repair' },
  { tplId: 'd_blocks',     stat: 'blocks',        target: 4,    title: 'Steel Wall',         desc: 'Bounce or block 4 enemy shells',            silver: 30000, gold: 35,  freexp: 550,  supply: 'small_firstaid' },
  { tplId: 'd_long_kills', stat: 'longKills',     target: 2,    title: 'Overwatch Sniper',   desc: 'Destroy 2 enemies beyond 150m',             silver: 42000, gold: 55,  freexp: 800,  supply: 'smoke_canister' },
  { tplId: 'd_wins',       stat: 'wins',          target: 2,    title: 'Line Commander',     desc: 'Win 2 battlefield matches',                 silver: 45000, gold: 60,  freexp: 900,  supply: 'large_repair' },
  { tplId: 'd_map2',       stat: 'map2Battles',   target: 2,    title: 'Urban Spearhead',    desc: 'Fight 2 battles on Classic City (Map 2)',   silver: 32000, gold: 40,  freexp: 600,  supply: 'small_repair' },
  { tplId: 'd_map3',       stat: 'map3Battles',   target: 2,    title: 'Wadi Raider',        desc: 'Fight 2 battles on Arid Desert (Map 3)',    silver: 32000, gold: 40,  freexp: 600,  supply: 'auto_ext' },
  { tplId: 'd_modules',    stat: 'modules',       target: 4,    title: 'Precision Saboteur', desc: 'Damage 4 enemy tracks, guns, or optics',    silver: 36000, gold: 45,  freexp: 700,  supply: 'track_patch' },
  { tplId: 'd_damage',     stat: 'damage',        target: 4500, title: 'Heavy Salvo',        desc: 'Deal 4,500 total damage in combat',         silver: 40000, gold: 50,  freexp: 750,  supply: 'combat_rations' },
  { tplId: 'd_kills',      stat: 'kills',         target: 4,    title: 'Hunter-Killer',      desc: 'Destroy 4 enemy armored vehicles',          silver: 38000, gold: 45,  freexp: 720,  supply: 'small_repair' },
  { tplId: 'd_survive',    stat: 'survived',      target: 1,    title: 'Hull Intact',        desc: 'Survive a full battle to match end',        silver: 28000, gold: 35,  freexp: 500,  supply: 'manual_ext' },
  { tplId: 'd_ammo_rack',  stat: 'modules',       target: 2,    title: 'Critical Strike',    desc: 'Knock out 2 critical enemy modules',        silver: 34000, gold: 40,  freexp: 620,  supply: 'large_firstaid' },
  { tplId: 'd_map1',       stat: 'map1Battles',   target: 2,    title: 'Forest Sentinel',    desc: 'Fight 2 battles in European Forest (Map 1)',silver: 32000, gold: 40,  freexp: 600,  supply: 'small_firstaid' }
]);

const WEEKLY_POOL = Object.freeze([
  { tplId: 'w_kills',   stat: 'kills',     target: 22,    title: 'Battalion Purge',   desc: 'Destroy 22 enemy tanks this week',          silver: 140000, gold: 220, freexp: 3600, supply: 'large_repair' },
  { tplId: 'w_damage',  stat: 'damage',    target: 32000, title: 'Siege Battery',     desc: 'Deal 32,000 cumulative damage this week',   silver: 160000, gold: 240, freexp: 4200, supply: 'combat_rations' },
  { tplId: 'w_wins',    stat: 'wins',      target: 8,     title: 'Frontline Victory', desc: 'Win 8 matches this week',                   silver: 180000, gold: 280, freexp: 4500, supply: 'auto_ext' },
  { tplId: 'w_pens',    stat: 'pens',      target: 36,    title: 'Kinetic Mastery',   desc: 'Score 36 clean armor penetrations',         silver: 135000, gold: 200, freexp: 3400, supply: 'large_firstaid' },
  { tplId: 'w_blocks',  stat: 'blocks',    target: 20,    title: 'Composite Bastion', desc: 'Block or ricochet 20 incoming shells',      silver: 130000, gold: 190, freexp: 3200, supply: 'large_repair' },
  { tplId: 'w_modules', stat: 'modules',   target: 18,    title: 'Surgical Gunner',   desc: 'Damage 18 enemy modules (tracks/gun/optic)',silver: 125000, gold: 185, freexp: 3000, supply: 'auto_ext' }
]);

const MILESTONE_DEFS = Object.freeze([
  { id: 'ms_kills',    stat: 'kills',      title: 'Iron Reaper',     ribbon: 'ACE',      tiers: [15, 50, 150],       rewards: [[60000, 120, 1500], [180000, 300, 4000], [450000, 750, 9500]] },
  { id: 'ms_damage',   stat: 'damage',     title: 'Thunderhead',     ribbon: 'HAMMER',   tiers: [25000, 100000, 300000], rewards: [[70000, 130, 1800], [200000, 320, 4500], [500000, 800, 11000]] },
  { id: 'ms_pens',     stat: 'pens',       title: 'Penetrator',      ribbon: 'LANCE',    tiers: [30, 100, 300],      rewards: [[55000, 110, 1400], [160000, 280, 3800], [420000, 680, 8800]] },
  { id: 'ms_blocks',   stat: 'blocks',     title: 'Unbreakable',     ribbon: 'AEGIS',    tiers: [20, 75, 220],       rewards: [[55000, 110, 1400], [160000, 280, 3800], [420000, 680, 8800]] },
  { id: 'ms_survived', stat: 'survived',   title: 'Veteran Survivor',ribbon: 'SURVIVOR', tiers: [5, 20, 60],         rewards: [[50000, 100, 1200], [150000, 260, 3400], [380000, 600, 8000]] },
  { id: 'ms_mbt_all',  stat: 'tanksUsed',  title: 'All-MBT Mastery', ribbon: 'MASTER',   tiers: [3, 5, 5],           rewards: [[80000, 150, 2000], [220000, 400, 5000], [550000, 900, 12000]] }
]);

export function getLocalDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getIsoWeekKey(d = new Date()) {
  const dt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getDailyResetCountdown(now = new Date()) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function pickUnique(pool, count, seedStr, excludeIds = new Set()) {
  const avail = pool.filter((p) => !excludeIds.has(p.tplId));
  const picked = [];
  let h = hashSeed(seedStr);
  while (picked.length < count && avail.length > 0) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const idx = h % avail.length;
    picked.push(avail.splice(idx, 1)[0]);
  }
  return picked;
}

function makeMissionObj(tpl, prefix, index) {
  return {
    id: `${prefix}_${index}_${tpl.tplId}`,
    tplId: tpl.tplId,
    period: prefix === 'daily' ? 'DAILY' : 'WEEKLY',
    stat: tpl.stat,
    title: tpl.title,
    desc: tpl.desc,
    target: tpl.target,
    progress: 0,
    claimed: false,
    rewards: {
      silver: tpl.silver,
      gold: tpl.gold,
      freexp: tpl.freexp,
      supply: tpl.supply ? [{ id: tpl.supply, qty: 1 }] : []
    }
  };
}

function makeDefaultMilestones() {
  return MILESTONE_DEFS.map((def) => ({
    id: def.id,
    stat: def.stat,
    title: def.title,
    ribbon: def.ribbon,
    tier: 1, // 1, 2, 3 (4 = maxed out)
    target: def.tiers[0],
    progress: 0,
    claimed: false,
    rewards: {
      silver: def.rewards[0][0],
      gold: def.rewards[0][1],
      freexp: def.rewards[0][2],
      supply: [{ id: 'large_repair', qty: 1 }]
    }
  }));
}

export const MissionsEngine = (() => {
  let stateObj = null;
  let matchDeltas = new Map(); // missionId -> { title, period, delta, progress, target, ready }

  function createFreshState() {
    const dk = getLocalDateKey();
    const wk = getIsoWeekKey();
    return {
      dailyKey: dk,
      dailyRerollsLeft: 1,
      dailyChestClaimed: false,
      daily: pickUnique(DAILY_POOL, 3, `d:${dk}`).map((t, i) => makeMissionObj(t, 'daily', i)),
      weeklyKey: wk,
      weekly: pickUnique(WEEKLY_POOL, 3, `w:${wk}`).map((t, i) => makeMissionObj(t, 'weekly', i)),
      milestones: makeDefaultMilestones(),
      ribbons: [],
      tanksPlayed: []
    };
  }

  function ensureInitialized(raw) {
    if (raw && typeof raw === 'object' && Array.isArray(raw.daily) && Array.isArray(raw.weekly) && Array.isArray(raw.milestones)) {
      stateObj = raw;
    } else {
      stateObj = createFreshState();
    }
    const dk = getLocalDateKey();
    if (stateObj.dailyKey !== dk) {
      stateObj.dailyKey = dk;
      stateObj.dailyRerollsLeft = 1;
      stateObj.dailyChestClaimed = false;
      stateObj.daily = pickUnique(DAILY_POOL, 3, `d:${dk}`).map((t, i) => makeMissionObj(t, 'daily', i));
    }
    const wk = getIsoWeekKey();
    if (stateObj.weeklyKey !== wk) {
      stateObj.weeklyKey = wk;
      stateObj.weekly = pickUnique(WEEKLY_POOL, 3, `w:${wk}`).map((t, i) => makeMissionObj(t, 'weekly', i));
    }
    if (!Array.isArray(stateObj.ribbons)) stateObj.ribbons = [];
    if (!Array.isArray(stateObj.tanksPlayed)) stateObj.tanksPlayed = [];
    return stateObj;
  }

  function getState() {
    if (!stateObj) ensureInitialized(null);
    return stateObj;
  }

  function beginMatch() {
    matchDeltas.clear();
  }

  function getMatchReport() {
    return Array.from(matchDeltas.values());
  }

  function recordEvent(statKey, amount = 1, meta = {}) {
    if (!stateObj) ensureInitialized(null);
    const val = Math.max(0, Number(amount) || 0);
    if (val <= 0 && statKey !== 'tankPlayed') return;

    const bumpList = (list) => {
      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (m.claimed) continue;
        if (m.stat !== statKey) continue;
        if (m.progress >= m.target) continue;
        const prev = m.progress;
        m.progress = Math.min(m.target, m.progress + val);
        const delta = m.progress - prev;
        if (delta > 0) {
          const cur = matchDeltas.get(m.id) || { id: m.id, title: m.title, period: m.period || 'MILESTONE', delta: 0, progress: m.progress, target: m.target, ready: false };
          cur.delta += delta;
          cur.progress = m.progress;
          cur.target = m.target;
          cur.ready = m.progress >= m.target && !m.claimed;
          matchDeltas.set(m.id, cur);
        }
      }
    };

    if (statKey === 'tankPlayed' && meta.tankId) {
      if (!stateObj.tanksPlayed.includes(meta.tankId)) {
        stateObj.tanksPlayed.push(meta.tankId);
      }
      const ms = stateObj.milestones.find((x) => x.id === 'ms_mbt_all');
      if (ms && !ms.claimed && ms.tier <= 3) {
        const prev = ms.progress;
        ms.progress = Math.min(ms.target, stateObj.tanksPlayed.length);
        if (ms.progress > prev) {
          matchDeltas.set(ms.id, { id: ms.id, title: ms.title, period: 'MILESTONE', delta: ms.progress - prev, progress: ms.progress, target: ms.target, ready: ms.progress >= ms.target });
        }
      }
      return;
    }

    bumpList(stateObj.daily);
    bumpList(stateObj.weekly);
    bumpList(stateObj.milestones);
  }

  function getDailyCompletedCount() {
    const s = getState();
    return s.daily.filter((m) => m.progress >= m.target || m.claimed).length;
  }

  function isDailyChestReady() {
    const s = getState();
    return !s.dailyChestClaimed && getDailyCompletedCount() >= 3;
  }

  function getClaimableCount() {
    const s = getState();
    let n = isDailyChestReady() ? 1 : 0;
    s.daily.forEach((m) => { if (!m.claimed && m.progress >= m.target) n++; });
    s.weekly.forEach((m) => { if (!m.claimed && m.progress >= m.target) n++; });
    s.milestones.forEach((m) => { if (!m.claimed && m.tier <= 3 && m.progress >= m.target) n++; });
    return n;
  }

  function claimMission(id, creditFn) {
    const s = getState();
    const applyReward = (rw, ribbon = '') => {
      if (typeof creditFn === 'function') creditFn(rw, ribbon);
      if (ribbon && !s.ribbons.includes(ribbon)) s.ribbons.push(ribbon);
    };

    for (const arr of [s.daily, s.weekly]) {
      const m = arr.find((x) => x.id === id);
      if (m) {
        if (m.claimed || m.progress < m.target) return null;
        m.claimed = true;
        applyReward(m.rewards);
        return m.rewards;
      }
    }
    const ms = s.milestones.find((x) => x.id === id);
    if (ms && !ms.claimed && ms.progress >= ms.target) {
      const def = MILESTONE_DEFS.find((d) => d.id === ms.id);
      const earned = ms.rewards;
      applyReward(earned, ms.ribbon);
      if (def && ms.tier < 3) {
        ms.tier += 1;
        ms.target = def.tiers[ms.tier - 1];
        ms.claimed = false;
        ms.rewards = {
          silver: def.rewards[ms.tier - 1][0],
          gold: def.rewards[ms.tier - 1][1],
          freexp: def.rewards[ms.tier - 1][2],
          supply: [{ id: ms.tier === 3 ? 'auto_ext' : 'large_repair', qty: ms.tier === 3 ? 2 : 1 }]
        };
      } else {
        ms.claimed = true;
        ms.tier = 4;
      }
      return earned;
    }
    return null;
  }

  function claimDailyChest(creditFn) {
    const s = getState();
    if (!isDailyChestReady()) return null;
    s.dailyChestClaimed = true;
    const chestReward = {
      silver: 75000,
      gold: 120,
      freexp: 1800,
      supply: [
        { id: 'large_repair', qty: 1 },
        { id: 'auto_ext', qty: 1 }
      ]
    };
    if (typeof creditFn === 'function') creditFn(chestReward, 'DAILY_SUPPLY');
    return chestReward;
  }

  function claimAllReady(creditFn) {
    const s = getState();
    const total = { silver: 0, gold: 0, freexp: 0, supplyCount: 0, count: 0 };
    const add = (rw) => {
      if (!rw) return;
      total.silver += rw.silver || 0;
      total.gold += rw.gold || 0;
      total.freexp += rw.freexp || 0;
      total.supplyCount += (rw.supply || []).reduce((a, b) => a + (b.qty || 1), 0);
      total.count += 1;
    };
    s.daily.forEach((m) => { if (!m.claimed && m.progress >= m.target) add(claimMission(m.id, creditFn)); });
    s.weekly.forEach((m) => { if (!m.claimed && m.progress >= m.target) add(claimMission(m.id, creditFn)); });
    s.milestones.forEach((m) => { if (!m.claimed && m.progress >= m.target) add(claimMission(m.id, creditFn)); });
    if (isDailyChestReady()) add(claimDailyChest(creditFn));
    return total;
  }

  function rerollDaily(id) {
    const s = getState();
    if (s.dailyRerollsLeft <= 0) return { ok: false, message: 'Daily reroll already used today.' };
    const idx = s.daily.findIndex((m) => m.id === id);
    if (idx < 0 || s.daily[idx].claimed || s.daily[idx].progress >= s.daily[idx].target) {
      return { ok: false, message: 'Only incomplete Daily Ops can be rerolled.' };
    }
    const existing = new Set(s.daily.map((m) => m.tplId));
    const fresh = pickUnique(DAILY_POOL, 1, `rr:${s.dailyKey}:${Date.now()}`, existing)[0];
    if (!fresh) return { ok: false, message: 'No alternate Daily Op available.' };
    s.daily[idx] = makeMissionObj(fresh, 'daily', idx);
    s.dailyRerollsLeft -= 1;
    return { ok: true, mission: s.daily[idx] };
  }

  function devCompleteAll() {
    const s = getState();
    s.daily.forEach((m) => { m.progress = m.target; m.claimed = false; });
    s.weekly.forEach((m) => { m.progress = m.target; m.claimed = false; });
    s.milestones.forEach((m) => { if (m.tier <= 3) { m.progress = m.target; m.claimed = false; } });
  }

  function devRerollAll() {
    stateObj = createFreshState();
    stateObj.daily = pickUnique(DAILY_POOL, 3, `dev:${Date.now()}`).map((t, i) => makeMissionObj(t, 'daily', i));
    stateObj.weekly = pickUnique(WEEKLY_POOL, 3, `devw:${Date.now()}`).map((t, i) => makeMissionObj(t, 'weekly', i));
    return stateObj;
  }

  return {
    ensureInitialized,
    getState,
    beginMatch,
    getMatchReport,
    recordEvent,
    getDailyCompletedCount,
    isDailyChestReady,
    getClaimableCount,
    claimMission,
    claimDailyChest,
    claimAllReady,
    rerollDaily,
    devCompleteAll,
    devRerollAll
  };
})();
