/* ==========================================================================
   Battle of Armour — Static Vehicle, Ordnance & Camp Catalogs
   ========================================================================== */
export const MAP_TACTICAL_TIPS = {
      map1: [
        'Use the curved European forest treelines for ambush cover and flanking.',
        'Watch the river crossings — shell impacts shatter wooden spans over water.',
        'Dirt meeting tracks grant 0.70x top speed vs 0.46x across open grass.'
      ],
      map2: [
        'Streamlined 4-lane boulevards & level bridges grant 1.00x top speed for swift flanks.',
        'Brick walls and urban buildings can be breached by heavy HE fire to open new lanes.',
        'Solid buildings block AI line of sight — peek, fire, and reverse into cover.'
      ],
      map3: [
        'Use the Center Ridge hull-down saddles to dominate the desert basin without exposing your hull.',
        'The sunken West Wadi offers protected flanking routes, while loose silt slows heavy MBTs.',
        'Explosive Fuel Depots at the East Outpost trigger chain blasts that damage nearby vehicles.',
        'Stay on compacted convoy tracks (0.70x) or hardpan gravel (0.62x) to avoid sand dune drag.'
      ]
    };

export const SCENERY_CONFIG = {
      customSceneryUrl: null, // e.g., './models/desert_fob_scenery.glb'
      sceneryScale: 1.0,
      sceneryOffset: [0, 0, 0],
      customBuilder: null     // Optional hook: (sceneContext) => THREE.Group
    };

    // Single source of truth for live combat driving speed, power-to-weight & main gun reload
    // (Shared by Hangar TANK_ROSTER specs, Armoury stat cards, and Battle Mode physics/AI!)
export const LIVE_COMBAT_SPECS = Object.freeze({
      m1a2:        { fwdKmh: 48, revKmh: 22, baseMassKg: 66800, massT: 66.8, hp: 1500, reloadSec: 5.8, maxHp: 2150 },
      t90a:        { fwdKmh: 45, revKmh: 8,  baseMassKg: 46500, massT: 46.5, hp: 1000, reloadSec: 7.1, maxHp: 2150 },
      leopard2a7:  { fwdKmh: 50, revKmh: 20, baseMassKg: 66500, massT: 66.5, hp: 1500, reloadSec: 5.6, maxHp: 2200 },
      challenger2: { fwdKmh: 42, revKmh: 18, baseMassKg: 64000, massT: 64.0, hp: 1200, reloadSec: 6.1, maxHp: 2300 },
      type99a:     { fwdKmh: 52, revKmh: 22, baseMassKg: 55000, massT: 55.0, hp: 1500, reloadSec: 6.4, maxHp: 2200 }
    });
export function formatMobilitySpec(tankId) {
      const s = LIVE_COMBAT_SPECS[tankId] || LIVE_COMBAT_SPECS.m1a2;
      const hpT = (s.hp / (s.baseMassKg / 1000)).toFixed(1);
      return `${s.fwdKmh} km/h / ${hpT} hp/t`;
    }
export function formatFirepowerSpec(tankId, penLabel, loaderNote) {
      const s = LIVE_COMBAT_SPECS[tankId] || LIVE_COMBAT_SPECS.m1a2;
      return `${penLabel} / ${s.reloadSec.toFixed(1)}s ${loaderNote}`;
    }

export const TANK_ROSTER = [
      {
        id: 'm1a2',
        name: 'M1A2 Abrams',
        country: 'USA',
        arch: 'm1',
        turretTraverseDeg: 40, // ~9.0s / 360° real-life M1A2 hydraulic/electric traverse
        hullColor: 0xcab38b,
        accentColor: 0x9c8865,
        lightColor: 0xd9c5a0,
        modelUrl: null,       // Drop your M1 .glb/.gltf path here
        modelScale: 1.0,
        modelRotationY: 0,
        thumbnailUrl: null,
        maxAmmo: 42,
        ammo: [
          { code: 'APFSDS', label: 'M829A4 Sabot', count: 24, pen: '650 mm', dmg: 440 },
          { code: 'HEAT',   label: 'M830A1 MPAT',  count: 12, pen: '480 mm', dmg: 510 },
          { code: 'HE',     label: 'M1028 HE-Frag', count: 6, pen: '95 mm',  dmg: 620 }
        ],
        stats: { firepower: 91, survivability: 89, mobility: 82, concealment: 48, spotting: 88 },
        specs: {
          firepower: formatFirepowerSpec('m1a2', '650 mm Pen', 'Reload'),
          survivability: '2,150 HP / DU Composite',
          mobility: formatMobilitySpec('m1a2'),
          concealment: '24% Still / 16% Moving',
          spotting: '420 m View / CITV Thermal'
        }
      },
      {
        id: 't90a',
        name: 'T-90A',
        country: 'RUS',
        arch: 't90a',
        turretTraverseDeg: 24, // Authentic T-90A turret traverse (~15s / 360°)
        hullColor: 0x566449,
        accentColor: 0x3a4432,
        modelUrl: null,
        modelScale: 1.0,
        modelRotationY: 0,
        thumbnailUrl: null,
        maxAmmo: 42,
        ammo: [
          { code: 'APFSDS', label: '3BM42 Mango',   count: 24, pen: '460 mm', dmg: 440 },
          { code: 'HEAT',   label: '3BK29 HEAT-FS', count: 10, pen: '550 mm', dmg: 490 },
          { code: 'HE',     label: '3OF26 HE-Frag', count: 8,  pen: '95 mm',  dmg: 620 }
        ],
        stats: { firepower: 90, survivability: 85, mobility: 78, concealment: 69, spotting: 82 },
        specs: {
          firepower: formatFirepowerSpec('t90a', '550 mm HEAT', 'Autoloader'),
          survivability: '2,150 HP / Kontakt-5 ERA',
          mobility: formatMobilitySpec('t90a'),
          concealment: '35% Still / 25% Moving',
          spotting: '400 m View / Shtora-1 + ESSA'
        }
      },
      {
        id: 'leopard2a7',
        name: 'Leopard 2A7+',
        country: 'DEU',
        arch: 'leo2',
        turretTraverseDeg: 40, // ~9.0s / 360° real-life Leopard 2A7 electric drive
        hullColor: 0x5e6853,
        accentColor: 0x404738,
        modelUrl: null,       // Drop your Leopard 2 .glb/.gltf path here
        modelScale: 1.0,
        modelRotationY: 0,
        thumbnailUrl: null,
        maxAmmo: 42,
        ammo: [
          { code: 'APFSDS', label: 'DM73 L/55',     count: 25, pen: '675 mm', dmg: 440 },
          { code: 'HEAT',   label: 'DM12A2 MZ',     count: 11, pen: '470 mm', dmg: 500 },
          { code: 'HE',     label: 'DM11 Prog HE',  count: 6,  pen: '95 mm',  dmg: 615 }
        ],
        stats: { firepower: 95, survivability: 90, mobility: 83, concealment: 52, spotting: 89 },
        specs: {
          firepower: formatFirepowerSpec('leopard2a7', '675 mm Pen', 'Reload'),
          survivability: '2,200 HP / Wedge Composite',
          mobility: formatMobilitySpec('leopard2a7'),
          concealment: '25% Still / 17% Moving',
          spotting: '425 m View / PERI R17A3'
        }
      },
      {
        id: 'challenger2',
        name: 'Challenger 2',
        country: 'GBR',
        arch: 'chally2',
        turretTraverseDeg: 31, // ~11.6s / 360° real-life Challenger 2 all-electric traverse
        hullColor: 0xcab58f,
        accentColor: 0x9f8964,
        lightColor: 0xd8c6a3,
        modelUrl: null,
        modelScale: 1.0,
        modelRotationY: 0,
        thumbnailUrl: null,
        maxAmmo: 49,
        ammo: [
          { code: 'APFSDS', label: 'L27A1 CHARM 3',   count: 26, pen: '645 mm', dmg: 430 },
          { code: 'HEAT',   label: 'M830A1 HEAT-MP', count: 11, pen: '480 mm', dmg: 510 },
          { code: 'HE',     label: 'L31A7 HESH',     count: 12, pen: '140 mm', dmg: 680 }
        ],
        stats: { firepower: 89, survivability: 94, mobility: 71, concealment: 46, spotting: 83 },
        specs: {
          firepower: formatFirepowerSpec('challenger2', '645 mm Pen', 'L30A1 Rifled'),
          survivability: '2,300 HP / Dorchester 2F',
          mobility: formatMobilitySpec('challenger2'),
          concealment: '22% Still / 15% Moving',
          spotting: '405 m View / TOGS II + SAGEM'
        }
      },
      {
        id: 'type99a',
        name: 'Type 99A',
        country: 'CHN',
        arch: 'type99a',
        turretTraverseDeg: 36, // ~10.0s / 360° ZTZ-99A electro-hydraulic traverse
        hullColor: 0x667555,
        accentColor: 0x4e5a41,
        lightColor: 0x85946f,
        modelUrl: null,
        modelScale: 1.0,
        modelRotationY: 0,
        thumbnailUrl: null,
        maxAmmo: 41,
        liveries: [
          { id: 'digital', label: 'PLA Digital' },
          { id: 'olive',   label: 'PLA Olive' },
          { id: 'arid',    label: 'Arid Steppe' }
        ],
        ammo: [
          { code: 'APFSDS', label: 'DTC10-125 APFSDS', count: 23, pen: '680 mm', dmg: 455 },
          { code: 'HEAT',   label: 'ZPT-98 HEAT-FS',   count: 11, pen: '540 mm', dmg: 500 },
          { code: 'HE',     label: '125mm HE-Frag',    count: 7,  pen: '98 mm',  dmg: 630 }
        ],
        stats: { firepower: 94, survivability: 91, mobility: 84, concealment: 64, spotting: 86 },
        specs: {
          firepower: formatFirepowerSpec('type99a', '680 mm ZPT-98', 'Autoloader'),
          survivability: '2,200 HP / FY-5 ERA',
          mobility: formatMobilitySpec('type99a'),
          concealment: '32% Still / 22% Moving',
          spotting: '415 m View / JD-3 Dazzler + IR'
        }
      }
    ];

    /* ==========================================================================
       2. SVG COUNTRY FLAGS, BATTLE MODES, SIDEMENU & LOADOUT DATA
       ========================================================================== */
export const FLAG_SVGS = {
      USA: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="40" fill="#b22234"/><g fill="#fff"><rect y="3.08" width="60" height="3.08"/><rect y="9.23" width="60" height="3.08"/><rect y="15.38" width="60" height="3.08"/><rect y="21.54" width="60" height="3.08"/><rect y="27.69" width="60" height="3.08"/><rect y="33.85" width="60" height="3.08"/></g><rect width="24" height="21.54" fill="#3c3b6e"/><g fill="#fff"><circle cx="2" cy="2.15" r=".82"/><circle cx="6" cy="2.15" r=".82"/><circle cx="10" cy="2.15" r=".82"/><circle cx="14" cy="2.15" r=".82"/><circle cx="18" cy="2.15" r=".82"/><circle cx="22" cy="2.15" r=".82"/><circle cx="4" cy="4.31" r=".82"/><circle cx="8" cy="4.31" r=".82"/><circle cx="12" cy="4.31" r=".82"/><circle cx="16" cy="4.31" r=".82"/><circle cx="20" cy="4.31" r=".82"/><circle cx="2" cy="6.46" r=".82"/><circle cx="6" cy="6.46" r=".82"/><circle cx="10" cy="6.46" r=".82"/><circle cx="14" cy="6.46" r=".82"/><circle cx="18" cy="6.46" r=".82"/><circle cx="22" cy="6.46" r=".82"/><circle cx="4" cy="8.62" r=".82"/><circle cx="8" cy="8.62" r=".82"/><circle cx="12" cy="8.62" r=".82"/><circle cx="16" cy="8.62" r=".82"/><circle cx="20" cy="8.62" r=".82"/><circle cx="2" cy="10.77" r=".82"/><circle cx="6" cy="10.77" r=".82"/><circle cx="10" cy="10.77" r=".82"/><circle cx="14" cy="10.77" r=".82"/><circle cx="18" cy="10.77" r=".82"/><circle cx="22" cy="10.77" r=".82"/><circle cx="4" cy="12.92" r=".82"/><circle cx="8" cy="12.92" r=".82"/><circle cx="12" cy="12.92" r=".82"/><circle cx="16" cy="12.92" r=".82"/><circle cx="20" cy="12.92" r=".82"/><circle cx="2" cy="15.08" r=".82"/><circle cx="6" cy="15.08" r=".82"/><circle cx="10" cy="15.08" r=".82"/><circle cx="14" cy="15.08" r=".82"/><circle cx="18" cy="15.08" r=".82"/><circle cx="22" cy="15.08" r=".82"/><circle cx="4" cy="17.23" r=".82"/><circle cx="8" cy="17.23" r=".82"/><circle cx="12" cy="17.23" r=".82"/><circle cx="16" cy="17.23" r=".82"/><circle cx="20" cy="17.23" r=".82"/><circle cx="2" cy="19.38" r=".82"/><circle cx="6" cy="19.38" r=".82"/><circle cx="10" cy="19.38" r=".82"/><circle cx="14" cy="19.38" r=".82"/><circle cx="18" cy="19.38" r=".82"/><circle cx="22" cy="19.38" r=".82"/></g></svg>`,
      RUS: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="13.5" fill="#fff"/><rect y="13.33" width="60" height="13.5" fill="#0039a6"/><rect y="26.67" width="60" height="13.33" fill="#d52b1e"/></svg>`,
      KOR: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="40" fill="#fff"/><g transform="translate(30,20) rotate(33.69)"><circle r="10" fill="#cd2e3a"/><path d="M-10,0 A10,10 0 0,0 10,0 A5,5 0 0,0 0,0 A5,5 0 0,1 -10,0 Z" fill="#0047a0"/><g fill="#111"><rect x="-17" y="-5" width="1.7" height="10"/><rect x="-19.5" y="-5" width="1.7" height="10"/><rect x="-22" y="-5" width="1.7" height="10"/><rect x="15.3" y="-5" width="1.7" height="4.4"/><rect x="15.3" y="0.6" width="1.7" height="4.4"/><rect x="17.8" y="-5" width="1.7" height="4.4"/><rect x="17.8" y="0.6" width="1.7" height="4.4"/><rect x="20.3" y="-5" width="1.7" height="4.4"/><rect x="20.3" y="0.6" width="1.7" height="4.4"/></g></g><g transform="translate(30,20) rotate(-33.69)" fill="#111"><rect x="-17" y="-5" width="1.7" height="10"/><rect x="-19.5" y="-5" width="1.7" height="4.4"/><rect x="-19.5" y="0.6" width="1.7" height="4.4"/><rect x="-22" y="-5" width="1.7" height="10"/><rect x="15.3" y="-5" width="1.7" height="4.4"/><rect x="15.3" y="0.6" width="1.7" height="4.4"/><rect x="17.8" y="-5" width="1.7" height="10"/><rect x="20.3" y="-5" width="1.7" height="4.4"/><rect x="20.3" y="0.6" width="1.7" height="4.4"/></g></svg>`,
      CHN: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="40" fill="#ee1c25"/><g fill="#ffde00"><polygon transform="translate(10,10)" points="0,-6 1.35,-1.85 5.71,-1.85 2.18,0.71 3.53,4.85 0,2.29 -3.53,4.85 -2.18,0.71 -5.71,-1.85 -1.35,-1.85"/><polygon transform="translate(20,4) rotate(239.04)" points="0,-2 0.45,-0.62 1.9,-0.62 0.73,0.24 1.18,1.62 0,0.76 -1.18,1.62 -0.73,0.24 -1.9,-0.62 -0.45,-0.62"/><polygon transform="translate(24,8) rotate(261.87)" points="0,-2 0.45,-0.62 1.9,-0.62 0.73,0.24 1.18,1.62 0,0.76 -1.18,1.62 -0.73,0.24 -1.9,-0.62 -0.45,-0.62"/><polygon transform="translate(24,14) rotate(-74.05)" points="0,-2 0.45,-0.62 1.9,-0.62 0.73,0.24 1.18,1.62 0,0.76 -1.18,1.62 -0.73,0.24 -1.9,-0.62 -0.45,-0.62"/><polygon transform="translate(20,18) rotate(-51.34)" points="0,-2 0.45,-0.62 1.9,-0.62 0.73,0.24 1.18,1.62 0,0.76 -1.18,1.62 -0.73,0.24 -1.9,-0.62 -0.45,-0.62"/></g></svg>`,
      JPN: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="40" fill="#fff"/><circle cx="30" cy="20" r="12" fill="#bc002d"/></svg>`,
      DEU: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="13.5" fill="#0a0a0a"/><rect y="13.33" width="60" height="13.5" fill="#dd0000"/><rect y="26.67" width="60" height="13.33" fill="#ffce00"/></svg>`,
      GBR: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="60" height="40" fill="#012169"/><polygon points="0,0 7.21,0 60,35.19 60,40 52.79,40 0,4.81" fill="#fff"/><polygon points="60,0 52.79,0 0,35.19 0,40 7.21,40 60,4.81" fill="#fff"/><polygon points="0,0 30,20 30,23.21 0,3.21" fill="#c8102e"/><polygon points="30,20 30,16.79 60,36.79 60,40" fill="#c8102e"/><polygon points="30,20 30,16.79 55.19,0 60,0" fill="#c8102e"/><polygon points="0,40 4.81,40 30,23.21 30,20" fill="#c8102e"/><rect x="23.33" width="13.34" height="40" fill="#fff"/><rect y="13.33" width="60" height="13.34" fill="#fff"/><rect x="26" width="8" height="40" fill="#c8102e"/><rect y="16" width="60" height="8" fill="#c8102e"/></svg>`,
      FRA: `<svg viewBox="0 0 60 40" preserveAspectRatio="xMidYMid slice"><rect width="20.2" height="40" fill="#002395"/><rect x="20" width="20.2" height="40" fill="#fff"/><rect x="40" width="20" height="40" fill="#ed2939"/></svg>`
    };

export const BATTLE_MODES = [
      {
        id: 'standard',
        name: 'Standard Battle',
        badge: '15v15 Classic',
        desc: 'Two opposing armored formations clash across open terrain. Capture the enemy base or eliminate all hostile tanks.',
        icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>`
      },
      {
        id: 'encounter',
        name: 'Encounter',
        badge: '15v15 Contested',
        desc: 'Both teams fight to seize and hold a single neutral central capture sector under intense crossfire.',
        icon: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><polygon points="12,3 20,12 12,21 4,12" fill="rgba(245,158,11,0.16)"/><path d="M10 8v8M10 8.5l6 2.3-6 2.4"/></svg>`
      },
      {
        id: 'supremacy',
        name: 'Supremacy',
        badge: '7v7 Tactical',
        desc: 'Control multiple capture points (A, B, C) simultaneously to accumulate 1,000 Victory Points before the enemy.',
        icon: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 17l2.5-9 5.5 4.5L17.5 8 20 17H4z" fill="rgba(245,158,11,0.18)"/><line x1="4" y1="20" x2="20" y2="20"/></svg>`
      },
      {
        id: 'training',
        name: 'Custom Training Room',
        badge: 'Custom Lobby',
        desc: 'Create private proving grounds to test armor penetration, maps, and platoon tactics with zero repair costs.',
        icon: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 15l3-4 2.5 2.5L16 9"/><circle cx="16" cy="9" r="1.4" fill="#f59e0b" stroke="none"/></svg>`
      }
    ];

export const SIDEMENU_ITEMS = [
      {
        id: 'armoury',
        label: 'Armoury',
        tooltip: 'Unified Armoury — Modular Armor, Secondary Weapons & X-Ray',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M2.5 14.5h15.5l2.5 2.5-1.5 2H4l-2-2.2z" fill="currentColor" fill-opacity="0.18"/><path d="M6.5 14.5l1.6-4.2h6.8l2 4.2" fill="currentColor" fill-opacity="0.28"/><path d="M16.2 12h5.3"/><path d="M18.2 11.1h1.4v1.8h-1.4z" fill="currentColor" stroke="none"/><circle cx="6.2" cy="17.2" r="1.05" fill="currentColor" stroke="none"/><circle cx="10.1" cy="17.2" r="1.05" fill="currentColor" stroke="none"/><circle cx="14" cy="17.2" r="1.05" fill="currentColor" stroke="none"/><circle cx="17.6" cy="17.2" r="1.05" fill="currentColor" stroke="none"/></svg>`
      },
      {
        id: 'missions',
        label: 'Missions',
        tooltip: 'Missions / Events',
        badge: true,
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M7.5 3h9l1.2 4.5-5.7 3.2-5.7-3.2L7.5 3z" fill="currentColor" fill-opacity="0.14"/><polygon points="12,10.2 13.7,13.6 17.5,14.1 14.7,16.7 15.4,20.5 12,18.7 8.6,20.5 9.3,16.7 6.5,14.1 10.3,13.6" fill="currentColor" fill-opacity="0.26"/><line x1="12" y1="3" x2="12" y2="10"/></svg>`
      },
      {
        id: 'platoon',
        label: 'Platoon',
        tooltip: 'Chat / Platoon',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.2" cy="8.2" r="3" fill="currentColor" fill-opacity="0.22"/><path d="M3.2 19.5c.3-3.5 2.7-5.8 6-5.8s5.7 2.3 6 5.8H3.2z" fill="currentColor" fill-opacity="0.14"/><circle cx="16.5" cy="9.2" r="2.2" fill="currentColor" fill-opacity="0.18"/><path d="M15.8 14c2.8.2 4.8 2.2 5 5.5h-4.1"/></svg>`
      },
      {
        id: 'armory',
        label: 'Store',
        tooltip: 'Store / Supply Crates',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 8l8-4 8 4v9l-8 4-8-4V8z" fill="currentColor" fill-opacity="0.15"/><path d="M4 8l8 4 8-4M12 12v9"/></svg>`
      },
      {
        id: 'news',
        label: 'News',
        tooltip: 'Newsroom / Updates',
        badge: true,
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4" width="17" height="16" rx="1.6" fill="currentColor" fill-opacity="0.14"/><rect x="6.5" y="7" width="11" height="4.2" rx="0.6" fill="currentColor" fill-opacity="0.34" stroke="none"/><line x1="6.5" y1="14" x2="17.5" y2="14"/><line x1="6.5" y1="17" x2="13.5" y2="17"/></svg>`
      },
      {
        id: 'wiki',
        label: 'Wiki',
        tooltip: 'Wiki — Game Dictionary, Ranks & Medals',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.5h6.5a2.5 2.5 0 0 1 2.5 2.5v11.5a2 2 0 0 0-2-1.8H3V5.5z" fill="currentColor" fill-opacity="0.16"/><path d="M21 5.5h-6.5A2.5 2.5 0 0 0 12 8v11.5a2 2 0 0 1 2-1.8h7V5.5z" fill="currentColor" fill-opacity="0.1"/><line x1="5.8" y1="9.5" x2="9.5" y2="9.5"/><line x1="5.8" y1="12.5" x2="9.5" y2="12.5"/><line x1="14.5" y1="9.5" x2="18.2" y2="9.5"/><line x1="14.5" y1="12.5" x2="18.2" y2="12.5"/></svg>`
      },
      {
        id: 'profile',
        label: 'Profile',
        tooltip: 'Profile / Stats',
        icon: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 20h16"/><rect x="6" y="12" width="3" height="5"/><rect x="10.5" y="7" width="3" height="10"/><rect x="15" y="10" width="3" height="7"/></svg>`
      }
    ];

export const CONSUMABLES = [
      // ==================== LOW-PRICE TIER (STANDARD CONSUMABLES) ====================
      {
        id: 'small_repair', name: 'Small Repair Kit', shortLabel: 'S-REP', tier: 'standard',
        mode: 'Active', cooldownTag: '24s', cooldownLabel: '24s Cooldown', cooldownSec: 24, cost: 3000,
        effectBadge: 'Multi-Module + Armor Fix',
        desc: 'Repairs most damaged or broken modules (tracks, gun, turret optics, and up to 2 armor/skirt layers) at once.',
        statDelta: {}, shape: 'small_repair'
      },
      {
        id: 'small_firstaid', name: 'Small First Aid Kit', shortLabel: 'S-MED', tier: 'standard',
        mode: 'Active', cooldownTag: '24s', cooldownLabel: '24s Cooldown', cooldownSec: 24, cost: 3000,
        effectBadge: '1 Crew Heal',
        desc: 'Heals one injured crew member immediately on manual activation.',
        statDelta: {}, shape: 'small_firstaid'
      },
      {
        id: 'manual_ext', name: 'Manual Fire Extinguisher', shortLabel: 'M-EXT', tier: 'standard',
        mode: 'Active', cooldownTag: '24s', cooldownLabel: '24s Cooldown', cooldownSec: 24, cost: 3000,
        effectBadge: 'Extinguish Fire',
        desc: 'Extinguishes an active fuel or engine fire when manually triggered.',
        statDelta: {}, shape: 'manual_ext'
      },
      {
        id: 'fuel_ration', name: 'Field Fuel Ration', shortLabel: 'FUEL', tier: 'standard',
        mode: 'Passive', cooldownTag: 'PASS', cooldownLabel: 'Passive (All Match)', cost: 5000,
        effectBadge: '+5% Engine & Turret',
        desc: 'Adds +5% engine power and turret traverse speed for the whole battle.',
        statDelta: { mobility: 2 }, shape: 'fuel_ration'
      },
      {
        id: 'smoke_canister', name: 'Smoke Canister', shortLabel: 'SMOKE', tier: 'standard',
        mode: 'Active', cooldownTag: '60s', cooldownLabel: '60s Cooldown', cost: 4000,
        effectBadge: 'Smoke Screen',
        desc: 'Deploys a small defensive smoke screen behind the tank to break line of sight.',
        statDelta: { concealment: 2 }, shape: 'smoke_canister'
      },
      {
        id: 'track_patch', name: 'Emergency Tow / Track Patch', shortLabel: 'PATCH', tier: 'standard',
        mode: 'Active', cooldownTag: '45s', cooldownLabel: '45s Cooldown', cost: 2500,
        effectBadge: 'Instant Track Fix',
        desc: 'Immediately repairs blown tracks and adds a brief 3-second grip and acceleration boost.',
        statDelta: {}, shape: 'track_patch'
      },
      {
        id: 'breech_oil', name: 'Breech Oil Can', shortLabel: 'OIL', tier: 'standard',
        mode: 'Active', cooldownTag: '75s', cooldownLabel: '75s Cooldown (15s Buff)', cost: 3500,
        effectBadge: '+8% Reload Spd (15s)',
        desc: 'Small surplus tin thumb-oiler with oil-stained metal and bent brass spout. Lubricates breech block for faster loading.',
        statDelta: { firepower: 2 }, shape: 'breech_oil'
      },
      {
        id: 'spotting_optics', name: 'Field Spotting Optics', shortLabel: 'OPTICS', tier: 'standard',
        mode: 'Passive', cooldownTag: 'PASS', cooldownLabel: 'Passive (All Match)', cost: 4000,
        effectBadge: '+8% View Range',
        desc: 'Compact surplus collapsible brass-and-olive pocket monocular with dusty glass optics and flip-open dust cap.',
        statDelta: { spotting: 4 }, shape: 'spotting_optics'
      },

      // ==================== HIGH-PRICE TIER (PREMIUM & TACTICAL CONSUMABLES) ====================
      {
        id: 'large_repair', name: 'Large Repair Kit', shortLabel: 'L-REP', tier: 'premium',
        mode: 'Active + Passive', cooldownTag: '24s', cooldownLabel: '24s CD + Passive', cooldownSec: 24, cost: 20000,
        effectBadge: 'All Modules + Capped HP Trickle',
        desc: 'Repairs all damaged modules and armor layers at once, adds a slow capped HP trickle (max 22% HP), and +10% passive repair speed.',
        statDelta: { survivability: 2 }, shape: 'large_repair'
      },
      {
        id: 'large_firstaid', name: 'Large First Aid Kit', shortLabel: 'L-MED', tier: 'premium',
        mode: 'Active + Passive', cooldownTag: '24s', cooldownLabel: '24s CD + Passive', cooldownSec: 24, cost: 20000,
        effectBadge: 'All Crew +15% Res',
        desc: 'Heals all injured crew members at once and adds a passive +15% crew injury resistance.',
        statDelta: { survivability: 2 }, shape: 'large_firstaid'
      },
      {
        id: 'auto_ext', name: 'Automatic Fire Extinguisher', shortLabel: 'A-EXT', tier: 'premium',
        mode: 'Passive + Auto-Trigger', cooldownTag: '24s', cooldownLabel: '24s CD Auto-Trigger', cooldownSec: 24, cost: 20000,
        effectBadge: 'Auto Fire Stop -10% Risk',
        desc: 'Automatically puts out fires instantly when triggered and reduces fire chance by ~10%.',
        statDelta: { survivability: 2 }, shape: 'auto_ext'
      },
      {
        id: 'high_octane', name: 'High-Octane Fuel', shortLabel: '110-OCT', tier: 'premium',
        mode: 'Passive', cooldownTag: 'PASS', cooldownLabel: 'Passive (All Match)', cost: 20000,
        effectBadge: '+12% Engine & Turret',
        desc: 'Adds +10% to +12% engine power, acceleration, and turret traverse speed for the whole match.',
        statDelta: { mobility: 5 }, shape: 'high_octane'
      },
      {
        id: 'combat_rations', name: 'Combat Rations', shortLabel: 'RATIONS', tier: 'premium',
        mode: 'Passive', cooldownTag: 'PASS', cooldownLabel: 'Passive (All Match)', cost: 20000,
        effectBadge: '+10% All Crew Skills',
        desc: 'Adds +10% to all crew skills (reload, aim time, accuracy, view range, and mobility).',
        statDelta: { firepower: 4, mobility: 3, spotting: 4 }, shape: 'combat_rations'
      },
      {
        id: 'adrenaline', name: 'Reactive Adrenaline / Overdrive', shortLabel: 'OVRDRV', tier: 'premium',
        mode: 'Active', cooldownTag: '75s', cooldownLabel: '75s Cooldown (15s Buff)', cost: 15000,
        effectBadge: '+20% Reload / +10% Crit',
        desc: 'Temporarily boosts reload speed by ~20% and module damage chance by ~10% for 15 seconds.',
        statDelta: { firepower: 3 }, shape: 'adrenaline'
      }
    ];
export const CONSUMABLES_CATALOG = CONSUMABLES;

    /* --- 5-TYPE SMOKE COUNTERMEASURE CATALOG (ONLY 1 CAN BE INSTALLED) --- */
export const SMOKE_CATALOG = [
      {
        id: 'smoke_default', name: 'Default Smoke', shortLabel: 'STD', tier: 'standard', cost: 0,
        spreadWidth: '18 m (1.0x)', spreadDepth: '14 m (1.0x)', spreadHeight: '6.5 m (1.0x)',
        duration: '18 sec', thermalBlock: 'Visual Only', cooldown: '60s',
        bandColor: '#94a3b8', bodyColor: '#4a5540', plumeColor: '#cbd5e1', plumeScale: [1.0, 1.0, 1.0],
        statDelta: { concealment: 1 },
        history: 'Standard M250 / L8A1 red-phosphorus screening grenade issued across NATO and Eastern MBTs since the 1980s. Fires a balanced defensive arc of dense visual smoke.',
        desc: 'Balanced baseline smoke screen with even lateral width, forward depth, and vertical height.'
      },
      {
        id: 'smoke_heat', name: 'Heat / Thermal Smoke', shortLabel: 'IR-SMK', tier: 'premium', cost: 14000,
        spreadWidth: '17 m (0.95x)', spreadDepth: '15 m (1.05x)', spreadHeight: '7.0 m (1.08x)',
        duration: '20 sec', thermalBlock: 'Full IR / Thermal', cooldown: '65s',
        bandColor: '#f97316', bodyColor: '#363c46', plumeColor: '#fb923c', plumeScale: [0.95, 1.08, 1.05], isThermal: true,
        statDelta: { concealment: 4 },
        history: 'Developed in the late 1990s using brass-flake and carbon-fiber multispectral aerosols to defeat FLIR thermal sights and laser-guided ATGMs on modern battlefields.',
        desc: 'Infrared-opaque multispectral smoke that masks engine heat signatures from thermal optics and laser rangefinders.'
      },
      {
        id: 'smoke_wide', name: 'Extra Wide Smoke', shortLabel: 'WIDE', tier: 'standard', cost: 8000,
        spreadWidth: '30 m (+65%)', spreadDepth: '12 m (0.85x)', spreadHeight: '5.8 m (0.90x)',
        duration: '17 sec', thermalBlock: 'Visual Only', cooldown: '60s',
        bandColor: '#38bdf8', bodyColor: '#3f4f5c', plumeColor: '#bae6fd', plumeScale: [1.75, 0.88, 0.85],
        statDelta: { concealment: 2 },
        history: 'Engineered with wide-angle lateral dispersion ports so armored platoons can throw a broad horizontal curtain across open flanks and crossroads.',
        desc: 'High-dispersion lateral fan pattern that spreads much wider sideways to shield flanking moves and allied vehicles.'
      },
      {
        id: 'smoke_deep', name: 'Extra Deep Smoke', shortLabel: 'DEEP', tier: 'standard', cost: 8000,
        spreadWidth: '15 m (0.85x)', spreadDepth: '24 m (+70%)', spreadHeight: '6.2 m (0.95x)',
        duration: '19 sec', thermalBlock: 'Visual Only', cooldown: '60s',
        bandColor: '#a855f7', bodyColor: '#413a4f', plumeColor: '#d8b4fe', plumeScale: [0.85, 0.95, 1.75],
        statDelta: { concealment: 2 },
        history: 'Uses staged dual-impulse propellant charges that detonate sequentially forward, laying a deep corridor screen for assault breakthroughs.',
        desc: 'Forward-projected multi-stage smoke curtain that spreads much deeper ahead of the tank for advancing under fire.'
      },
      {
        id: 'smoke_high', name: 'High Smoke', shortLabel: 'HIGH', tier: 'standard', cost: 9000,
        spreadWidth: '16 m (0.90x)', spreadDepth: '13 m (0.92x)', spreadHeight: '11.8 m (+80%)',
        duration: '18 sec', thermalBlock: 'Visual + High Arc', cooldown: '60s',
        bandColor: '#facc15', bodyColor: '#4c4936', plumeColor: '#fef08a', plumeScale: [0.92, 1.85, 0.92],
        statDelta: { concealment: 3 },
        history: 'Formulated with buoyant warm-plume pyrotechnics to climb rapidly in urban canyons and ridgelines, denying high-ground and elevated sniper sightlines.',
        desc: 'Buoyant vertical-rising smoke cloud that spreads much higher in altitude to conceal tall hulls and ridge peeks.'
      }
    ];

export const EQUIPMENT_CATALOG = [
      { id: 'rammer', name: 'Gun Rammer', short: 'RAMMER', bonusText: '+4 Firepower', statKey: 'firepower', statDelta: 4, icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 12h10l4-2.5v5L14 12"/><path d="M19 7v10"/></svg>` },
      { id: 'stabilizer', name: 'Vert. Stabilizer', short: 'STAB', bonusText: '+3 Mobility', statKey: 'mobility', statDelta: 3, icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="#f59e0b" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>` },
      { id: 'optics', name: 'Coated Optics', short: 'OPTICS', bonusText: '+5 Spotting', statKey: 'spotting', statDelta: 5, icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9.5" cy="12" r="4.5"/><circle cx="14.5" cy="12" r="4.5"/><path d="M8 9.5a2 2 0 0 1 2.5-1"/></svg>` },
      { id: 'spall', name: 'Composite Spall Liner', short: 'ARMOR', bonusText: '+4 Survivability', statKey: 'survivability', statDelta: 4, icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/></svg>` },
      { id: 'camonet', name: 'Thermal Camo Net', short: 'CAMO', bonusText: '+6 Concealment', statKey: 'concealment', statDelta: 6, icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 4l16 16"/></svg>` }
    ];

export const STAT_DEFS = [
      { key: 'firepower', label: 'Firepower', icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h12M14 7l5 5-5 5"/></svg>` },
      { key: 'survivability', label: 'Survivability', icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/></svg>` },
      { key: 'mobility', label: 'Mobility', icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>` },
      { key: 'concealment', label: 'Concealment', icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/></svg>` },
      { key: 'spotting', label: 'Spotting', icon: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>` }
    ];

    /* --- Menu 2: Tank Upgrade Tree, Crew Perks & Camo --- */
export const UPGRADE_BRANCHES = [
      {
        key: 'gun',
        title: 'Main Armament',
        items: [
          { tier: 'Mk.I', name: '120mm L/44 Smoothbore', bonus: 'Base Firepower', statDelta: {} },
          { tier: 'Mk.II', name: '120mm L/55 High-Velocity', bonus: '+3 Firepower', costXp: 8500, costCredits: 120000, statDelta: { firepower: 3 } }
        ]
      },
      {
        key: 'turret',
        title: 'Turret Armor',
        items: [
          { tier: 'Mk.I', name: 'Composite Cast Shell', bonus: 'Base Survivability', statDelta: {} },
          { tier: 'Mk.II', name: 'Modular ERA + Blowout', bonus: '+3 Survivability', costXp: 7200, costCredits: 95000, statDelta: { survivability: 3 } }
        ]
      },
      {
        key: 'engine',
        title: 'Powerpack',
        items: [
          { tier: 'Mk.I', name: '1,200 hp Turbine / Diesel', bonus: 'Base Mobility', statDelta: {} },
          { tier: 'Mk.II', name: '1,500 hp Twin-Turbo', bonus: '+3 Mobility', costXp: 6800, costCredits: 88000, statDelta: { mobility: 3 } }
        ]
      },
      {
        key: 'tracks',
        title: 'Suspension',
        items: [
          { tier: 'Mk.I', name: 'Torsion Bar Running Gear', bonus: 'Base Traverse', statDelta: {} },
          { tier: 'Mk.II', name: 'Hydropneumatic In-Arm', bonus: '+2 Mobility, +2 Concealment', costXp: 5400, costCredits: 72000, statDelta: { mobility: 2, concealment: 2 } }
        ]
      }
    ];

export const CREW_PERKS_CATALOG = [
      { id: 'sixthsense', name: 'Sixth Sense', role: 'Commander', desc: 'Alerts commander when spotted; +2 Spotting.', statDelta: { spotting: 2 } },
      { id: 'snapshot', name: 'Snapshot Stabilizer', role: 'Gunner', desc: 'Tighter bloom on turret traverse; +2 Firepower.', statDelta: { firepower: 2 } },
      { id: 'smoothride', name: 'Smooth Ride', role: 'Driver', desc: 'Higher hull traverse grip; +2 Mobility.', statDelta: { mobility: 2 } },
      { id: 'camouflage', name: 'Thermal Masking', role: 'Crew', desc: 'Lowers IR & optical signature; +3 Concealment.', statDelta: { concealment: 3 } },
      { id: 'safestowage', name: 'Safe Stowage', role: 'Loader', desc: 'Reinforced ammo racks; +2 Survivability.', statDelta: { survivability: 2 } },
      { id: 'recon', name: 'Long-Range Recon', role: 'Commander', desc: 'Boosts optics calibration; +3 Spotting.', statDelta: { spotting: 3 } }
    ];

export const CAMO_CATALOG = [
      { id: 'factory', name: 'Factory Finish', costType: 'free', cost: 0, bonus: '+0 Concealment', statDelta: {}, primary: null, secondary: null, pattern: 'solid', previewCss: 'linear-gradient(135deg, #5d6452, #3c4234)' },
      { id: 'desert', name: 'Desert Sandstorm', costType: 'silver', cost: 45000, bonus: '+3 Concealment', statDelta: { concealment: 3 }, primary: '#b99f6d', secondary: '#8f764b', pattern: 'dunes', previewCss: 'linear-gradient(135deg, #c2a775 45%, #8c7349 55%)' },
      { id: 'woodland', name: 'Woodland Digital', costType: 'silver', cost: 60000, bonus: '+4 Concealment', statDelta: { concealment: 4 }, primary: '#3d4f34', secondary: '#24301f', pattern: 'digital', previewCss: 'repeating-linear-gradient(45deg, #3d4f34 0 8px, #253020 8px 16px)' },
      { id: 'arctic', name: 'Arctic Frost', costType: 'silver', cost: 75000, bonus: '+4 Concealment', statDelta: { concealment: 4 }, primary: '#cfd8e3', secondary: '#8091a5', pattern: 'splinter', previewCss: 'linear-gradient(135deg, #dce4ee 48%, #79899d 52%)' },
      { id: 'urban', name: 'Urban Charcoal', costType: 'gold', cost: 150, bonus: '+5 Concealment', statDelta: { concealment: 5 }, primary: '#323842', secondary: '#1c2026', pattern: 'digital', previewCss: 'linear-gradient(135deg, #353c47 50%, #191d23 50%)' },
      { id: 'vanguard', name: 'Amber Vanguard', costType: 'gold', cost: 300, bonus: '+6 Concealment', statDelta: { concealment: 6 }, primary: '#444b54', secondary: '#d97706', pattern: 'stripe', previewCss: 'linear-gradient(135deg, #3b424c 62%, #d97706 62%)' },
      { id: 't99_digital', name: 'PLA Digital', costType: 'free', cost: 0, bonus: '+2 Concealment', statDelta: { concealment: 2 }, primary: '#546046', secondary: '#394430', pattern: 'digital', liveryKey: 'digital', tankOnly: 'type99a', previewCss: 'repeating-linear-gradient(45deg, #546046 0 7px, #394430 7px 14px, #9c9277 14px 19px)' },
      { id: 't99_olive',   name: 'PLA Olive',   costType: 'free', cost: 0, bonus: '+2 Concealment', statDelta: { concealment: 2 }, primary: '#465239', secondary: '#323a29', pattern: 'solid',   liveryKey: 'olive',   tankOnly: 'type99a', previewCss: 'linear-gradient(135deg, #4b583d 55%, #343d2a 100%)' },
      { id: 't99_arid',    name: 'Arid Steppe', costType: 'free', cost: 0, bonus: '+3 Concealment', statDelta: { concealment: 3 }, primary: '#a69674', secondary: '#786b4f', pattern: 'dunes',   liveryKey: 'arid',    tankOnly: 'type99a', previewCss: 'linear-gradient(135deg, #b0a07d 42%, #7f7254 58%)' }
    ];

    /* --- Menu 4 & 5: Social, Missions, Store & Service Record (Synced to 5 Active Tanks) --- */
export const INITIAL_FRIENDS = [
      { id: 'kestrel', name: 'SGT_KESTREL', clan: '[IRON]', tank: 'M1A2 Abrams', status: 'online' },
      { id: 'titan', name: 'CAPT_TITAN', clan: '[IRON]', tank: 'Leopard 2A7+', status: 'online' },
      { id: 'valkyrie', name: 'LT_VALKYRIE', clan: '[APEX]', tank: 'Type 99A', status: 'battle' },
      { id: 'aegis', name: 'MAJ_AEGIS', clan: '[IRON]', tank: 'Challenger 2', status: 'online' },
      { id: 'phantom', name: 'CPL_PHANTOM', clan: '[VANG]', tank: 'T-90A', status: 'offline' }
    ];

export const MISSIONS_CATALOG = [
      { id: 'd1', period: 'Daily', title: 'Armored Spearhead', desc: 'Win 3 battles in any Tier VIII–X Main Battle Tank.', progress: 3, target: 3, rewardType: 'silver', reward: 120000, claimed: false },
      { id: 'd2', period: 'Daily', title: 'Precision Fire', desc: 'Deal 12,000 armor-piercing damage across battles.', progress: 9400, target: 12000, rewardType: 'freexp', reward: 2500, claimed: false },
      { id: 'w1', period: 'Weekly', title: 'Steel Vanguard Operation', desc: 'Destroy 25 enemy armored vehicles in Standard or Supremacy.', progress: 25, target: 25, rewardType: 'gold', reward: 250, claimed: false },
      { id: 'w2', period: 'Weekly', title: 'Forward Reconnaissance', desc: 'Spot 30 enemy tanks prior to taking damage.', progress: 19, target: 30, rewardType: 'silver', reward: 300000, claimed: false }
    ];

export const STORE_OFFERS = [
      { id: 'pack_std_cons', cat: 'Consumables', title: 'Standard Field Supply Crate', desc: 'Adds +5x Small Repair Kits, +5x Small First Aid Kits, +5x Manual Extinguishers, +5x Track Patches & Smoke.', costType: 'silver', cost: 42000, tag: 'STANDARD' },
      { id: 'pack_supplies', cat: 'Consumables', title: 'Premium Tactical Readiness Crate', desc: 'Adds +5x Large Repair Kits, +5x Large First Aid, +5x Auto Halon Extinguishers, +5x Combat Rations & Overdrive.', costType: 'silver', cost: 180000, tag: 'POPULAR' },
      { id: 'pack_apfsds', cat: 'Bundle', title: 'Tungsten Penetrator Bundle', desc: '250,000 Silver Credits + 4,500 Free XP combat booster.', costType: 'gold', cost: 450, tag: '-20%' },
      { id: 'pack_camo', cat: 'Camo Pack', title: 'Tactical Camo Collection', desc: 'Unlocks Desert Sandstorm & Woodland Digital across your active vehicle.', costType: 'gold', cost: 220, tag: 'CAMO' },
      { id: 'ex_silver', cat: 'Exchange', title: 'Silver Reserves Exchange', desc: 'Convert 100 Gold into 45,000 Silver Credits instantly.', costType: 'gold', cost: 100, rewardType: 'silver', reward: 45000, tag: 'EXCHANGE' },
      { id: 'ex_xp', cat: 'Exchange', title: 'Free XP Conversion', desc: 'Convert 100 Gold into 3,000 Free XP for Tech Tree research.', costType: 'gold', cost: 100, rewardType: 'freexp', reward: 3000, tag: 'EXCHANGE' }
    ];

export const SERVICE_RECORDS = {
      m1a2: { battles: 1240, wins: 742, avgDmg: 3180, mastery: 'M' },
      t90a: { battles: 915, wins: 531, avgDmg: 2990, mastery: 'M' },
      leopard2a7: { battles: 730, wins: 441, avgDmg: 3310, mastery: 'M' },
      challenger2: { battles: 615, wins: 368, avgDmg: 2940, mastery: 'M' },
      type99a: { battles: 540, wins: 311, avgDmg: 2870, mastery: 'I' }
    };

    /* --- 3-TIER AMMUNITION CATALOG (AP, HEAT, HE, MACHINE GUN) ---
       Every round has:
       1. High-Detail 3D Showcase model (360x360 spin, AP Disintegrate, PBR textures)
       2. Low-Poly Warfare LOD model (same silhouette, combat-only, not previewable)
       3. 3D-Rendered 2D HUD Icon (captured offscreen from Tier 1 model)
       ----------------------------------------------------------------------- */
export const AMMO_CATALOG = [
      // ==================== 3 DEFAULT FREE SERVICE ROUNDS (0 CR • FULL HIGH-DETAIL PBR) ====================
      {
        id: 'ap_std_free', category: 'AP', caliberTag: '120mm', code: 'AP', shape: 'apfsds', canDisintegrate: true,
        isFreePlain: true, costPerRound: 0, variantStyle: 'nato_du',
        name: 'Standard AP-T (Free)', caliber: '120×570mm Service', velocity: '1,480 m/s',
        pen: '460 mm', dmg: 380, dmgRange: '340 – 420', weight: '19.4 kg (6.8 kg dart)',
        ricochet: '74° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '24 mm pen loss',
        core: 'Hardened Steel-Tungsten Rod', stencil: '120MM STD AP-T', headstamp: '120MM • STD • AP',
        caseColor: '#b5934c', bodyColor: '#2d333b', sabotColor: '#7a8490', bandColor: '#eab308', tipColor: '#20262e',
        showcaseTris: '~2,980 tris', warfareTris: '~52 tris',
        desc: 'Standard factory-issue kinetic penetrator with brushed brass case, machined 3-petal sabot, and glowing tracer base. Free infinite resupply.'
      },
      {
        id: 'heat_std_free', category: 'HEAT', caliberTag: '120mm', code: 'HEAT', shape: 'heat',
        isFreePlain: true, costPerRound: 0, variantStyle: 'service_heat',
        name: 'Standard HEAT (Free)', caliber: '120×570mm Service', velocity: '940 m/s',
        pen: '390 mm', dmg: 440, dmgRange: '395 – 485', weight: '21.8 kg',
        ricochet: '82° Shaped Charge', extraLabel: 'Distance Drop', extraValue: 'None (Chemical Jet)',
        core: 'Precision Copper Cone Liner', stencil: '120MM STD HEAT', headstamp: '120MM • STD • HEAT',
        caseColor: '#b2914a', bodyColor: '#3f4938', sabotColor: '#566052', bandColor: '#f59e0b', tipColor: '#cbd5e1',
        showcaseTris: '~2,640 tris', warfareTris: '~48 tris',
        desc: 'Service-issue fin-stabilized shaped charge with satin brass case, olive-drab warhead, copper driving band, and machined piezo standoff probe.'
      },
      {
        id: 'he_std_free', category: 'HE', caliberTag: '120mm', code: 'HE', shape: 'he',
        isFreePlain: true, costPerRound: 0, variantStyle: 'frag_grooved',
        name: 'Standard HE (Free)', caliber: '120×570mm Service', velocity: '820 m/s',
        pen: '75 mm', dmg: 540, dmgRange: '460 – 620', weight: '23.4 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '3.4 m Splash',
        core: 'Comp-B High-Explosive Filler', stencil: '120MM STD HE-FRAG', headstamp: '120MM • STD • HE',
        caseColor: '#ae8e48', bodyColor: '#48523d', sabotColor: '#c87d44', bandColor: '#facc15', tipColor: '#94a3b8',
        showcaseTris: '~2,580 tris', warfareTris: '~42 tris',
        desc: 'Pre-fragmented steel high-explosive shell with twin copper driving bands, yellow ID stripe, and machined point-detonating nose fuze.'
      },

      // ==================== ARMOR-PIERCING (120MM & 125MM) ====================
      {
        id: 'ap_m829a4', category: 'AP', caliberTag: '120mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1650, variantStyle: 'nato_du',
        name: 'M829A4 APFSDS-T', caliber: '120×570mm NATO', velocity: '1,670 m/s',
        pen: '650 mm', dmg: 440, dmgRange: '395 – 485', weight: '20.9 kg (8.4 kg dart)',
        ricochet: '78° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '16 mm pen loss',
        core: 'Depleted Uranium Dart', stencil: '120MM M829A4 APFSDS-T', headstamp: '120MM • M829A4 • US',
        caseColor: '#b89448', bodyColor: '#2c3138', sabotColor: '#7a8490', bandColor: '#eab308', tipColor: '#1b1f24',
        showcaseTris: '~2,980 tris', warfareTris: '~52 tris',
        desc: 'Fifth-generation kinetic long-rod penetrator with 3-petal fluted sabot and heavy DU core.'
      },
      {
        id: 'ap_dm73', category: 'AP', caliberTag: '120mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 2100, variantStyle: 'long_chrome',
        name: 'DM73 L/55 APFSDS', caliber: '120×570mm L/55', velocity: '1,750 m/s',
        pen: '675 mm', dmg: 440, dmgRange: '400 – 480', weight: '21.4 kg (8.7 kg dart)',
        ricochet: '79° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '14 mm pen loss',
        core: 'Tungsten-Carbide Long Rod', stencil: '120MM DM73 KE-W', headstamp: 'DM73 • RHEINMETALL',
        caseColor: '#a68743', bodyColor: '#23282e', sabotColor: '#94a0ad', bandColor: '#f59e0b', tipColor: '#383f47',
        showcaseTris: '~3,040 tris', warfareTris: '~52 tris',
        desc: 'Ultra-high-velocity elongated chrome-tungsten monoblock dart engineered for L/55 smoothbore barrels.'
      },
      {
        id: 'ap_k279', category: 'AP', caliberTag: '120mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1850, variantStyle: 'rok_gold',
        name: 'K279 Tungsten APFSDS', caliber: '120×570mm K2 L/55', velocity: '1,760 m/s',
        pen: '660 mm', dmg: 430, dmgRange: '390 – 475', weight: '20.2 kg (8.1 kg dart)',
        ricochet: '78° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '15 mm pen loss',
        core: 'Self-Sharpening Tungsten', stencil: '120MM K279 ROK-AP', headstamp: 'K279 • 120MM • ROK',
        caseColor: '#b39149', bodyColor: '#272e28', sabotColor: '#818c94', bandColor: '#fbbf24', tipColor: '#1f2428',
        showcaseTris: '~2,980 tris', warfareTris: '~52 tris',
        desc: 'South Korean high-velocity tungsten-matrix penetrator with chamfered gold-banded sabot.'
      },
      {
        id: 'ap_ofl120f2', category: 'AP', caliberTag: '120mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1550, variantStyle: 'nato_du',
        name: 'OFL 120 F2 APFSDS', caliber: '120×570mm NATO', velocity: '1,740 m/s',
        pen: '640 mm', dmg: 425, dmgRange: '385 – 465', weight: '19.8 kg (7.9 kg dart)',
        ricochet: '77° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '17 mm pen loss',
        core: 'Monoblock DU Alloy', stencil: '120MM OFL-120-F2', headstamp: 'OFL120F2 • GIAT',
        caseColor: '#bfa052', bodyColor: '#2a2e33', sabotColor: '#6f7882', bandColor: '#facc15', tipColor: '#181a1f',
        showcaseTris: '~2,980 tris', warfareTris: '~52 tris',
        desc: 'French high-density kinetic rod optimized for rapid autoloader cyclic firing.'
      },
      {
        id: 'ap_3bm60', category: 'AP', caliberTag: '125mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1750, variantStyle: 'eastern_ribbed',
        name: '3BM60 Svinets-2', caliber: '125mm 2A46M-5', velocity: '1,700 m/s',
        pen: '630 mm', dmg: 460, dmgRange: '415 – 505', weight: '22.6 kg (9.2 kg dart)',
        ricochet: '78° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '18 mm pen loss',
        core: 'Tungsten Alloy Penetrator', stencil: '125MM 3BM60 SVINETS', headstamp: '3BM60 • 125MM',
        caseColor: '#48523d', bodyColor: '#222629', sabotColor: '#69727b', bandColor: '#facc15', tipColor: '#181a1d',
        showcaseTris: '~3,080 tris', warfareTris: '~52 tris',
        desc: 'Two-piece autoloader kinetic dart with ribbed olive propellant charge and heavy steel tail fins.'
      },
      {
        id: 'ap_dtc10', category: 'AP', caliberTag: '125mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1900, variantStyle: 'eastern_ribbed',
        name: 'DTC10-125 APFSDS', caliber: '125mm ZPT-98', velocity: '1,760 m/s',
        pen: '645 mm', dmg: 455, dmgRange: '410 – 500', weight: '22.1 kg (8.9 kg dart)',
        ricochet: '78° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '16 mm pen loss',
        core: 'High-Density Tungsten Rod', stencil: '125MM DTC10-125 AP', headstamp: 'DTC10 • 125MM',
        caseColor: '#4b5741', bodyColor: '#202429', sabotColor: '#767f88', bandColor: '#fbbf24', tipColor: '#16191d',
        showcaseTris: '~3,080 tris', warfareTris: '~52 tris',
        desc: 'Modern 125mm elongated tungsten penetrator with stepped Eastern casing for Type 99A guns.'
      },
      {
        id: 'ap_3bm42', category: 'AP', caliberTag: '125mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1100, variantStyle: 'eastern_ribbed',
        name: '3BM42 Mango', caliber: '125mm 2A46M', velocity: '1,700 m/s',
        pen: '520 mm', dmg: 435, dmgRange: '390 – 480', weight: '20.4 kg (7.1 kg dart)',
        ricochet: '76° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '22 mm pen loss',
        core: 'Twin Tungsten-Alloy Slugs', stencil: '125MM 3BM42 MANGO', headstamp: '3BM42 • 125MM',
        caseColor: '#464f3b', bodyColor: '#2b3036', sabotColor: '#666e76', bandColor: '#eab308', tipColor: '#22262b',
        showcaseTris: '~3,080 tris', warfareTris: '~52 tris',
        desc: 'Dual-slug sheathed penetrator engineered to resist shearing on angled composite armor.'
      },
      {
        id: 'ap_m774', category: 'AP', caliberTag: '120mm', code: 'APCR', shape: 'apcr', canDisintegrate: false,
        costPerRound: 950, variantStyle: 'apcr_cap',
        name: 'M774 APCR-T', caliber: '120mm Sub-Caliber', velocity: '1,520 m/s',
        pen: '540 mm', dmg: 390, dmgRange: '350 – 430', weight: '17.3 kg',
        ricochet: '74° Auto-Ricochet', extraLabel: 'Drop / 1km', extraValue: '34 mm pen loss',
        core: 'Hardened Tungsten Core', stencil: '120MM M774 APCR-T', headstamp: 'M774 • APCR',
        caseColor: '#c49d4a', bodyColor: '#3a4048', sabotColor: '#5c6470', bandColor: '#fbbf24', tipColor: '#d97706',
        showcaseTris: '~2,540 tris', warfareTris: '~44 tris',
        desc: 'Rigid composite armor-piercing round with ballistic windshield cap and heavy copper driving band.'
      },

      // ==================== HEAT (120MM & 125MM) ====================
      {
        id: 'heat_m830a1', category: 'HEAT', caliberTag: '120mm', code: 'HEAT', shape: 'heat',
        costPerRound: 1800, variantStyle: 'prox_sensor',
        name: 'M830A1 HEAT-MP-T', caliber: '120×570mm NATO', velocity: '1,410 m/s',
        pen: '480 mm', dmg: 510, dmgRange: '460 – 560', weight: '22.3 kg',
        ricochet: '85° Shaped Charge', extraLabel: 'Distance Drop', extraValue: 'None (Chemical Jet)',
        core: 'Copper Shaped-Charge Liner', stencil: '120MM M830A1 HEAT-MP', headstamp: 'M830A1 • HEAT-MP',
        caseColor: '#b99649', bodyColor: '#2b302a', sabotColor: '#3f474f', bandColor: '#facc15', tipColor: '#38bdf8',
        showcaseTris: '~2,920 tris', warfareTris: '~48 tris',
        desc: 'Multi-purpose shaped charge with illuminated cyan proximity air-ground sensor collar and piezo probe.'
      },
      {
        id: 'heat_dm12a2', category: 'HEAT', caliberTag: '120mm', code: 'HEAT', shape: 'heat',
        costPerRound: 1450, variantStyle: 'nato_heat',
        name: 'DM12A2 HEAT-MZ', caliber: '120×570mm NATO', velocity: '1,140 m/s',
        pen: '470 mm', dmg: 500, dmgRange: '450 – 550', weight: '23.2 kg',
        ricochet: '85° Shaped Charge', extraLabel: 'Distance Drop', extraValue: 'None (Chemical Jet)',
        core: 'Fin-Stabilized Shaped Charge', stencil: '120MM DM12A2 MZ', headstamp: 'DM12A2 • HEAT-MZ',
        caseColor: '#b29147', bodyColor: '#363f32', sabotColor: '#525b66', bandColor: '#eab308', tipColor: '#cbd5e1',
        showcaseTris: '~2,860 tris', warfareTris: '~48 tris',
        desc: 'NATO fin-stabilized multi-purpose chemical energy shell effective against armor and fortifications.'
      },
      {
        id: 'heat_3bk29m', category: 'HEAT', caliberTag: '125mm', code: 'HEAT', shape: 'heat_tandem',
        costPerRound: 2400, variantStyle: 'tandem_era',
        name: '3BK29M Tandem HEAT', caliber: '125mm Dual-Stage', velocity: '915 m/s',
        pen: '560 mm', dmg: 530, dmgRange: '475 – 585', weight: '24.8 kg',
        ricochet: '85° Shaped Charge', extraLabel: 'ERA Bypass', extraValue: 'Dual-Stage Precursor',
        core: 'Tandem Precursor + Main Jet', stencil: '125MM 3BK29M TANDEM', headstamp: '3BK29M • TANDEM',
        caseColor: '#454f3a', bodyColor: '#2d3528', sabotColor: '#4e5947', bandColor: '#38bdf8', tipColor: '#f59e0b',
        showcaseTris: '~3,120 tris', warfareTris: '~56 tris',
        desc: 'Dual-warhead shaped charge with visible precursor collar designed to defeat ERA blocks.'
      },
      {
        id: 'heat_3bk18m', category: 'HEAT', caliberTag: '125mm', code: 'HEAT', shape: 'heat',
        costPerRound: 1500, variantStyle: 'eastern_heat',
        name: '3BK18M HEAT-FS', caliber: '125mm 2A46M', velocity: '905 m/s',
        pen: '500 mm', dmg: 515, dmgRange: '465 – 565', weight: '23.0 kg',
        ricochet: '85° Shaped Charge', extraLabel: 'Distance Drop', extraValue: 'None (Chemical Jet)',
        core: 'Copper-Lined Shaped Charge', stencil: '125MM 3BK18M HEAT', headstamp: '3BK18M • 125MM',
        caseColor: '#49523e', bodyColor: '#333b2d', sabotColor: '#56604e', bandColor: '#38bdf8', tipColor: '#cbd5e1',
        showcaseTris: '~2,880 tris', warfareTris: '~48 tris',
        desc: 'Fin-stabilized 125mm shaped charge projectile with high-velocity copper plasma jet.'
      },

      // ==================== HE / HESH (120MM & 125MM) ====================
      {
        id: 'he_dm11', category: 'HE', caliberTag: '120mm', code: 'HE', shape: 'he',
        costPerRound: 1350, variantStyle: 'prog_fuze',
        name: 'DM11 Programmable HE', caliber: '120×570mm Airburst', velocity: '1,100 m/s',
        pen: '95 mm', dmg: 615, dmgRange: '520 – 710', weight: '24.6 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '4.6 m Splash',
        core: 'Programmable Time/Impact Fuze', stencil: '120MM DM11 PROG-HE', headstamp: 'DM11 • PROG-HE',
        caseColor: '#b89448', bodyColor: '#3a4235', sabotColor: '#c97b38', bandColor: '#f87171', tipColor: '#e2e8f0',
        showcaseTris: '~2,780 tris', warfareTris: '~42 tris',
        desc: 'Electronically programmable HE shell with inductive copper fuze ring for airburst or delay.'
      },
      {
        id: 'he_m1028', category: 'HE', caliberTag: '120mm', code: 'HE', shape: 'he',
        costPerRound: 1150, variantStyle: 'frag_grooved',
        name: 'M1028 HE-Frag / Canister', caliber: '120×570mm NATO', velocity: '1,410 m/s',
        pen: '90 mm', dmg: 620, dmgRange: '530 – 710', weight: '22.9 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '4.2 m Splash',
        core: 'High-Density Tungsten Frag', stencil: '120MM M1028 HE-FRAG', headstamp: 'M1028 • 120MM',
        caseColor: '#c29b49', bodyColor: '#383d36', sabotColor: '#b87333', bandColor: '#fb923c', tipColor: '#f1f5f9',
        showcaseTris: '~2,760 tris', warfareTris: '~42 tris',
        desc: 'High-velocity blast and fragmentation ordnance devastating light armor, optics, and external modules.'
      },
      {
        id: 'he_l31a7', category: 'HE', caliberTag: '120mm', code: 'HESH', shape: 'hesh',
        costPerRound: 1600, variantStyle: 'hesh_blunt',
        name: 'L31A7 HESH', caliber: '120mm Squash Head', velocity: '670 m/s',
        pen: '140 mm', dmg: 680, dmgRange: '580 – 780', weight: '25.8 kg',
        ricochet: '82° Plastic Squash', extraLabel: 'Blast Radius', extraValue: '3.9 m Spall Wave',
        core: '4.1 kg Plastic Explosive C4', stencil: '120MM L31A7 HESH', headstamp: 'L31A7 • UK-HESH',
        caseColor: '#a68743', bodyColor: '#4a4d3d', sabotColor: '#c27a3e', bandColor: '#facc15', tipColor: '#ef4444',
        showcaseTris: '~2,690 tris', warfareTris: '~40 tris',
        desc: 'Blunt crimson-capped plastic explosive warhead that flattens on sloped armor to send lethal spall waves.'
      },
      {
        id: 'he_3of26', category: 'HE', caliberTag: '125mm', code: 'HE', shape: 'he',
        costPerRound: 900, variantStyle: 'eastern_he',
        name: '3OF26 HE-FRAG', caliber: '125mm High-Explosive', velocity: '850 m/s',
        pen: '110 mm', dmg: 660, dmgRange: '560 – 760', weight: '26.4 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '5.1 m Splash',
        core: '3.4 kg A-IX-2 High Explosive', stencil: '125MM 3OF26 HE-FRAG', headstamp: '3OF26 • HE-FRAG',
        caseColor: '#4f5742', bodyColor: '#444e39', sabotColor: '#c27a3e', bandColor: '#facc15', tipColor: '#d1d5db',
        showcaseTris: '~2,740 tris', warfareTris: '~42 tris',
        desc: 'Heavy steel fragmentation warhead with machined point-detonating nose fuze and twin copper driving bands.'
      },
      {
        id: 'he_3of82', category: 'HE', caliberTag: '125mm', code: 'HE', shape: 'he',
        costPerRound: 1550, variantStyle: 'prog_fuze',
        name: '3OF82 Telnik Airburst', caliber: '125mm 2A46M-5', velocity: '850 m/s',
        pen: '105 mm', dmg: 690, dmgRange: '590 – 790', weight: '26.8 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '5.6 m Pre-Frag',
        core: '450 Pre-Formed Tungsten Rods', stencil: '125MM 3OF82 TELNIK', headstamp: '3OF82 • TELNIK',
        caseColor: '#4a533e', bodyColor: '#3a4232', sabotColor: '#d97706', bandColor: '#ef4444', tipColor: '#e2e8f0',
        showcaseTris: '~2,810 tris', warfareTris: '~42 tris',
        desc: 'Programmable airburst 125mm fragmentation shell dispersing 450 tungsten sub-projectiles.'
      },

      // ==================== 76MM RAPID RIFLED ORDNANCE ====================
      {
        id: 'ap_76_m331', category: 'AP', caliberTag: '76mm', code: 'APDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 420, variantStyle: 'slim_76_sabot', caliberScale: 0.74,
        name: '76mm M331A2 HVAP-DS', caliber: '76×580mm Rapid Rifled', velocity: '1,260 m/s',
        pen: '310 mm', dmg: 245, dmgRange: '220 – 270', weight: '9.4 kg',
        ricochet: '72° Auto-Ricochet', extraLabel: 'Fire Rate', extraValue: '2.3s Rapid Autoload',
        core: 'Sub-Caliber Tungsten Carbide', stencil: '76MM M331A2 HVAP', headstamp: 'M331A2 • 76MM',
        caseColor: '#d4af37', bodyColor: '#2c333b', sabotColor: '#94a3b8', bandColor: '#ef4444', tipColor: '#f8fafc',
        showcaseTris: '~1,820 tris', warfareTris: '~36 tris',
        desc: 'High-velocity 76mm discarding-sabot dart built for rapid-fire flanking against side armor and optics.'
      },
      {
        id: 'heat_76_m496', category: 'HEAT', caliberTag: '76mm', code: 'HEAT', shape: 'heat',
        costPerRound: 480, variantStyle: 'slim_76_heat', caliberScale: 0.74,
        name: '76mm M496 HEAT-FS', caliber: '76×580mm Rapid Rifled', velocity: '1,080 m/s',
        pen: '335 mm', dmg: 265, dmgRange: '240 – 290', weight: '9.8 kg',
        ricochet: '84° Shaped Charge', extraLabel: 'Distance Drop', extraValue: 'None (Chemical Jet)',
        core: 'Copper-Lined Shaped Charge', stencil: '76MM M496 HEAT', headstamp: 'M496 • 76MM',
        caseColor: '#caa53d', bodyColor: '#1f242b', sabotColor: '#475569', bandColor: '#38bdf8', tipColor: '#e2e8f0',
        showcaseTris: '~1,790 tris', warfareTris: '~36 tris',
        desc: 'Compact fin-stabilized 76mm shaped charge maintaining full penetration at long flank ranges.'
      },
      {
        id: 'he_76_m352', category: 'HE', caliberTag: '76mm', code: 'HE', shape: 'he',
        costPerRound: 290, variantStyle: 'slim_76_he', caliberScale: 0.74,
        name: '76mm M352 HE-Frag', caliber: '76×580mm Rapid Rifled', velocity: '730 m/s',
        pen: '42 mm', dmg: 310, dmgRange: '265 – 355', weight: '10.6 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '2.8 m Splash',
        core: '0.67 kg Composition B', stencil: '76MM M352 HE', headstamp: 'M352 • 76MM',
        caseColor: '#c9a642', bodyColor: '#48523a', sabotColor: '#b87333', bandColor: '#facc15', tipColor: '#cbd5e1',
        showcaseTris: '~1,740 tris', warfareTris: '~34 tris',
        desc: 'Lightweight high-explosive shell ideal for stripping tracks, ERA blocks, and turret optics rapidly.'
      },

      // ==================== 90MM LOW-RECOIL RIFLED ORDNANCE ====================
      {
        id: 'ap_90_m652', category: 'AP', caliberTag: '90mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 640, variantStyle: 'compact_90_dart', caliberScale: 0.80,
        name: '90mm M652A1 APFSDS', caliber: '90×600mm Low-Recoil', velocity: '1,380 m/s',
        pen: '380 mm', dmg: 310, dmgRange: '280 – 340', weight: '12.1 kg',
        ricochet: '75° Auto-Ricochet', extraLabel: 'Core Alloy', extraValue: 'Sintered Tungsten',
        core: 'Fin-Stabilized Tungsten Dart', stencil: '90MM M652 APFSDS', headstamp: 'M652 • 90MM',
        caseColor: '#c8a244', bodyColor: '#293038', sabotColor: '#64748b', bandColor: '#f59e0b', tipColor: '#e2e8f0',
        showcaseTris: '~1,860 tris', warfareTris: '~38 tris',
        desc: 'Modernized 90mm low-recoil fin-stabilized dart pairing fast reload with crisp tungsten penetration.'
      },
      {
        id: 'heat_90_m431', category: 'HEAT', caliberTag: '90mm', code: 'HEAT', shape: 'heat',
        costPerRound: 720, variantStyle: 'compact_90_heat', caliberScale: 0.80,
        name: '90mm M431A1 HEAT-FS', caliber: '90×600mm Low-Recoil', velocity: '1,215 m/s',
        pen: '400 mm', dmg: 340, dmgRange: '305 – 375', weight: '14.9 kg',
        ricochet: '84° Shaped Charge', extraLabel: 'Standoff Probe', extraValue: 'Piezo Impact Spike',
        core: 'High-Velocity Shaped Charge', stencil: '90MM M431A1 HEAT', headstamp: 'M431 • 90MM',
        caseColor: '#bd973f', bodyColor: '#252930', sabotColor: '#4b5563', bandColor: '#eab308', tipColor: '#f8fafc',
        showcaseTris: '~1,820 tris', warfareTris: '~38 tris',
        desc: 'Classic needle-probed 90mm fin-stabilized HEAT round with reliable angled armor defeat.'
      },
      {
        id: 'he_90_m71', category: 'HE', caliberTag: '90mm', code: 'HE', shape: 'he',
        costPerRound: 450, variantStyle: 'compact_90_he', caliberScale: 0.80,
        name: '90mm M71A1 HE-T', caliber: '90×600mm Low-Recoil', velocity: '820 m/s',
        pen: '54 mm', dmg: 390, dmgRange: '335 – 445', weight: '15.4 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '3.2 m Splash',
        core: '0.97 kg TNT / Tracer', stencil: '90MM M71A1 HE-T', headstamp: 'M71 • 90MM',
        caseColor: '#c29c45', bodyColor: '#3f4b34', sabotColor: '#c27a3e', bandColor: '#f97316', tipColor: '#e2e8f0',
        showcaseTris: '~1,770 tris', warfareTris: '~36 tris',
        desc: 'Fast-cycling 90mm high-explosive tracer shell for suppressing emplacements and breaking skirts.'
      },

      // ==================== 100MM EASTERN RIFLED ORDNANCE ====================
      {
        id: 'ap_100_3bm25', category: 'AP', caliberTag: '100mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 920, variantStyle: 'eastern_100_dart', caliberScale: 0.86,
        name: '100mm 3BM25 APFSDS', caliber: '100×695mm D-10T2S', velocity: '1,430 m/s',
        pen: '435 mm', dmg: 365, dmgRange: '330 – 400', weight: '16.5 kg',
        ricochet: '76° Auto-Ricochet', extraLabel: 'Casing Type', extraValue: 'Lacquered Steel',
        core: 'Tungsten-Carbide Penetrator', stencil: '100MM 3BM25 APFSDS', headstamp: '3BM25 • 100MM',
        caseColor: '#4c5740', bodyColor: '#2d332a', sabotColor: '#5b6352', bandColor: '#ef4444', tipColor: '#cbd5e1',
        showcaseTris: '~1,920 tris', warfareTris: '~40 tris',
        desc: 'Eastern 100mm tungsten-carbide fin-stabilized penetrator in a ribbed olive steel cartridge.'
      },
      {
        id: 'heat_100_3bk17', category: 'HEAT', caliberTag: '100mm', code: 'HEAT', shape: 'heat',
        costPerRound: 1050, variantStyle: 'eastern_heat', caliberScale: 0.86,
        name: '100mm 3BK17M HEAT-FS', caliber: '100×695mm D-10T2S', velocity: '1,085 m/s',
        pen: '440 mm', dmg: 395, dmgRange: '355 – 435', weight: '17.2 kg',
        ricochet: '85° Shaped Charge', extraLabel: 'Liner Cone', extraValue: 'Precision Copper',
        core: 'Copper-Lined Shaped Charge', stencil: '100MM 3BK17M HEAT', headstamp: '3BK17M • 100MM',
        caseColor: '#4a543f', bodyColor: '#323a2c', sabotColor: '#56604e', bandColor: '#38bdf8', tipColor: '#f59e0b',
        showcaseTris: '~1,860 tris', warfareTris: '~40 tris',
        desc: 'Fin-stabilized 100mm copper-lined shaped charge delivering consistent penetration across all ranges.'
      },
      {
        id: 'he_100_3of412', category: 'HE', caliberTag: '100mm', code: 'HE', shape: 'he',
        costPerRound: 680, variantStyle: 'eastern_he', caliberScale: 0.86,
        name: '100mm 3OF412 HE-Frag', caliber: '100×695mm D-10T2S', velocity: '900 m/s',
        pen: '68 mm', dmg: 455, dmgRange: '390 – 520', weight: '18.4 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '3.7 m Splash',
        core: '1.46 kg TNT Fragmentation', stencil: '100MM 3OF412 HE', headstamp: '3OF412 • 100MM',
        caseColor: '#4f5742', bodyColor: '#434d38', sabotColor: '#c27a3e', bandColor: '#facc15', tipColor: '#d1d5db',
        showcaseTris: '~1,810 tris', warfareTris: '~38 tris',
        desc: 'Proven 100mm fragmentation round with heavy steel casing and high-velocity flat trajectory.'
      },

      // ==================== 105MM NATO RIFLED L7/M68 ORDNANCE ====================
      {
        id: 'ap_105_m900', category: 'AP', caliberTag: '105mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 1350, variantStyle: 'nato_105_du', caliberScale: 0.92,
        name: '105mm M900 DU APFSDS', caliber: '105×617mm NATO L7/M68', velocity: '1,505 m/s',
        pen: '525 mm', dmg: 415, dmgRange: '375 – 455', weight: '17.3 kg',
        ricochet: '78° Auto-Ricochet', extraLabel: 'Core Alloy', extraValue: 'Depleted Uranium',
        core: 'Long-Rod DU Penetrator', stencil: '105MM M900 APFSDS-T', headstamp: 'M900 • 105MM',
        caseColor: '#cba448', bodyColor: '#1f2329', sabotColor: '#d4a135', bandColor: '#facc15', tipColor: '#cbd5e1',
        showcaseTris: '~1,960 tris', warfareTris: '~42 tris',
        desc: 'Pinnacle 105mm NATO depleted-uranium rod with gold-anodized sabot punching far above its caliber.'
      },
      {
        id: 'heat_105_m456', category: 'HEAT', caliberTag: '105mm', code: 'HEAT', shape: 'heat',
        costPerRound: 1180, variantStyle: 'nato_105_heat', caliberScale: 0.92,
        name: '105mm M456A2 HEAT-FS', caliber: '105×617mm NATO L7/M68', velocity: '1,170 m/s',
        pen: '460 mm', dmg: 430, dmgRange: '390 – 470', weight: '21.8 kg',
        ricochet: '85° Shaped Charge', extraLabel: 'Distance Drop', extraValue: 'None (Chemical Jet)',
        core: 'Shaped Charge Comp B', stencil: '105MM M456A2 HEAT', headstamp: 'M456A2 • 105MM',
        caseColor: '#b89444', bodyColor: '#22262b', sabotColor: '#475569', bandColor: '#eab308', tipColor: '#f8fafc',
        showcaseTris: '~1,890 tris', warfareTris: '~40 tris',
        desc: 'Standard NATO 105mm dual-band HEAT-FS projectile with high-standoff piezo nose fuze.'
      },
      {
        id: 'he_105_l35', category: 'HE', caliberTag: '105mm', code: 'HESH', shape: 'hesh',
        costPerRound: 1120, variantStyle: 'hesh_blunt', caliberScale: 0.92,
        name: '105mm L35 HESH', caliber: '105×617mm Squash Head', velocity: '730 m/s',
        pen: '127 mm', dmg: 520, dmgRange: '450 – 590', weight: '21.2 kg',
        ricochet: '82° Plastic Squash', extraLabel: 'Blast Radius', extraValue: '3.6 m Spall Wave',
        core: '2.99 kg Plastic Explosive', stencil: '105MM L35 HESH', headstamp: 'L35 • 105MM',
        caseColor: '#a88743', bodyColor: '#464d39', sabotColor: '#c27a3e', bandColor: '#facc15', tipColor: '#ef4444',
        showcaseTris: '~1,840 tris', warfareTris: '~38 tris',
        desc: 'Blunt squash-head 105mm warhead designed to flatten against sloped plates and shatter internal armor.'
      },

      // ==================== 130MM NEXT-GEN HEAVY SMOOTHBORE ORDNANCE ====================
      {
        id: 'ap_130_dm83', category: 'AP', caliberTag: '130mm', code: 'APFSDS', shape: 'apfsds', canDisintegrate: true,
        costPerRound: 3400, variantStyle: 'heavy_130_composite', caliberScale: 1.16,
        name: '130mm Rh-130 DM83 APFSDS', caliber: '130×670mm Heavy Smoothbore', velocity: '1,840 m/s',
        pen: '820 mm', dmg: 640, dmgRange: '590 – 690', weight: '30.4 kg',
        ricochet: '80° Auto-Ricochet', extraLabel: 'Muzzle Energy', extraValue: '+50% Over 120mm',
        core: 'Ultra-Long Stepped Tungsten', stencil: '130MM DM83 KE-W', headstamp: 'RH-130 • DM83',
        caseColor: '#363b42', bodyColor: '#1b1f26', sabotColor: '#4b5563', bandColor: '#f59e0b', tipColor: '#e2e8f0',
        showcaseTris: '~2,240 tris', warfareTris: '~48 tris',
        desc: 'Next-generation 130mm combustible-case penetrator with stepped tungsten core and dual-ring composite sabot.'
      },
      {
        id: 'heat_130_mp', category: 'HEAT', caliberTag: '130mm', code: 'HEAT', shape: 'heat_tandem',
        costPerRound: 3100, variantStyle: 'heavy_130_tandem', caliberScale: 1.16,
        name: '130mm DM11-130 HEAT-MP', caliber: '130×670mm Tandem MP', velocity: '1,220 m/s',
        pen: '720 mm', dmg: 680, dmgRange: '620 – 740', weight: '31.2 kg',
        ricochet: '86° Shaped Charge', extraLabel: 'ERA Bypass', extraValue: 'Heavy Tandem + Smart Fuze',
        core: 'Oversized Dual-Stage Jet', stencil: '130MM HEAT-MP TANDEM', headstamp: 'RH-130 • HEAT-MP',
        caseColor: '#393f47', bodyColor: '#232830', sabotColor: '#525b66', bandColor: '#38bdf8', tipColor: '#f59e0b',
        showcaseTris: '~2,280 tris', warfareTris: '~52 tris',
        desc: 'Massive 130mm tandem multi-purpose shaped charge engineered to punch straight through multi-layer ERA packs.'
      },
      {
        id: 'he_130_abm', category: 'HE', caliberTag: '130mm', code: 'HE', shape: 'he',
        costPerRound: 2450, variantStyle: 'heavy_130_abm', caliberScale: 1.16,
        name: '130mm HE-ABM Airburst', caliber: '130×670mm Programmable', velocity: '1,180 m/s',
        pen: '135 mm', dmg: 790, dmgRange: '690 – 890', weight: '32.6 kg',
        ricochet: 'No Ricochet (Fuze)', extraLabel: 'Blast Radius', extraValue: '6.4 m Overpressure',
        core: '5.8 kg PBXN + Tungsten Pre-Frag', stencil: '130MM HE-ABM PROG', headstamp: 'RH-130 • HE-ABM',
        caseColor: '#3b4239', bodyColor: '#30382e', sabotColor: '#c97b38', bandColor: '#ef4444', tipColor: '#f8fafc',
        showcaseTris: '~2,190 tris', warfareTris: '~46 tris',
        desc: 'Oversized 130mm programmable airburst warhead with triple-ring inductive nose fuze and massive blast shockwave.'
      },

      // ==================== MACHINE GUN (12.7MM / 12MM & 7.62MM) ====================
      {
        id: 'mg_50_m33', category: 'MG', caliberTag: '12.7mm', code: 'MG', shape: 'mg_50', canDisintegrate: false,
        costPerRound: 180, variantStyle: 'mg_std', tracerColor: '#ff4a1a', tracerLabel: 'Red-Orange',
        name: '.50 BMG M33 Ball', caliber: '12.7×99mm NATO', velocity: '890 m/s',
        pen: '28 mm', dmg: 38, dmgRange: '32 – 44', weight: '114 g (46 g bullet)',
        ricochet: '68° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 550 RPM',
        core: 'Copper FMJ / Mild Steel Core', stencil: '.50 BMG M33 BALL', headstamp: 'LC 24 • .50 BMG',
        caseColor: '#d4af37', bodyColor: '#b87333', sabotColor: '#2a2f36', bandColor: '#d4af37', tipColor: '#c87d4b',
        showcaseTris: '~2,480 tris', warfareTris: '~32 tris', mgBeltCount: 600,
        desc: 'Belted heavy roof machine gun cartridge with annealed brass bottleneck case and M9 steel belt link.'
      },
      {
        id: 'mg_50_m8', category: 'MG', caliberTag: '12.7mm', code: 'MG', shape: 'mg_50', canDisintegrate: false,
        costPerRound: 320, variantStyle: 'mg_api', tracerColor: '#ff8a1e', tracerLabel: 'Orange-Amber',
        name: '.50 BMG M8 API', caliber: '12.7×99mm NATO', velocity: '887 m/s',
        pen: '36 mm', dmg: 46, dmgRange: '39 – 53', weight: '112 g (42 g bullet)',
        ricochet: '70° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 550 RPM',
        core: 'Hardened Steel + Incendiary', stencil: '.50 BMG M8 API', headstamp: 'LC 24 • M8 API',
        caseColor: '#d4af37', bodyColor: '#b87333', sabotColor: '#252a30', bandColor: '#e2e8f0', tipColor: '#e2e8f0',
        showcaseTris: '~2,480 tris', warfareTris: '~32 tris', mgBeltCount: 500,
        desc: 'Silver-tipped Armor-Piercing Incendiary .50 cal belt round for shredding light vehicles and external optics.'
      },
      {
        id: 'mg_50_slap', category: 'MG', caliberTag: '12.7mm', code: 'MG', shape: 'mg_slap', canDisintegrate: true,
        costPerRound: 580, variantStyle: 'mg_slap', tracerColor: '#4dff5e', tracerLabel: 'Bright Green',
        name: '.50 BMG M903 SLAP', caliber: '12.7×99mm Saboted', velocity: '1,219 m/s',
        pen: '52 mm', dmg: 54, dmgRange: '46 – 62', weight: '98 g (23 g dart)',
        ricochet: '74° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 550 RPM',
        core: '7.62mm Tungsten Sabot Core', stencil: '.50 M903 SLAP', headstamp: 'WIN • M903 SLAP',
        caseColor: '#d4af37', bodyColor: '#d97706', sabotColor: '#f59e0b', bandColor: '#fbbf24', tipColor: '#1e293b',
        showcaseTris: '~2,640 tris', warfareTris: '~36 tris', mgBeltCount: 400,
        desc: 'Saboted Light Armor Penetrator firing a hyper-velocity tungsten sub-caliber dart from a .50 cal barrel.'
      },
      {
        id: 'mg_127_b32', category: 'MG', caliberTag: '12.7mm', code: 'MG', shape: 'mg_50', canDisintegrate: false,
        costPerRound: 340, variantStyle: 'mg_b32', tracerColor: '#22ff66', tracerLabel: 'Neon Green',
        name: '12.7×108mm B-32 API', caliber: '12.7×108mm Heavy MG', velocity: '850 m/s',
        pen: '38 mm', dmg: 48, dmgRange: '41 – 55', weight: '132 g (48 g bullet)',
        ricochet: '70° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 600 RPM',
        core: 'Tool-Steel Core + Incendiary', stencil: '12.7x108 B-32 API', headstamp: '188 • 12.7x108',
        caseColor: '#b89445', bodyColor: '#b56e35', sabotColor: '#23282e', bandColor: '#ef4444', tipColor: '#111827',
        showcaseTris: '~2,510 tris', warfareTris: '~32 tris', mgBeltCount: 500,
        desc: 'Black-over-red tipped heavy anti-materiel cartridge for Eastern roof remote weapon stations.'
      },
      {
        id: 'mg_762_m80', category: 'MG', caliberTag: '7.62mm', code: 'MG', shape: 'mg_762', canDisintegrate: false,
        costPerRound: 95, variantStyle: 'mg_std', tracerColor: '#ff4a1a', tracerLabel: 'Red-Orange',
        name: '7.62×51mm M80 NATO', caliber: '7.62×51mm Coaxial', velocity: '838 m/s',
        pen: '14 mm', dmg: 18, dmgRange: '14 – 22', weight: '25.4 g (9.5 g bullet)',
        ricochet: '65° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 900 RPM',
        core: 'Lead-Antimony Copper FMJ', stencil: '7.62 NATO M80', headstamp: 'NATO • 7.62x51',
        caseColor: '#d6b240', bodyColor: '#c27a3e', sabotColor: '#2d323a', bandColor: '#c27a3e', tipColor: '#c27a3e',
        showcaseTris: '~2,360 tris', warfareTris: '~28 tris', mgBeltCount: 1200,
        desc: 'High-capacity coaxial machine gun belted ammunition with annealed brass casing and M13 steel link.'
      },
      {
        id: 'mg_762_m993', category: 'MG', caliberTag: '7.62mm', code: 'MG', shape: 'mg_762', canDisintegrate: false,
        costPerRound: 210, variantStyle: 'mg_ap', tracerColor: '#ff7b24', tracerLabel: 'Orange-Amber',
        name: '7.62×51mm M993 AP', caliber: '7.62×51mm Coaxial AP', velocity: '910 m/s',
        pen: '24 mm', dmg: 23, dmgRange: '19 – 27', weight: '24.2 g (8.2 g bullet)',
        ricochet: '68° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 900 RPM',
        core: 'Tungsten-Carbide Core', stencil: '7.62 M993 WC-AP', headstamp: 'M993 • 7.62 AP',
        caseColor: '#d4af37', bodyColor: '#b87333', sabotColor: '#23282e', bandColor: '#111827', tipColor: '#111827',
        showcaseTris: '~2,360 tris', warfareTris: '~28 tris', mgBeltCount: 1000,
        desc: 'Black-tipped tungsten-carbide coaxial round built to punch through light reconnaissance armor.'
      },
      {
        id: 'mg_762_7n13', category: 'MG', caliberTag: '7.62mm', code: 'MG', shape: 'mg_762', canDisintegrate: false,
        costPerRound: 190, variantStyle: 'mg_b32', tracerColor: '#4dff5e', tracerLabel: 'Bright Green',
        name: '7.62×54mmR 7N13 AP', caliber: '7.62×54mmR PKTM Coax', velocity: '828 m/s',
        pen: '22 mm', dmg: 22, dmgRange: '18 – 26', weight: '23.8 g (9.4 g bullet)',
        ricochet: '67° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 750 RPM',
        core: 'Heat-Treated Steel Penetrator', stencil: '7.62x54R 7N13 AP', headstamp: '7N13 • 54R',
        caseColor: '#b38c42', bodyColor: '#b87333', sabotColor: '#24292e', bandColor: '#dc2626', tipColor: '#18181b',
        showcaseTris: '~2,360 tris', warfareTris: '~28 tris', mgBeltCount: 1250,
        desc: 'Rimmed Eastern coaxial machine gun cartridge with hardened steel penetrator core.'
      },

      // ==================== 20MM & 30MM AUTOCANNON ROUNDS (AP / APDS / APFSDS / HEI) ====================
      {
        id: 'mg_20_apds', category: 'MG', caliberTag: '20mm', code: 'MG', shape: 'ac_20_apds', canDisintegrate: true,
        costPerRound: 720, variantStyle: 'ac_apds', tracerColor: '#ff7b24', tracerLabel: 'Orange-Amber',
        name: '20×102mm M940 APDS-T', caliber: '20×102mm Vulcan', velocity: '1,150 m/s',
        pen: '72 mm', dmg: 74, dmgRange: '64 – 84', weight: '256 g (102 g shot)',
        ricochet: '73° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 600 RPM',
        core: 'Tungsten Sub-Caliber Penetrator', stencil: '20MM M940 APDS-T', headstamp: '20MM • M940',
        caseColor: '#c9a243', bodyColor: '#272e36', sabotColor: '#6b7280', bandColor: '#38bdf8', tipColor: '#1e293b',
        showcaseTris: '~2,580 tris', warfareTris: '~36 tris', mgBeltCount: 300,
        desc: 'High-velocity 20mm discarding-sabot armor-piercing round engineered to punch through side skirts, IFV armor, and optics.'
      },
      {
        id: 'mg_20_hei', category: 'MG', caliberTag: '20mm', code: 'MG', shape: 'ac_20', canDisintegrate: false,
        costPerRound: 540, variantStyle: 'ac_hei', tracerColor: '#ff4a1a', tracerLabel: 'Red-Orange',
        name: '20×139mm DM51 HEI-T', caliber: '20×139mm RH-202', velocity: '1,050 m/s',
        pen: '42 mm', dmg: 90, dmgRange: '78 – 102', weight: '310 g (118 g shell)',
        ricochet: '66° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 700 RPM',
        core: 'HEI Incendiary Filler', stencil: '20MM DM51 HEI-T', headstamp: '20x139 • DM51',
        caseColor: '#c09c44', bodyColor: '#4a5240', sabotColor: '#2b3036', bandColor: '#facc15', tipColor: '#ef4444',
        showcaseTris: '~2,490 tris', warfareTris: '~34 tris', mgBeltCount: 300,
        desc: '20mm autocannon high-explosive incendiary shell that rapidly shreds external camo nets, fuel drums, and roof sensors.'
      },
      {
        id: 'mg_30_apfsds', category: 'MG', caliberTag: '30mm', code: 'MG', shape: 'ac_30_apfsds', canDisintegrate: true,
        costPerRound: 1180, variantStyle: 'ac_apfsds', tracerColor: '#4dff5e', tracerLabel: 'Bright Green',
        name: '30×173mm PMC287 APFSDS-T', caliber: '30×173mm NATO', velocity: '1,385 m/s',
        pen: '118 mm', dmg: 112, dmgRange: '96 – 128', weight: '675 g (232 g dart)',
        ricochet: '76° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 200 RPM',
        core: 'Fin-Stabilized Tungsten Dart', stencil: '30MM PMC287 APFSDS', headstamp: '30x173 • PMC287',
        caseColor: '#c7a44b', bodyColor: '#232830', sabotColor: '#818c94', bandColor: '#fbbf24', tipColor: '#181c22',
        showcaseTris: '~2,860 tris', warfareTris: '~42 tris', mgBeltCount: 200,
        desc: 'Heavy 30mm autocannon fin-stabilized tungsten penetrator capable of slicing right through light armor, rear decks, and lower sides.'
      },
      {
        id: 'mg_30_ap', category: 'MG', caliberTag: '30mm', code: 'MG', shape: 'ac_30', canDisintegrate: false,
        costPerRound: 860, variantStyle: 'ac_ap', tracerColor: '#ff8a1e', tracerLabel: 'Orange-Amber',
        name: '30×173mm MK258 AP-T', caliber: '30×173mm Bushmaster II', velocity: '1,180 m/s',
        pen: '98 mm', dmg: 102, dmgRange: '88 – 116', weight: '690 g (360 g shot)',
        ricochet: '73° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 200 RPM',
        core: 'Hardened Steel-Carbide AP', stencil: '30MM MK258 AP-T', headstamp: '30x173 • MK258',
        caseColor: '#c2a046', bodyColor: '#272c34', sabotColor: '#2a2f36', bandColor: '#e2e8f0', tipColor: '#111827',
        showcaseTris: '~2,540 tris', warfareTris: '~36 tris', mgBeltCount: 220,
        desc: 'Armor-piercing solid-core 30mm autocannon cartridge delivering heavy sustained kinetic punch against flank armor and tracks.'
      },
      {
        id: 'mg_30_hei', category: 'MG', caliberTag: '30mm', code: 'MG', shape: 'ac_30', canDisintegrate: false,
        costPerRound: 790, variantStyle: 'ac_hei', tracerColor: '#22ff66', tracerLabel: 'Neon Green',
        name: '30×165mm 3UOF8 HEI-T', caliber: '30×165mm 2A42', velocity: '960 m/s',
        pen: '52 mm', dmg: 122, dmgRange: '105 – 138', weight: '842 g (389 g shell)',
        ricochet: '65° Auto-Ricochet', extraLabel: 'Belt / ROF', extraValue: '100 rds/belt • 300 RPM',
        core: 'A-IX-2 HE-Incendiary Charge', stencil: '30x165 3UOF8 HEI-T', headstamp: '30x165 • 3UOF8',
        caseColor: '#8d7a45', bodyColor: '#48523d', sabotColor: '#23282e', bandColor: '#ef4444', tipColor: '#cbd5e1',
        showcaseTris: '~2,520 tris', warfareTris: '~34 tris', mgBeltCount: 240,
        desc: 'Heavy Eastern 30mm fragmentation-incendiary shell designed to demolish external ERA, cages, optics, and engine louvers.'
      }
    ];
