/* ==========================================================================
   Battle of Armour — Battlefield Map Engines (Map 1 Forest, Map 2 City, Map 3 Desert)
   ========================================================================== */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  ProceduralPBRCache,
  LayeredRockDisplacement,
  FractalTreeBuilder,
  VolumetricNoiseBank,
  TankBlobShadow,
  BattleVolumetricPipeline
} from '../graphics/pbr.js';

export const MAP_DEFAULT_SEEDS = Object.freeze({
  map1: 1944,
  map2: 202602,
  map3: 202603
});

// Lightweight deterministic seeded PRNG (Mulberry32) for map layout & prop placement ONLY.
// Never use this for combat RNG (dispersion, damage rolls, fire chance, bot aim variance).
export function createSeededRandom(seed = 1944) {
  let a = (seed >>> 0) || 1944;
  return function seededNext() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createBattleMaps(ctx) {
  const { TankGeoOpt } = ctx;

    /* ==========================================================================
       5B. MAP 1: UPGRADED EUROPEAN FOREST (2km WORLD / 1km STRICT ARENA)
       ========================================================================== */
    const ForestTerrain = (() => {
      const TOTAL_SIZE = 2000;
      const TOTAL_HALF = TOTAL_SIZE * 0.5;   // ±1000m outer horizon footprint
      const MAP_SIZE = 1000;                 // 1km x 1km strict playable combat arena
      const HALF = MAP_SIZE * 0.5;           // ±500m strict playable boundary
      const SEED = 4208;
      const WATER_LEVEL = 3.25;
      const HILL_AMP = 28;
      const ROAD_WIDTH = 13.5;
      const FLANK_WIDTH = 8.4;
      const RIVER_WIDTH = 36;
      const SPAWN_CLEARING_R = 72;

      // Opposite Corner Spawns inside the 1km playable zone
      const SPAWNS = {
        south: { x: -355, z: 355, yaw: Math.PI * 0.75, label: 'South-West Corner Base' },
        north: { x:  355, z: -355, yaw: -Math.PI * 0.25, label: 'North-East Corner Base' }
      };

      function hash2(ix, iz, seed) {
        let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1274126177);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      }

      function smooth(t) { return t * t * (3 - 2 * t); }

      function smoothstep(e0, e1, x) {
        const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
        return t * t * (3 - 2 * t);
      }

      function noise2D(x, z, seed) {
        const ix = Math.floor(x);
        const iz = Math.floor(z);
        const fx = smooth(x - ix);
        const fz = smooth(z - iz);
        const a = hash2(ix, iz, seed);
        const b = hash2(ix + 1, iz, seed);
        const c = hash2(ix, iz + 1, seed);
        const d = hash2(ix + 1, iz + 1, seed);
        return ((a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz) * 2 - 1;
      }

      function fbm2D(x, z, seed, octaves = 4) {
        let sum = 0, amp = 0.55, freq = 1.0, norm = 0;
        for (let i = 0; i < octaves; i++) {
          sum += noise2D(x * freq, z * freq, seed + i * 131) * amp;
          norm += amp;
          freq *= 2.04;
          amp *= 0.49;
        }
        return sum / norm;
      }

      // Distance from point (px, pz) to line segment (ax, az)-(bx, bz), plus closest t and signed side
      function distToSegment(px, pz, ax, az, bx, bz) {
        const vx = bx - ax, vz = bz - az;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-6) return { dist: Math.hypot(px - ax, pz - az), t: 0, side: 0, cx: ax, cz: az };
        const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
        const cx = ax + vx * t;
        const cz = az + vz * t;
        const dx = px - cx, dz = pz - cz;
        const len = Math.sqrt(lenSq);
        const side = (dx * (-vz / len) + dz * (vx / len));
        return { dist: Math.hypot(dx, dz), t, side, cx, cz };
      }

      // Diagonal meandering river flowing from SW/West corner across to East/NE mid-section
      function getRiverCenterZ(x) {
        const u = x / HALF; // -1..+1 across playable 1km, -2..+2 across 2km
        const diag = 45 - u * 185; // x=-500 -> z=+230, x=0 -> z=+45, x=+500 -> z=-140
        const meander = 34 * Math.sin(u * Math.PI * 1.15 + 0.35) - 16 * Math.cos(u * Math.PI * 2.15 - 0.4);
        return diag + meander;
      }

      function getRiverHalfWidth(x) {
        const baseHalf = RIVER_WIDTH * 0.5;
        const bendWiden = 3.4 * Math.sin(x * 0.011 + 1.1) + 2.2 * Math.cos(x * 0.021 - 0.5);
        const bridgePinch =
          3.0 * Math.exp(-Math.pow((x - 18) / 42, 2)) +
          2.6 * Math.exp(-Math.pow((x + 255) / 36, 2)) +
          2.6 * Math.exp(-Math.pow((x - 270) / 36, 2));
        return Math.max(13.5, baseHalf + bendWiden - bridgePinch);
      }

      // 3 Bridges across the Diagonal River:
      // 1 Wide Indestructible Steel-and-Concrete Bridge + 2 Narrow Destructible Sectional Wooden Bridges
      function computeBridges() {
        const specs = [
          {
            id: 'steelBridge', name: 'Central Steel-Concrete Bridge', style: 'steel',
            destructible: false, x: 18, width: 17.4, sectionCount: 1
          },
          {
            id: 'woodBridgeWest', name: 'West Wooden Bridge', style: 'wood',
            destructible: true, x: -255, width: 6.6, sectionCount: 6
          },
          {
            id: 'woodBridgeEast', name: 'East Wooden Bridge', style: 'wood',
            destructible: true, x: 270, width: 6.6, sectionCount: 6
          }
        ];
        return specs.map((s) => {
          const z = getRiverCenterZ(s.x);
          const dz = getRiverCenterZ(s.x + 12) - getRiverCenterZ(s.x - 12);
          const riverAngle = Math.atan2(dz, 24);
          // Bridge spans perpendicular to the river channel
          const yaw = -riverAngle;
          const halfW = getRiverHalfWidth(s.x);
          const length = halfW * 2 + 18;
          const sections = [];
          const secLen = length / s.sectionCount;
          for (let i = 0; i < s.sectionCount; i++) {
            sections.push({
              index: i,
              zStart: -length * 0.5 + i * secLen,
              zEnd: -length * 0.5 + (i + 1) * secLen,
              totalPlanks: 8,
              intactPlanks: 8,
              passable: true
            });
          }
          return {
            ...s,
            z,
            length,
            yaw,
            deckY: WATER_LEVEL + 3.55,
            sections
          };
        });
      }

      const BRIDGES = computeBridges();

      // Detailed Converging Combat Tracks (SW Corner <-> Center Steel Bridge <-> NE Corner, plus Wooden Bridge spurs)
      const TRACK_PATHS = (() => {
        const sb = BRIDGES[0];
        const wb = BRIDGES[1];
        const eb = BRIDGES[2];
        const sw = SPAWNS.south;
        const ne = SPAWNS.north;
        return [
          {
            type: 'main', width: ROAD_WIDTH,
            pts: [
              [sw.x, sw.z],
              [-215, 275],
              [-95, 165],
              [sb.x - Math.sin(sb.yaw) * 32, sb.z + Math.cos(sb.yaw) * 32],
              [sb.x, sb.z],
              [sb.x + Math.sin(sb.yaw) * 32, sb.z - Math.cos(sb.yaw) * 32],
              [125, -110],
              [245, -240],
              [ne.x, ne.z]
            ]
          },
          {
            type: 'flank', width: FLANK_WIDTH,
            pts: [
              [sw.x, sw.z],
              [-320, 225],
              [wb.x - Math.sin(wb.yaw) * 26, wb.z + Math.cos(wb.yaw) * 26],
              [wb.x, wb.z],
              [wb.x + Math.sin(wb.yaw) * 26, wb.z - Math.cos(wb.yaw) * 26],
              [-190, -85],
              [-55, -235],
              [155, -315],
              [ne.x, ne.z]
            ]
          },
          {
            type: 'flank', width: FLANK_WIDTH,
            pts: [
              [sw.x, sw.z],
              [-135, 340],
              [85, 255],
              [225, 115],
              [eb.x - Math.sin(eb.yaw) * 26, eb.z + Math.cos(eb.yaw) * 26],
              [eb.x, eb.z],
              [eb.x + Math.sin(eb.yaw) * 26, eb.z - Math.cos(eb.yaw) * 26],
              [335, -245],
              [ne.x, ne.z]
            ]
          }
        ];
      })();

      function sampleTrackNetwork(x, z) {
        if (Math.abs(x) > HALF + 30 || Math.abs(z) > HALF + 30) {
          return { dist: 9999, width: ROAD_WIDTH, type: 'none' };
        }
        let bestDist = 9999, bestWidth = ROAD_WIDTH, bestType = 'none';
        for (let p = 0; p < TRACK_PATHS.length; p++) {
          const path = TRACK_PATHS[p];
          const pts = path.pts;
          for (let i = 0; i < pts.length - 1; i++) {
            const d = distToSegment(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]).dist;
            if (d < bestDist) {
              bestDist = d;
              bestWidth = path.width;
              bestType = path.type;
            }
          }
        }
        return { dist: bestDist, width: bestWidth, type: bestType };
      }

      // Trenches removed per user request — clean open terrain approaching curved forests
      const TRENCH_LINES = [];

      function sampleTrench(x, z) {
        let best = { dist: 9999, depth: 0, berm: 0, inRamp: false };
        for (let t = 0; t < TRENCH_LINES.length; t++) {
          const tr = TRENCH_LINES[t];
          const pts = tr.pts;
          for (let i = 0; i < pts.length - 1; i++) {
            const seg = distToSegment(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
            if (seg.dist < best.dist) {
              const isStartRamp = (i === 0 && seg.t < 0.25);
              const isEndRamp = (i === pts.length - 2 && seg.t > 0.75);
              const rampFade = isStartRamp ? (seg.t / 0.25) : (isEndRamp ? ((1 - seg.t) / 0.25) : 1.0);
              const trenchCut = (1.0 - smoothstep(1.3, 3.2, seg.dist)) * 1.75 * rampFade;
              // Raised dirt berm/parapet on enemy-facing side
              const bermSide = seg.side * tr.enemySide;
              const bermH = (bermSide > 1.2 && bermSide < 7.8)
                ? Math.sin(((bermSide - 1.2) / 6.6) * Math.PI) * 1.35 * rampFade
                : 0;
              best = { dist: seg.dist, depth: trenchCut, berm: bermH, inRamp: isStartRamp || isEndRamp };
            }
          }
        }
        return best;
      }

      // Naturally Curved Woodland Density Mask (+40% larger sweeping forest belts + 2x dense ambush pockets)
      function getForestDensity(x, z) {
        const curveA = Math.sin(x * 0.0062 + 0.8) * 95 + Math.cos(z * 0.0055 - 0.4) * 75;
        const n = fbm2D(x * 0.0038, z * 0.0038, SEED + 404, 3);
        // Sweeping NW curved forest belt
        const nwBand = 1.0 - smoothstep(125, 315, Math.hypot((x + 275 + curveA * 0.35) * 0.82, (z + 215) * 0.95));
        // Sweeping SE curved forest belt
        const seBand = 1.0 - smoothstep(120, 310, Math.hypot((x - 255 - curveA * 0.32) * 0.84, (z - 225) * 0.92));
        // Northern & Southern curved pockets
        const northPocket = 1.0 - smoothstep(85, 220, Math.hypot(x - 15 + curveA * 0.25, z + 350));
        const southPocket = 1.0 - smoothstep(85, 215, Math.hypot(x + 45 - curveA * 0.25, z - 365));
        const base = Math.max(nwBand, seBand, northPocket, southPocket);
        const denseCore = smoothstep(0.32, 0.78, base + n * 0.28);
        return Math.max(0, Math.min(2.0, base * 1.15 + denseCore * 0.95));
      }

      function getGrassfieldMask(x, z) {
        const dx = (x + 115) / 145;
        const dz = (z - 155) / 115;
        const wobble = 0.14 * noise2D(x * 0.012, z * 0.012, SEED + 712);
        return 1.0 - smoothstep(0.62, 1.06, Math.hypot(dx, dz) + wobble);
      }

      function getSpawnCenters() {
        return SPAWNS;
      }

      function getBaseTerrainHeight(x, z) {
        const macro = fbm2D(x * 0.0020, z * 0.0020, SEED + 11, 4);
        const detail = fbm2D(x * 0.010, z * 0.010, SEED + 57, 3);
        const nwHill = Math.exp(-Math.pow(Math.hypot(x + 290, z + 230) / 260, 2)) * 12.5;
        const seHill = Math.exp(-Math.pow(Math.hypot(x - 270, z - 240) / 250, 2)) * 11.5;
        let h = 11.2 + macro * HILL_AMP * 0.50 + detail * 2.1 + nwHill + seHill;

        // Steep natural surrounding earth berms along the strict 1km perimeter (±500m) + distant 2km horizon hills
        const edgeDist = Math.max(Math.abs(x), Math.abs(z));
        if (edgeDist > HALF - 26) {
          const bermT = smoothstep(HALF - 26, HALF + 28, edgeDist);
          const horizonWave = (0.5 + 0.5 * fbm2D(x * 0.0018, z * 0.0018, SEED + 909, 3)) * 24;
          h += bermT * (9.5 + horizonWave * smoothstep(HALF, TOTAL_HALF, edgeDist));
        }

        // Flatten Opposite Corner Spawn Pads (SW & NE)
        const dSouth = Math.hypot(x - SPAWNS.south.x, z - SPAWNS.south.z);
        const dNorth = Math.hypot(x - SPAWNS.north.x, z - SPAWNS.north.z);
        const spMask = Math.max(
          1.0 - smoothstep(SPAWN_CLEARING_R * 0.52, SPAWN_CLEARING_R * 1.18, dSouth),
          1.0 - smoothstep(SPAWN_CLEARING_R * 0.52, SPAWN_CLEARING_R * 1.18, dNorth)
        );
        if (spMask > 0.001) {
          h = h * (1 - spMask * 0.85) + 12.0 * (spMask * 0.85);
        }

        // Diagonal River Valley & Submerged Channel
        const riverZ = getRiverCenterZ(x);
        const riverHW = getRiverHalfWidth(x);
        const dRiver = Math.abs(z - riverZ);
        const valleyMask = 1.0 - smoothstep(riverHW * 0.85, riverHW + 48, dRiver);
        if (valleyMask > 0.001) {
          const bankTarget = WATER_LEVEL + 2.95;
          h = h * (1 - valleyMask * 0.88) + bankTarget * (valleyMask * 0.88);
        }
        const channelMask = 1.0 - smoothstep(riverHW * 0.30, riverHW * 1.16, dRiver);
        if (channelMask > 0.001) {
          const bedY = WATER_LEVEL - 2.6;
          h = h * (1 - channelMask) + bedY * channelMask;
        }

        // Carve Upgraded Zig-Zag Tactical Trenches + Raised Enemy-Facing Dirt Berms
        if (Math.abs(x) < HALF && Math.abs(z) < HALF) {
          const tr = sampleTrench(x, z);
          if (tr.depth > 0.01) h -= tr.depth;
          if (tr.berm > 0.01) h += tr.berm;
        }

        return h;
      }

      function getTerrainHeight(x, z) {
        let h = getBaseTerrainHeight(x, z);
        const trk = sampleTrackNetwork(x, z);
        if (trk.dist < trk.width * 1.1) {
          const dRiver = Math.abs(z - getRiverCenterZ(x));
          if (dRiver > getRiverHalfWidth(x) + 3) {
            const roadMask = 1.0 - smoothstep(trk.width * 0.42, trk.width * 1.1, trk.dist);
            const smoothH = (getBaseTerrainHeight(x + 4, z) + getBaseTerrainHeight(x - 4, z) + getBaseTerrainHeight(x, z + 4) + getBaseTerrainHeight(x, z - 4)) * 0.25;
            h = h * (1 - roadMask * 0.55) + smoothH * (roadMask * 0.55);
          }
        }
        return h;
      }

      // Bridge elevation & sectional wooden bridge destruction check
      function getBridgeSurface(x, z) {
        for (let i = 0; i < BRIDGES.length; i++) {
          const b = BRIDGES[i];
          const dx = x - b.x;
          const dz = z - b.z;
          const cos = Math.cos(-b.yaw);
          const sin = Math.sin(-b.yaw);
          const lx = dx * cos - dz * sin;
          const lz = dx * sin + dz * cos;
          const halfW = b.width * 0.5 + 0.45;
          const halfL = b.length * 0.5;
          const rampL = 13.5;
          if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfL + rampL) {
            const terrH = getTerrainHeight(x, z);
            if (Math.abs(lz) <= halfL) {
              // Check whether this wooden bridge section is still intact/passable!
              if (b.destructible) {
                const secFrac = (lz + halfL) / b.length;
                const secIdx = Math.max(0, Math.min(b.sectionCount - 1, Math.floor(secFrac * b.sectionCount)));
                const sec = b.sections[secIdx];
                if (sec && !sec.passable) {
                  return { onBridge: false, blownGap: true, y: terrH, bridge: b, section: sec };
                }
              }
              const arch = Math.cos((lz / halfL) * Math.PI * 0.5) * 0.42;
              return { onBridge: true, blownGap: false, y: Math.max(terrH, b.deckY + arch), bridge: b };
            }
            const t = 1.0 - smoothstep(halfL, halfL + rampL, Math.abs(lz));
            return { onBridge: true, blownGap: false, y: terrH * (1 - t) + b.deckY * t, bridge: b };
          }
        }
        return { onBridge: false, blownGap: false, y: getTerrainHeight(x, z), bridge: null };
      }

      function getDriveSurfaceHeight(x, z) {
        return getBridgeSurface(x, z).y;
      }

      function getZoneLabel(x, z) {
        if (Math.abs(x) > HALF - 8 || Math.abs(z) > HALF - 8) return '1KM PERIMETER';
        const br = getBridgeSurface(x, z);
        if (br.onBridge && br.bridge) return br.bridge.name.replace('Central ', '').toUpperCase();
        if (br.blownGap) return 'DESTROYED BRIDGE GAP';
        if (Math.hypot(x - SPAWNS.south.x, z - SPAWNS.south.z) < SPAWN_CLEARING_R) return 'SOUTH-WEST SPAWN';
        if (Math.hypot(x - SPAWNS.north.x, z - SPAWNS.north.z) < SPAWN_CLEARING_R) return 'NORTH-EAST SPAWN';
        if (sampleTrench(x, z).dist < 9) return 'TACTICAL TRENCHES';
        if (Math.abs(z - getRiverCenterZ(x)) < getRiverHalfWidth(x) * 0.95) return 'DIAGONAL RIVER';
        const trk = sampleTrackNetwork(x, z);
        if (trk.dist < trk.width * 0.65) return trk.type === 'main' ? 'CENTER TRACKS' : 'FLANK TRACK';
        if (getForestDensity(x, z) > 0.65) return 'DENSE CURVED FOREST';
        return 'EUROPEAN WOODLAND';
      }

      return {
        TOTAL_SIZE, TOTAL_HALF, MAP_SIZE, HALF, SEED, WATER_LEVEL, BRIDGES, SPAWNS, TRENCH_LINES,
        getRiverCenterZ, getRiverHalfWidth, getForestDensity, getGrassfieldMask,
        sampleTrackNetwork, sampleTrench, getSpawnCenters, getTerrainHeight,
        getBridgeSurface, getDriveSurfaceHeight, getZoneLabel
      };
    })();

    /* ==========================================================================
       SHARED PHYSICAL DRY SKY DOME, VOLUMETRIC fBM CLOUDS & LIGHTING PRESETS
       (100% Dry Conditions — Zero Rain, Seamless Horizon FogExp2 Synchronization)
       ========================================================================== */
    const DRY_SKY_PRESETS = Object.freeze({
      clearDay: {
        id: 'clearDay',
        label: 'Clear Day',
        zenithColor: 0x2a78d6,
        skyMidColor: 0x6ab4f8,
        horizonColor: 0xc8dcf0,
        fogColor: 0xc8dcf0,
        groundColor: 0x9a8d72,
        sunColor: 0xfff4de,
        sunDir: [0.46, 0.766, 0.45],
        sunDist: 280,
        mieStrength: 0.36,
        sunDiscIntensity: 1.38,
        cloudCoverage: 0.34,
        cloudSoftness: 0.22,
        cirrusAmount: 0.46,
        cloudSpeed: 0.014,
        cloudLitColor: 0xffffff,
        cloudShadowColor: 0x8aa8c8,
        cloudRimTint: 0xfffaf0,
        cloudUnderGlow: 0.10,
        // Forest (Map 1) bright sunlit daylight
        forest: {
          baseFogDensity: 0.00056,
          hemiSky: 0xcfe6ff,
          hemiGround: 0x9a8d72,
          hemiIntensity: 1.52,
          dirColor: 0xfff4de,
          dirIntensity: 3.0,
          fillColor: 0xdde7f2,
          fillIntensity: 0.48,
          waterDeep: 0x3b6e80,
          waterShallow: 0x4f8494,
          exposure: 1.32
        },
        // Classic City (Map 2) bright sunlit daylight
        city: {
          fogScale: 0.62,
          hemiSky: 0xcfe6ff,
          hemiGround: 0x9a8d72,
          hemiIntensity: 1.52,
          dirColor: 0xfff4de,
          dirIntensity: 3.0,
          waterDeep: 0x3b6e80,
          waterShallow: 0x4f8494,
          sunGlint: 1.24,
          exposure: 1.32
        }
      },
      morning: {
        id: 'morning',
        label: 'Morning Sun',
        zenithColor: 0x3a6da3,
        skyMidColor: 0x86aec8,
        horizonColor: 0xd9d8c8,
        fogColor: 0xd9d8c8,
        groundColor: 0x575d47,
        sunColor: 0xffe9bf,
        sunDir: [0.74, 0.38, 0.55],
        sunDist: 285,
        mieStrength: 0.36,
        sunDiscIntensity: 0.96,
        cloudCoverage: 0.46,
        cloudSoftness: 0.26,
        cirrusAmount: 0.38,
        cloudSpeed: 0.012,
        cloudLitColor: 0xfff0d6,
        cloudShadowColor: 0x7d8ea1,
        cloudRimTint: 0xffd7a8,
        cloudUnderGlow: 0.24,
        forest: {
          baseFogDensity: 0.00122,
          hemiSky: 0xd4e6f5,
          hemiGround: 0x5c6649,
          hemiIntensity: 1.42,
          dirColor: 0xfff0d6,
          dirIntensity: 3.45,
          fillColor: 0xa8c6df,
          fillIntensity: 0.65,
          waterDeep: 0x1e4447,
          waterShallow: 0x527564,
          exposure: 1.03
        },
        city: {
          fogScale: 0.92,
          hemiSky: 0xcfe2f5,
          hemiGround: 0x80847e,
          hemiIntensity: 1.28,
          dirColor: 0xfff0d6,
          dirIntensity: 2.65,
          waterDeep: 0x1e506a,
          waterShallow: 0x3e8192,
          sunGlint: 1.06,
          exposure: 1.05
        }
      },
      overcast: {
        id: 'overcast',
        label: 'High Overcast',
        zenithColor: 0x8795a2,
        skyMidColor: 0xaab4be,
        horizonColor: 0xc5cdd4,
        fogColor: 0xc5cdd4,
        groundColor: 0x565c56,
        sunColor: 0xeef3f7,
        sunDir: [0.34, 0.84, 0.42],
        sunDist: 270,
        mieStrength: 0.10,
        sunDiscIntensity: 0.04,
        cloudCoverage: 0.88,
        cloudSoftness: 0.38,
        cirrusAmount: 0.14,
        cloudSpeed: 0.010,
        cloudLitColor: 0xe3e9ef,
        cloudShadowColor: 0x8793a0,
        cloudRimTint: 0xedf2f6,
        cloudUnderGlow: 0.02,
        forest: {
          baseFogDensity: 0.00172,
          hemiSky: 0xcad3da,
          hemiGround: 0x484f44,
          hemiIntensity: 1.42,
          dirColor: 0xe6edf2,
          dirIntensity: 1.15,
          fillColor: 0xa8b3bc,
          fillIntensity: 0.34,
          waterDeep: 0x26393f,
          waterShallow: 0x4f6160,
          exposure: 0.98
        },
        city: {
          fogScale: 1.16,
          hemiSky: 0xd0d9e2,
          hemiGround: 0x676d72,
          hemiIntensity: 1.12,
          dirColor: 0xe6edf4,
          dirIntensity: 0.78,
          waterDeep: 0x2b4352,
          waterShallow: 0x486270,
          sunGlint: 0.24,
          exposure: 1.00
        }
      },
      goldenHour: {
        id: 'goldenHour',
        label: 'Golden Hour',
        zenithColor: 0x243e6e,
        skyMidColor: 0xc08666,
        horizonColor: 0xebb47e,
        fogColor: 0xebb47e,
        groundColor: 0x5c4b3c,
        sunColor: 0xffba6b,
        sunDir: [0.86, 0.22, 0.46],
        sunDist: 295,
        mieStrength: 0.56,
        sunDiscIntensity: 1.12,
        cloudCoverage: 0.50,
        cloudSoftness: 0.26,
        cirrusAmount: 0.48,
        cloudSpeed: 0.013,
        cloudLitColor: 0xffca96,
        cloudShadowColor: 0x5c576e,
        cloudRimTint: 0xff9f59,
        cloudUnderGlow: 0.52,
        forest: {
          baseFogDensity: 0.00138,
          hemiSky: 0xe0b48d,
          hemiGround: 0x4b4232,
          hemiIntensity: 0.86,
          dirColor: 0xffb86b,
          dirIntensity: 2.45,
          fillColor: 0x7e8eb0,
          fillIntensity: 0.38,
          waterDeep: 0x26323a,
          waterShallow: 0x6a5846,
          exposure: 1.03
        },
        city: {
          fogScale: 0.98,
          hemiSky: 0xe0b58f,
          hemiGround: 0x695a4c,
          hemiIntensity: 0.72,
          dirColor: 0xffb86b,
          dirIntensity: 1.48,
          waterDeep: 0x23384a,
          waterShallow: 0x61594f,
          sunGlint: 1.18,
          exposure: 1.05
        }
      },
      night: {
        id: 'night',
        label: 'Night Battle',
        zenithColor: 0x050914,
        skyMidColor: 0x0e1930,
        horizonColor: 0x1a2842,
        fogColor: 0x142036,
        groundColor: 0x101622,
        sunColor: 0x9ab8e8,
        sunDir: [-0.46, 0.58, -0.66],
        sunDist: 280,
        mieStrength: 0.08,
        sunDiscIntensity: 0.28,
        cloudCoverage: 0.34,
        cloudSoftness: 0.32,
        cirrusAmount: 0.28,
        cloudSpeed: 0.008,
        cloudLitColor: 0x3c4e6b,
        cloudShadowColor: 0x0f1626,
        cloudRimTint: 0x7a99c8,
        cloudUnderGlow: 0.05,
        forest: {
          baseFogDensity: 0.00185,
          hemiSky: 0x2c4268,
          hemiGround: 0x121916,
          hemiIntensity: 0.42,
          dirColor: 0x8eaee0,
          dirIntensity: 0.55,
          fillColor: 0x22334d,
          fillIntensity: 0.24,
          waterDeep: 0x07131e,
          waterShallow: 0x132638,
          exposure: 0.96
        },
        city: {
          fogScale: 1.15,
          hemiSky: 0x314568,
          hemiGround: 0x1a1d24,
          hemiIntensity: 0.38,
          dirColor: 0x8eaee0,
          dirIntensity: 0.48,
          waterDeep: 0x071526,
          waterShallow: 0x142a40,
          sunGlint: 0.32,
          exposure: 0.98
        }
      }
    });

    function normalizeSkyPreset(name) {
      const k = String(name || 'morning').trim().toLowerCase().replace(/[\s_-]+/g, '');
      if (k === 'night' || k === 'nightbattle' || k === 'midnight' || k === 'dark') return 'night';
      if (k === 'clearday' || k === 'clear' || k === 'daylight' || k === 'day') return 'clearDay';
      if (k === 'highovercast' || k === 'overcast' || k === 'cloudy') return 'overcast';
      if (k === 'goldenhour' || k === 'golden' || k === 'sunset' || k === 'dusk') return 'goldenHour';
      return 'morning';
    }

    function createDrySkyDome(THREE, radius = 1650) {
      const init = DRY_SKY_PRESETS.morning;
      const uniforms = {
        uTime: { value: 0 },
        uZenithColor: { value: new THREE.Color(init.zenithColor) },
        uSkyMidColor: { value: new THREE.Color(init.skyMidColor) },
        uHorizonColor: { value: new THREE.Color(init.horizonColor) },
        uGroundColor: { value: new THREE.Color(init.groundColor) },
        uSunDir: { value: new THREE.Vector3(init.sunDir[0], init.sunDir[1], init.sunDir[2]).normalize() },
        uSunColor: { value: new THREE.Color(init.sunColor) },
        uMieStrength: { value: init.mieStrength },
        uSunDiscIntensity: { value: init.sunDiscIntensity },
        uCloudCoverage: { value: init.cloudCoverage },
        uCloudSoftness: { value: init.cloudSoftness },
        uCirrusAmount: { value: init.cirrusAmount },
        uCloudSpeed: { value: init.cloudSpeed },
        uCloudLitColor: { value: new THREE.Color(init.cloudLitColor) },
        uCloudShadowColor: { value: new THREE.Color(init.cloudShadowColor) },
        uCloudRimTint: { value: new THREE.Color(init.cloudRimTint || init.sunColor) },
        uCloudUnderGlow: { value: init.cloudUnderGlow || 0.2 },
        uCloudOctaves: { value: 4.0 },
        uAtmoTier: { value: 3.0 },        // 0=ExLow, 1=Low, 2=Med, 3=High, 4=Ultra
        uExternalClouds: { value: 0.0 }   // 1.0 when offscreen raymarched volumetric clouds composite over sky
      };

      const material = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms,
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uZenithColor;
          uniform vec3 uSkyMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uGroundColor;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform float uMieStrength;
          uniform float uSunDiscIntensity;
          uniform float uCloudCoverage;
          uniform float uCloudSoftness;
          uniform float uCirrusAmount;
          uniform float uCloudSpeed;
          uniform vec3 uCloudLitColor;
          uniform vec3 uCloudShadowColor;
          uniform vec3 uCloudRimTint;
          uniform float uCloudUnderGlow;
          uniform float uCloudOctaves;
          uniform float uAtmoTier;
          uniform float uExternalClouds;
          varying vec3 vWorldDir;

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          float fbm4(vec2 p) {
            float v = 0.0;
            float amp = 0.5;
            mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
            for (int i = 0; i < 5; i++) {
              if (float(i) >= uCloudOctaves) break;
              v += amp * vnoise(p);
              p = rot * p * 2.03 + vec2(13.7, 7.1);
              amp *= 0.5;
            }
            return v;
          }

          float fbm3(vec2 p) {
            float v = 0.0;
            float amp = 0.55;
            mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
            for (int i = 0; i < 3; i++) {
              v += amp * vnoise(p);
              p = rot * p * 2.12 + vec2(5.3, 11.9);
              amp *= 0.48;
            }
            return v;
          }

          // Rounded puffy cumulus density sampler (combines smooth fBM envelope with billowy rounded puffs)
          float sampleCumulus(vec2 uv, float drift) {
            float macro = fbm4(uv);
            float puffRaw = fbm3(uv * 2.15 + vec2(-drift * 0.35, drift * 0.22));
            float billows = 1.0 - abs(puffRaw * 2.0 - 1.0); // Rounded cauliflower puff ridges
            float fine = vnoise(uv * 5.2 + vec2(drift * 0.6, -drift * 0.4));
            return macro * 0.60 + billows * 0.30 + fine * 0.10;
          }

          void main() {
            vec3 d = normalize(vWorldDir);
            vec3 sDir = normalize(uSunDir);
            float h = d.y;
            float posH = max(h, 0.0);

            // EXTRA LOW (uAtmoTier < 0.5): Fast 2-color vertical gradient sky + visible Sun disc
            if (uAtmoTier < 0.5) {
              vec3 fastSky = mix(uHorizonColor, uZenithColor, pow(posH, 0.55));
              float fCos = max(dot(d, sDir), 0.0);
              float fDisc = smoothstep(0.9982, 0.9994, fCos) * 2.8 * uSunDiscIntensity;
              float fHalo = pow(fCos, 48.0) * 0.55 * uSunDiscIntensity;
              fastSky += uSunColor * (fDisc + fHalo);
              if (h < 0.0) fastSky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, 0.35, -h) * 0.55);
              gl_FragColor = vec4(fastSky, 1.0);
              return;
            }

            // 1. Physical Analytical Rayleigh + Mie Atmospheric Scattering driven by sun elevation & weather preset
            float sunDot = dot(d, sDir);
            float cosTheta = max(sunDot, 0.0);
            float sunElev = clamp(sDir.y, 0.04, 1.0);
            // Optical airmass approximation near horizon
            float airmass = 1.0 / (posH + 0.14);
            float rayleighPhase = 0.75 * (1.0 + sunDot * sunDot);
            // Wavelength-selective Rayleigh scattering curve blended cleanly with active weather palette
            vec3 betaR = vec3(0.24, 0.52, 1.0);
            vec3 opticalScatter = exp(-betaR * (0.28 + 0.36 * (1.0 - sunElev)) * clamp(airmass * 0.28, 0.0, 2.2));
            float midCurve = smoothstep(0.0, 0.44, posH);
            float zenCurve = pow(posH, 0.56);
            vec3 sky = mix(uHorizonColor, uSkyMidColor, midCurve);
            sky = mix(sky, uZenithColor, zenCurve * 0.84);
            // Modulate with physical Rayleigh directional scatter & elevation warmth
            sky *= mix(vec3(1.0), 0.78 + 0.34 * rayleighPhase * mix(vec3(1.0), opticalScatter + 0.45, 0.45), 0.55);

            // Horizon aerial airglow band (enhanced warm sunset/morning horizon glow on Ultra)
            float horizonBand = exp(-posH * (uAtmoTier >= 3.5 ? 5.6 : 7.0));
            sky = mix(sky, uHorizonColor, horizonBand * (uAtmoTier >= 3.5 ? 0.66 : 0.56));

            // Henyey-Greenstein Mie forward scattering around solar disk
            float gMie = uAtmoTier >= 3.5 ? 0.82 : 0.76;
            float g2 = gMie * gMie;
            float hgMie = (1.0 - g2) / max(0.001, 4.0 * 3.14159 * pow(1.0 + g2 - 2.0 * gMie * sunDot, 1.5));
            float mieScatter = clamp(hgMie * 0.095, 0.0, 0.85) * (0.48 + 0.52 * horizonBand) * clamp(uMieStrength * 2.1, 0.18, 1.35);
            float sunCorona  = (pow(cosTheta, 64.0) * 0.72 + pow(cosTheta, 14.0) * 0.22) * uSunDiscIntensity;
            float sunDisc    = smoothstep(0.9982, 0.9994, cosTheta) * 2.8;
            sky += uSunColor * mieScatter * (uAtmoTier >= 3.5 ? 1.18 : 1.0);

            // 2. Tiered Sky-Dome Clouds:
            //    - Low (uAtmoTier == 1): Single-layer 2D scrolling procedural cloud dome (1 lightweight pass)
            //    - Medium (uAtmoTier == 2): Dual-layer parallax lit procedural cloud deck (cirrus + warm sunlit cumulus + dark bases)
            //    - High / Ultra with uExternalClouds > 0.5: Sky dome skips heavy clouds because offscreen raymarched volumetric clouds composite cleanly on top!
            float cloudOcc = 0.0;
            if (h > 0.010 && uExternalClouds < 0.5) {
              float invHHigh = 1.0 / (h + 0.18);
              float invHMid  = 1.0 / (h + 0.13);
              float drift = uTime * uCloudSpeed;
              float horizonFade = smoothstep(0.015, 0.23, h);

              if (uAtmoTier < 1.5) {
                // LOW TIER: Fast single-layer 2D scrolling procedural cloud sheet
                vec2 uv1 = d.xz * invHMid * 0.52 + vec2(drift * 1.05, drift * 0.42);
                float n1 = vnoise(uv1) * 0.65 + vnoise(uv1 * 2.2 + vec2(3.1, 1.7)) * 0.35;
                float th = mix(0.68, 0.28, clamp(uCloudCoverage, 0.0, 1.0));
                float dens = smoothstep(th, th + uCloudSoftness + 0.06, n1);
                vec3 cCol = mix(uCloudShadowColor, uCloudLitColor, 0.55 + 0.35 * cosTheta);
                cCol = mix(uHorizonColor, cCol, horizonFade);
                float cAlpha = dens * horizonFade * 0.78;
                sky = mix(sky, cCol, cAlpha);
                cloudOcc = clamp(cAlpha, 0.0, 1.0);
              } else {
                // MEDIUM (and High/Ultra fallback): Dual-layer parallax lit procedural cloud deck
                if (uCirrusAmount > 0.01) {
                  vec2 cirBase = d.xz * invHHigh;
                  vec2 cirWind = vec2(drift * 0.58, drift * 0.22);
                  vec2 cirUV = cirBase * vec2(0.75, 2.25) + cirWind;
                  vec2 warp = vec2(
                    fbm3(cirUV * 0.85 + vec2(3.1, 1.7)),
                    fbm3(cirUV * 0.85 + vec2(-2.4, 5.2))
                  );
                  float cirField = fbm4(cirUV * 1.25 + (warp - 0.5) * 0.95);
                  float cirStreak = smoothstep(0.50, 0.80, cirField) * (0.65 + 0.35 * smoothstep(0.45, 0.78, warp.x));
                  float cirFade = smoothstep(0.03, 0.26, h);
                  float cirAlpha = cirStreak * uCirrusAmount * cirFade * 0.52;
                  vec3 cirCol = mix(uCloudLitColor, uCloudRimTint, 0.32 + pow(cosTheta, 8.0) * 0.42);
                  cirCol = mix(uHorizonColor, cirCol, cirFade);
                  sky = mix(sky, cirCol, cirAlpha);
                }

                vec2 cumUV = d.xz * invHMid * 0.56 + vec2(drift * 1.12, drift * 0.44);
                float rawDensity = sampleCumulus(cumUV, drift);
                float threshold = mix(0.70, 0.24, clamp(uCloudCoverage, 0.0, 1.0));
                float density = smoothstep(threshold, threshold + uCloudSoftness, rawDensity);

                vec2 sunDirXZ = normalize(sDir.xz + vec2(0.0001));
                float nSunNear = sampleCumulus(cumUV + sunDirXZ * 0.09, drift);
                float nSunFar  = sampleCumulus(cumUV + sunDirXZ * 0.22, drift);
                float sunSlope = (rawDensity - nSunNear) * 2.4 + (rawDensity - nSunFar) * 1.25;
                float coreThick = smoothstep(0.18, 0.92, density);
                float litFactor = clamp(0.62 + sunSlope - coreThick * 0.34 + posH * 0.14, 0.0, 1.0);

                float edgeMask = density * (1.0 - density * 0.72);
                float sunRim = pow(cosTheta, 10.0) * edgeMask * 0.42 * (0.35 + 0.65 * uSunDiscIntensity);
                float silverLining = pow(cosTheta, 22.0) * (1.0 - density * 0.62) * 0.22 * uSunDiscIntensity;

                vec3 shadedBase = mix(uCloudShadowColor, uCloudRimTint, uCloudUnderGlow * (1.0 - coreThick * 0.55) * (0.45 + 0.55 * pow(cosTheta, 3.0)));
                vec3 cloudCol = mix(shadedBase, uCloudLitColor, litFactor);
                cloudCol += uCloudRimTint * sunRim + uSunColor * silverLining;

                cloudCol = mix(uHorizonColor, cloudCol, horizonFade);
                float cloudAlpha = density * horizonFade * mix(0.84, 0.97, uCloudCoverage);

                sky = mix(sky, cloudCol, cloudAlpha);
                cloudOcc = clamp(cloudAlpha, 0.0, 1.0);
              }
            }

            // Crisp solar corona & disc
            float discVis = (1.0 - cloudOcc * 0.96) * smoothstep(-0.01, 0.03, h);
            sky += uSunColor * sunCorona * discVis;
            sky = min(sky, vec3(1.12));
            sky += uSunColor * sunDisc * 0.55 * uSunDiscIntensity * discVis;
            sky = min(sky, vec3(1.42));

            if (h < 0.0) {
              float downT = smoothstep(0.0, 0.35, -h);
              sky = mix(uHorizonColor, mix(uHorizonColor, uGroundColor, 0.55), downT);
            }

            gl_FragColor = vec4(sky, 1.0);
          }
        `
      });

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 28), material);
      mesh.frustumCulled = false;
      mesh.renderOrder = -10;

      function applyPreset(presetKey) {
        const key = normalizeSkyPreset(presetKey);
        const p = DRY_SKY_PRESETS[key];
        uniforms.uZenithColor.value.setHex(p.zenithColor);
        uniforms.uSkyMidColor.value.setHex(p.skyMidColor);
        uniforms.uHorizonColor.value.setHex(p.horizonColor);
        uniforms.uGroundColor.value.setHex(p.groundColor);
        uniforms.uSunDir.value.set(p.sunDir[0], p.sunDir[1], p.sunDir[2]).normalize();
        uniforms.uSunColor.value.setHex(p.sunColor);
        uniforms.uMieStrength.value = p.mieStrength;
        uniforms.uSunDiscIntensity.value = p.sunDiscIntensity;
        uniforms.uCloudCoverage.value = p.cloudCoverage;
        uniforms.uCloudSoftness.value = p.cloudSoftness;
        uniforms.uCirrusAmount.value = p.cirrusAmount;
        uniforms.uCloudSpeed.value = p.cloudSpeed;
        uniforms.uCloudLitColor.value.setHex(p.cloudLitColor);
        uniforms.uCloudShadowColor.value.setHex(p.cloudShadowColor);
        uniforms.uCloudRimTint.value.setHex(p.cloudRimTint || p.sunColor);
        uniforms.uCloudUnderGlow.value = p.cloudUnderGlow || 0.15;
        return p;
      }

      return { mesh, material, uniforms, applyPreset };
    }

    function createOriginalMap1(renderer, camera) {
      const lodChunks = [];
      let currentQualityTier = 'high';
      const debugStats = {
        activeMap: 'map1',
        qualityTier: 'High',
        within100mCount: 0,
        outside100mLodCount: 0,
        treeInstanceCount: 0,
        bushGrassInstanceCount: 0,
        playerSideSpawn: '0, 0',
        enemySideSpawn: '0, 0'
      };

    // =========================================================================
    // 1. CONFIGURABLE MAP SIZE & QUALITY ARCHITECTURE
    // =========================================================================
    const SIZE_PRESETS = {
      mini:     { label: 'Mini 600m',     size: 600,  terrainSegs: 224, grassMul: 0.52, treeMul: 0.45, bushMul: 0.50, rockMul: 0.60 },
      classic:  { label: 'Classic 1000m', size: 1000, terrainSegs: 216, grassMul: 1.00, treeMul: 1.00, bushMul: 1.00, rockMul: 1.00 },
      campaign: { label: 'Campaign 2000m', size: 2000, terrainSegs: 320, grassMul: 1.65, treeMul: 1.95, bushMul: 1.85, rockMul: 1.50 }
    };

    const QUALITY_PRESETS = {
      extra_low: {
        desc: 'Extra Low · Max FPS Baseline',
        texSize: 256, sprigSize: 256, groundSize: 512, pbr: false, aniso: 1,
        shadowMap: 0, shadowRadius: 75, pr: 1.0, fogScale: 1.26,
        grassDensity: 0.18, grassDrawDist: 145, treeDensity: 0.60, bushDensity: 0.48,
        leafDensityScale: 0.0, sky: false, env: false, wind: false
      },
      low: {
        desc: 'Low · Entry Terrain',
        texSize: 256, sprigSize: 256, groundSize: 512, pbr: false, aniso: 2,
        shadowMap: 1024, shadowRadius: 75, pr: 1.0, fogScale: 1.15,
        grassDensity: 0.34, grassDrawDist: 185, treeDensity: 0.74, bushDensity: 0.62,
        leafDensityScale: 0.0, sky: true, env: false, wind: false
      },
      medium: {
        desc: 'Medium · Crisp Sculpted',
        texSize: 512, sprigSize: 512, groundSize: 512, pbr: true, aniso: 4,
        shadowMap: 1024, shadowRadius: 80, pr: 1.25, fogScale: 1.0,
        grassDensity: 0.24, grassDrawDist: 175, treeDensity: 0.78, bushDensity: 0.66,
        leafDensityScale: 0.0, sky: true, env: true, wind: false
      },
      high: {
        desc: 'High · 60 FPS Target',
        texSize: 512, sprigSize: 512, groundSize: 1024, pbr: true, aniso: 4,
        shadowMap: 2048, shadowRadius: 95, pr: 1.5, fogScale: 0.88,
        grassDensity: 1.00, grassDrawDist: 310, treeDensity: 1.00, bushDensity: 1.00,
        leafDensityScale: 0.45, sky: true, env: true, wind: true
      },
      ultra: {
        desc: 'Ultra · Maximum Foliage',
        texSize: 1024, sprigSize: 1024, groundSize: 1024, pbr: true, aniso: 8,
        shadowMap: 2048, shadowRadius: 100, pr: 1.75, fogScale: 0.78,
        grassDensity: 1.55, grassDrawDist: 420, treeDensity: 1.15, bushDensity: 1.20,
        leafDensityScale: 0.72, sky: true, env: true, wind: true
      }
    };

    const MAP_CONFIG = {
      preset: 'classic',      // 'mini' | 'classic' | 'campaign'
      size: 1000,             // Automatically synced to preset (600, 1000, or 2000 meters)
      quality: 'high',        // 'low' | 'medium' | 'high' | 'ultra'
      lighting: 'morning',    // 'morning' | 'overcast'
      windEnabled: true,
      seed: MAP_DEFAULT_SEEDS.map1,
      waterLevel: -1.35,
      densities: {
        trees: 1.0,
        bushes: 1.0,
        grass: 1.0,
        rocks: 1.0
      }
    };

    // Integration Spawn Points (populated automatically on every map build)
    const SPAWNS = {
      north: { center: { x: 0, y: 0, z: 0 }, heading: 0, slots: [] },
      south: { center: { x: 0, y: 0, z: 0 }, heading: Math.PI, slots: [] }
    };

    // =========================================================================
    // 2. EXISTING ForestAssets LIBRARY (4-Tier Instancing-Ready Blueprints)
    //    Preserves exact tree, bush, grass, and rock shapes from the Showcase
    // =========================================================================
    const ForestAssets = (() => {
      const TIER_LEVEL = { extra_low: 0, low: 0, medium: 1, high: 2, ultra: 3 };

      function tierIndex(quality) {
        return TIER_LEVEL[quality] !== undefined ? TIER_LEVEL[quality] : 2;
      }

      function mulberry32(seed) {
        return createSeededRandom(seed);
      }

      function normalizeForMerge(geom) {
        const g = geom.index ? geom.toNonIndexed() : geom.clone();
        if (!g.getAttribute('normal')) {
          g.computeVertexNormals();
        }
        const pos = g.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            pos.setXYZ(i, 0, 0, 0);
          }
        }
        pos.needsUpdate = true;

        if (!g.getAttribute('uv')) {
          const uvs = new Float32Array(pos.count * 2);
          for (let i = 0; i < pos.count; i++) {
            uvs[i * 2] = pos.getX(i) * 0.5;
            uvs[i * 2 + 1] = pos.getY(i) * 0.5;
          }
          g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        }
        if (!g.getAttribute('color')) {
          const colors = new Float32Array(pos.count * 3).fill(1);
          g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        }
        for (const key of Object.keys(g.attributes)) {
          if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
            g.deleteAttribute(key);
          }
        }
        const norm = g.getAttribute('normal');
        for (let i = 0; i < norm.count; i++) {
          const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
          if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz)) {
            norm.setXYZ(i, 0, 1, 0);
          }
        }
        norm.needsUpdate = true;
        return g;
      }

      function safeMerge(geometries) {
        const normalized = geometries.map(normalizeForMerge);
        const merged = mergeGeometries(normalized, false);
        normalized.forEach((g) => g.dispose());
        if (!merged) {
          throw new Error('ForestAssets: Failed to merge geometries.');
        }
        merged.computeBoundingSphere();
        return merged;
      }

      function applyVertexColorGradient(geom, bottomHex, topHex, minY, maxY) {
        const pos = geom.getAttribute('position');
        const col = geom.getAttribute('color');
        const cBot = new THREE.Color(bottomHex);
        const cTop = new THREE.Color(topHex);
        const tmp = new THREE.Color();
        const span = Math.max(0.0001, maxY - minY);
        for (let i = 0; i < pos.count; i++) {
          const t = THREE.MathUtils.clamp((pos.getY(i) - minY) / span, 0, 1);
          tmp.copy(cBot).lerp(cTop, t);
          col.setXYZ(i, tmp.r, tmp.g, tmp.b);
        }
        col.needsUpdate = true;
      }

      function applyUpwardMossTint(geom, baseHex, mossHex, threshold = 0.58, strength = 0.85) {
        const pos = geom.getAttribute('position');
        const norm = geom.getAttribute('normal');
        const col = geom.getAttribute('color');
        const cBase = new THREE.Color(baseHex);
        const cMoss = new THREE.Color(mossHex);
        const tmp = new THREE.Color();
        for (let i = 0; i < pos.count; i++) {
          const ny = norm.getY(i);
          const heightFactor = THREE.MathUtils.clamp(pos.getY(i) * 0.45 + 0.5, 0.35, 1.0);
          const mossWeight = ny > threshold
            ? THREE.MathUtils.clamp(((ny - threshold) / (1 - threshold)) * heightFactor, 0, 1)
            : 0;
          tmp.copy(cBase).lerp(cMoss, mossWeight * strength);
          col.setXYZ(i, tmp.r, tmp.g, tmp.b);
        }
        col.needsUpdate = true;
      }

      function hash3(x, y, z, seed) {
        let h = Math.imul(Math.floor(x * 13.37), 374761393)
          ^ Math.imul(Math.floor(y * 17.89), 668265263)
          ^ Math.imul(Math.floor(z * 11.13), 2147483647)
          ^ Math.imul(seed, 1597334677);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      }

      function noise3D(x, y, z, seed = 1) {
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        const fx = x - ix, fy = y - iy, fz = z - iz;
        const ux = fx * fx * (3 - 2 * fx);
        const uy = fy * fy * (3 - 2 * fy);
        const uz = fz * fz * (3 - 2 * fz);
        const lerp = (a, b, t) => a + (b - a) * t;
        const n000 = hash3(ix, iy, iz, seed), n100 = hash3(ix + 1, iy, iz, seed);
        const n010 = hash3(ix, iy + 1, iz, seed), n110 = hash3(ix + 1, iy + 1, iz, seed);
        const n001 = hash3(ix, iy, iz + 1, seed), n101 = hash3(ix + 1, iy, iz + 1, seed);
        const n011 = hash3(ix, iy + 1, iz + 1, seed), n111 = hash3(ix + 1, iy + 1, iz + 1, seed);
        return lerp(
          lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy),
          lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy),
          uz
        );
      }

      function fbm3D(x, y, z, seed = 1, octaves = 3) {
        let sum = 0, amp = 0.5, freq = 1, norm = 0;
        for (let i = 0; i < octaves; i++) {
          sum += (noise3D(x * freq, y * freq, z * freq, seed + i * 97) * 2 - 1) * amp;
          norm += amp;
          amp *= 0.5;
          freq *= 2.05;
        }
        return sum / norm;
      }

      function makeTaperedBranch(start, end, rStart, rEnd, radialSegs, rng, jitter = 0.05, qIdx = 0) {
        const dir = new THREE.Vector3().subVectors(end, start);
        const len = dir.length();
        const heightSegs = Math.max(3, Math.ceil(len * (qIdx >= 3 ? 1.8 : 1.2)));
        const rSegs = qIdx >= 3 ? Math.round(radialSegs * 1.2) : radialSegs;
        const cyl = new THREE.CylinderGeometry(rEnd, rStart, len, rSegs, heightSegs, false);
        const pos = cyl.getAttribute('position');
        const seed = Math.floor(rng() * 100000);
        const swayX = (rng() - 0.5) * jitter * 2.2;
        const swayZ = (rng() - 0.5) * jitter * 2.2;

        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          const t = THREE.MathUtils.clamp(y / len + 0.5, 0, 1);
          const arch = Math.sin(t * Math.PI);
          const px = pos.getX(i), pz = pos.getZ(i);
          const rootFlare = t < 0.18 ? 1 + Math.pow(1 - t / 0.18, 1.5) * (qIdx >= 3 ? 0.30 : 0.22) : 1;
          const barkBump = 1 + fbm3D(px * 2.4, y * 1.2, pz * 2.4, seed, 2) * 0.10;
          pos.setXYZ(i, px * rootFlare * barkBump + swayX * arch, y, pz * rootFlare * barkBump + swayZ * arch);
        }
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
        const mat = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
        cyl.applyMatrix4(mat);
        cyl.computeVertexNormals();
        return normalizeForMerge(cyl);
      }

      function makeClusteredCanopy(centers, radii, rng, baseHex, tipHex, detail = 2, seedOffset = 500, scaleFactor = 1.0, sculptedRelief = false) {
        const pieces = [];
        const baseSeed = Math.floor(rng() * 100000) + seedOffset;
        const cBot = new THREE.Color(baseHex);
        const cTop = new THREE.Color(tipHex);
        const tmp = new THREE.Color();

        let avgX = 0, avgY = 0, avgZ = 0;
        for (let i = 0; i < centers.length; i++) {
          avgX += centers[i][0]; avgY += centers[i][1]; avgZ += centers[i][2];
        }
        avgX /= Math.max(1, centers.length);
        avgY /= Math.max(1, centers.length);
        avgZ /= Math.max(1, centers.length);

        for (let i = 0; i < centers.length; i++) {
          const [cx, cy, cz] = centers[i];
          const r = radii[i] * scaleFactor;
          const puff = new THREE.IcosahedronGeometry(r, detail);
          const pos = puff.getAttribute('position');
          for (let v = 0; v < pos.count; v++) {
            const vx = pos.getX(v), vy = pos.getY(v), vz = pos.getZ(v);
            const wx = vx + cx, wy = vy + cy, wz = vz + cz;
            const n = fbm3D(wx * 0.72, wy * 0.72, wz * 0.72, baseSeed + i * 19, 3);
            let disp = 1 + n * 0.26;
            if (sculptedRelief) {
              const fine = fbm3D(wx * 2.15, wy * 2.15, wz * 2.15, baseSeed + i * 53 + 701, 2);
              disp += Math.abs(fine) < 0.14 ? -0.05 : fine * 0.10;
            }
            const yScale = vy < 0 ? 0.62 : 0.84;
            pos.setXYZ(v, vx * disp + cx, vy * disp * yScale + cy, vz * disp + cz);
          }
          puff.computeVertexNormals();
          const normPuff = normalizeForMerge(puff);
          puff.dispose();

          const pAttr = normPuff.getAttribute('position');
          const nAttr = normPuff.getAttribute('normal');
          const uvAttr = normPuff.getAttribute('uv');
          const colAttr = normPuff.getAttribute('color');
          const minY = cy - r * 0.75;
          const spanY = Math.max(0.0001, r * 1.7);

          for (let v = 0; v < pAttr.count; v++) {
            const px = pAttr.getX(v), py = pAttr.getY(v), pz = pAttr.getZ(v);
            const ax = Math.abs(nAttr.getX(v)), ay = Math.abs(nAttr.getY(v)), az = Math.abs(nAttr.getZ(v));
            if (ay >= ax && ay >= az) uvAttr.setXY(v, px * 0.65, pz * 0.65);
            else if (ax >= az) uvAttr.setXY(v, pz * 0.65, py * 0.65);
            else uvAttr.setXY(v, px * 0.65, py * 0.65);

            const t = THREE.MathUtils.clamp((py - minY) / spanY, 0, 1);
            tmp.copy(cBot).lerp(cTop, t);
            if (sculptedRelief) {
              const dx = px - avgX, dy = py - avgY, dz = pz - avgZ;
              const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
              tmp.multiplyScalar(THREE.MathUtils.clamp(0.62 + dist * 0.18, 0.62, 1.08));
            }
            colAttr.setXYZ(v, tmp.r, tmp.g, tmp.b);
          }
          uvAttr.needsUpdate = true;
          colAttr.needsUpdate = true;
          pieces.push(normPuff);
        }
        return safeMerge(pieces);
      }

      function makeCanopyCards(centers, radii, rng, shadowHex, midHex, rimHex, targetTotalCards, cardScale, isUltra) {
        const pieces = [];
        const cShadow = new THREE.Color(shadowHex);
        const cMid = new THREE.Color(midHex);
        const cRim = new THREE.Color(rimHex);
        const tmpCol = new THREE.Color();
        const dir = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const euler = new THREE.Euler();
        const mat = new THREE.Matrix4();
        const posVec = new THREE.Vector3();
        const scaleVec = new THREE.Vector3(1, 1, 1);

        let totalArea = 0;
        for (let i = 0; i < radii.length; i++) totalArea += radii[i] * radii[i];

        for (let i = 0; i < centers.length; i++) {
          const [cx, cy, cz] = centers[i];
          const r = radii[i];
          const weight = (r * r) / Math.max(0.0001, totalArea);
          const count = Math.max(6, Math.round(targetTotalCards * weight));

          for (let c = 0; c < count; c++) {
            const t = (c + 0.5) / count;
            const phi = Math.acos(1 - 2 * t);
            const theta = Math.PI * (1 + Math.sqrt(5)) * c + rng() * 0.55;
            const nx = Math.sin(phi) * Math.cos(theta);
            const ny = Math.cos(phi);
            const nz = Math.sin(phi) * Math.sin(theta);

            const yScale = ny < 0 ? 0.62 : 0.84;
            const layerMod = isUltra ? (c % 3) : (c % 2);
            const shellDist = isUltra
              ? (layerMod === 0 ? 0.75 + rng() * 0.08 : layerMod === 1 ? 0.87 + rng() * 0.08 : 0.96 + rng() * 0.10)
              : (layerMod === 0 ? 0.84 + rng() * 0.08 : 0.94 + rng() * 0.10);

            posVec.set(cx + nx * r * shellDist, cy + ny * r * yScale * shellDist, cz + nz * r * shellDist);

            const w = cardScale * (0.82 + rng() * 0.42);
            const h = w * (0.88 + rng() * 0.26);
            const card = new THREE.PlaneGeometry(w, h, 1, 1);

            dir.set(nx, ny * 0.85 + 0.15, nz).normalize();
            quat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
            const crossTilt = (isUltra && (c % 2 === 1)) ? (Math.PI * 0.30) : 0;
            euler.set((rng() - 0.5) * 0.9 + crossTilt, (rng() - 0.5) * 0.9, rng() * Math.PI * 2);
            quat.multiply(new THREE.Quaternion().setFromEuler(euler));
            mat.compose(posVec, quat, scaleVec);
            card.applyMatrix4(mat);

            const normAttr = card.getAttribute('normal');
            const outNorm = new THREE.Vector3(nx, ny * 0.7 + 0.35, nz).normalize();
            for (let v = 0; v < normAttr.count; v++) {
              normAttr.setXYZ(v, outNorm.x, outNorm.y, outNorm.z);
            }
            const normCard = normalizeForMerge(card);
            card.dispose();

            const sunFactor = THREE.MathUtils.clamp(ny * 0.5 + 0.5, 0, 1);
            const colAttr = normCard.getAttribute('color');
            if (layerMod === 0) tmpCol.copy(cShadow).lerp(cMid, sunFactor * 0.45);
            else if (isUltra && layerMod === 1) tmpCol.copy(cMid).lerp(cRim, sunFactor * 0.58);
            else tmpCol.copy(cMid).lerp(cRim, sunFactor * 0.88);
            const jitter = 0.90 + rng() * 0.20;
            tmpCol.offsetHSL((rng() - 0.5) * 0.035, 0, 0);
            for (let v = 0; v < colAttr.count; v++) {
              colAttr.setXYZ(v, tmpCol.r * jitter, tmpCol.g * jitter, tmpCol.b * jitter);
            }
            pieces.push(normCard);
          }
        }
        return safeMerge(pieces);
      }

      function buildBlueprint(key, name, category, parts) {
        return {
          key,
          name,
          category,
          parts,
          dispose() {
            for (const part of parts) part.geometry.dispose();
          }
        };
      }

      function createPineTree(seed = 101, quality = 'high', leafScale = 0.45) {
        const qIdx = tierIndex(quality);
        const rng = mulberry32(seed);
        const trunkParts = [
          makeTaperedBranch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.06, 8.2, -0.04), 0.38, 0.07, qIdx >= 1 ? 9 : 7, rng, 0.04, qIdx)
        ];
        for (let r = 0; r < 4; r++) {
          const a = (r / 4) * Math.PI * 2 + 0.3;
          trunkParts.push(
            makeTaperedBranch(new THREE.Vector3(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55), new THREE.Vector3(Math.cos(a) * 0.08, 1.05, Math.sin(a) * 0.08), 0.16, 0.08, 5, rng, 0.02, 0)
          );
        }
        const trunkGeom = safeMerge(trunkParts);
        applyVertexColorGradient(trunkGeom, '#38291f', '#5a4333', 0, 8.2);

        const tiers = [
          { y: 1.55, r: 2.35, h: 1.85, lobes: 7 },
          { y: 2.65, r: 2.02, h: 1.75, lobes: 7 },
          { y: 3.70, r: 1.66, h: 1.60, lobes: 6 },
          { y: 4.70, r: 1.28, h: 1.45, lobes: 6 },
          { y: 5.65, r: 0.92, h: 1.30, lobes: 5 },
          { y: 6.50, r: 0.58, h: 1.15, lobes: 5 },
          { y: 7.25, r: 0.28, h: 1.05, lobes: 4 }
        ];

        const coreScale = qIdx >= 3 ? 0.80 : qIdx === 2 ? 0.84 : 1.0;
        const coneSegs = qIdx === 0 ? 12 : qIdx === 1 ? 22 : 16;
        const needlePieces = [];
        tiers.forEach((tier, idx) => {
          const cone = new THREE.ConeGeometry(tier.r * coreScale, tier.h * (qIdx >= 2 ? 0.92 : 1.0), coneSegs, 4);
          const pos = cone.getAttribute('position');
          for (let v = 0; v < pos.count; v++) {
            const px = pos.getX(v), py = pos.getY(v), pz = pos.getZ(v);
            const t = THREE.MathUtils.clamp((py + tier.h * 0.5) / tier.h, 0, 1);
            const angle = Math.atan2(pz, px);
            const lobe = 1 + Math.sin(angle * tier.lobes + idx * 1.1) * (qIdx === 1 ? 0.22 : 0.16) * (1 - t * 0.6);
            const n = fbm3D(px * 0.85, py * 0.65 + idx * 3.1, pz * 0.85, seed + idx * 31, 2);
            const droop = py < 0 ? -0.22 * (1 - t) : 0;
            pos.setXYZ(v, px * lobe * (1 + n * 0.14), py + droop, pz * lobe * (1 + n * 0.14));
          }
          cone.rotateY(idx * 0.55);
          cone.translate((rng() - 0.5) * 0.08, tier.y + tier.h * 0.42, (rng() - 0.5) * 0.08);
          cone.computeVertexNormals();
          const normCone = normalizeForMerge(cone);
          cone.dispose();
          applyVertexColorGradient(normCone, qIdx >= 2 ? '#3e5c31' : '#436134', qIdx >= 2 ? '#668548' : '#6c8b4e', tier.y, tier.y + tier.h * 1.15);
          needlePieces.push(normCone);
        });
        const foliageGeom = safeMerge(needlePieces);

        const parts = [
          { role: 'trunk', geometry: trunkGeom, materialKey: 'barkPine', castShadow: true, receiveShadow: true },
          { role: 'foliage', geometry: foliageGeom, materialKey: 'foliagePine', castShadow: true, receiveShadow: true }
        ];

        if (qIdx >= 2 && leafScale > 0) {
          const cardPieces = [];
          const cDark = new THREE.Color('#3e5c31'), cMid = new THREE.Color('#51703c'), cTip = new THREE.Color('#668548');
          const tmpCol = new THREE.Color(), mat = new THREE.Matrix4(), euler = new THREE.Euler();
          const quat = new THREE.Quaternion(), posVec = new THREE.Vector3(), scaleVec = new THREE.Vector3(1, 1, 1);
          const isUltra = qIdx >= 3;
          tiers.forEach((tier, idx) => {
            const rings = isUltra ? 3 : 2;
            for (let rIdx = 0; rIdx < rings; rIdx++) {
              const rt = rIdx / Math.max(1, rings - 1);
              const ringY = tier.y + 0.08 + rt * (tier.h * 0.72);
              const ringR = tier.r * (1.02 - rt * 0.48);
              const sprayCount = Math.max(4, Math.round((isUltra ? 15 : 8) * leafScale * (ringR / 1.4) + 3));
              for (let s = 0; s < sprayCount; s++) {
                const a = (s / sprayCount) * Math.PI * 2 + idx * 0.55 + rIdx * 0.41;
                const w = (0.62 + ringR * 0.28) * (0.88 + rng() * 0.28);
                const card = new THREE.PlaneGeometry(w, w * 1.12, 1, 1);
                const shellR = ringR * (0.76 + (s % 2) * 0.14);
                posVec.set(Math.cos(a) * shellR, ringY, Math.sin(a) * shellR);
                euler.set(0.45 + rng() * 0.42, -a + Math.PI * 0.5, (rng() - 0.5) * 0.42, 'YXZ');
                quat.setFromEuler(euler);
                mat.compose(posVec, quat, scaleVec);
                card.applyMatrix4(mat);
                card.computeVertexNormals();
                const normCard = normalizeForMerge(card);
                card.dispose();
                const heightT = THREE.MathUtils.clamp((ringY - 1.5) / 6.5, 0, 1);
                tmpCol.copy(rIdx === 0 ? cDark : cMid).lerp(cTip, heightT * 0.65 + rt * 0.35);
                const colAttr = normCard.getAttribute('color');
                const jit = 0.90 + rng() * 0.20;
                for (let v = 0; v < colAttr.count; v++) colAttr.setXYZ(v, tmpCol.r * jit, tmpCol.g * jit, tmpCol.b * jit);
                cardPieces.push(normCard);
              }
            }
          });
          parts.push({ role: 'foliageCards', geometry: safeMerge(cardPieces), materialKey: 'cardsPine', castShadow: false, receiveShadow: true });
        }
        return buildBlueprint('pine', 'Tall Pine / Spruce', 'trees', parts);
      }

      function createOakTree(seed = 202, quality = 'high', leafScale = 0.45) {
        const qIdx = tierIndex(quality);
        const rng = mulberry32(seed);
        const trunkParts = [
          makeTaperedBranch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 2.55, 0), 0.54, 0.31, qIdx >= 1 ? 9 : 7, rng, 0.05, qIdx),
          makeTaperedBranch(new THREE.Vector3(0.02, 2.15, 0), new THREE.Vector3(1.45, 4.15, 0.62), 0.26, 0.11, 6, rng, 0.06, 0),
          makeTaperedBranch(new THREE.Vector3(0.02, 2.25, 0), new THREE.Vector3(-1.35, 4.25, -0.52), 0.25, 0.10, 6, rng, 0.06, 0),
          makeTaperedBranch(new THREE.Vector3(0.03, 2.35, 0), new THREE.Vector3(0.32, 4.65, -1.25), 0.22, 0.09, 6, rng, 0.06, 0),
          makeTaperedBranch(new THREE.Vector3(0.03, 2.40, 0), new THREE.Vector3(-0.38, 4.75, 1.12), 0.21, 0.09, 6, rng, 0.06, 0)
        ];
        if (qIdx >= 1) {
          for (let r = 0; r < 4; r++) {
            const a = (r / 4) * Math.PI * 2 + 0.2;
            trunkParts.push(
              makeTaperedBranch(new THREE.Vector3(Math.cos(a) * 0.78, 0, Math.sin(a) * 0.78), new THREE.Vector3(Math.cos(a) * 0.25, 0.85, Math.sin(a) * 0.25), 0.20, 0.10, 5, rng, 0.03, 0)
            );
          }
        }
        const trunkGeom = safeMerge(trunkParts);
        applyVertexColorGradient(trunkGeom, '#3b2f24', '#5c4b3b', 0, 5.0);

        const centers = [
          [0, 5.25, 0], [1.65, 4.45, 0.72], [-1.55, 4.55, -0.60], [0.38, 4.95, -1.42],
          [-0.48, 5.05, 1.32], [1.02, 5.90, -0.45], [-1.08, 5.75, 0.58], [0.0, 6.25, 0.0]
        ];
        const radii = [2.05, 1.52, 1.48, 1.42, 1.42, 1.32, 1.28, 1.38];
        const coreScale = qIdx >= 3 ? 0.80 : qIdx === 2 ? 0.84 : 1.0;
        const canopyDetail = qIdx === 1 ? 2 : 1;
        const foliageGeom = makeClusteredCanopy(
          centers, radii, rng,
          qIdx >= 2 ? '#23331b' : '#354a2a',
          qIdx >= 2 ? '#445c30' : '#6a8245',
          canopyDetail, 1200, coreScale, qIdx === 1
        );

        const parts = [
          { role: 'trunk', geometry: trunkGeom, materialKey: 'barkOak', castShadow: true, receiveShadow: true },
          { role: 'foliage', geometry: foliageGeom, materialKey: 'foliageOak', castShadow: true, receiveShadow: true }
        ];

        if (qIdx >= 2 && leafScale > 0) {
          const cardsGeom = makeCanopyCards(
            centers, radii, rng, '#273b1d', '#4f6b35', '#8ca857',
            Math.round((qIdx >= 3 ? 340 : 175) * leafScale + 55),
            qIdx >= 3 ? 1.05 : 1.18,
            qIdx >= 3
          );
          parts.push({ role: 'foliageCards', geometry: cardsGeom, materialKey: 'cardsOak', castShadow: false, receiveShadow: true });
        }
        return buildBlueprint('oak', 'Broadleaf Oak', 'trees', parts);
      }

      function createBirchTree(seed = 303, quality = 'high', leafScale = 0.45) {
        const qIdx = tierIndex(quality);
        const rng = mulberry32(seed);
        const trunkParts = [
          makeTaperedBranch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.22, 6.9, -0.14), 0.24, 0.07, qIdx >= 1 ? 8 : 6, rng, 0.07, qIdx),
          makeTaperedBranch(new THREE.Vector3(0.10, 3.8, -0.06), new THREE.Vector3(0.95, 5.4, 0.38), 0.10, 0.035, 5, rng, 0.05, 0),
          makeTaperedBranch(new THREE.Vector3(0.14, 4.6, -0.09), new THREE.Vector3(-0.82, 6.0, -0.35), 0.09, 0.03, 5, rng, 0.05, 0)
        ];
        const trunkGeom = safeMerge(trunkParts);
        applyVertexColorGradient(trunkGeom, '#cfd3cb', '#eef1ea', 0, 6.9);

        const centers = [
          [0.22, 6.45, -0.12], [1.12, 5.55, 0.45], [-0.95, 6.05, -0.40],
          [0.62, 7.05, 0.38], [-0.40, 6.85, -0.58], [0.0, 5.35, 0.78]
        ];
        const radii = [1.32, 1.05, 1.02, 0.90, 0.94, 0.88];
        const coreScale = qIdx >= 3 ? 0.78 : qIdx === 2 ? 0.83 : 1.0;
        const foliageGeom = makeClusteredCanopy(
          centers, radii, rng,
          qIdx >= 2 ? '#3d572a' : '#56753d',
          qIdx >= 2 ? '#6d8a49' : '#96b065',
          qIdx === 1 ? 2 : 1, 1800, coreScale, qIdx === 1
        );

        const parts = [
          { role: 'trunk', geometry: trunkGeom, materialKey: 'barkBirch', castShadow: true, receiveShadow: true },
          { role: 'foliage', geometry: foliageGeom, materialKey: 'foliageBirch', castShadow: true, receiveShadow: true }
        ];

        if (qIdx >= 2 && leafScale > 0) {
          const cardsGeom = makeCanopyCards(
            centers, radii, rng, '#486631', '#74944c', '#b5cf78',
            Math.round((qIdx >= 3 ? 250 : 125) * leafScale + 45),
            qIdx >= 3 ? 0.88 : 1.02,
            qIdx >= 3
          );
          parts.push({ role: 'foliageCards', geometry: cardsGeom, materialKey: 'cardsBirch', castShadow: false, receiveShadow: true });
        }
        return buildBlueprint('birch', 'Birch Tree', 'trees', parts);
      }

      function createFallenTree(seed = 404, quality = 'high') {
        const qIdx = tierIndex(quality);
        const rng = mulberry32(seed);
        const logParts = [
          makeTaperedBranch(new THREE.Vector3(-2.55, 0.44, 0.1), new THREE.Vector3(0.45, 0.58, -0.08), 0.42, 0.30, 8, rng, 0.04, 0),
          makeTaperedBranch(new THREE.Vector3(0.40, 0.57, -0.08), new THREE.Vector3(2.65, 0.34, 0.28), 0.30, 0.12, 7, rng, 0.05, 0),
          makeTaperedBranch(new THREE.Vector3(0.95, 0.52, 0.02), new THREE.Vector3(1.72, 1.32, -0.58), 0.14, 0.035, 5, rng, 0.03, 0),
          makeTaperedBranch(new THREE.Vector3(1.70, 0.45, 0.14), new THREE.Vector3(2.32, 1.08, 0.70), 0.11, 0.03, 5, rng, 0.03, 0),
          makeTaperedBranch(new THREE.Vector3(-0.95, 0.50, 0.03), new THREE.Vector3(-1.62, 1.12, 0.48), 0.15, 0.04, 5, rng, 0.03, 0)
        ];
        const logGeom = safeMerge(logParts);
        applyUpwardMossTint(logGeom, '#473c31', '#5d7545', 0.45, qIdx >= 2 ? 0.92 : 0.85);
        return buildBlueprint('fallen', 'Fallen / Dead Tree', 'trees', [
          { role: 'trunk', geometry: logGeom, materialKey: 'barkDead', castShadow: false, receiveShadow: true }
        ]);
      }

      function createTacticalBush(seed = 501, quality = 'high', leafScale = 0.45) {
        const qIdx = tierIndex(quality);
        const rng = mulberry32(seed);
        const centers = [
          [0, 0.72, 0], [1.08, 0.62, 0.25], [-1.02, 0.65, -0.22], [0.35, 0.68, 0.92],
          [-0.45, 0.58, -0.88], [0.78, 0.55, -0.68], [-0.82, 0.56, 0.65], [0.0, 1.18, 0.05]
        ];
        const radii = [1.02, 0.80, 0.82, 0.75, 0.72, 0.68, 0.70, 0.74];
        const coreScale = qIdx >= 3 ? 0.80 : qIdx === 2 ? 0.84 : 1.0;
        const foliageGeom = makeClusteredCanopy(
          centers, radii, rng,
          qIdx >= 2 ? '#1c2b18' : '#2c3f26',
          qIdx >= 2 ? '#364d2b' : '#556e3f',
          qIdx === 1 ? 2 : 1, 2400, coreScale, qIdx === 1
        );

        const parts = [
          { role: 'foliage', geometry: foliageGeom, materialKey: 'foliageBush', castShadow: false, receiveShadow: true }
        ];
        if (qIdx >= 2 && leafScale > 0) {
          const cardsGeom = makeCanopyCards(
            centers, radii, rng, '#20311a', '#3f572f', '#6f8c4c',
            Math.round((qIdx >= 3 ? 190 : 100) * leafScale + 36),
            qIdx >= 3 ? 0.72 : 0.84,
            qIdx >= 3
          );
          parts.push({ role: 'foliageCards', geometry: cardsGeom, materialKey: 'cardsBush', castShadow: false, receiveShadow: true });
        }
        return buildBlueprint('bush', 'Tactical Concealment Bush', 'bushes', parts);
      }

      function createFernScrub(seed = 601, quality = 'high') {
        const qIdx = tierIndex(quality);
        const rng = mulberry32(seed);
        const fronds = [];
        const frondCount = qIdx >= 3 ? 16 : qIdx === 2 ? 12 : 10;
        for (let i = 0; i < frondCount; i++) {
          const angle = (i / frondCount) * Math.PI * 2 + rng() * 0.35;
          const length = 0.85 + rng() * 0.55;
          const width = 0.30 + rng() * 0.14;
          const plane = new THREE.PlaneGeometry(width, length, 1, 4);
          plane.translate(0, length * 0.5, 0);
          const pos = plane.getAttribute('position');
          for (let v = 0; v < pos.count; v++) {
            const px = pos.getX(v), y = pos.getY(v);
            const t = y / length;
            const taper = qIdx >= 1 ? (0.45 + Math.sin(t * Math.PI) * 0.55) : (Math.sin(t * Math.PI) * 0.85 + 0.15);
            const archZ = Math.pow(t, 1.55) * (length * 0.72);
            pos.setXYZ(v, px * taper, y * (1 - t * 0.22), archZ);
          }
          const euler = new THREE.Euler(-0.35 - rng() * 0.25, angle, 0, 'YXZ');
          const mat = new THREE.Matrix4().compose(
            new THREE.Vector3((rng() - 0.5) * 0.32, 0.03, (rng() - 0.5) * 0.32),
            new THREE.Quaternion().setFromEuler(euler),
            new THREE.Vector3(1, 1, 1)
          );
          plane.applyMatrix4(mat);
          plane.computeVertexNormals();
          const normFrond = normalizeForMerge(plane);
          plane.dispose();
          applyVertexColorGradient(normFrond, '#314726', '#6d8548', 0, length * 0.85);
          fronds.push(normFrond);
        }
        return buildBlueprint('fern', 'Low Scrub / Fern Patch', 'bushes', [
          { role: 'foliage', geometry: safeMerge(fronds), materialKey: 'foliageFern', castShadow: false, receiveShadow: true }
        ]);
      }

      // Optimized instanced grass clumps (lush curved blades, zero castShadow)
      function buildGrassClump(seed, bladeCount, heightRange, spread, tipHex, includeSeedHeads = false) {
        const rng = mulberry32(seed);
        const blades = [];
        for (let i = 0; i < bladeCount; i++) {
          const angle = rng() * Math.PI * 2;
          const dist = Math.sqrt(rng()) * spread;
          const isSeed = includeSeedHeads && rng() < 0.22;
          const h = (heightRange[0] + rng() * (heightRange[1] - heightRange[0])) * (isSeed ? 1.12 : 1.0);
          const w = isSeed ? (0.042 + rng() * 0.02) : (0.075 + rng() * 0.045);
          const blade = new THREE.PlaneGeometry(w, h, 1, 2);
          blade.translate(0, h * 0.5, 0);
          const pos = blade.getAttribute('position');
          const lean = (0.22 + rng() * 0.36) * h;
          for (let v = 0; v < pos.count; v++) {
            const y = pos.getY(v);
            const t = y / h;
            const taper = 1 - Math.pow(t, 1.1) * 0.88;
            pos.setXYZ(v, pos.getX(v) * Math.max(0.14, taper), y, pos.getZ(v) + t * t * lean);
          }
          const mat = new THREE.Matrix4().compose(
            new THREE.Vector3(Math.cos(angle) * dist, 0, Math.sin(angle) * dist),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, angle, (rng() - 0.5) * 0.25)),
            new THREE.Vector3(1, 1, 1)
          );
          blade.applyMatrix4(mat);
          blade.computeVertexNormals();
          const normBlade = normalizeForMerge(blade);
          blade.dispose();
          applyVertexColorGradient(normBlade, isSeed ? '#524930' : '#324423', isSeed ? '#d2be7a' : tipHex, 0, h);
          blades.push(normBlade);
        }
        return safeMerge(blades);
      }

      function createShortGrassTuft(seed = 801, quality = 'high') {
        const qIdx = tierIndex(quality);
        const count = qIdx >= 3 ? 16 : qIdx === 2 ? 12 : 9;
        const geom = buildGrassClump(seed, count, [0.36, 0.68], 0.58, '#879f54', false);
        return buildBlueprint('grassShort', 'Short Grass Tuft', 'grass', [
          { role: 'grass', geometry: geom, materialKey: 'grassShort', castShadow: false, receiveShadow: false }
        ]);
      }

      function createTallGrassClump(seed = 901, quality = 'high') {
        const qIdx = tierIndex(quality);
        const count = qIdx >= 3 ? 18 : qIdx === 2 ? 14 : 10;
        const geom = buildGrassClump(seed, count, [0.76, 1.32], 0.72, '#a3af64', true);
        return buildBlueprint('grassTall', 'Tall Meadow Grass', 'grass', [
          { role: 'grass', geometry: geom, materialKey: 'grassTall', castShadow: false, receiveShadow: false }
        ]);
      }

      function buildFacetedRock(seed, sx, sy, sz, detail = 2, mossThreshold = 0.52, qIdx = 2, quality = 'high') {
        const rCfg = LayeredRockDisplacement.getTierRockConfig(quality);
        const effDetail = rCfg.detail;
        const rock = new THREE.IcosahedronGeometry(1, effDetail);
        const pos = rock.getAttribute('position');
        const baseSeed = seed * 37 + 13;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          let disp = 1.0;
          if (rCfg.cpuDisp) {
            const h = LayeredRockDisplacement.sampleLayeredHeight(x, y, z, baseSeed, 'granite', rCfg.octaves);
            disp = THREE.MathUtils.clamp(0.86 + h * 0.28, 0.62, 1.26);
          }
          const flatBottom = y < -0.35 ? 0.68 : 1.0;
          pos.setXYZ(i, x * sx * disp, y * sy * disp * flatBottom, z * sz * disp);
        }
        rock.computeVertexNormals();
        const normRock = normalizeForMerge(rock);
        rock.dispose();

        const pAttr = normRock.getAttribute('position');
        const nAttr = normRock.getAttribute('normal');
        const uvAttr = normRock.getAttribute('uv');
        for (let i = 0; i < pAttr.count; i++) {
          const px = pAttr.getX(i), py = pAttr.getY(i), pz = pAttr.getZ(i);
          const ax = Math.abs(nAttr.getX(i)), ay = Math.abs(nAttr.getY(i)), az = Math.abs(nAttr.getZ(i));
          if (ay >= ax && ay >= az) uvAttr.setXY(i, px * 0.45, pz * 0.45);
          else if (ax >= az) uvAttr.setXY(i, pz * 0.45, py * 0.45);
          else uvAttr.setXY(i, px * 0.45, py * 0.45);
        }
        uvAttr.needsUpdate = true;
        applyUpwardMossTint(normRock, '#848075', '#687f4d', mossThreshold, qIdx >= 2 ? 0.90 : 0.82);
        return normRock;
      }

      function createCoverBoulder(seed = 1001, quality = 'high') {
        const qIdx = tierIndex(quality);
        const geom = buildFacetedRock(seed, 1.72, 1.38, 1.38, 2, 0.56, qIdx, quality);
        geom.translate(0, 1.05, 0);
        const parts = [
          { role: 'rock', geometry: geom, materialKey: 'rockSlate', castShadow: quality !== 'extra_low', receiveShadow: true, isNearGpuRock: false }
        ];
        if (quality === 'ultra') {
          parts.push({ role: 'rockNearGpu', geometry: geom.clone(), materialKey: 'rockSlateGpu', castShadow: true, receiveShadow: true, isNearGpuRock: true });
        }
        return buildBlueprint('boulder', 'Large Cover Boulder', 'rocks', parts);
      }

      function createMossyRockCluster(seed = 1101, quality = 'high') {
        const qIdx = tierIndex(quality);
        const r1 = buildFacetedRock(seed + 1, 0.96, 0.74, 0.88, 2, 0.40, qIdx, quality);
        r1.translate(0, 0.48, 0);
        const r2 = buildFacetedRock(seed + 2, 0.68, 0.54, 0.64, 1, 0.38, qIdx, quality);
        r2.translate(0.95, 0.34, 0.32);
        const r3 = buildFacetedRock(seed + 3, 0.55, 0.44, 0.52, 1, 0.42, qIdx, quality);
        r3.translate(-0.78, 0.28, -0.25);
        // Micro scatter side stones stay castShadow = false to protect shadow map budget
        const merged = safeMerge([r1, r2, r3]);
        const parts = [
          { role: 'rock', geometry: merged, materialKey: 'rockMossy', castShadow: false, receiveShadow: true, isNearGpuRock: false }
        ];
        if (quality === 'ultra') {
          parts.push({ role: 'rockNearGpu', geometry: merged.clone(), materialKey: 'rockMossyGpu', castShadow: false, receiveShadow: true, isNearGpuRock: true });
        }
        return buildBlueprint('mossyRock', 'Medium Mossy Rock Cluster', 'rocks', parts);
      }

      // -----------------------------------------------------------------------
      // Battlefield Fortification Blueprints (Curved Sandbags, Trench Timber, Crates)
      // -----------------------------------------------------------------------

      // Curved stacked burlap sandbag shelter wall (hull-down tank cover: ~9.6m wide, 1.7m tall)
      function createCurvedSandbagWall() {
        const rng = mulberry32(9911);
        const bags = [];
        const arcRadius = 7.4;
        const rows = 5;
        const colsPerRow = 11;
        const arcSpan = 1.24; // ~71 degrees curve
        const bagW = 0.88, bagH = 0.34, bagD = 0.58;

        for (let r = 0; r < rows; r++) {
          const isTop = r === rows - 1;
          const cols = isTop ? colsPerRow - 2 : colsPerRow;
          const y = bagH * 0.46 + r * (bagH * 0.88);
          for (let c = 0; c < cols; c++) {
            // Staggered running bond
            const u = (c + 0.5 + (r % 2 === 1 ? 0.35 : -0.15)) / cols - 0.5;
            const angle = u * arcSpan * (isTop ? 0.86 : 1.0);
            const depthLayers = r < 2 ? 2 : 1; // Reinforced double-thick base courses
            for (let d = 0; d < depthLayers; d++) {
              const rad = arcRadius + (d - (depthLayers - 1) * 0.5) * (bagD * 0.86) + (rng() - 0.5) * 0.05;
              const bx = Math.sin(angle) * rad;
              const bz = Math.cos(angle) * rad - arcRadius;

              const g = new THREE.BoxGeometry(bagW, bagH, bagD, 3, 2, 2);
              const pos = g.getAttribute('position');
              for (let v = 0; v < pos.count; v++) {
                const vx = pos.getX(v), vy = pos.getY(v), vz = pos.getZ(v);
                const nx = vx / (bagW * 0.5);
                const ny = vy / (bagH * 0.5);
                const nz = vz / (bagD * 0.5);
                // Pillow puff + pinched seams at ends
                const puff = 1.0 - 0.18 * (nx * nx) - 0.14 * (nz * nz);
                const endPinch = 1.0 - 0.25 * Math.pow(Math.abs(nx), 3);
                pos.setXYZ(v, vx * (1 + 0.06 * (1 - ny * ny)), vy * Math.max(0.55, puff * endPinch), vz * (1 + 0.08 * (1 - nx * nx)));
              }
              const mat = new THREE.Matrix4().compose(
                new THREE.Vector3(bx, y + (rng() - 0.5) * 0.025, bz),
                new THREE.Quaternion().setFromEuler(new THREE.Euler((rng() - 0.5) * 0.05, angle + (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.04)),
                new THREE.Vector3(1, 1, 1)
              );
              g.applyMatrix4(mat);
              g.computeVertexNormals();
              const ng = normalizeForMerge(g);
              g.dispose();
              const shade = 0.86 + rng() * 0.24 - (r === 0 ? 0.12 : 0);
              const colAttr = ng.getAttribute('color');
              for (let v = 0; v < colAttr.count; v++) {
                colAttr.setXYZ(v, shade, shade * 0.98, shade * 0.94);
              }
              bags.push(ng);
            }
          }
        }
        const geom = safeMerge(bags);
        return buildBlueprint('sandbagWall', 'Curved Sandbag Shelter', 'fortifications', [
          { role: 'sandbags', geometry: geom, materialKey: 'sandbagMat', castShadow: false, receiveShadow: true }
        ]);
      }

      // Trench Timber Retaining Wall Section (1m unit-length, scaled along trench segments)
      function createTrenchTimberModule() {
        const parts = [];
        // 5 horizontal rough-sawn planks (height 2.15m)
        for (let i = 0; i < 5; i++) {
          const plank = new THREE.BoxGeometry(1.02, 0.39, 0.12);
          plank.translate(0, 0.22 + i * 0.42, 0);
          const np = normalizeForMerge(plank);
          plank.dispose();
          const tint = 0.78 + (i / 5) * 0.26;
          const col = np.getAttribute('color');
          for (let v = 0; v < col.count; v++) col.setXYZ(v, tint, tint * 0.96, tint * 0.90);
          parts.push(np);
        }
        // 2 vertical retaining stakes
        for (const sx of [-0.36, 0.36]) {
          const post = new THREE.CylinderGeometry(0.075, 0.085, 2.38, 6);
          post.translate(sx, 1.16, 0.09);
          const np = normalizeForMerge(post);
          post.dispose();
          const col = np.getAttribute('color');
          for (let v = 0; v < col.count; v++) col.setXYZ(v, 0.72, 0.68, 0.62);
          parts.push(np);
        }
        return buildBlueprint('trenchTimber', 'Trench Retaining Wall', 'fortifications', [
          { role: 'timber', geometry: safeMerge(parts), materialKey: 'timberMat', castShadow: false, receiveShadow: true }
        ]);
      }

      // Trench Duckboard Floor Module (1m length x 2.2m width)
      function createDuckboardModule() {
        const parts = [];
        for (const rz of [-0.72, 0.72]) {
          const rail = new THREE.BoxGeometry(1.0, 0.08, 0.12);
          rail.translate(0, 0.04, rz);
          parts.push(normalizeForMerge(rail));
          rail.dispose();
        }
        for (let s = -0.38; s <= 0.39; s += 0.25) {
          const slat = new THREE.BoxGeometry(0.18, 0.05, 1.85);
          slat.translate(s, 0.10, 0);
          parts.push(normalizeForMerge(slat));
          slat.dispose();
        }
        const geom = safeMerge(parts);
        applyVertexColorGradient(geom, '#6e6456', '#8a7e6b', 0, 0.14);
        return buildBlueprint('duckboard', 'Trench Duckboard', 'fortifications', [
          { role: 'duckboard', geometry: geom, materialKey: 'timberMat', castShadow: false, receiveShadow: true }
        ]);
      }

      // Military Wooden Supply Crate Stack (for North & South Bases)
      function createSupplyCrateCluster() {
        const parts = [];
        const boxes = [
          { p: [0, 0.6, 0], s: [1.6, 1.2, 1.2], ry: 0.06, c: 0.92 },
          { p: [1.75, 0.55, 0.22], s: [1.3, 1.1, 1.15], ry: -0.18, c: 0.84 },
          { p: [0.55, 1.65, 0.05], s: [1.25, 0.95, 1.05], ry: 0.24, c: 0.98 }
        ];
        for (const b of boxes) {
          const g = new THREE.BoxGeometry(b.s[0], b.s[1], b.s[2]);
          g.rotateY(b.ry);
          g.translate(b.p[0], b.p[1], b.p[2]);
          const ng = normalizeForMerge(g);
          g.dispose();
          const col = ng.getAttribute('color');
          for (let v = 0; v < col.count; v++) col.setXYZ(v, b.c, b.c * 0.98, b.c * 0.92);
          parts.push(ng);
        }
        return buildBlueprint('crates', 'Supply Crates', 'fortifications', [
          { role: 'crates', geometry: safeMerge(parts), materialKey: 'crateMat', castShadow: false, receiveShadow: true }
        ]);
      }

      return {
        createPineTree,
        createOakTree,
        createBirchTree,
        createFallenTree,
        createTacticalBush,
        createFernScrub,
        createShortGrassTuft,
        createTallGrassClump,
        createCoverBoulder,
        createMossyRockCluster,
        createCurvedSandbagWall,
        createTrenchTimberModule,
        createDuckboardModule,
        createSupplyCrateCluster
      };
    })();

    // =========================================================================
    // 3. PROCEDURAL PBR TEXTURE SUITE (Zero External Images)
    // =========================================================================
    function makeRand(seed) {
      return createSeededRandom(seed);
    }

    function createNormalMapFromCanvas(sourceCanvas, strength = 2.4, anisotropy = 1) {
      const w = sourceCanvas.width, h = sourceCanvas.height;
      const srcData = sourceCanvas.getContext('2d').getImageData(0, 0, w, h).data;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w; outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      const outImg = outCtx.createImageData(w, h);
      const dst = outImg.data;

      const lum = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        lum[i] = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
      }
      const sample = (x, y) => lum[((y + h) % h) * w + ((x + w) % w)];

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const tl = sample(x - 1, y - 1), t = sample(x, y - 1), tr = sample(x + 1, y - 1);
          const l = sample(x - 1, y), r = sample(x + 1, y);
          const bl = sample(x - 1, y + 1), b = sample(x, y + 1), br = sample(x + 1, y + 1);
          const dx = (tr + 2 * r + br - tl - 2 * l - bl) * strength;
          const dy = (bl + 2 * b + br - tl - 2 * t - tr) * strength;
          const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + 1.0);
          const idx = (y * w + x) * 4;
          dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
          dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
          dst[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
          dst[idx + 3] = 255;
        }
      }
      outCtx.putImageData(outImg, 0, 0);
      const tex = new THREE.CanvasTexture(outCanvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = anisotropy;
      return tex;
    }

    function createRoughnessFromCanvas(sourceCanvas, minR = 0.68, maxR = 0.96, anisotropy = 1) {
      const w = sourceCanvas.width, h = sourceCanvas.height;
      const srcData = sourceCanvas.getContext('2d').getImageData(0, 0, w, h).data;
      const outCanvas = document.createElement('canvas');
      outCanvas.width = w; outCanvas.height = h;
      const outCtx = outCanvas.getContext('2d');
      const outImg = outCtx.createImageData(w, h);
      const dst = outImg.data;
      for (let i = 0; i < w * h; i++) {
        const idx = i * 4;
        const l = (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
        const r = Math.round((minR + (1 - l) * (maxR - minR)) * 255);
        dst[idx] = dst[idx + 1] = dst[idx + 2] = r;
        dst[idx + 3] = 255;
      }
      outCtx.putImageData(outImg, 0, 0);
      const tex = new THREE.CanvasTexture(outCanvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = anisotropy;
      return tex;
    }

    function createBarkSet(type, size, withPBR, anisotropy) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const rand = makeRand(type === 'pine' ? 111 : type === 'oak' ? 222 : 333);

      if (type === 'birch') {
        ctx.fillStyle = '#ecefe8';
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < size * 2.2; i++) {
          ctx.fillStyle = rand() > 0.2 ? 'rgba(34,36,33,0.72)' : 'rgba(92,76,62,0.52)';
          ctx.fillRect(rand() * size, rand() * size, (10 + rand() * 34) * (size / 256), (1.2 + rand() * 3.0) * (size / 256));
        }
      } else {
        const base = type === 'pine' ? '#5e4434' : '#57483b';
        const dark = type === 'pine' ? '#241711' : '#221a14';
        const light = type === 'pine' ? '#856048' : '#7a6856';
        ctx.fillStyle = base;
        ctx.fillRect(0, 0, size, size);
        for (let i = 0; i < size * 6; i++) {
          ctx.fillStyle = rand() < 0.58 ? dark : light;
          ctx.globalAlpha = 0.16 + rand() * 0.40;
          ctx.fillRect(rand() * size, rand() * size, (2 + rand() * 6) * (size / 256), (18 + rand() * 68) * (size / 256));
        }
        ctx.globalAlpha = 1;
      }

      const map = new THREE.CanvasTexture(canvas);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(2, 3);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;

      let normalMap = null, roughnessMap = null;
      if (withPBR) {
        normalMap = createNormalMapFromCanvas(canvas, type === 'birch' ? 1.4 : 2.8, anisotropy);
        normalMap.repeat.set(2, 3);
        roughnessMap = createRoughnessFromCanvas(canvas, 0.72, 0.98, anisotropy);
        roughnessMap.repeat.set(2, 3);
      }
      return { map, normalMap, roughnessMap };
    }

    function createRockSet(size, withPBR, anisotropy) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const rand = makeRand(777);
      ctx.fillStyle = '#7e837f';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < size * 7; i++) {
        const v = rand();
        ctx.fillStyle = v < 0.45 ? 'rgba(54,58,56,0.34)' : v < 0.85 ? 'rgba(154,158,152,0.28)' : 'rgba(104,118,86,0.22)';
        ctx.beginPath();
        ctx.arc(rand() * size, rand() * size, (1.5 + rand() * 8) * (size / 256), 0, Math.PI * 2);
        ctx.fill();
      }
      const map = new THREE.CanvasTexture(canvas);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(2, 2);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;
      let normalMap = null, roughnessMap = null;
      if (withPBR) {
        normalMap = createNormalMapFromCanvas(canvas, 2.8, anisotropy);
        normalMap.repeat.set(2, 2);
        roughnessMap = createRoughnessFromCanvas(canvas, 0.68, 0.96, anisotropy);
        roughnessMap.repeat.set(2, 2);
      }
      return { map, normalMap, roughnessMap };
    }

    function createSandbagTextureSet(size, withPBR, anisotropy) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const rand = makeRand(5512);
      ctx.fillStyle = '#a39273';
      ctx.fillRect(0, 0, size, size);

      // Woven burlap cross-hatch fibers
      const step = Math.max(2, Math.round(size / 96));
      for (let y = 0; y < size; y += step) {
        ctx.fillStyle = (y / step) % 2 === 0 ? 'rgba(72,60,42,0.24)' : 'rgba(218,204,174,0.16)';
        ctx.fillRect(0, y, size, step * 0.5);
      }
      for (let x = 0; x < size; x += step) {
        ctx.fillStyle = (x / step) % 2 === 0 ? 'rgba(65,54,38,0.22)' : 'rgba(215,200,170,0.15)';
        ctx.fillRect(x, 0, step * 0.5, size);
      }
      // Dirt & weathering blotches
      for (let i = 0; i < size * 2; i++) {
        ctx.fillStyle = rand() > 0.4 ? 'rgba(84,71,52,0.18)' : 'rgba(195,180,148,0.14)';
        ctx.beginPath();
        ctx.arc(rand() * size, rand() * size, (2 + rand() * 14) * (size / 256), 0, Math.PI * 2);
        ctx.fill();
      }
      const map = new THREE.CanvasTexture(canvas);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(2, 2);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;

      let normalMap = null, roughnessMap = null;
      if (withPBR) {
        normalMap = createNormalMapFromCanvas(canvas, 2.6, anisotropy);
        normalMap.repeat.set(2, 2);
        roughnessMap = createRoughnessFromCanvas(canvas, 0.80, 0.99, anisotropy);
        roughnessMap.repeat.set(2, 2);
      }
      return { map, normalMap, roughnessMap };
    }

    function createTimberTextureSet(size, withPBR, anisotropy, isCrate = false) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const rand = makeRand(isCrate ? 6621 : 6611);
      ctx.fillStyle = isCrate ? '#7a694f' : '#61513e';
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < size * 4; i++) {
        ctx.fillStyle = rand() < 0.55 ? 'rgba(42,33,24,0.25)' : 'rgba(148,128,100,0.18)';
        ctx.fillRect(rand() * size, rand() * size, (18 + rand() * 75) * (size / 256), (1.5 + rand() * 4) * (size / 256));
      }
      if (isCrate) {
        // Stenciled military crate frame & diagonal brace
        ctx.strokeStyle = 'rgba(40,34,25,0.55)';
        ctx.lineWidth = Math.max(4, size * 0.045);
        ctx.strokeRect(size * 0.06, size * 0.06, size * 0.88, size * 0.88);
        ctx.beginPath();
        ctx.moveTo(size * 0.08, size * 0.08);
        ctx.lineTo(size * 0.92, size * 0.92);
        ctx.stroke();
      }
      const map = new THREE.CanvasTexture(canvas);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;
      let normalMap = null;
      if (withPBR) {
        normalMap = createNormalMapFromCanvas(canvas, 2.2, anisotropy);
      }
      return { map, normalMap };
    }

    function createTerrainDetailSet(size, withPBR, anisotropy, mapSize) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const rand = makeRand(4242);
      // Neutral light gray-green base so terrain vertex colors paint meadow, mud, dirt, and forest cleanly
      ctx.fillStyle = '#c8cec0';
      ctx.fillRect(0, 0, size, size);

      const specks = Math.round(size * 14);
      for (let i = 0; i < specks; i++) {
        const x = rand() * size, y = rand() * size;
        const r = (1 + rand() * 5) * (size / 512);
        const v = rand();
        ctx.fillStyle = v < 0.45 ? 'rgba(92,98,84,0.22)' : v < 0.82 ? 'rgba(232,238,220,0.20)' : 'rgba(130,118,96,0.18)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine grass-blade micro-strokes
      for (let i = 0; i < size * 4; i++) {
        const x = rand() * size, y = rand() * size;
        ctx.strokeStyle = rand() > 0.5 ? 'rgba(110,122,95,0.18)' : 'rgba(220,228,205,0.16)';
        ctx.lineWidth = Math.max(1, size / 512);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 6, y - (3 + rand() * 8));
        ctx.stroke();
      }

      const rep = Math.round(mapSize / 16);
      const map = new THREE.CanvasTexture(canvas);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(rep, rep);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;

      let normalMap = null, roughnessMap = null;
      if (withPBR) {
        normalMap = createNormalMapFromCanvas(canvas, 2.2, anisotropy);
        normalMap.repeat.set(rep, rep);
        roughnessMap = createRoughnessFromCanvas(canvas, 0.78, 0.98, anisotropy);
        roughnessMap.repeat.set(rep, rep);
      }
      return { map, normalMap, roughnessMap };
    }

    function createMottledFoliageSet(size, anisotropy) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      const rand = makeRand(888);
      ctx.fillStyle = '#bcc6b0';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < size * 6; i++) {
        const x = rand() * size, y = rand() * size;
        const rx = (2.5 + rand() * 8) * (size / 256);
        const ry = rx * (0.45 + rand() * 0.45);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rand() * Math.PI * 2);
        ctx.fillStyle = rand() > 0.52 ? 'rgba(248,255,236,0.24)' : 'rgba(42,58,34,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const map = new THREE.CanvasTexture(canvas);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(3, 3);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = anisotropy;
      const normalMap = createNormalMapFromCanvas(canvas, 2.6, anisotropy);
      normalMap.repeat.set(3, 3);
      return { map, normalMap };
    }

    function createBotanicalSprigTexture(kind, size = 512, anisotropy = 4) {
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, size, size);
      const rand = makeRand(kind === 'pine' ? 1001 : kind === 'oak' ? 2002 : kind === 'birch' ? 3003 : kind === 'bush' ? 4004 : 5005);
      const cx = size * 0.5, cy = size * 0.5;

      if (kind === 'pine') {
        for (let b = 0; b < 5; b++) {
          const angle = -Math.PI * 0.5 + (b - 2) * 0.36;
          const len = size * (0.42 - Math.abs(b - 2) * 0.05);
          const bx = cx + Math.cos(angle) * len, by = size * 0.90 + Math.sin(angle) * len;
          ctx.strokeStyle = '#4a3525';
          ctx.lineWidth = size * 0.012;
          ctx.beginPath();
          ctx.moveTo(cx, size * 0.92);
          ctx.lineTo(bx, by);
          ctx.stroke();
          for (let n = 0; n < 64; n++) {
            const t = 0.12 + (n / 64) * 0.88;
            const px = cx + (bx - cx) * t, py = size * 0.92 + (by - size * 0.92) * t;
            const side = n % 2 === 0 ? 1 : -1;
            const nAngle = angle + side * (0.45 + rand() * 0.45);
            const nLen = size * (0.09 + rand() * 0.08) * (1.1 - t * 0.35);
            ctx.strokeStyle = rand() > 0.65 ? '#c8ddb8' : rand() > 0.3 ? '#9ab88b' : '#6c8a62';
            ctx.lineWidth = size * (0.010 + rand() * 0.005);
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(nAngle) * nLen, py + Math.sin(nAngle) * nLen);
            ctx.stroke();
          }
        }
      } else if (kind === 'fern') {
        ctx.strokeStyle = '#758c52';
        ctx.lineWidth = size * 0.018;
        ctx.beginPath();
        ctx.moveTo(cx, size * 0.96);
        ctx.lineTo(cx, size * 0.06);
        ctx.stroke();
        for (let i = 0; i < 18; i++) {
          const t = i / 17;
          const y = size * (0.90 - t * 0.82);
          const span = Math.sin(t * Math.PI * 0.92 + 0.15) * size * 0.44;
          const leafletH = size * (0.022 + (1 - t) * 0.014);
          for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate(cx, y);
            ctx.rotate(side * (-0.28 + t * 0.18));
            ctx.fillStyle = rand() > 0.5 ? '#c6d6a8' : '#a8bd88';
            ctx.beginPath();
            ctx.moveTo(0, -leafletH * 0.5);
            ctx.quadraticCurveTo(side * span * 0.55, -leafletH * 0.9, side * span, 0);
            ctx.quadraticCurveTo(side * span * 0.55, leafletH * 0.9, 0, leafletH * 0.5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
          }
        }
      } else {
        const leafCount = kind === 'oak' ? 28 : kind === 'birch' ? 40 : 44;
        ctx.strokeStyle = '#4a3b2c';
        ctx.lineWidth = size * 0.008;
        for (let t = 0; t < 4; t++) {
          const a = (t / 4) * Math.PI * 2 + 0.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * size * 0.34, cy + Math.sin(a) * size * 0.34);
          ctx.stroke();
        }
        for (let i = 0; i < leafCount; i++) {
          const a = rand() * Math.PI * 2;
          const dist = Math.sqrt(rand()) * size * 0.35;
          const lx = cx + Math.cos(a) * dist, ly = cy + Math.sin(a) * dist;
          const rot = a + (rand() - 0.5) * 1.2;
          const lw = size * (kind === 'oak' ? 0.078 : kind === 'birch' ? 0.055 : 0.062) * (0.8 + rand() * 0.45);
          const lh = lw * (kind === 'oak' ? 1.82 : 1.45);
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(rot);
          const shade = rand();
          ctx.fillStyle = shade > 0.65 ? '#dce6c8' : shade > 0.3 ? '#b5c79d' : '#859972';
          ctx.beginPath();
          if (kind === 'oak') {
            ctx.moveTo(0, -lh * 0.5);
            ctx.bezierCurveTo(lw * 0.9, -lh * 0.35, lw * 0.4, -lh * 0.15, lw * 0.95, 0);
            ctx.bezierCurveTo(lw * 0.5, lh * 0.18, lw * 0.85, lh * 0.35, 0, lh * 0.5);
            ctx.bezierCurveTo(-lw * 0.85, lh * 0.35, -lw * 0.5, lh * 0.18, -lw * 0.95, 0);
            ctx.bezierCurveTo(-lw * 0.4, -lh * 0.15, -lw * 0.9, -lh * 0.35, 0, -lh * 0.5);
          } else {
            ctx.moveTo(0, -lh * 0.5);
            ctx.quadraticCurveTo(lw * 0.95, -lh * 0.05, 0, lh * 0.5);
            ctx.quadraticCurveTo(-lw * 0.95, -lh * 0.05, 0, -lh * 0.5);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      return tex;
    }

    function createProceduralEnvMap(renderer, preset) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const skyGeo = new THREE.SphereGeometry(40, 24, 16);
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: {
          topColor: { value: new THREE.Color(preset.skyTop) },
          horizonColor: { value: new THREE.Color(preset.skyHorizon) },
          groundColor: { value: new THREE.Color(preset.hemiGround) }
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 topColor;
          uniform vec3 horizonColor;
          uniform vec3 groundColor;
          varying vec3 vWorldPos;
          void main() {
            float h = normalize(vWorldPos).y;
            vec3 col = h >= 0.0
              ? mix(horizonColor, topColor, pow(h, 0.6))
              : mix(horizonColor, groundColor, pow(-h, 0.5));
            gl_FragColor = vec4(col, 1.0);
          }
        `
      });
      envScene.add(new THREE.Mesh(skyGeo, skyMat));
      const envRT = pmrem.fromScene(envScene, 0.04);
      skyGeo.dispose();
      skyMat.dispose();
      pmrem.dispose();
      return envRT;
    }

    // =========================================================================
    // 4. DETERMINISTIC TERRAIN, LANDMARK MATH & COLLISION SYSTEM
    // =========================================================================
    const MapGeometryData = {
      halfSize: 500,
      riverHalfWidth: 55,
      baseRadius: 52,
      northBase: { x: -45, z: -390 },
      southBase: { x: -25, z: 390 },
      trackSegments: [],     // Array of { ax, az, bx, bz, halfWidth }
      trenchSegments: [],    // Array of { ax, az, bx, bz, len, angle, dirX, dirZ, nx, nz }
      sandbagPlacements: [], // Array of { x, z, angle, radiusX, radiusZ, isBase }
      colliders: [],         // Fast obstacle list for isPositionBlocked
      colliderGrid: new Map(),
      gridCellSize: 24
    };

    // Fast 2D deterministic value noise & fBm for rolling terrain
    function hash2(ix, iz, seed) {
      let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1442695041);
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    function noise2D(x, z, seed = 1944) {
      const ix = Math.floor(x), iz = Math.floor(z);
      const fx = x - ix, fz = z - iz;
      const ux = fx * fx * (3 - 2 * fx);
      const uz = fz * fz * (3 - 2 * fz);
      const a = hash2(ix, iz, seed);
      const b = hash2(ix + 1, iz, seed);
      const c = hash2(ix, iz + 1, seed);
      const d = hash2(ix + 1, iz + 1, seed);
      return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
    }

    function fbm2D(x, z, seed = 1944, octaves = 4) {
      let sum = 0, amp = 0.5, freq = 1, norm = 0;
      for (let i = 0; i < octaves; i++) {
        sum += (noise2D(x * freq, z * freq, seed + i * 131) * 2 - 1) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.04;
      }
      return sum / norm;
    }

    function smoothstep(e0, e1, x) {
      const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1);
      return t * t * (3 - 2 * t);
    }

    // Distance squared from point (px, pz) to 2D line segment (ax, az)-(bx, bz)
    function distToSegmentSq(px, pz, ax, az, bx, bz) {
      const abx = bx - ax, abz = bz - az;
      const apx = px - ax, apz = pz - az;
      const abLenSq = abx * abx + abz * abz;
      const t = abLenSq > 0.0001 ? THREE.MathUtils.clamp((apx * abx + apz * abz) / abLenSq, 0, 1) : 0;
      const cx = ax + abx * t, cz = az + abz * t;
      const dx = px - cx, dz = pz - cz;
      return { distSq: dx * dx + dz * dz, t, cx, cz };
    }

    // West Flank River Centerline X(z)
    function getRiverCenterX(z) {
      const S = MAP_CONFIG.size;
      const H = S * 0.5;
      const nz = z / H;
      return -H * 0.78 + Math.sin(nz * 2.6 + 0.4) * H * 0.065 + Math.cos(nz * 5.2 - 0.6) * H * 0.025;
    }

    // Dense Forest Western Edge X(z) (sits just behind the Trench Line)
    function getForestStartX(z) {
      const H = MAP_CONFIG.size * 0.5;
      const nz = z / H;
      return H * 0.37 + Math.sin(nz * 2.4 - 0.3) * H * 0.045 + Math.cos(nz * 4.8) * H * 0.018;
    }

    // Precompute road splines, zig-zag trench segments, bases, and sandbag shelters for current MAP_CONFIG.size
    function buildMapLayoutData() {
      const S = MAP_CONFIG.size;
      const H = S * 0.5;
      MapGeometryData.halfSize = H;
      MapGeometryData.riverHalfWidth = Math.max(36, S * 0.056);
      MapGeometryData.baseRadius = Math.max(40, S * 0.050);

      MapGeometryData.northBase = { x: -H * 0.08, z: -H * 0.77 };
      MapGeometryData.southBase = { x: -H * 0.05, z: H * 0.77 };

      // West Corner Bridgeheads & 2 Heavy Steel-and-Concrete River Bridges (100% accurate deck & rail physics)
      const southBrZ = H * 0.43;   // z = +215m
      const centralBrZ = -H * 0.03; // z = -15m
      const southRiverCx = getRiverCenterX(southBrZ);
      const centralRiverCx = getRiverCenterX(centralBrZ);
      MapGeometryData.westCornerPads = [
        { x: -H * 0.908, z: southBrZ, r: 46, targetY: 4.4 },
        { x: -H * 0.916, z: centralBrZ, r: 42, targetY: 4.2 }
      ];
      MapGeometryData.bridges = [
        {
          id: 'map1_south_steel',
          name: 'South Steel-Concrete Bridge',
          cx: southRiverCx,
          cz: southBrZ,
          span: 78,
          ramp: 20,
          width: 17,
          deckY: 4.65,
          westFootY: 4.4,
          eastFootY: 4.4,
          destructible: false,
          passable: true
        },
        {
          id: 'map1_central_steel',
          name: 'Central Steel-Concrete Bridge',
          cx: centralRiverCx,
          cz: centralBrZ,
          span: 78,
          ramp: 20,
          width: 16,
          deckY: 4.55,
          westFootY: 4.2,
          eastFootY: 4.2,
          destructible: false,
          passable: true
        }
      ];

      // 1. Winding Dirt Combat Tracks (Catmull-Rom sampled polylines)
      const trackWidth = Math.max(8.5, Math.min(13.5, S * 0.011));
      const mainTrackPts = [
        new THREE.Vector2(MapGeometryData.northBase.x, MapGeometryData.northBase.z),
        new THREE.Vector2(-H * 0.16, -H * 0.46),
        new THREE.Vector2(H * 0.04, -H * 0.18),
        new THREE.Vector2(-H * 0.08, H * 0.12),
        new THREE.Vector2(H * 0.08, H * 0.44),
        new THREE.Vector2(MapGeometryData.southBase.x, MapGeometryData.southBase.z)
      ];
      const westFlankPts = [
        new THREE.Vector2(-H * 0.13, -H * 0.60),
        new THREE.Vector2(-H * 0.42, -H * 0.32),
        new THREE.Vector2(-H * 0.46, H * 0.02),
        new THREE.Vector2(-H * 0.36, H * 0.36),
        new THREE.Vector2(-H * 0.08, H * 0.62)
      ];
      const southBridgeTrackPts = [
        new THREE.Vector2(-H * 0.91, southBrZ),
        new THREE.Vector2(southRiverCx + 62, southBrZ),
        new THREE.Vector2(-H * 0.36, H * 0.36)
      ];
      const centralBridgeTrackPts = [
        new THREE.Vector2(-H * 0.91, centralBrZ),
        new THREE.Vector2(centralRiverCx + 62, centralBrZ),
        new THREE.Vector2(-H * 0.46, H * 0.02)
      ];
      const eastSpurPts = [
        new THREE.Vector2(H * 0.02, -H * 0.15),
        new THREE.Vector2(H * 0.21, -H * 0.08),
        new THREE.Vector2(H * 0.42, -H * 0.04),
        new THREE.Vector2(H * 0.68, H * 0.04)
      ];
      const southForestSpurPts = [
        new THREE.Vector2(H * 0.06, H * 0.40),
        new THREE.Vector2(H * 0.24, H * 0.36),
        new THREE.Vector2(H * 0.48, H * 0.34),
        new THREE.Vector2(H * 0.72, H * 0.28)
      ];

      const allSplines = [
        { pts: mainTrackPts, hw: trackWidth * 0.55, samples: 44 },
        { pts: westFlankPts, hw: trackWidth * 0.45, samples: 34 },
        { pts: southBridgeTrackPts, hw: trackWidth * 0.48, samples: 16 },
        { pts: centralBridgeTrackPts, hw: trackWidth * 0.46, samples: 16 },
        { pts: eastSpurPts, hw: trackWidth * 0.42, samples: 22 },
        { pts: southForestSpurPts, hw: trackWidth * 0.40, samples: 20 }
      ];

      MapGeometryData.trackSegments = [];
      for (const sp of allSplines) {
        const curve = new THREE.SplineCurve(sp.pts);
        const sampled = curve.getPoints(sp.samples);
        for (let i = 0; i < sampled.length - 1; i++) {
          MapGeometryData.trackSegments.push({
            ax: sampled[i].x, az: sampled[i].y,
            bx: sampled[i + 1].x, bz: sampled[i + 1].y,
            halfWidth: sp.hw
          });
        }
      }

      // 2. Trenches removed from European Forest per user request (clean open rolling approaches)
      MapGeometryData.trenchSegments = [];
      const trenchRanges = [];

      const bayLen = Math.max(24, S * 0.032);
      const zigAmp = Math.max(6.5, S * 0.0085);

      for (const [zStart, zEnd] of trenchRanges) {
        const span = zEnd - zStart;
        const bays = Math.max(3, Math.round(span / bayLen));
        const pts = [];
        for (let i = 0; i <= bays; i++) {
          const t = i / bays;
          const z = zStart + t * span;
          const forestEdge = getForestStartX(z);
          // Trench sits ~22-30m in front (West) of dense tree line, zig-zagging cleanly
          const zig = (i % 2 === 0 ? -1 : 1) * zigAmp;
          const x = forestEdge - Math.max(20, S * 0.026) + zig;
          pts.push({ x, z });
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const ax = pts[i].x, az = pts[i].z, bx = pts[i + 1].x, bz = pts[i + 1].z;
          const dx = bx - ax, dz = bz - az;
          const len = Math.hypot(dx, dz);
          const dirX = dx / len, dirZ = dz / len;
          // Outward West-facing normal
          const nx = -dirZ, nz = dirX;
          MapGeometryData.trenchSegments.push({
            ax, az, bx, bz, len,
            angle: Math.atan2(dx, dz),
            dirX, dirZ, nx, nz
          });
        }
      }

      // 3. Curved Sandbag Shelters along key Track Bends, Crossroads, Trench Approaches, and Bases
      MapGeometryData.sandbagPlacements = [];
      const addSandbag = (x, z, faceX, faceZ, isBase = false) => {
        const angle = Math.atan2(faceX - x, faceZ - z);
        MapGeometryData.sandbagPlacements.push({ x, z, angle, isBase });
      };

      // Key bends & crossroads along the central & west tracks (facing opposing combat direction)
      const trackBends = [
        // Central Crossroads defensive arcs (North-facing & South-facing hull-down pits)
        { x: H * 0.07,  z: -H * 0.21, fx: H * 0.02,  fz: H * 0.10 },
        { x: -H * 0.14, z: -H * 0.14, fx: -H * 0.06, fz: H * 0.18 },
        { x: -H * 0.12, z: H * 0.15,  fx: -H * 0.02, fz: -H * 0.18 },
        { x: H * 0.06,  z: H * 0.20,  fx: -H * 0.04, fz: -H * 0.14 },
        // Northern approach bends
        { x: -H * 0.23, z: -H * 0.48, fx: -H * 0.10, fz: -H * 0.10 },
        { x: -H * 0.05, z: -H * 0.44, fx: -H * 0.12, fz: -H * 0.05 },
        // Southern approach bends
        { x: H * 0.16,  z: H * 0.45,  fx: 0,         fz: 0 },
        { x: -H * 0.04, z: H * 0.46,  fx: 0,         fz: -H * 0.1 },
        // West Flank Meadow Track bends overlooking river & meadow
        { x: -H * 0.40, z: -H * 0.28, fx: -H * 0.15, fz: H * 0.05 },
        { x: -H * 0.42, z: H * 0.05,  fx: -H * 0.05, fz: -H * 0.08 },
        { x: -H * 0.34, z: H * 0.32,  fx: -H * 0.12, fz: -H * 0.10 },
        // Trench entrance overwatch sandbags
        { x: H * 0.22,  z: -H * 0.11, fx: -H * 0.10, fz: -H * 0.08 },
        { x: H * 0.24,  z: H * 0.33,  fx: -H * 0.10, fz: H * 0.35 }
      ];
      for (const b of trackBends) {
        addSandbag(b.x, b.z, b.fx, b.fz, false);
      }

      // Base Perimeter Sandbag Bunkers (defensive horseshoe with wide tank exits)
      const br = MapGeometryData.baseRadius * 0.78;
      // North Base (facing South/East/West)
      for (const deg of [-135, -75, -28, 28, 75, 135]) {
        const rad = THREE.MathUtils.degToRad(deg);
        const sx = MapGeometryData.northBase.x + Math.sin(rad) * br;
        const sz = MapGeometryData.northBase.z + Math.cos(rad) * br;
        addSandbag(sx, sz, sx + Math.sin(rad) * 20, sz + Math.cos(rad) * 20, true);
      }
      // South Base (facing North/East/West)
      for (const deg of [-152, -105, -45, 45, 105, 152]) {
        const rad = THREE.MathUtils.degToRad(deg);
        const sx = MapGeometryData.southBase.x + Math.sin(rad) * br;
        const sz = MapGeometryData.southBase.z + Math.cos(rad) * br;
        addSandbag(sx, sz, sx + Math.sin(rad) * 20, sz + Math.cos(rad) * 20, true);
      }

      // Compute exact terrain-matched foot elevations & deck elevation for each Map 1 Steel Bridge!
      for (let i = 0; i < MapGeometryData.bridges.length; i++) {
        const b = MapGeometryData.bridges[i];
        const halfTot = b.span * 0.5 + b.ramp;
        b.westFootY = getGroundTerrainHeight(b.cx - halfTot, b.cz);
        b.eastFootY = getGroundTerrainHeight(b.cx + halfTot, b.cz);
        b.deckY = Math.max(b.westFootY + 0.85, b.eastFootY + 0.85, MAP_CONFIG.waterLevel + 3.6);
      }
    }

    function getTrackInfluence(x, z) {
      let minRatio = 999;
      for (let i = 0; i < MapGeometryData.trackSegments.length; i++) {
        const seg = MapGeometryData.trackSegments[i];
        // Quick AABB reject
        const hw = seg.halfWidth * 1.9;
        if (x < Math.min(seg.ax, seg.bx) - hw || x > Math.max(seg.ax, seg.bx) + hw) continue;
        if (z < Math.min(seg.az, seg.bz) - hw || z > Math.max(seg.az, seg.bz) + hw) continue;
        const { distSq } = distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        const ratio = Math.sqrt(distSq) / seg.halfWidth;
        if (ratio < minRatio) minRatio = ratio;
      }
      return minRatio; // <= 1.0 is inside track, 1.0..1.7 is grassy verge
    }

    function getTrenchInfo(x, z) {
      let minDist = 999;
      let signedSide = 0;
      for (let i = 0; i < MapGeometryData.trenchSegments.length; i++) {
        const seg = MapGeometryData.trenchSegments[i];
        const pad = 16;
        if (x < Math.min(seg.ax, seg.bx) - pad || x > Math.max(seg.ax, seg.bx) + pad) continue;
        if (z < Math.min(seg.az, seg.bz) - pad || z > Math.max(seg.az, seg.bz) + pad) continue;
        const res = distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        const d = Math.sqrt(res.distSq);
        if (d < minDist) {
          minDist = d;
          signedSide = (x - res.cx) * seg.nx + (z - res.cz) * seg.nz;
        }
      }
      return { dist: minDist, signedSide };
    }

    // Underlying terrain elevation (riverbed stays carved beneath bridges!)
    function getGroundTerrainHeight(x, z) {
      const S = MAP_CONFIG.size;
      const H = MapGeometryData.halfSize;
      const seed = MAP_CONFIG.seed;
      const nx = x / H;

      // 1. Base European rolling hills (gentler in open meadow, higher ridges in East forest)
      const scaleFreq = 0.0028 * (1000 / Math.max(600, S * 0.85));
      const macro = fbm2D(x * scaleFreq, z * scaleFreq, seed, 4);
      const micro = fbm2D(x * scaleFreq * 3.2, z * scaleFreq * 3.2, seed + 501, 2);

      const forestLift = smoothstep(0.28, 0.88, nx) * 11.5;
      const centerHills = (macro * 0.5 + 0.5) * 9.5 + micro * 1.1;
      let y = 1.6 + centerHills + forestLift;

      // Subtle scenic bluff along the West bank overlooking the river
      const riverCx = getRiverCenterX(z);
      const riverDist = Math.abs(x - riverCx);
      const rw = MapGeometryData.riverHalfWidth;

      // 2. Flatten North & South Team Bases cleanly
      const br = MapGeometryData.baseRadius;
      const dNorth = Math.hypot(x - MapGeometryData.northBase.x, z - MapGeometryData.northBase.z);
      const dSouth = Math.hypot(x - MapGeometryData.southBase.x, z - MapGeometryData.southBase.z);
      if (dNorth < br * 1.75) {
        const t = 1 - smoothstep(br * 0.88, br * 1.75, dNorth);
        y = THREE.MathUtils.lerp(y, 4.2, t);
      }
      if (dSouth < br * 1.75) {
        const t = 1 - smoothstep(br * 0.88, br * 1.75, dSouth);
        y = THREE.MathUtils.lerp(y, 4.4, t);
      }

      // 2b. Flatten West Corner Bridgehead Staging Pads so Corner spawns sit level and dry
      const pads = MapGeometryData.westCornerPads || [];
      for (let i = 0; i < pads.length; i++) {
        const pad = pads[i];
        const dPad = Math.hypot(x - pad.x, z - pad.z);
        if (dPad < pad.r * 1.45) {
          const t = 1 - smoothstep(pad.r * 0.72, pad.r * 1.45, dPad);
          y = THREE.MathUtils.lerp(y, pad.targetY, t);
        }
      }

      // 3. Gentle track grading (slight wheel-rut depression & smooth shoulders)
      const trackRatio = getTrackInfluence(x, z);
      if (trackRatio < 1.6) {
        const rut = (1 - smoothstep(0.0, 1.15, trackRatio)) * 0.28;
        y -= rut;
      }

      // 4. Carve Tactical Sunken Trench Line & Raised Dirt Berms
      const trench = getTrenchInfo(x, z);
      if (trench.dist < 13.0) {
        const cut = 1 - smoothstep(1.9, 4.5, trench.dist);
        const bermPeak = Math.exp(-Math.pow((trench.dist - 6.2) / 2.6, 2));
        const frontBoost = trench.signedSide < 0 ? 1.25 : 0.85;
        y += bermPeak * 1.05 * frontBoost;
        y -= cut * 2.45;
      }

      // 5. Carve Wide River Channel on West Flank (sloped muddy banks -> deep riverbed)
      if (riverDist < rw * 1.85) {
        const bankT = 1 - smoothstep(rw * 0.72, rw * 1.78, riverDist);
        const deepT = 1 - smoothstep(0, rw * 0.88, riverDist);
        const bedDetail = fbm2D(x * 0.025, z * 0.025, seed + 909, 2) * 0.65;
        const targetBed = MAP_CONFIG.waterLevel - 5.2 * deepT - 0.35 + bedDetail * bankT;
        y = THREE.MathUtils.lerp(y, targetBed, bankT);
      }

      return y;
    }

    // Exact Map 1 Bridge deck & sloped approach ramp height sampler (zero floating/sinking!)
    function getMap1BridgeInfo(x, z, widthPad = 0) {
      const bridges = MapGeometryData.bridges || [];
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        const halfSpan = b.span * 0.5;
        const halfTot = halfSpan + b.ramp;
        const halfW = b.width * 0.5 + widthPad;
        const dx = x - b.cx;
        const dz = z - b.cz;
        const absDx = Math.abs(dx);
        if (absDx <= halfTot && Math.abs(dz) <= halfW) {
          if (absDx <= halfSpan) {
            return { y: b.deckY, bridge: b, onRamp: false, dz, absDx };
          }
          const t = THREE.MathUtils.clamp(1 - (absDx - halfSpan) / b.ramp, 0, 1);
          const footY = dx < 0 ? b.westFootY : b.eastFootY;
          return { y: THREE.MathUtils.lerp(footY, b.deckY, t), bridge: b, onRamp: true, dz, absDx };
        }
      }
      return null;
    }

    function isNearMap1Bridge(x, z, padX = 10, padZ = 9) {
      const bridges = MapGeometryData.bridges || [];
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        if (Math.abs(x - b.cx) <= b.span * 0.5 + b.ramp + padX && Math.abs(z - b.cz) <= b.width * 0.5 + padZ) {
          return true;
        }
      }
      const pads = MapGeometryData.westCornerPads || [];
      for (let i = 0; i < pads.length; i++) {
        if (Math.hypot(x - pads[i].x, z - pads[i].z) < pads[i].r * 0.92) return true;
      }
      return false;
    }

    /**
     * INTEGRATION HOOK 1: getTerrainHeight(x, z)
     * Exact continuous drive surface elevation at any world (x, z) coordinate
     * (includes exact steel bridge deck & ramp elevations so tanks & debris ground solidly!).
     */
    function getTerrainHeight(x, z) {
      const groundY = getGroundTerrainHeight(x, z);
      const bi = getMap1BridgeInfo(x, z, 0);
      if (bi) return Math.max(bi.y, groundY);
      return groundY;
    }

    /**
     * INTEGRATION HOOK 2: getTerrainNormal(x, z)
     * Returns unit THREE.Vector3 surface normal for realistic tank hull pitch/roll.
     */
    function getTerrainNormal(x, z, outVec = new THREE.Vector3()) {
      const eps = 0.75;
      const hL = getTerrainHeight(x - eps, z);
      const hR = getTerrainHeight(x + eps, z);
      const hD = getTerrainHeight(x, z - eps);
      const hU = getTerrainHeight(x, z + eps);
      return outVec.set(hL - hR, 2 * eps, hD - hU).normalize();
    }

    // Spatial hash registration for O(1) tank obstacle queries
    function clearColliders() {
      MapGeometryData.colliders = [];
      MapGeometryData.colliderGrid.clear();
    }

    function registerCollider(x, z, radius, type, height = 2.6) {
      const baseY = getTerrainHeight(x, z);
      const entry = { x, z, radius, type, yMin: baseY - 0.6, yMax: baseY + height };
      MapGeometryData.colliders.push(entry);
      const cs = MapGeometryData.gridCellSize;
      const minGx = Math.floor((x - radius) / cs);
      const maxGx = Math.floor((x + radius) / cs);
      const minGz = Math.floor((z - radius) / cs);
      const maxGz = Math.floor((z + radius) / cs);
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const key = `${gx},${gz}`;
          let cell = MapGeometryData.colliderGrid.get(key);
          if (!cell) {
            cell = [];
            MapGeometryData.colliderGrid.set(key, cell);
          }
          cell.push(entry);
        }
      }
    }

    /**
     * INTEGRATION HOOK 3: getCollisionInfo(x, z, radius) & isPositionBlocked(x, z, radius)
     * Accounts for map borders, deep river water, steep trench walls, sandbag walls,
     * supply crates, and large cover boulders.
     */
    function getCollisionInfo(x, z, radius = 2.0) {
      const H = MapGeometryData.halfSize;
      // 1. Map border check
      if (Math.abs(x) > H - radius - 4 || Math.abs(z) > H - radius - 4) {
        return { blocked: true, reason: 'map_boundary' };
      }

      // 1b. Exact Map 1 Bridge lane & side guardrail collision (keeps tanks solidly on bridge deck, never clipping rails!)
      const bridges = MapGeometryData.bridges || [];
      let onBridgeDeck = false;
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        const halfTot = b.span * 0.5 + b.ramp - 0.4;
        if (Math.abs(x - b.cx) <= halfTot) {
          const railInnerHalf = b.width * 0.5 - 0.82 - radius;
          const railOuterHalf = b.width * 0.5 + 0.65 + radius;
          const absDz = Math.abs(z - b.cz);
          if (absDz <= railInnerHalf) {
            onBridgeDeck = true;
            break;
          }
          if (absDz <= railOuterHalf) {
            return { blocked: true, reason: 'bridge_rail' };
          }
        }
      }

      // 2. Deep river water check (skipped when safely on a steel bridge deck!)
      if (!onBridgeDeck) {
        const h = getGroundTerrainHeight(x, z);
        if (h < MAP_CONFIG.waterLevel - 0.85) {
          return { blocked: true, reason: 'deep_water' };
        }
      }

      // 3. Steep trench walls / sunken channel check (snug to actual trench walls; breach gaps remain passable!)
      const trench = getTrenchInfo(x, z);
      if (trench.dist < 2.05 + radius * 0.4) {
        return { blocked: true, reason: 'trench_wall' };
      }

      // 4. Spatial-hashed solid props (Sandbag Walls, Large Boulders, Base Crates)
      const cs = MapGeometryData.gridCellSize;
      const minGx = Math.floor((x - radius - 4) / cs);
      const maxGx = Math.floor((x + radius + 4) / cs);
      const minGz = Math.floor((z - radius - 4) / cs);
      const maxGz = Math.floor((z + radius + 4) / cs);
      for (let gx = minGx; gx <= maxGx; gx++) {
        for (let gz = minGz; gz <= maxGz; gz++) {
          const cell = MapGeometryData.colliderGrid.get(`${gx},${gz}`);
          if (!cell) continue;
          for (let i = 0; i < cell.length; i++) {
            const c = cell[i];
            const minD = c.radius + radius;
            const dx = x - c.x, dz = z - c.z;
            if (dx * dx + dz * dz < minD * minD) {
              return { blocked: true, reason: c.type, collider: c };
            }
          }
        }
      }

      return { blocked: false, reason: null };
    }

    function isPositionBlocked(x, z, radius = 2.0) {
      return getCollisionInfo(x, z, radius).blocked;
    }

    // Smooth tank movement push-out & wall-sliding resolution (eliminates phantom air stops)
    function resolveTankMovement(prevX, prevZ, nextX, nextZ, radius = 1.95) {
      let rx = nextX, rz = nextZ;
      let collided = false;
      const cs = MapGeometryData.gridCellSize;
      const minGx = Math.floor((rx - radius - 4) / cs);
      const maxGx = Math.floor((rx + radius + 4) / cs);
      const minGz = Math.floor((rz - radius - 4) / cs);
      const maxGz = Math.floor((rz + radius + 4) / cs);
      for (let pass = 0; pass < 2; pass++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          for (let gz = minGz; gz <= maxGz; gz++) {
            const cell = MapGeometryData.colliderGrid.get(`${gx},${gz}`);
            if (!cell) continue;
            for (let i = 0; i < cell.length; i++) {
              const c = cell[i];
              const dx = rx - c.x, dz = rz - c.z;
              const minD = c.radius + radius;
              const dSq = dx * dx + dz * dz;
              if (dSq < minD * minD) {
                const d = Math.sqrt(dSq);
                if (d > 1e-4) {
                  const push = (minD - d) + 0.01;
                  rx += (dx / d) * push;
                  rz += (dz / d) * push;
                } else {
                  rx = prevX; rz = prevZ;
                }
                collided = true;
              }
            }
          }
        }
      }
      // Validate against bridge side guardrails, deep river water, trench walls, and map borders
      const H = MapGeometryData.halfSize - radius - 4;
      rx = Math.max(-H, Math.min(H, rx));
      rz = Math.max(-H, Math.min(H, rz));

      let onBridgeDeck = false;
      const bridges = MapGeometryData.bridges || [];
      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        const halfTot = b.span * 0.5 + b.ramp - 0.35;
        const laneHalf = Math.max(2.0, b.width * 0.5 - 0.82 - radius);
        const railOuter = b.width * 0.5 + 0.65 + radius;
        const prevOnBridge = Math.abs(prevX - b.cx) <= halfTot + 1.5 && Math.abs(prevZ - b.cz) <= laneHalf + 0.6;
        if (Math.abs(rx - b.cx) <= halfTot) {
          const dz = rz - b.cz;
          if (prevOnBridge) {
            // Smoothly slide along the heavy steel guardrails — never fall sideways off the bridge!
            if (Math.abs(dz) > laneHalf) {
              rz = b.cz + Math.sign(dz) * laneHalf;
              collided = true;
            }
            onBridgeDeck = true;
            break;
          } else if (Math.abs(dz) <= laneHalf) {
            onBridgeDeck = true;
            break;
          } else if (Math.abs(dz) <= railOuter) {
            // Outside the bridge trying to ram sideways into the steel girders -> push smoothly outside rail!
            rz = b.cz + Math.sign(dz || 1) * (railOuter + 0.05);
            collided = true;
          }
        }
      }

      const badSpot = (px, pz) => {
        const bi = getMap1BridgeInfo(px, pz, -0.82 - radius);
        if (!bi && getGroundTerrainHeight(px, pz) < MAP_CONFIG.waterLevel - 0.85) return true;
        if (getTrenchInfo(px, pz).dist < 2.05 + radius * 0.4) return true;
        return false;
      };
      if (!onBridgeDeck && badSpot(rx, rz)) {
        if (!badSpot(rx, prevZ)) {
          rz = prevZ;
        } else if (!badSpot(prevX, rz)) {
          rx = prevX;
        } else {
          rx = prevX; rz = prevZ;
        }
        collided = true;
      }
      return { x: rx, z: rz, collided };
    }

    // Exact 3D solid raycast (spatial-hashed cylinders for boulders/sandbags/crates ONLY — never air over water/trenches!)
    function raycastSolid(ox, oy, oz, dx, dy, dz, maxDist, padRadius = 0.08) {
      const cs = MapGeometryData.gridCellSize;
      const ex = ox + dx * maxDist, ez = oz + dz * maxDist;
      const minGx = Math.floor((Math.min(ox, ex) - 5) / cs);
      const maxGx = Math.floor((Math.max(ox, ex) + 5) / cs);
      const minGz = Math.floor((Math.min(oz, ez) - 5) / cs);
      const maxGz = Math.floor((Math.max(oz, ez) + 5) / cs);
      const a = dx * dx + dz * dz;
      let bestT = maxDist + 1;
      let bestType = null;

      // Walk cells along ray footprint (compact for short shell steps & fast for aim rays)
      const steps = Math.max(1, Math.min(64, Math.ceil(maxDist / (cs * 0.65))));
      const visited = new Set();
      for (let s = 0; s <= steps; s++) {
        const f = s / steps;
        const sx = ox + dx * maxDist * f;
        const sz = oz + dz * maxDist * f;
        const cgx = Math.floor(sx / cs);
        const cgz = Math.floor(sz / cs);
        for (let gx = Math.max(minGx, cgx - 1); gx <= Math.min(maxGx, cgx + 1); gx++) {
          for (let gz = Math.max(minGz, cgz - 1); gz <= Math.min(maxGz, cgz + 1); gz++) {
            const key = `${gx},${gz}`;
            if (visited.has(key)) continue;
            visited.add(key);
            const cell = MapGeometryData.colliderGrid.get(key);
            if (!cell) continue;
            for (let i = 0; i < cell.length; i++) {
              const c = cell[i];
              const r = c.radius + padRadius;
              const ocx = ox - c.x, ocz = oz - c.z;
              if (a > 1e-8) {
                const b = 2 * (ocx * dx + ocz * dz);
                const cc = ocx * ocx + ocz * ocz - r * r;
                const disc = b * b - 4 * a * cc;
                if (disc < 0) continue;
                const sqrtD = Math.sqrt(disc);
                let tHit = (-b - sqrtD) / (2 * a);
                if (tHit < 0) tHit = (-b + sqrtD) / (2 * a);
                if (tHit >= 0 && tHit < bestT && tHit <= maxDist) {
                  const hy = oy + dy * tHit;
                  if (hy >= c.yMin && hy <= c.yMax) {
                    bestT = tHit;
                    bestType = c.type;
                  }
                }
              }
            }
          }
        }
      }
      // Check solid steel bridge side girders & concrete deck slabs
      const bridges = MapGeometryData.bridges || [];
      for (let bIdx = 0; bIdx < bridges.length; bIdx++) {
        const b = bridges[bIdx];
        const halfLen = b.span * 0.5 + b.ramp;
        const halfW = b.width * 0.5;
        // Two side steel parapet girders along north/south edges of the bridge
        for (const side of [-1, 1]) {
          const zMin = b.cz + side * halfW - 0.55 - padRadius;
          const zMax = b.cz + side * halfW + 0.55 + padRadius;
          const xMin = b.cx - halfLen - padRadius;
          const xMax = b.cx + halfLen + padRadius;
          const yMin = b.deckY - 1.1;
          const yMax = b.deckY + 1.55;
          let tmin = 0, tmax = Math.min(maxDist, bestT);
          const invX = Math.abs(dx) > 1e-7 ? 1 / dx : 1e9;
          const invY = Math.abs(dy) > 1e-7 ? 1 / dy : 1e9;
          const invZ = Math.abs(dz) > 1e-7 ? 1 / dz : 1e9;
          const tx1 = (xMin - ox) * invX, tx2 = (xMax - ox) * invX;
          tmin = Math.max(tmin, Math.min(tx1, tx2)); tmax = Math.min(tmax, Math.max(tx1, tx2));
          const ty1 = (yMin - oy) * invY, ty2 = (yMax - oy) * invY;
          tmin = Math.max(tmin, Math.min(ty1, ty2)); tmax = Math.min(tmax, Math.max(ty1, ty2));
          const tz1 = (zMin - oz) * invZ, tz2 = (zMax - oz) * invZ;
          tmin = Math.max(tmin, Math.min(tz1, tz2)); tmax = Math.min(tmax, Math.max(tz1, tz2));
          if (tmax >= tmin && tmin >= 0 && tmin < bestT && tmin <= maxDist) {
            bestT = tmin;
            bestType = 'bridge_girder';
          }
        }
      }
      if (bestType) {
        return {
          t: bestT,
          x: ox + dx * bestT,
          y: oy + dy * bestT,
          z: oz + dz * bestT,
          type: bestType
        };
      }
      return null;
    }

    // =========================================================================
    // 5. THREE.JS SCENE, LIGHTING, SKY, WATER & CAMERA SETUP
    // =========================================================================
    const scene = new THREE.Scene();

    const lightingPresets = Object.fromEntries(
      Object.entries(DRY_SKY_PRESETS).map(([k, s]) => [k, {
        label: s.label,
        bg: s.horizonColor,
        skyTop: s.zenithColor,
        skyHorizon: s.horizonColor,
        fogColor: s.horizonColor,
        baseFogDensity: s.forest.baseFogDensity,
        hemiSky: s.forest.hemiSky,
        hemiGround: s.forest.hemiGround,
        hemiIntensity: s.forest.hemiIntensity,
        dirColor: s.forest.dirColor,
        dirIntensity: s.forest.dirIntensity,
        sunDir: new THREE.Vector3(s.sunDir[0], s.sunDir[1], s.sunDir[2]).normalize(),
        fillColor: s.forest.fillColor,
        fillIntensity: s.forest.fillIntensity,
        waterDeep: s.forest.waterDeep,
        waterShallow: s.forest.waterShallow,
        exposure: s.forest.exposure
      }])
    );

    const controls = { target: new THREE.Vector3(0, 4, 0), maxDistance: 1200, update() {} };

    // Shared Shader Uniforms (Wind & Grass Distance Culling)
    const shaderUniforms = {
      uTime: { value: 0 },
      uWindStrength: { value: 1.0 },
      uGrassFadeStart: { value: 210.0 },
      uGrassFadeEnd: { value: 310.0 }
    };

    // Physical Dry Sky Dome + Volumetric-Style Drifting fBM Clouds
    const drySky = createDrySkyDome(THREE, 1800);
    const skyDome = drySky.mesh;
    scene.add(skyDome);

    // Lights (Directional shadow camera smoothly follows controls.target for crisp shadows at any map size!)
    const hemiLight = new THREE.HemisphereLight(0xbed5ea, 0x4b533c, 0.90);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff0d1, 2.65);
    dirLight.castShadow = true;
    dirLight.shadow.camera.near = 40;
    dirLight.shadow.camera.far = 520;
    dirLight.shadow.bias = -0.0005;
    dirLight.shadow.normalBias = 0.035;
    scene.add(dirLight);
    scene.add(dirLight.target);

    const fillLight = new THREE.DirectionalLight(0x8eb4ce, 0.42);
    fillLight.position.set(-120, 80, -140);
    scene.add(fillLight);

    // Animated Murky Blue-Green European River Water Shader
    const waterUniforms = {
      uTime: shaderUniforms.uTime,
      uDeepColor: { value: new THREE.Color(lightingPresets.morning.waterDeep) },
      uShallowColor: { value: new THREE.Color(lightingPresets.morning.waterShallow) },
      uSkyColor: { value: new THREE.Color(lightingPresets.morning.skyHorizon) },
      uSunDir: { value: lightingPresets.morning.sunDir.clone() },
      uSunColor: { value: new THREE.Color(lightingPresets.morning.dirColor) },
      uFogColor: { value: new THREE.Color(lightingPresets.morning.fogColor) },
      uFogDensity: { value: lightingPresets.morning.baseFogDensity }
    };

    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: waterUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          wp.y += sin(wp.z * 0.14 + uTime * 1.4) * 0.045 + cos(wp.x * 0.22 - uTime * 1.1) * 0.035;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec3 vWorldPos;

        float wave(vec2 p, float t) {
          float w = sin(p.x * 0.28 + p.y * 0.16 + t * 1.35) * 0.5;
          w += cos(p.x * 0.52 - p.y * 0.41 + t * 1.85) * 0.3;
          w += sin(p.x * 1.15 + p.y * 0.88 - t * 2.4) * 0.2;
          return w;
        }

        void main() {
          vec2 uv = vWorldPos.xz;
          float t = uTime;
          // Flow gently southward (+Z)
          vec2 flow1 = uv + vec2(0.0, -t * 1.8);
          vec2 flow2 = uv * 1.65 + vec2(t * 0.45, -t * 2.6);

          float e = 0.25;
          float h0 = wave(flow1, t) * 0.65 + wave(flow2, t * 1.2) * 0.35;
          float hx = wave(flow1 + vec2(e, 0.0), t) * 0.65 + wave(flow2 + vec2(e, 0.0), t * 1.2) * 0.35;
          float hz = wave(flow1 + vec2(0.0, e), t) * 0.65 + wave(flow2 + vec2(0.0, e), t * 1.2) * 0.35;
          vec3 N = normalize(vec3((h0 - hx) * 0.26, 1.0, (h0 - hz) * 0.26));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
          fresnel = clamp(fresnel * 0.78 + 0.08, 0.0, 0.88);

          vec3 baseCol = mix(uDeepColor, uShallowColor, 0.32 + 0.22 * sin(h0 * 2.0));
          vec3 col = mix(baseCol, uSkyColor * 0.92, fresnel);

          // Sun specular shimmer
          vec3 H = normalize(normalize(uSunDir) + V);
          float spec = pow(max(dot(N, H), 0.0), 110.0);
          col += uSunColor * spec * 0.85;

          // Match scene FogExp2
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 0.91);
        }
      `
    });

    // =========================================================================
    // 6. MAP WORLD GENERATION & SPATIALLY CHUNKED INSTANCING
    // =========================================================================
    const worldRoot = new THREE.Group();
    scene.add(worldRoot);

    let activeMaterials = {};
    let activeTextures = [];
    let activeBlueprints = [];
    let activeEnvRT = null;
    let flagMeshes = [];
    let map1StaticChunks = [];
    let totalInstanceCount = 0;

    function attachFoliageShader(mat, amp = 0.05, freq = 1.6, isGrass = false) {
      mat.customProgramCacheKey = () => `boa_fol_${amp.toFixed(3)}_${freq.toFixed(2)}_${isGrass ? 1 : 0}`;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = shaderUniforms.uTime;
        shader.uniforms.uWindStrength = shaderUniforms.uWindStrength;
        shader.uniforms.uGrassFadeStart = shaderUniforms.uGrassFadeStart;
        shader.uniforms.uGrassFadeEnd = shaderUniforms.uGrassFadeEnd;
        shader.vertexShader = `
          uniform float uTime;
          uniform float uWindStrength;
          uniform float uGrassFadeStart;
          uniform float uGrassFadeEnd;
        ` + shader.vertexShader;

        const grassCullCode = isGrass
          ? `
          #ifdef USE_INSTANCING
            vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #else
            vec4 instOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #endif
          float camDist = distance(cameraPosition, instOrigin.xyz);
          float distScale = 1.0 - smoothstep(uGrassFadeStart, uGrassFadeEnd, camDist);
          transformed *= distScale;
          float phase = uTime * ${freq.toFixed(2)} + instOrigin.x * 0.14 + instOrigin.z * 0.14;
          `
          : `
          #ifdef USE_INSTANCING
            vec4 instOrigin = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float phase = uTime * ${freq.toFixed(2)} + instOrigin.x * 0.18 + instOrigin.z * 0.18 + position.x * 0.6;
          #else
            float phase = uTime * ${freq.toFixed(2)} + position.x * 0.6 + position.z * 0.6;
          #endif
          `;

        shader.vertexShader = shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          ${grassCullCode}
          float swayMask = clamp(position.y * 0.55, 0.0, 1.4);
          transformed.x += sin(phase) * ${amp.toFixed(3)} * swayMask * uWindStrength;
          transformed.z += cos(phase * 0.81) * ${(amp * 0.72).toFixed(3)} * swayMask * uWindStrength;
          `
        );
      };
    }

    function disposeWorld() {
      for (const bp of activeBlueprints) bp.dispose();
      activeBlueprints = [];
      map1StaticChunks = [];
      flagMeshes = [];
      clearColliders();

      while (worldRoot.children.length > 0) {
        const child = worldRoot.children[0];
        worldRoot.remove(child);
        child.traverse((obj) => {
          if (obj.isMesh) {
            if (obj.userData.ownGeom && obj.geometry) obj.geometry.dispose();
            if (obj.userData.ownMat && obj.material) {
              if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
              else obj.material.dispose();
            }
          }
        });
      }

      for (const mat of Object.values(activeMaterials)) {
        if (mat) mat.dispose();
      }
      activeMaterials = {};

      for (const tex of activeTextures) {
        if (tex && !tex.userData?._sharedCached && !tex.userData?._sharedAsset) tex.dispose();
      }
      activeTextures = [];
    }

    function buildTerrainMesh(terrainMat, segments) {
      const S = MAP_CONFIG.size;
      const H = MapGeometryData.halfSize;
      const geom = new THREE.PlaneGeometry(S, S, segments, segments);
      geom.rotateX(-Math.PI / 2);

      const pos = geom.getAttribute('position');
      const colors = new Float32Array(pos.count * 3);

      // Rich European Tactical Palette for Terrain Vertex Blending (Daylight-balanced)
      const cMeadowLush = new THREE.Color('#5e7642');
      const cMeadowSun = new THREE.Color('#728a52');
      const cForestFloor = new THREE.Color('#4a5d36');
      const cPineNeedles = new THREE.Color('#594f3b');
      const cDirtTrack = new THREE.Color('#9d835c');
      const cDirtRut = new THREE.Color('#7c6546');
      const cTrenchEarth = new THREE.Color('#6a5842');
      const cRiverMud = new THREE.Color('#635a48');
      const cRiverBed = new THREE.Color('#3d4b48');
      const cBasePad = new THREE.Color('#8a7d65');
      const tmp = new THREE.Color();

      const br = MapGeometryData.baseRadius;
      const rw = MapGeometryData.riverHalfWidth;

      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const y = getGroundTerrainHeight(x, z);
        pos.setY(i, y);

        // Meadow variation
        const nPatch = fbm2D(x * 0.014, z * 0.014, MAP_CONFIG.seed + 303, 3) * 0.5 + 0.5;
        tmp.copy(cMeadowLush).lerp(cMeadowSun, THREE.MathUtils.clamp(nPatch * 1.15, 0, 1));

        // Forest floor transition on East flank
        const forestEdge = getForestStartX(z);
        const forestT = smoothstep(forestEdge - 14, forestEdge + 26, x);
        if (forestT > 0.001) {
          const fCol = cForestFloor.clone().lerp(cPineNeedles, nPatch * 0.55);
          tmp.lerp(fCol, forestT * 0.92);
        }

        // Bases cleared dirt pad
        const dNorth = Math.hypot(x - MapGeometryData.northBase.x, z - MapGeometryData.northBase.z);
        const dSouth = Math.hypot(x - MapGeometryData.southBase.x, z - MapGeometryData.southBase.z);
        const dBase = Math.min(dNorth, dSouth);
        if (dBase < br * 1.18) {
          const bT = 1 - smoothstep(br * 0.65, br * 1.18, dBase);
          tmp.lerp(cBasePad, bT * 0.85);
        }

        // Winding Dirt Combat Tracks
        const trackRatio = getTrackInfluence(x, z);
        if (trackRatio < 1.55) {
          const tWeight = 1 - smoothstep(0.62, 1.50, trackRatio);
          const rutFactor = 1 - smoothstep(0.0, 0.55, Math.abs(trackRatio - 0.35));
          const roadCol = cDirtTrack.clone().lerp(cDirtRut, rutFactor * 0.45);
          tmp.lerp(roadCol, tWeight * 0.92);
        }

        // Trench churned earth & dirt berms
        const trench = getTrenchInfo(x, z);
        if (trench.dist < 10.5) {
          const tEarth = 1 - smoothstep(3.5, 10.2, trench.dist);
          tmp.lerp(cTrenchEarth, tEarth * 0.92);
        }

        // West Flank Riverbanks & Muddy Bed
        const riverDist = Math.abs(x - getRiverCenterX(z));
        if (riverDist < rw * 1.55 || y < MAP_CONFIG.waterLevel + 1.8) {
          const mudT = 1 - smoothstep(MAP_CONFIG.waterLevel - 0.5, MAP_CONFIG.waterLevel + 2.2, y);
          const bedT = 1 - smoothstep(MAP_CONFIG.waterLevel - 4.0, MAP_CONFIG.waterLevel - 0.2, y);
          tmp.lerp(cRiverMud, THREE.MathUtils.clamp(mudT, 0, 1) * 0.92);
          tmp.lerp(cRiverBed, THREE.MathUtils.clamp(bedT, 0, 1) * 0.85);
        }

        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }

      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geom.computeVertexNormals();

      const mesh = new THREE.Mesh(geom, terrainMat);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      mesh.userData.ownGeom = true;
      mesh.name = 'BattlefieldTerrain';
      worldRoot.add(mesh);

      // Seamless Extended Out-of-Bounds Terrain Skirt (prevents seeing any world cutoff)
      const EXT = 1500;
      const outerWings = [
        { cx: 0,           cz: -(H + EXT * 0.5), w: S + EXT * 2, d: EXT, sx: 64, sz: 22 }, // North
        { cx: 0,           cz:  (H + EXT * 0.5), w: S + EXT * 2, d: EXT, sx: 64, sz: 22 }, // South
        { cx: -(H + EXT * 0.5), cz: 0,           w: EXT,         d: S,   sx: 22, sz: 44 }, // West
        { cx:  (H + EXT * 0.5), cz: 0,           w: EXT,         d: S,   sx: 22, sz: 44 }  // East
      ];
      const outerTerrainMat = new THREE.MeshLambertMaterial({
        vertexColors: true
      });
      outerWings.forEach((wing, wIdx) => {
        const wGeo = new THREE.PlaneGeometry(wing.w, wing.d, wing.sx, wing.sz);
        wGeo.rotateX(-Math.PI / 2);
        const wPos = wGeo.getAttribute('position');
        const wCol = new Float32Array(wPos.count * 3);
        for (let i = 0; i < wPos.count; i++) {
          const wx = wPos.getX(i) + wing.cx;
          const wz = wPos.getZ(i) + wing.cz;
          const clX = THREE.MathUtils.clamp(wx, -H, H);
          const clZ = THREE.MathUtils.clamp(wz, -H, H);
          const edgeY = getGroundTerrainHeight(clX, clZ);
          const outDist = Math.max(0, Math.abs(wx) - H, Math.abs(wz) - H);
          const blend = smoothstep(0, 220, outDist);
          const hillWave = (fbm2D(wx * 0.0022, wz * 0.0022, MAP_CONFIG.seed + 711, 3) * 0.5 + 0.5) * 32.0
            + Math.sin(wx * 0.0045 + wz * 0.0038) * 6.5;
          const rimLift = smoothstep(140, 1200, outDist) * 24.0;
          const riverDistOut = Math.abs(wx - (-H * 0.78));
          const riverMask = (Math.abs(wz) >= H - 2 && riverDistOut < rw * 2.2)
            ? smoothstep(rw * 0.8, rw * 2.2, riverDistOut)
            : 1.0;
          const wy = edgeY + blend * (hillWave + rimLift) * riverMask;
          wPos.setY(i, wy);

          const nPatch = fbm2D(wx * 0.008, wz * 0.008, MAP_CONFIG.seed + 303, 2) * 0.5 + 0.5;
          tmp.copy(cMeadowLush).lerp(cForestFloor, THREE.MathUtils.clamp(0.35 + nPatch * 0.55, 0, 1));
          if (wx > H * 0.25 || outDist > 180) {
            tmp.lerp(cPineNeedles, smoothstep(60, 480, outDist) * 0.35);
          }
          if (riverMask < 0.95 && wy < MAP_CONFIG.waterLevel + 2.5) {
            tmp.lerp(cRiverMud, (1 - riverMask) * 0.85);
          }
          wCol[i * 3] = tmp.r;
          wCol[i * 3 + 1] = tmp.g;
          wCol[i * 3 + 2] = tmp.b;
        }
        wGeo.setAttribute('color', new THREE.BufferAttribute(wCol, 3));
        wGeo.computeVertexNormals();
        const wMesh = new THREE.Mesh(wGeo, outerTerrainMat);
        wMesh.position.set(wing.cx, 0, wing.cz);
        wMesh.receiveShadow = false;
        wMesh.castShadow = false;
        wMesh.userData.ownGeom = true;
        wMesh.name = `BattlefieldOuterSkirt_${wIdx}`;
        worldRoot.add(wMesh);
      });

      // Lightweight instanced distant conifer silhouettes outside the playable perimeter (2 draw calls total)
      (function buildOuterHorizonForest() {
        const treeCount = 260;
        const trunkGeo = new THREE.CylinderGeometry(0.45, 0.72, 6.0, 5);
        trunkGeo.translate(0, 3.0, 0);
        const crownGeo = new THREE.ConeGeometry(4.8, 16.5, 6);
        crownGeo.translate(0, 12.2, 0);
        const trunkMat = new THREE.MeshLambertMaterial({ color: 0x3f3126 });
        const crownMat = new THREE.MeshLambertMaterial({ color: 0x3e5c31 });
        const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
        const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
        trunks.castShadow = false; trunks.receiveShadow = false;
        crowns.castShadow = false; crowns.receiveShadow = false;
        const dummy = new THREE.Object3D();
        const cTmp = new THREE.Color();
        const rng = createSeededRandom(MAP_DEFAULT_SEEDS.map1 + 421907);
        let placed = 0;
        for (let tries = 0; tries < 900 && placed < treeCount; tries++) {
          const side = Math.floor(rng() * 4);
          const distOut = 14 + rng() * 340;
          const along = (rng() * 2 - 1) * (H + distOut);
          let tx = 0, tz = 0;
          if (side === 0) { tx = along; tz = -(H + distOut); }
          else if (side === 1) { tx = along; tz = (H + distOut); }
          else if (side === 2) { tx = -(H + distOut); tz = along; }
          else { tx = (H + distOut); tz = along; }
          if (Math.abs(tx - (-H * 0.78)) < rw * 2.4) continue;
          const clX = THREE.MathUtils.clamp(tx, -H, H);
          const clZ = THREE.MathUtils.clamp(tz, -H, H);
          const edgeY = getGroundTerrainHeight(clX, clZ);
          const blend = smoothstep(0, 220, distOut);
          const hillWave = (fbm2D(tx * 0.0022, tz * 0.0022, MAP_CONFIG.seed + 711, 3) * 0.5 + 0.5) * 32.0
            + Math.sin(tx * 0.0045 + tz * 0.0038) * 6.5;
          const rimLift = smoothstep(140, 1200, distOut) * 24.0;
          const ty = edgeY + blend * (hillWave + rimLift) - 0.8;
          const sc = 0.85 + rng() * 1.15;
          dummy.position.set(tx, ty, tz);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * (0.9 + rng() * 0.35), sc);
          dummy.updateMatrix();
          trunks.setMatrixAt(placed, dummy.matrix);
          crowns.setMatrixAt(placed, dummy.matrix);
          cTmp.setHex(0x4e703b).offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.07);
          crowns.setColorAt(placed, cTmp);
          placed++;
        }
        trunks.count = placed;
        crowns.count = placed;
        trunks.instanceMatrix.needsUpdate = true;
        crowns.instanceMatrix.needsUpdate = true;
        if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
        trunks.userData.ownGeom = true;
        crowns.userData.ownGeom = true;
        worldRoot.add(trunks, crowns);
      })();

      // Add West Flank Animated River Plane (extended to outer horizon)
      const waterWidth = rw * 3.8;
      const waterGeom = new THREE.PlaneGeometry(waterWidth, S + EXT * 2, 24, 120);
      waterGeom.rotateX(-Math.PI / 2);
      const waterMesh = new THREE.Mesh(waterGeom, waterMat);
      waterMesh.position.set(-H * 0.78, MAP_CONFIG.waterLevel, 0);
      waterMesh.userData.ownGeom = true;
      waterMesh.name = 'WestFlankRiver';
      worldRoot.add(waterMesh);
      buildMap1Bridges();
    }

    function buildMap1Bridges() {
      const bridges = MapGeometryData.bridges || [];
      if (!bridges.length) return;
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x6a7078, roughness: 0.88, metalness: 0.06 });
      const concMat = new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.90, metalness: 0.04 });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x4a5058, roughness: 0.58, metalness: 0.45 });
      const stripeMat = new THREE.MeshBasicMaterial({ color: 0xe5b842 });
      const hazardMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.6, metalness: 0.2 });

      for (let i = 0; i < bridges.length; i++) {
        const b = bridges[i];
        const grp = new THREE.Group();
        grp.name = b.id;
        const deckThick = 0.72;
        const halfSpan = b.span * 0.5;
        const halfW = b.width * 0.5;

        // 1. Main Flat Steel-and-Concrete Deck (top face sits at EXACTLY y = b.deckY!)
        const deck = new THREE.Mesh(new THREE.BoxGeometry(b.span, deckThick, b.width), deckMat);
        deck.position.set(b.cx, b.deckY - deckThick * 0.5, b.cz);
        deck.receiveShadow = true;
        deck.castShadow = true;
        deck.userData.ownGeom = true;
        grp.add(deck);

        // Center road lane stripe
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(b.span - 2, 0.34), stripeMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(b.cx, b.deckY + 0.025, b.cz);
        stripe.userData.ownGeom = true;
        grp.add(stripe);

        // 2. Exact-Slope Concrete Approach Ramps (West & East ends flush with terrain foot!)
        for (const dir of [-1, 1]) {
          const footY = dir < 0 ? b.westFootY : b.eastFootY;
          const dy = b.deckY - footY;
          const hyp = Math.hypot(b.ramp, dy);
          const slopeAng = Math.atan2(dy, b.ramp);
          const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(hyp + 0.3, deckThick, b.width), deckMat);
          const midX = b.cx + dir * (halfSpan + b.ramp * 0.5);
          const midY = (b.deckY + footY) * 0.5 - (deckThick * 0.5) * Math.cos(slopeAng);
          rampMesh.position.set(midX, midY, b.cz);
          rampMesh.rotation.z = dir < 0 ? slopeAng : -slopeAng;
          rampMesh.receiveShadow = true;
          rampMesh.castShadow = true;
          rampMesh.userData.ownGeom = true;
          grp.add(rampMesh);

          // Concrete abutment bulkhead under ramp-deck joint
          const abut = new THREE.Mesh(new THREE.BoxGeometry(4.2, 8.5, b.width + 1.4), concMat);
          abut.position.set(b.cx + dir * (halfSpan + 1.2), b.deckY - 4.6, b.cz);
          abut.receiveShadow = true;
          abut.castShadow = true;
          abut.userData.ownGeom = true;
          grp.add(abut);

          // Side ramp guardrails & painted corner bollards
          for (const side of [-1, 1]) {
            const rRail = new THREE.Mesh(new THREE.BoxGeometry(hyp, 1.05, 0.42), steelMat);
            rRail.position.set(midX, (b.deckY + footY) * 0.5 + 0.50, b.cz + side * (halfW - 0.26));
            rRail.rotation.z = dir < 0 ? slopeAng : -slopeAng;
            rRail.castShadow = true;
            rRail.userData.ownGeom = true;
            grp.add(rRail);

            const post = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.55, 0.62), hazardMat);
            post.position.set(b.cx + dir * (halfSpan + b.ramp - 0.6), footY + 0.72, b.cz + side * (halfW - 0.25));
            post.userData.ownGeom = true;
            grp.add(post);
          }
        }

        // 3. Heavy Concrete River Support Piers standing firmly in riverbed
        for (const pxFrac of [-0.30, 0, 0.30]) {
          const pier = new THREE.Mesh(new THREE.BoxGeometry(3.2, 11.5, b.width - 1.2), concMat);
          pier.position.set(b.cx + b.span * pxFrac, b.deckY - 6.1, b.cz);
          pier.castShadow = true;
          pier.receiveShadow = true;
          pier.userData.ownGeom = true;
          grp.add(pier);
        }

        // 4. Heavy Steel Side Girder Trusses & Parapet Guardrails (exact visual match to rail collider!)
        for (const side of [-1, 1]) {
          const rz = b.cz + side * (halfW - 0.26);
          const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(b.span, 1.32, 0.48), steelMat);
          lowerRail.position.set(b.cx, b.deckY + 0.62, rz);
          lowerRail.castShadow = true;
          lowerRail.receiveShadow = true;
          lowerRail.userData.ownGeom = true;
          grp.add(lowerRail);

          const topChord = new THREE.Mesh(new THREE.BoxGeometry(b.span * 0.86, 0.34, 0.42), steelMat);
          topChord.position.set(b.cx, b.deckY + 3.45, rz);
          topChord.castShadow = true;
          topChord.userData.ownGeom = true;
          grp.add(topChord);

          const bays = 8;
          for (let k = 0; k <= bays; k++) {
            const bx = b.cx - b.span * 0.43 + (k / bays) * (b.span * 0.86);
            const strut = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.85, 0.38), steelMat);
            strut.position.set(bx, b.deckY + 2.02, rz);
            strut.castShadow = true;
            strut.userData.ownGeom = true;
            grp.add(strut);
          }
        }

        worldRoot.add(grp);
      }
    }

    // Spatially chunked InstancedMesh builder (gives automatic frustum culling per chunk!)
    function createChunkedInstancedMeshes(blueprint, transforms, gridN = 4, materialsMap = activeMaterials, lodCat = "prop") {
      if (!transforms.length) return 0;
      const S = MAP_CONFIG.size;
      const H = S * 0.5;
      const buckets = new Map();

      for (let i = 0; i < transforms.length; i++) {
        const tr = transforms[i];
        const gx = THREE.MathUtils.clamp(Math.floor(((tr.x + H) / S) * gridN), 0, gridN - 1);
        const gz = THREE.MathUtils.clamp(Math.floor(((tr.z + H) / S) * gridN), 0, gridN - 1);
        const key = `${gx}_${gz}`;
        let list = buckets.get(key);
        if (!list) {
          list = [];
          buckets.set(key, list);
        }
        list.push(tr);
      }

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();

      for (const list of buckets.values()) {
        for (const part of blueprint.parts) {
          const mat = materialsMap[part.materialKey];
          if (!mat) continue;
          const imesh = new THREE.InstancedMesh(part.geometry, mat, list.length);
          imesh.castShadow = part.castShadow;
          imesh.receiveShadow = part.receiveShadow;
          imesh.frustumCulled = true;

          let minX = Infinity, minY = Infinity, minZ = Infinity;
          let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

          for (let i = 0; i < list.length; i++) {
            const tr = list[i];
            dummy.position.set(tr.x, tr.y, tr.z);
            if (tr.quat) {
              dummy.quaternion.copy(tr.quat);
            } else {
              dummy.rotation.set(tr.rx || 0, tr.ry || 0, tr.rz || 0);
            }
            dummy.scale.set(tr.sx, tr.sy, tr.sz);
            dummy.updateMatrix();
            imesh.setMatrixAt(i, dummy.matrix);

            // Subtle per-instance colour variation via setColorAt (zero material cloning!)
            const baseTint = tr.tint !== undefined ? tr.tint : 1.0;
            const h1 = Math.sin(tr.x * 12.9898 + tr.z * 78.233 + i * 1.37) * 43758.5453;
            const rndA = h1 - Math.floor(h1);
            const h2 = Math.sin(tr.x * 39.3468 + tr.z * 11.135 + i * 2.91) * 24634.6345;
            const rndB = h2 - Math.floor(h2);
            if (tr.color !== undefined) {
              tint.set(tr.color);
            } else if (lodCat === 'tree' || lodCat === 'bush' || lodCat === 'grass') {
              // Varied sunlit warm-greens to cool forest-greens
              tint.setRGB(
                baseTint * (0.93 + rndA * 0.13),
                baseTint * (0.97 + rndB * 0.09),
                baseTint * (0.89 + (1 - rndA) * 0.11)
              );
            } else if (lodCat === 'rock') {
              // Subtle warm grey-brown variation for cover boulders & mossy rocks
              tint.setRGB(
                baseTint * (0.96 + rndA * 0.10),
                baseTint * (0.93 + rndB * 0.09),
                baseTint * (0.87 + rndA * 0.09)
              );
            } else {
              tint.setRGB(baseTint, baseTint, baseTint);
            }
            imesh.setColorAt(i, tint);

            if (tr.x < minX) minX = tr.x;
            if (tr.x > maxX) maxX = tr.x;
            if (tr.y < minY) minY = tr.y;
            if (tr.y > maxY) maxY = tr.y;
            if (tr.z < minZ) minZ = tr.z;
            if (tr.z > maxZ) maxZ = tr.z;
          }
          imesh.instanceMatrix.needsUpdate = true;
          if (imesh.instanceColor) imesh.instanceColor.needsUpdate = true;

      // Compute exact world-space bounding sphere from all instance matrices + geometry bounds
          if (typeof imesh.computeBoundingSphere === 'function') {
            imesh.computeBoundingSphere();
          }
          const bs = imesh.boundingSphere;
          const cx = bs ? bs.center.x : (minX + maxX) * 0.5;
          const cy = bs ? bs.center.y : (minY + maxY) * 0.5;
          const cz = bs ? bs.center.z : (minZ + maxZ) * 0.5;
          const rad = bs ? bs.radius : (Math.hypot(maxX - minX, maxY - minY + 14, maxZ - minZ) * 0.55 + 14);
          imesh.userData._isInstancedChunk = true;

          worldRoot.add(imesh);
          lodChunks.push({
            mesh: imesh,
            maxCount: list.length,
            category: lodCat,
            isCard: !!(part.materialKey && part.materialKey.startsWith('cards')),
            isTrunk: !!(part.materialKey && part.materialKey.startsWith('bark')),
            isBillboard: !!part.isBillboard,
            isNearGpuRock: !!part.isNearGpuRock,
            hasGpuRockPair: !!(lodCat === 'rock' && MAP_CONFIG.quality === 'ultra'),
            cx, cy, cz, radius: rad
          });
        }
      }
      return transforms.length;
    }

    function buildBasesAndFlags(cratesBP) {
      const crateTransforms = [];
      const bases = [
        { key: 'north', pos: MapGeometryData.northBase, heading: 0, colorHex: 0x4b87c2, label: 'NORTH' },
        { key: 'south', pos: MapGeometryData.southBase, heading: Math.PI, colorHex: 0xc4564b, label: 'SOUTH' }
      ];

      for (const b of bases) {
        const baseY = getTerrainHeight(b.pos.x, b.pos.z);

        // Register SPAWNS with 5 staggered tank deployment slots facing center
        const dirZ = b.key === 'north' ? 1 : -1;
        const slots = [
          { dx: 0, dz: 6 * dirZ },
          { dx: -14, dz: 2 * dirZ },
          { dx: 14, dz: 2 * dirZ },
          { dx: -22, dz: -10 * dirZ },
          { dx: 22, dz: -10 * dirZ }
        ].map((s) => {
          const sx = b.pos.x + s.dx;
          const sz = b.pos.z + s.dz;
          return { x: sx, y: getTerrainHeight(sx, sz), z: sz, heading: b.heading };
        });
        SPAWNS[b.key] = {
          center: { x: b.pos.x, y: baseY, z: b.pos.z },
          heading: b.heading,
          slots
        };

        // Subtle tactical capture ring on ground
        const ringGeom = new THREE.RingGeometry(11.5, 12.6, 48);
        ringGeom.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: b.colorHex,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false
        });
        const ringMesh = new THREE.Mesh(ringGeom, ringMat);
        ringMesh.position.set(b.pos.x, baseY + 0.14, b.pos.z);
        ringMesh.userData.ownGeom = true;
        ringMesh.userData.ownMat = true;
        worldRoot.add(ringMesh);

        // Tactical Flagpole & Waving Pennant
        const poleGeom = new THREE.CylinderGeometry(0.11, 0.16, 13.5, 8);
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x454944, roughness: 0.6, metalness: 0.4 });
        const pole = new THREE.Mesh(poleGeom, poleMat);
        pole.position.set(b.pos.x, baseY + 6.75, b.pos.z - 8 * dirZ);
        pole.castShadow = true;
        pole.userData.ownGeom = true;
        pole.userData.ownMat = true;
        worldRoot.add(pole);

        const flagGeom = new THREE.PlaneGeometry(4.8, 2.5, 8, 2);
        flagGeom.translate(2.4, 0, 0);
        const flagMat = new THREE.MeshStandardMaterial({
          color: b.colorHex,
          roughness: 0.72,
          side: THREE.DoubleSide
        });
        const flag = new THREE.Mesh(flagGeom, flagMat);
        flag.position.set(b.pos.x, baseY + 12.0, b.pos.z - 8 * dirZ);
        flag.castShadow = true;
        flag.userData.ownGeom = true;
        flag.userData.ownMat = true;
        flag.userData.basePos = flagGeom.attributes.position.array.slice();
        worldRoot.add(flag);
        flagMeshes.push(flag);

        // Wooden Supply Crate Clusters inside base perimeter
        const crateOffsets = [
          { dx: -24, dz: -18 * dirZ, ry: 0.4 },
          { dx: 24, dz: -16 * dirZ, ry: -0.7 },
          { dx: -19, dz: 14 * dirZ, ry: 1.2 },
          { dx: 20, dz: 15 * dirZ, ry: -1.1 }
        ];
        for (const co of crateOffsets) {
          const cx = b.pos.x + co.dx;
          const cz = b.pos.z + co.dz;
          const cy = getTerrainHeight(cx, cz) - 0.05;
          crateTransforms.push({ x: cx, y: cy, z: cz, ry: co.ry, sx: 1.25, sy: 1.25, sz: 1.25 });
          registerCollider(cx + 0.4, cz, 1.65, 'supply_crates', 2.2);
        }
      }

      return createChunkedInstancedMeshes(cratesBP, crateTransforms, 2);
    }

    function buildFortifications(sandbagBP, timberBP, duckboardBP) {
      let count = 0;

      // 1. Curved Sandbag Shelters along Tracks & Base Perimeters
      const sbTransforms = [];
      const upVec = new THREE.Vector3(0, 1, 0);
      const normalVec = new THREE.Vector3();
      const alignQ = new THREE.Quaternion();
      const yawQ = new THREE.Quaternion();

      for (const sb of MapGeometryData.sandbagPlacements) {
        const y = getTerrainHeight(sb.x, sb.z) - 0.14;
        getTerrainNormal(sb.x, sb.z, normalVec);
        // Gentle terrain-slope alignment so hull-down walls hug hillsides naturally
        normalVec.lerp(upVec, 0.55).normalize();
        alignQ.setFromUnitVectors(upVec, normalVec);
        yawQ.setFromAxisAngle(upVec, sb.angle);
        const quat = alignQ.clone().multiply(yawQ);
        sbTransforms.push({ x: sb.x, y, z: sb.z, quat, sx: 1.05, sy: 1.05, sz: 1.05 });

        // Register 3 arc colliders along the curved wall for accurate tank collision
        const arcR = 7.4 * 1.05;
        for (const localAng of [-0.42, 0.0, 0.42]) {
          const lx = Math.sin(localAng) * arcR;
          const lz = Math.cos(localAng) * arcR - arcR;
          const cosA = Math.cos(sb.angle), sinA = Math.sin(sb.angle);
          const wx = sb.x + lx * cosA + lz * sinA;
          const wz = sb.z - lx * sinA + lz * cosA;
          registerCollider(wx, wz, 1.15, 'sandbag_wall', 1.35);
        }
      }
      count += createChunkedInstancedMeshes(sandbagBP, sbTransforms, 2);

      // 2. Sunken Trench Timber Retaining Walls & Duckboard Flooring
      const timberTransforms = [];
      const duckTransforms = [];

      for (const seg of MapGeometryData.trenchSegments) {
        const steps = Math.max(2, Math.round(seg.len / 2.8));
        const modLen = seg.len / steps;
        const wallOffset = 2.05;
        const wallRotY = Math.atan2(seg.dirX, seg.dirZ) + Math.PI * 0.5;

        for (let s = 0; s < steps; s++) {
          const t = (s + 0.5) / steps;
          const cx = seg.ax + (seg.bx - seg.ax) * t;
          const cz = seg.az + (seg.bz - seg.az) * t;
          const floorY = getTerrainHeight(cx, cz);

          // Left & Right plank retaining walls hugging trench cut
          for (const side of [-1, 1]) {
            const wx = cx + seg.nx * wallOffset * side;
            const wz = cz + seg.nz * wallOffset * side;
            timberTransforms.push({
              x: wx, y: floorY - 0.15, z: wz,
              ry: wallRotY + (side > 0 ? Math.PI : 0),
              sx: modLen * 1.03, sy: 1.0, sz: 1.0
            });
          }

          // Floor duckboards
          duckTransforms.push({
            x: cx, y: floorY + 0.02, z: cz,
            ry: wallRotY,
            sx: modLen * 0.98, sy: 1.0, sz: 1.0
          });
        }
      }

      count += createChunkedInstancedMeshes(timberBP, timberTransforms, 2);
      count += createChunkedInstancedMeshes(duckboardBP, duckTransforms, 2);
      return count;
    }

    function populateEnvironmentAssets(blueprints) {
      const sizeCfg = SIZE_PRESETS[MAP_CONFIG.preset];
      const qualCfg = QUALITY_PRESETS[MAP_CONFIG.quality];
      const S = MAP_CONFIG.size;
      const H = MapGeometryData.halfSize;
      const rng = makeRand(MAP_CONFIG.seed + 777);

      const pineTr = [], oakTr = [], birchTr = [], fallenTr = [];
      const bushTr = [], fernTr = [];
      const shortGrassTr = [], tallGrassTr = [];
      const boulderTr = [], mossyRockTr = [];

      const isNearBase = (x, z, pad = 1.08) => {
        const br = MapGeometryData.baseRadius * pad;
        return (
          Math.hypot(x - MapGeometryData.northBase.x, z - MapGeometryData.northBase.z) < br ||
          Math.hypot(x - MapGeometryData.southBase.x, z - MapGeometryData.southBase.z) < br
        );
      };

      const isNearSandbag = (x, z, dist = 7.5) => {
        for (let i = 0; i < MapGeometryData.sandbagPlacements.length; i++) {
          const sb = MapGeometryData.sandbagPlacements[i];
          if (Math.hypot(x - sb.x, z - sb.z) < dist) return true;
        }
        return false;
      };

      // ---------------------------------------------------------------------
      // A. DENSE FOREST FLANK (East Side) — Tight woodland for tank ambushes
      // ---------------------------------------------------------------------
      const targetTrees = Math.round(580 * sizeCfg.treeMul * qualCfg.treeDensity * MAP_CONFIG.densities.trees);
      const placedTreeCoords = [];
      const minTreeDist = S >= 2000 ? 11.5 : 8.8;

      let attempts = 0;
      while (placedTreeCoords.length < targetTrees && attempts < targetTrees * 7) {
        attempts++;
        const z = (rng() * 2 - 1) * (H - 18);
        const fStart = getForestStartX(z);
        // 93% in dense East Forest flank, 7% in scenic micro-copses on riverbank/outer corners
        let x;
        const isCopse = rng() < 0.07;
        if (!isCopse) {
          x = fStart + rng() * (H - 16 - fStart);
        } else {
          // Small riverside or northern/southern edge copse away from main open meadow
          const riverCx = getRiverCenterX(z);
          x = riverCx + MapGeometryData.riverHalfWidth * (1.55 + rng() * 0.55);
        }

        if (isNearBase(x, z, 1.25)) continue;
        if (isNearMap1Bridge(x, z, 12, 10)) continue;
        if (getTrackInfluence(x, z) < 1.55) continue;
        if (getTrenchInfo(x, z).dist < 11.5) continue;
        const y = getTerrainHeight(x, z);
        if (y < MAP_CONFIG.waterLevel + 1.2) continue;

        // Keep trees from overlapping directly on top of each other
        let tooClose = false;
        const checkStart = Math.max(0, placedTreeCoords.length - 45);
        for (let k = checkStart; k < placedTreeCoords.length; k++) {
          const dx = x - placedTreeCoords[k][0], dz = z - placedTreeCoords[k][1];
          if (dx * dx + dz * dz < minTreeDist * minTreeDist) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;

        placedTreeCoords.push([x, z]);
        const baseScale = 1.32 + rng() * 0.48; // ~11-15m tall European forest scale (±18% variation)
        const tr = {
          x, y: y - 0.18, z,
          ry: rng() * Math.PI * 2,
          sx: baseScale * (0.92 + rng() * 0.16),
          sy: baseScale * (0.92 + rng() * 0.18),
          sz: baseScale * (0.92 + rng() * 0.16),
          tint: 0.88 + rng() * 0.22
        };

        // Species distribution: Pines deeper in woods/ridges, Oaks & Birches along forest front & copses
        const depthInForest = THREE.MathUtils.clamp((x - fStart) / Math.max(80, H - fStart), 0, 1);
        const rSpec = rng();
        if (!isCopse && rSpec < 0.44 + depthInForest * 0.22) pineTr.push(tr);
        else if (rSpec < 0.78) oakTr.push(tr);
        else birchTr.push(tr);
      }

      // Fallen / Dead Logs scattered across forest floor & near trench rear
      const targetFallen = Math.round(44 * sizeCfg.treeMul * MAP_CONFIG.densities.trees);
      for (let i = 0; i < targetFallen * 3 && fallenTr.length < targetFallen; i++) {
        const z = (rng() * 2 - 1) * (H - 28);
        const fStart = getForestStartX(z);
        const x = fStart - 6 + rng() * (H - 22 - fStart);
        if (getTrackInfluence(x, z) < 1.5 || getTrenchInfo(x, z).dist < 9.5) continue;
        const y = getTerrainHeight(x, z);
        if (y < MAP_CONFIG.waterLevel + 1.5) continue;
        const sc = 1.1 + rng() * 0.42;
        fallenTr.push({ x, y: y - 0.08, z, ry: rng() * Math.PI * 2, sx: sc, sy: sc, sz: sc });
      }

      // ---------------------------------------------------------------------
      // B. CONCEALMENT BUSHES & FERNS (Forest Undergrowth, Trench Berms, Riverbank)
      // ---------------------------------------------------------------------
      const targetBushes = Math.round(320 * sizeCfg.bushMul * qualCfg.bushDensity * MAP_CONFIG.densities.bushes);
      for (let i = 0; i < targetBushes * 4 && bushTr.length < targetBushes; i++) {
        const z = (rng() * 2 - 1) * (H - 18);
        const fStart = getForestStartX(z);
        let x;
        const roll = rng();
        if (roll < 0.72) {
          // Dense forest edge & interior undergrowth
          x = fStart - 10 + rng() * (H - 18 - fStart);
        } else if (roll < 0.88) {
          // Along riverbanks
          const rCx = getRiverCenterX(z);
          x = rCx + MapGeometryData.riverHalfWidth * (1.28 + rng() * 0.65);
        } else {
          // Occasional tactical ambush bushes near meadow hills
          x = (rng() * 0.8 - 0.5) * H;
        }

        if (isNearBase(x, z, 1.15) || getTrackInfluence(x, z) < 1.38 || getTrenchInfo(x, z).dist < 7.2 || isNearSandbag(x, z, 6.2)) continue;
        const y = getTerrainHeight(x, z);
        if (y < MAP_CONFIG.waterLevel + 0.65) continue;

        const sc = 1.25 + rng() * 0.55; // Tall enough to conceal hull/turret ambush points
        bushTr.push({
          x, y: y - 0.14, z,
          ry: rng() * Math.PI * 2,
          sx: sc * (0.9 + rng() * 0.2),
          sy: sc * (0.88 + rng() * 0.24),
          sz: sc * (0.9 + rng() * 0.2),
          tint: 0.86 + rng() * 0.24
        });
      }

      // Ferns near forest floor, trench corners, and riverbanks
      const targetFerns = Math.round(340 * sizeCfg.bushMul * qualCfg.bushDensity * MAP_CONFIG.densities.bushes);
      for (let i = 0; i < targetFerns * 3 && fernTr.length < targetFerns; i++) {
        const z = (rng() * 2 - 1) * (H - 16);
        const fStart = getForestStartX(z);
        const roll = rng();
        const x = roll < 0.75
          ? fStart - 22 + rng() * (H - 16 - (fStart - 22))
          : getRiverCenterX(z) + MapGeometryData.riverHalfWidth * (1.15 + rng() * 0.55);
        if (isNearBase(x, z, 1.05) || getTrackInfluence(x, z) < 1.22 || getTrenchInfo(x, z).dist < 5.5) continue;
        const y = getTerrainHeight(x, z);
        if (y < MAP_CONFIG.waterLevel + 0.55) continue;
        const sc = 1.0 + rng() * 0.48;
        fernTr.push({ x, y: y - 0.05, z, ry: rng() * Math.PI * 2, sx: sc, sy: sc, sz: sc });
      }

      // ---------------------------------------------------------------------
      // C. COVER BOULDERS & RIVER / TRENCH / SANDBAG ROCKS (With Collision)
      // ---------------------------------------------------------------------
      const targetBoulders = Math.round(78 * sizeCfg.rockMul * MAP_CONFIG.densities.rocks);
      const targetMossy = Math.round(135 * sizeCfg.rockMul * MAP_CONFIG.densities.rocks);

      // Place tactical rocks near sandbag corners & trench breaches first
      for (const sb of MapGeometryData.sandbagPlacements) {
        if (sb.isBase || rng() > 0.55) continue;
        const side = rng() > 0.5 ? 1 : -1;
        const rx = sb.x + Math.cos(sb.angle) * side * (6.2 + rng() * 2.5);
        const rz = sb.z - Math.sin(sb.angle) * side * (6.2 + rng() * 2.5);
        if (getTrackInfluence(rx, rz) < 1.15) continue;
        const ry = getTerrainHeight(rx, rz);
        const sc = 0.85 + rng() * 0.40;
        mossyRockTr.push({ x: rx, y: ry - 0.14, z: rz, ry: rng() * Math.PI * 2, sx: sc, sy: sc, sz: sc });
      }

      // Riverbank, trench entrance, and tactical meadow cover boulders
      for (let i = 0; i < targetBoulders * 5 && boulderTr.length < targetBoulders; i++) {
        const z = (rng() * 2 - 1) * (H - 22);
        let x;
        const roll = rng();
        if (roll < 0.48) {
          // Along scenic West riverbank & shallows
          const rCx = getRiverCenterX(z);
          const bankSide = rng() < 0.72 ? 1 : -1;
          x = rCx + bankSide * MapGeometryData.riverHalfWidth * (0.82 + rng() * 0.58);
        } else if (roll < 0.76) {
          // Near trench berms & forest treeline cover
          x = getForestStartX(z) - 36 + rng() * 58;
        } else {
          // Occasional hull-down cover boulders on meadow ridges
          x = (rng() * 0.72 - 0.44) * H;
        }

        if (isNearBase(x, z, 1.18) || getTrackInfluence(x, z) < 1.38 || getTrenchInfo(x, z).dist < 7.5 || isNearSandbag(x, z, 8.0)) continue;
        const y = getTerrainHeight(x, z);
        if (y < MAP_CONFIG.waterLevel - 1.2) continue;

        const sc = 1.05 + rng() * 0.55; // ~2.3m-3.4m tall cover boulders
        boulderTr.push({ x, y: y - 0.25, z, ry: rng() * Math.PI * 2, sx: sc, sy: sc * (0.85 + rng() * 0.3), sz: sc });
        registerCollider(x, z, 1.35 * sc, 'boulder', 2.1 * sc);
      }

      for (let i = 0; i < targetMossy * 4 && mossyRockTr.length < targetMossy; i++) {
        const z = (rng() * 2 - 1) * (H - 20);
        const roll = rng();
        const x = roll < 0.55
          ? getRiverCenterX(z) + (rng() < 0.7 ? 1 : -1) * MapGeometryData.riverHalfWidth * (0.75 + rng() * 0.65)
          : getForestStartX(z) - 45 + rng() * (H - 20 - (getForestStartX(z) - 45));
        if (isNearBase(x, z, 1.10) || getTrackInfluence(x, z) < 1.28 || getTrenchInfo(x, z).dist < 6.5) continue;
        const y = getTerrainHeight(x, z);
        if (y < MAP_CONFIG.waterLevel - 0.8) continue;
        const sc = 0.85 + rng() * 0.62;
        mossyRockTr.push({ x, y: y - 0.14, z, ry: rng() * Math.PI * 2, sx: sc, sy: sc, sz: sc });
      }

      // ---------------------------------------------------------------------
      // D. HIGH-DENSITY OPEN GRASSFIELD CENTER (Lush Meadow Clusters)
      // ---------------------------------------------------------------------
      const totalGrass = Math.round(16500 * sizeCfg.grassMul * qualCfg.grassDensity * MAP_CONFIG.densities.grass);
      const shortTarget = Math.round(totalGrass * 0.58);
      const tallTarget = totalGrass - shortTarget;

      // Clumped scatter for natural meadow patches across central grassfield, verges & trench berms
      const scatterGrass = (targetCount, outArr, isTall) => {
        let placed = 0;
        let guard = 0;
        while (placed < targetCount && guard < targetCount * 3) {
          guard++;
          // Pick a meadow patch seed, then stamp 3-6 tufts around it for lush organic fullness
          const z0 = (rng() * 2 - 1) * (H - 12);
          const riverEdge = getRiverCenterX(z0) + MapGeometryData.riverHalfWidth * 1.18;
          const forestEdge = getForestStartX(z0) + 18;
          const x0 = riverEdge + rng() * (forestEdge - riverEdge);

          if (isNearBase(x0, z0, 0.92)) continue;
          const clusterSize = isTall ? (2 + Math.floor(rng() * 4)) : (3 + Math.floor(rng() * 4));

          for (let c = 0; c < clusterSize && placed < targetCount; c++) {
            const x = x0 + (rng() - 0.5) * 14;
            const z = z0 + (rng() - 0.5) * 14;
            if (Math.abs(x) > H - 10 || Math.abs(z) > H - 10) continue;
            if (isNearMap1Bridge(x, z, 4, 4)) continue;
            if (getTrackInfluence(x, z) < 0.98) continue; // Keep track center clear, pack the verges!
            if (getTrenchInfo(x, z).dist < 4.3) continue; // Keep sunken trench floor clear, pack the berms!
            const y = getTerrainHeight(x, z);
            if (y < MAP_CONFIG.waterLevel + 0.45) continue;

            const medWiden = MAP_CONFIG.quality === 'medium' ? 1.18 : 1.0;
            const sx = (isTall ? 1.35 : 1.45) * medWiden * (0.82 + rng() * 0.38);
            const sy = (isTall ? 1.15 : 1.10) * (0.82 + rng() * 0.36);
            outArr.push({
              x, y: y - 0.05, z,
              ry: rng() * Math.PI * 2,
              sx, sy, sz: sx,
              tint: 0.85 + rng() * 0.28
            });
            placed++;
          }
        }
      };

      scatterGrass(shortTarget, shortGrassTr, false);
      scatterGrass(tallTarget, tallGrassTr, true);

      // Stamp all batched InstancedMeshes in coarser spatial chunks (2x2) to cut draw calls >50% while preserving frustum culling
      const grassChunks = S >= 2000 ? 4 : 3;
      let instCount = 0;
      const stampVariantList = (bpList, trList, gridN) => {
        if (!trList.length || !bpList || !bpList.length) return 0;
        const vCount = bpList.length;
        if (vCount === 1) return createChunkedInstancedMeshes(bpList[0], trList, gridN, activeMaterials, "tree");
        const split = Array.from({ length: vCount }, () => []);
        for (let i = 0; i < trList.length; i++) split[i % vCount].push(trList[i]);
        let total = 0;
        for (let v = 0; v < vCount; v++) {
          if (split[v].length) total += createChunkedInstancedMeshes(bpList[v], split[v], gridN, activeMaterials, "tree");
        }
        return total;
      };
      instCount += stampVariantList(blueprints.pineVariants, pineTr, 2);
      instCount += stampVariantList(blueprints.oakVariants, oakTr, 2);
      instCount += stampVariantList(blueprints.birchVariants, birchTr, 2);
      instCount += createChunkedInstancedMeshes(blueprints.fallen, fallenTr, 2, activeMaterials, "tree");
      instCount += createChunkedInstancedMeshes(blueprints.bush, bushTr, 2, activeMaterials, "bush");
      instCount += createChunkedInstancedMeshes(blueprints.fern, fernTr, 2, activeMaterials, "bush");
      instCount += createChunkedInstancedMeshes(blueprints.boulder, boulderTr, 2, activeMaterials, "rock");
      instCount += createChunkedInstancedMeshes(blueprints.mossyRock, mossyRockTr, 2, activeMaterials, "rock");
      instCount += createChunkedInstancedMeshes(blueprints.grassShort, shortGrassTr, grassChunks, activeMaterials, "grass");
      instCount += createChunkedInstancedMeshes(blueprints.grassTall, tallGrassTr, grassChunks, activeMaterials, "grass");
      return instCount;
    }

    function applyLightingAndAtmosphere() {
      const key = normalizeSkyPreset(MAP_CONFIG.lighting);
      MAP_CONFIG.lighting = key;
      const p = lightingPresets[key] || lightingPresets.morning;
      const q = QUALITY_PRESETS[MAP_CONFIG.quality];
      const sizeFogScale = 1000 / Math.max(700, MAP_CONFIG.size * 0.88);
      const fogDensity = p.baseFogDensity * q.fogScale * sizeFogScale;

      scene.background = new THREE.Color(p.fogColor);
      scene.fog = new THREE.FogExp2(p.fogColor, fogDensity);

      drySky.applyPreset(key);
      skyDome.visible = true;

      waterUniforms.uDeepColor.value.setHex(p.waterDeep);
      waterUniforms.uShallowColor.value.setHex(p.waterShallow);
      waterUniforms.uSkyColor.value.setHex(p.skyHorizon);
      waterUniforms.uSunDir.value.copy(p.sunDir);
      waterUniforms.uSunColor.value.setHex(p.dirColor);
      waterUniforms.uFogColor.value.setHex(p.fogColor);
      waterUniforms.uFogDensity.value = fogDensity;

      hemiLight.color.setHex(p.hemiSky);
      hemiLight.groundColor.setHex(p.hemiGround);
      hemiLight.intensity = p.hemiIntensity;

      dirLight.color.setHex(p.dirColor);
      dirLight.intensity = p.dirIntensity;

      fillLight.color.setHex(p.fillColor);
      fillLight.intensity = (MAP_CONFIG.quality === 'high' || MAP_CONFIG.quality === 'ultra') ? p.fillIntensity : 0;

      renderer.toneMappingExposure = p.exposure;
      if (key === 'clearDay') scene.environmentIntensity = 0.95;

      if (activeEnvRT) {
        activeEnvRT.dispose();
        activeEnvRT = null;
      }
      if (q.env) {
        activeEnvRT = createProceduralEnvMap(renderer, p);
        scene.environment = activeEnvRT.texture;
      } else {
        scene.environment = null;
      }
    }

    // Master Rebuild Pipeline (called on startup, Map Size change, or Graphics Quality change)
    function buildBattlefieldMap(resetCameraToOverview = false) {
      try {
        const sizeCfg = SIZE_PRESETS[MAP_CONFIG.preset];
        const qualCfg = QUALITY_PRESETS[MAP_CONFIG.quality];
        MAP_CONFIG.size = sizeCfg.size;

        disposeWorld();
        buildMapLayoutData();

        // Update renderer, pixel ratio, shadow resolution, grass fade range
        const maxAniso = renderer.capabilities.getMaxAnisotropy();
        const aniso = Math.min(qualCfg.aniso, maxAniso);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualCfg.pr));

        if (dirLight.shadow.mapSize.width !== qualCfg.shadowMap) {
          dirLight.shadow.mapSize.set(qualCfg.shadowMap, qualCfg.shadowMap);
          if (dirLight.shadow.map) {
            dirLight.shadow.map.dispose();
            dirLight.shadow.map = null;
          }
        }
        const sr = qualCfg.shadowRadius;
        dirLight.shadow.camera.left = -sr;
        dirLight.shadow.camera.right = sr;
        dirLight.shadow.camera.top = sr;
        dirLight.shadow.camera.bottom = -sr;
        dirLight.shadow.camera.updateProjectionMatrix();

        skyDome.visible = true;
        skyDome.scale.setScalar(Math.max(1.0, MAP_CONFIG.size / 1000));
        camera.far = Math.max(2200, MAP_CONFIG.size * 2.2);
        camera.updateProjectionMatrix();
        controls.maxDistance = MAP_CONFIG.size * 1.15;

        shaderUniforms.uWindStrength.value = (MAP_CONFIG.windEnabled && qualCfg.wind) ? 1.0 : 0.0;
        const sizeDistBoost = MAP_CONFIG.size >= 2000 ? 1.28 : 1.0;
        shaderUniforms.uGrassFadeStart.value = qualCfg.grassDrawDist * 0.65 * sizeDistBoost;
        shaderUniforms.uGrassFadeEnd.value = qualCfg.grassDrawDist * sizeDistBoost;

        // Build Procedural PBR Texture Suite routed through shared ProceduralPBRCache (scaled by 5-tier Scenery setting)
        const q = MAP_CONFIG.quality;
        const pbrTerrain = ProceduralPBRCache.getSet('terrain_map1', q);
        const pbrRock = ProceduralPBRCache.getSet('rock_granite', q);
        const pbrBark = ProceduralPBRCache.getSet('bark_european', q);
        const pbrLeafAtlas = ProceduralPBRCache.getSet('foliage_leaf_atlas', q === 'extra_low' ? 'low' : q);
        const rockCfg = LayeredRockDisplacement.getTierRockConfig(q);
        const treeSpec = FractalTreeBuilder.getTierSpec(q);

        const sandbagSet = createSandbagTextureSet(qualCfg.texSize, qualCfg.pbr, aniso);
        const timberSet = createTimberTextureSet(qualCfg.texSize, qualCfg.pbr, aniso, false);
        const crateSet = createTimberTextureSet(qualCfg.texSize, qualCfg.pbr, aniso, true);
        const mottleSet = (q !== 'extra_low' && q !== 'low') ? createMottledFoliageSet(512, aniso) : null;
        const fernTex = (q !== 'extra_low' && q !== 'low') ? createBotanicalSprigTexture('fern', qualCfg.sprigSize, aniso) : null;

        activeTextures.push(
          sandbagSet.map, sandbagSet.normalMap, sandbagSet.roughnessMap,
          timberSet.map, timberSet.normalMap, crateSet.map, crateSet.normalMap,
          mottleSet ? mottleSet.map : null, mottleSet ? mottleSet.normalMap : null, fernTex
        );

        const useCanopyNorm = q === 'medium';
        const isExLow = q === 'extra_low';

        activeMaterials = {
          terrainMat: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true })
            : new THREE.MeshStandardMaterial({
                map: pbrTerrain ? pbrTerrain.map : null,
                normalMap: pbrTerrain ? pbrTerrain.normalMap : null,
                roughnessMap: pbrTerrain ? pbrTerrain.roughnessMap : null,
                vertexColors: true,
                roughness: 0.94,
                metalness: 0.02
              }),
          barkPine: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true })
            : new THREE.MeshStandardMaterial({ map: pbrBark ? pbrBark.map : null, normalMap: pbrBark ? pbrBark.normalMap : null, roughnessMap: pbrBark ? pbrBark.roughnessMap : null, vertexColors: true, roughness: 0.92 }),
          barkOak: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true })
            : new THREE.MeshStandardMaterial({ map: pbrBark ? pbrBark.map : null, normalMap: pbrBark ? pbrBark.normalMap : null, roughnessMap: pbrBark ? pbrBark.roughnessMap : null, vertexColors: true, roughness: 0.94 }),
          barkBirch: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true })
            : new THREE.MeshStandardMaterial({ map: pbrBark ? pbrBark.map : null, normalMap: pbrBark ? pbrBark.normalMap : null, roughnessMap: pbrBark ? pbrBark.roughnessMap : null, vertexColors: true, roughness: 0.85 }),
          barkDead: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true })
            : new THREE.MeshStandardMaterial({ map: pbrBark ? pbrBark.map : null, normalMap: pbrBark ? pbrBark.normalMap : null, vertexColors: true, roughness: 0.96 }),
          fractalLeaves: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
            : new THREE.MeshStandardMaterial({
                map: pbrLeafAtlas ? pbrLeafAtlas.map : null,
                alphaTest: pbrLeafAtlas ? 0.42 : 0,
                vertexColors: true,
                roughness: 0.80,
                side: THREE.DoubleSide
              }),
          treeBillboard: new THREE.MeshStandardMaterial({
            map: pbrLeafAtlas ? pbrLeafAtlas.map : null,
            alphaTest: pbrLeafAtlas ? 0.40 : 0,
            vertexColors: true,
            roughness: 0.86,
            side: THREE.DoubleSide
          }),
          foliagePine: new THREE.MeshStandardMaterial({ map: mottleSet ? mottleSet.map : null, normalMap: useCanopyNorm ? mottleSet.normalMap : null, vertexColors: true, roughness: 0.86 }),
          foliageOak: new THREE.MeshStandardMaterial({ map: mottleSet ? mottleSet.map : null, normalMap: useCanopyNorm ? mottleSet.normalMap : null, vertexColors: true, roughness: 0.84 }),
          foliageBirch: new THREE.MeshStandardMaterial({ map: mottleSet ? mottleSet.map : null, normalMap: useCanopyNorm ? mottleSet.normalMap : null, vertexColors: true, roughness: 0.80 }),
          foliageBush: new THREE.MeshStandardMaterial({ map: mottleSet ? mottleSet.map : null, normalMap: useCanopyNorm ? mottleSet.normalMap : null, vertexColors: true, roughness: 0.86 }),
          foliageFern: new THREE.MeshStandardMaterial({ map: fernTex, alphaTest: fernTex ? 0.42 : 0, vertexColors: true, roughness: 0.80, side: THREE.DoubleSide }),
          grassShort: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide }),
          grassTall: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84, side: THREE.DoubleSide }),
          rockSlate: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
            : new THREE.MeshStandardMaterial({
                map: pbrRock ? pbrRock.map : null,
                normalMap: (rockCfg.useNormal && pbrRock) ? pbrRock.normalMap : null,
                roughnessMap: (rockCfg.useRough && pbrRock) ? pbrRock.roughnessMap : null,
                vertexColors: true,
                roughness: 0.88
              }),
          rockMossy: isExLow
            ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
            : new THREE.MeshStandardMaterial({
                map: pbrRock ? pbrRock.map : null,
                normalMap: (rockCfg.useNormal && pbrRock) ? pbrRock.normalMap : null,
                roughnessMap: (rockCfg.useRough && pbrRock) ? pbrRock.roughnessMap : null,
                vertexColors: true,
                roughness: 0.90
              }),
          sandbagMat: new THREE.MeshStandardMaterial({ map: sandbagSet.map, normalMap: sandbagSet.normalMap, roughnessMap: sandbagSet.roughnessMap, vertexColors: true, roughness: 0.95 }),
          timberMat: new THREE.MeshStandardMaterial({ map: timberSet.map, normalMap: timberSet.normalMap, vertexColors: true, roughness: 0.93 }),
          crateMat: new THREE.MeshStandardMaterial({ map: crateSet.map, normalMap: crateSet.normalMap, vertexColors: true, roughness: 0.88 })
        };

        // Ultra near rocks (< 90m): Live GPU displacementMap driven by 1024px ProceduralPBRCache height map!
        if (q === 'ultra' && pbrRock && pbrRock.heightMap) {
          activeMaterials.rockSlateGpu = new THREE.MeshStandardMaterial({
            map: pbrRock.map,
            normalMap: pbrRock.normalMap,
            roughnessMap: pbrRock.roughnessMap,
            displacementMap: pbrRock.heightMap,
            displacementScale: 0.16,
            displacementBias: -0.07,
            vertexColors: true,
            roughness: 0.86
          });
          activeMaterials.rockMossyGpu = new THREE.MeshStandardMaterial({
            map: pbrRock.map,
            normalMap: pbrRock.normalMap,
            roughnessMap: pbrRock.roughnessMap,
            displacementMap: pbrRock.heightMap,
            displacementScale: 0.14,
            displacementBias: -0.06,
            vertexColors: true,
            roughness: 0.89
          });
        }

        // Always attach smooth distance-fade shader on grass (plus GPU vertex wind sway on Ultra fractal trees!)
        attachFoliageShader(activeMaterials.grassShort, 0.06, 2.0, true);
        attachFoliageShader(activeMaterials.grassTall, 0.085, 1.85, true);
        if (treeSpec.windSway) {
          attachFoliageShader(activeMaterials.fractalLeaves, 0.055, 1.45, false);
        }

        if (q === 'high' || q === 'ultra') {
          const bushCardTex = createBotanicalSprigTexture('bush', qualCfg.sprigSize, aniso);
          activeTextures.push(bushCardTex);
          activeMaterials.cardsBush = new THREE.MeshStandardMaterial({ map: bushCardTex, alphaTest: 0.42, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
          attachFoliageShader(activeMaterials.cardsBush, 0.032, 1.55, false);
          attachFoliageShader(activeMaterials.foliageFern, 0.045, 1.75, false);
        }

        // Build deterministic recursive Instanced Fractal Tree variants (1/2/3/4/6 variants by Scenery tier) + paired cross-card billboards!
        const buildFractalSpeciesVariants = (species, baseSeed, barkMatKey) => {
          const out = [];
          const count = treeSpec.variants;
          const useBillboards = treeSpec.billboardDist < 5000;
          for (let v = 0; v < count; v++) {
            const ft = FractalTreeBuilder.buildTreeVariant(species, baseSeed + v * 137, q);
            const parts = [
              { role: 'trunk', geometry: ft.trunkGeo, materialKey: barkMatKey, castShadow: !isExLow, receiveShadow: true, isBillboard: false },
              { role: 'leaves', geometry: ft.foliageGeo, materialKey: 'fractalLeaves', castShadow: !isExLow && q !== 'low', receiveShadow: true, isBillboard: false }
            ];
            if (useBillboards) {
              parts.push({ role: 'billboard', geometry: ft.billboardGeo, materialKey: 'treeBillboard', castShadow: false, receiveShadow: false, isBillboard: true });
            } else if (ft.billboardGeo) {
              ft.billboardGeo.dispose();
            }
            out.push({
              id: `${species}_v${v}`,
              parts,
              dispose() {
                for (let p = 0; p < parts.length; p++) {
                  if (parts[p].geometry) parts[p].geometry.dispose();
                }
              }
            });
          }
          return out;
        };

        const ls = qualCfg.leafDensityScale;
        const pineVariants = buildFractalSpeciesVariants('pine', 101, 'barkPine');
        const oakVariants = buildFractalSpeciesVariants('oak', 202, 'barkOak');
        const birchVariants = buildFractalSpeciesVariants('birch', 303, 'barkBirch');
        const bpMap = {
          pineVariants,
          oakVariants,
          birchVariants,
          fallen: ForestAssets.createFallenTree(404, q),
          bush: ForestAssets.createTacticalBush(501, q, ls),
          fern: ForestAssets.createFernScrub(601, q),
          grassShort: ForestAssets.createShortGrassTuft(801, q),
          grassTall: ForestAssets.createTallGrassClump(901, q),
          boulder: ForestAssets.createCoverBoulder(1001, q),
          mossyRock: ForestAssets.createMossyRockCluster(1101, q),
          sandbagWall: ForestAssets.createCurvedSandbagWall(),
          trenchTimber: ForestAssets.createTrenchTimberModule(),
          duckboard: ForestAssets.createDuckboardModule(),
          crates: ForestAssets.createSupplyCrateCluster()
        };
        activeBlueprints = [
          ...pineVariants, ...oakVariants, ...birchVariants,
          bpMap.fallen, bpMap.bush, bpMap.fern, bpMap.grassShort, bpMap.grassTall,
          bpMap.boulder, bpMap.mossyRock, bpMap.sandbagWall, bpMap.trenchTimber, bpMap.duckboard, bpMap.crates
        ];

        // Build Terrain, Water, Bases, Fortifications & Instanced Forest/Meadow Assets
        buildTerrainMesh(activeMaterials.terrainMat, sizeCfg.terrainSegs);
        let instCount = 0;
        instCount += buildBasesAndFlags(bpMap.crates);
        instCount += buildFortifications(bpMap.sandbagWall, bpMap.trenchTimber, bpMap.duckboard);
        instCount += populateEnvironmentAssets(bpMap);
        totalInstanceCount = instCount;

        // Batch static non-destructible Map 1 props/structures into 120m spatial chunks for chunk-level frustum culling!
        const map1Skip = new Set(flagMeshes);
        const batchRes1 = TankGeoOpt.batchStaticSceneBySpatialChunks(worldRoot, 120, {
          skipObjects: map1Skip,
          maxMeshRadius: 85,
          groupName: 'Map1_StaticChunks120m'
        });
        map1StaticChunks = batchRes1.chunks || [];

        applyLightingAndAtmosphere();
        // Built intact at 100% original Map 1 detail
      } catch (err) {
        console.error('Battle of Armour map generation error:', err);
      }
    }


      const TIER_LABELS = { extra_low: 'Ex Low', low: 'Low', medium: 'Med', high: 'High', ultra: 'Ultra' };
      function normalizeTier(q) {
        const k = String(q || 'high').toLowerCase();
        if (k === 'extra_low' || k === 'ex_low' || k === 'exlow') return 'extra_low';
        if (k === 'med') return 'medium';
        return QUALITY_PRESETS[k] ? k : 'high';
      }

      const _map1CullSphere = new THREE.Sphere();
      // Non-destructive telemetry & explicit camera frustum culling pass on non-hero prop chunks & 120m static chunks
      // Never culls skyDome, dirLight, or BattlefieldTerrain!
      function updateDistanceLOD(camPos, qualityKey, frustum = null, cullEnabled = false, padRadius = 2.0, scopeZoomed = false) {
        const tierKey = normalizeTier(qualityKey || currentQualityTier);
        const treeSpec = FractalTreeBuilder.getTierSpec(tierKey);
        const zScale = (typeof scopeZoomed === 'number' && scopeZoomed > 6.0) ? Math.min(3.2, scopeZoomed / 4.0) : (scopeZoomed ? 1.65 : 1.0);
        const bbCutoff = treeSpec.billboardDist * zScale;
        const gpuRockCutoff = 90.0 * zScale;
        let within100 = 0, outside100 = 0, treeVis = 0, bushGrassVis = 0;
        const doCull = !!(cullEnabled && frustum);
        const grassMaxDist = 140.0 * Math.min(2.6, zScale);
        for (let i = 0; i < lodChunks.length; i++) {
          const ch = lodChunks[i];
          const distEdge = Math.max(0, Math.hypot(camPos.x - ch.cx, camPos.z - ch.cz) - ch.radius * 0.52);
          if (distEdge <= 100.0) within100++; else outside100++;
          ch.mesh.count = ch.maxCount;
          let vis = true;
          if (ch.category === 'grass' && distEdge > grassMaxDist) {
            vis = false;
          } else if (ch.category === 'tree' && treeSpec.billboardDist < 5000) {
            // Swap fractal branch+leaf clusters cleanly to instanced cross-card billboards beyond 70m/100m/140m!
            vis = ch.isBillboard ? (distEdge > bbCutoff) : (distEdge <= bbCutoff);
          } else if (ch.hasGpuRockPair) {
            // Ultra rock displacement LOD: GPU displacementMap < 90m, CPU-baked rocks >= 90m!
            vis = ch.isNearGpuRock ? (distEdge <= gpuRockCutoff) : (distEdge > gpuRockCutoff);
          }
          if (vis && doCull && ch.mesh.boundingSphere) {
            _map1CullSphere.copy(ch.mesh.boundingSphere);
            _map1CullSphere.radius += padRadius;
            vis = frustum.intersectsSphere(_map1CullSphere);
          }
          ch.mesh.visible = vis;
          // Disable shadow casting on chunks outside the tight sun shadow frustum (±75m to ±100m)
          if (ch.baseCastShadow === undefined) ch.baseCastShadow = !!ch.mesh.castShadow;
          const shadowCutoff = (dirLight.shadow && dirLight.shadow.camera ? Math.abs(dirLight.shadow.camera.right) : 95) + 20;
          ch.mesh.castShadow = ch.baseCastShadow && vis && distEdge <= shadowCutoff;
          if (ch.category === 'tree' && ch.isTrunk) treeVis += ch.maxCount;
          if ((ch.category === 'bush' || ch.category === 'grass') && !ch.isCard) bushGrassVis += ch.maxCount;
        }
        // Chunk-level frustum culling & 100m decor LOD on 120m batched static Map 1 geometry
        for (let i = 0; i < map1StaticChunks.length; i++) {
          const sc = map1StaticChunks[i];
          const distEdge = Math.max(0, Math.hypot(camPos.x - sc.cx, camPos.z - sc.cz) - sc.radius);
          if (sc.isDecor && distEdge > (scopeZoomed ? 220 : 120)) {
            sc.mesh.visible = false;
          } else if (doCull) {
            _map1CullSphere.center.set(sc.cx, sc.cy, sc.cz);
            _map1CullSphere.radius = sc.radius + padRadius + 4.0;
            sc.mesh.visible = frustum.intersectsSphere(_map1CullSphere);
          } else {
            sc.mesh.visible = true;
          }
        }
        debugStats.activeMap = 'map1';
        debugStats.qualityTier = TIER_LABELS[tierKey] || 'High';
        debugStats.within100mCount = within100;
        debugStats.outside100mLodCount = outside100;
        debugStats.treeInstanceCount = treeVis;
        debugStats.bushGrassInstanceCount = bushGrassVis;
        const spS = SPAWNS.south.center, spN = SPAWNS.north.center;
        debugStats.playerSideSpawn = `(${Math.round(spS.x)}, ${Math.round(spS.z)})`;
        debugStats.enemySideSpawn = `(${Math.round(spN.x)}, ${Math.round(spN.z)})`;
        return debugStats;
      }

      function setQuality(qualityKey) {
        const qk = normalizeTier(qualityKey);
        if (qk !== currentQualityTier) {
          currentQualityTier = qk;
          MAP_CONFIG.quality = qk;
          buildBattlefieldMap(false);
        }
        updateDistanceLOD(camera.position, qk);
      }

      function setLighting(mode) {
        MAP_CONFIG.lighting = normalizeSkyPreset(mode);
        applyLightingAndAtmosphere();
      }

      function setSkyPreset(name) {
        setLighting(name);
      }

      function animateFlags(time) {
        for (let f = 0; f < flagMeshes.length; f++) {
          const flag = flagMeshes[f];
          const pos = flag.geometry.attributes.position;
          const base = flag.userData.basePos;
          for (let i = 0; i < pos.count; i++) {
            const bx = base[i * 3];
            const by = base[i * 3 + 1];
            const wave = Math.sin(bx * 1.4 - time * 5.2 + f * 1.7) * 0.24 * (bx / 4.8);
            pos.setXYZ(i, bx, by, wave);
          }
          pos.needsUpdate = true;
        }
      }

      let lodTickTimer = 0;
      function update(dt, elapsed, camPos, focusTarget, frustum = null, cullEnabled = false, padRadius = 2.0, scopeZoomed = false) {
        shaderUniforms.uTime.value += dt;
        drySky.uniforms.uTime.value = shaderUniforms.uTime.value;
        skyDome.position.copy(camPos);
        const p = lightingPresets[MAP_CONFIG.lighting] || lightingPresets.morning;
        const mapSz = Math.max(512, dirLight.shadow.mapSize.width || 1024);
        const frustSpan = (dirLight.shadow.camera.right - dirLight.shadow.camera.left) || 280;
        const texelWorld = frustSpan / mapSz;
        const sx = Math.round(focusTarget.x / texelWorld) * texelWorld;
        const sz = Math.round(focusTarget.z / texelWorld) * texelWorld;
        const sy = Math.round(focusTarget.y / texelWorld) * texelWorld;
        dirLight.target.position.set(sx, sy, sz);
        dirLight.position.set(sx + p.sunDir.x * 260, sy + p.sunDir.y * 260, sz + p.sunDir.z * 260);
        if (MAP_CONFIG.windEnabled) animateFlags(shaderUniforms.uTime.value);
        // Gate prop chunks every frame when frustum culling is active so panning/scoping never lags or pops!
        if (cullEnabled && frustum) {
          updateDistanceLOD(camPos, currentQualityTier, frustum, true, padRadius, scopeZoomed);
          lodTickTimer = 0;
        } else {
          lodTickTimer += dt;
          if (lodTickTimer >= 0.16) {
            lodTickTimer = 0;
            updateDistanceLOD(camPos, currentQualityTier, null, false, padRadius, scopeZoomed);
          }
        }
      }

      // Build exact OG Map 1 ('classic' 1000m, 'high' quality)
      MAP_CONFIG.preset = 'classic';
      MAP_CONFIG.quality = 'high';
      buildBattlefieldMap(false);

      const minimapCache = document.createElement('canvas');
      minimapCache.width = 172;
      minimapCache.height = 172;
      (function bakeMinimap() {
        const w = 172, h = 172, ctx = minimapCache.getContext('2d');
        const img = ctx.createImageData(w, h), data = img.data;
        const S = MAP_CONFIG.size, H = S * 0.5;
        for (let py = 0; py < h; py++) {
          const z = ((py / (h - 1)) * 2 - 1) * H;
          for (let px = 0; px < w; px++) {
            const x = ((px / (w - 1)) * 2 - 1) * H;
            const y = getTerrainHeight(x, z);
            let r = 74, g = 96, b = 52;
            if (y < MAP_CONFIG.waterLevel) { r = 36; g = 78; b = 88; }
            else if (x > getForestStartX(z)) { r = 38; g = 62; b = 34; }
            else if (getTrenchInfo(x, z).dist < 7.0) { r = 104; g = 84; b = 58; }
            else if (getTrackInfluence(x, z) < 1.35) { r = 128; g = 110; b = 82; }
            const shade = THREE.MathUtils.clamp(0.84 + y * 0.018, 0.72, 1.18);
            const idx = (py * w + px) * 4;
            data[idx] = Math.min(255, r * shade);
            data[idx + 1] = Math.min(255, g * shade);
            data[idx + 2] = Math.min(255, b * shade);
            data[idx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
        // Paint Map 1 Steel River Bridges sharply onto the minimap base!
        const bridges = MapGeometryData.bridges || [];
        ctx.fillStyle = '#cbd5e1';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1;
        for (let i = 0; i < bridges.length; i++) {
          const br = bridges[i];
          const x0 = ((br.cx - br.span * 0.5 - br.ramp + H) / S) * w;
          const x1 = ((br.cx + br.span * 0.5 + br.ramp + H) / S) * w;
          const cy = ((br.cz + H) / S) * h;
          const bw = Math.max(4, (br.width / S) * h * 1.45);
          ctx.fillRect(x0, cy - bw * 0.5, x1 - x0, bw);
          ctx.strokeRect(x0, cy - bw * 0.5, x1 - x0, bw);
        }
      })();

      // Build Corner-vs-Forest Spawns (Player/Allies in West Corner Bridgeheads -> must cross bridges;
      // Enemies along East Forest Treeline -> elevated sniper lanes & trench ambush!)
      let activeSpawnLayout = 'corner_vs_forest';
      function computeCornerVsForestSpawns() {
        const H = MAP_CONFIG.size * 0.5;
        const southBrZ = H * 0.43;
        const centralBrZ = -H * 0.03;
        const cornerCoords = [
          { x: -H * 0.908, z: southBrZ,       heading: Math.PI * 0.5 },
          { x: -H * 0.922, z: southBrZ + 18,  heading: Math.PI * 0.5 },
          { x: -H * 0.922, z: southBrZ - 18,  heading: Math.PI * 0.5 },
          { x: -H * 0.892, z: southBrZ + 34,  heading: Math.PI * 0.5 },
          { x: -H * 0.892, z: southBrZ - 34,  heading: Math.PI * 0.5 },
          { x: -H * 0.916, z: centralBrZ,     heading: Math.PI * 0.5 },
          { x: -H * 0.924, z: centralBrZ - 18,heading: Math.PI * 0.5 },
          { x: -H * 0.924, z: centralBrZ + 18,heading: Math.PI * 0.5 },
          { x: -H * 0.896, z: centralBrZ + 36,heading: Math.PI * 0.5 },
          { x: -H * 0.896, z: centralBrZ - 36,heading: Math.PI * 0.5 }
        ];
        const cornerSlots = cornerCoords.map((c) => {
          let sx = c.x, sz = c.z;
          for (let t = 0; t < 12 && isPositionBlocked(sx, sz, 3.0); t++) {
            sx = c.x + Math.cos(t * 0.8) * (3 + t * 1.5);
            sz = c.z + Math.sin(t * 0.8) * (3 + t * 1.5);
          }
          return { x: sx, y: getTerrainHeight(sx, sz), z: sz, heading: c.heading };
        });

        // 10 well-spaced Deep Forest slots tucked genuinely INSIDE the European Forest woodland (facing West!)
        const forestZs = [-255, -195, -135, -72, -12, 48, 108, 168, 222, 272];
        const forestSlots = forestZs.map((fz, idx) => {
          const edgeX = getForestStartX(fz);
          // Place deeper inside the forest canopy (24m to 105m past treeline), verifying tree/rock clearance
          const offX = (idx % 3 === 0) ? 32 : (idx % 3 === 1 ? 64 : 96);
          let sx = Math.min(H - 28, edgeX + offX);
          let sz = fz;
          for (let t = 0; t < 24 && isPositionBlocked(sx, sz, 3.4); t++) {
            const ang = t * 0.95;
            const rad = 4.5 + t * 2.2;
            sx = Math.min(H - 28, Math.max(edgeX + 16, edgeX + offX + Math.cos(ang) * rad));
            sz = Math.max(-H + 34, Math.min(H - 34, fz + Math.sin(ang) * rad));
          }
          return { x: sx, y: getTerrainHeight(sx, sz), z: sz, heading: -Math.PI * 0.5 };
        });

        return {
          south: {
            x: cornerSlots[0].x, y: cornerSlots[0].y, z: cornerSlots[0].z,
            heading: Math.PI * 0.5, slots: cornerSlots
          },
          north: {
            x: forestSlots[4].x, y: forestSlots[4].y, z: forestSlots[4].z,
            heading: -Math.PI * 0.5, slots: forestSlots
          }
        };
      }

      const classicNorthSouthSpawns = {
        south: {
          x: SPAWNS.south.center.x, y: SPAWNS.south.center.y, z: SPAWNS.south.center.z,
          heading: Math.PI, slots: SPAWNS.south.slots
        },
        north: {
          x: SPAWNS.north.center.x, y: SPAWNS.north.center.y, z: SPAWNS.north.center.z,
          heading: 0, slots: SPAWNS.north.slots
        }
      };
      const cornerForestSpawns = computeCornerVsForestSpawns();
      const normalizedSpawns = {
        south: { ...cornerForestSpawns.south },
        north: { ...cornerForestSpawns.north }
      };

      function setSpawnLayout(layout) {
        activeSpawnLayout = layout === 'north_vs_south' ? 'north_vs_south' : 'corner_vs_forest';
        const src = activeSpawnLayout === 'north_vs_south' ? classicNorthSouthSpawns : cornerForestSpawns;
        normalizedSpawns.south = { ...src.south };
        normalizedSpawns.north = { ...src.north };
      }

      function getCameraPreset(key) {
        const H = MAP_CONFIG.size * 0.5;
        if (key === 'northCorner') { const b = normalizedSpawns.north; return { target: new THREE.Vector3(b.x, getTerrainHeight(b.x, b.z) + 3, b.z), yaw: -0.6, pitch: 0.46, dist: 92 }; }
        if (key === 'southCorner') { const b = normalizedSpawns.south; return { target: new THREE.Vector3(b.x, getTerrainHeight(b.x, b.z) + 3, b.z), yaw: 0.65, pitch: 0.46, dist: 92 }; }
        if (key === 'trenches') { const tz = H * 0.14; const tx = getForestStartX(tz) - 24; return { target: new THREE.Vector3(tx, getTerrainHeight(tx, tz) + 2, tz), yaw: -0.75, pitch: 0.42, dist: 68 }; }
        if (key === 'steelBridge' || key === 'woodenBridges') {
          const br = (MapGeometryData.bridges && MapGeometryData.bridges[0]) || { cx: getRiverCenterX(H * 0.43), cz: H * 0.43, deckY: 4.6 };
          return { target: new THREE.Vector3(br.cx, br.deckY + 2, br.cz), yaw: 0.65, pitch: 0.40, dist: 84 };
        }
        if (key === 'centerTracks') { return { target: new THREE.Vector3(0, getTerrainHeight(0, 0) + 3, 0), yaw: 0.52, pitch: 0.42, dist: 120 }; }
        return { target: new THREE.Vector3(0, 8, 0), yaw: -0.45, pitch: 0.52, dist: 330 };
      }

      return {
        id: 'map1',
        name: 'Map 1 · European Forest',
        size: MAP_CONFIG.size,
        half: MAP_CONFIG.size * 0.5,
        waterLevel: MAP_CONFIG.waterLevel,
        scene,
        drySky,
        ForestAssets,
        SPAWNS: normalizedSpawns,
        rawSpawns: SPAWNS,
        setSpawnLayout,
        getSpawnLayout: () => activeSpawnLayout,
        getTerrainHeight,
        getDriveSurfaceHeight: getTerrainHeight,
        isPositionBlocked,
        getCollisionInfo,
        resolveTankMovement,
        raycastSolid,
        damageBridgeAt: () => 0,
        damageWallAt: () => 0,
        getRiverCenterX,
        getForestStartX,
        getBridgeStatus: () => (MapGeometryData.bridges || []).map((b) => ({
          id: b.id, name: b.name, x: b.cx, z: b.cz, span: b.span, ramp: b.ramp, width: b.width, deckY: b.deckY, destructible: false, passable: true
        })),
        getSurfaceType: (x, z) => {
          if (getMap1BridgeInfo(x, z, 0)) return 'asphalt';
          const h = getGroundTerrainHeight(x, z);
          if (h < MAP_CONFIG.waterLevel + 0.15) return 'shallow_water';
          if (h < MAP_CONFIG.waterLevel + 0.85) return 'mud';
          if (getTrenchInfo(x, z).dist < 6.5) return 'mud';
          if (getTrackInfluence(x, z) < 1.15) return 'dirt_track';
          return 'offroad';
        },
        getZoneLabel: (x, z) => {
          const bi = getMap1BridgeInfo(x, z, 0);
          if (bi) return bi.bridge.name.toUpperCase();
          if (x < getRiverCenterX(z) - MapGeometryData.riverHalfWidth * 0.9) return 'WEST CORNER BRIDGEHEAD';
          if (Math.hypot(x - MapGeometryData.southBase.x, z - MapGeometryData.southBase.z) < MapGeometryData.baseRadius * 1.1) return 'SOUTH BASE';
          if (Math.hypot(x - MapGeometryData.northBase.x, z - MapGeometryData.northBase.z) < MapGeometryData.baseRadius * 1.1) return 'NORTH BASE';
          if (getGroundTerrainHeight(x, z) < MAP_CONFIG.waterLevel + 0.2) return 'WEST FLANK RIVER';
          if (getTrenchInfo(x, z).dist < 9.5) return 'TACTICAL TRENCH LINE';
          if (x > getForestStartX(z)) return 'EAST EUROPEAN FOREST';
          return 'OPEN GRASSFIELD MEADOW';
        },
        setLighting,
        setSkyPreset,
        setQuality,
        update,
        updateDistanceLOD,
        getCameraPreset,
        getDebugStats: () => debugStats,
        getRestockAnchors: () => {
          const sBase = MapGeometryData.southBase || { x: -340, z: 320 };
          const nBase = MapGeometryData.northBase || { x: 260, z: -260 };
          const pickClear = (bx, bz, ox, oz) => {
            let x = bx + ox, z = bz + oz;
            for (let t = 0; t < 10 && isPositionBlocked(x, z, 3.2); t++) {
              const a = t * 0.7;
              x = bx + ox + Math.cos(a) * (4 + t * 2);
              z = bz + oz + Math.sin(a) * (4 + t * 2);
            }
            return { x, y: getTerrainHeight(x, z), z };
          };
          return [
            { id: 'restock_ally',  team: 'ally',  label: 'SOUTH FLAG RESTOCK', ...pickClear(sBase.x, sBase.z, 20, -14), radius: 9.0 },
            { id: 'restock_enemy', team: 'enemy', label: 'NORTH FLAG RESTOCK', ...pickClear(nBase.x, nBase.z, -20, 14), radius: 9.0 }
          ];
        },
        drawMinimapBase: (ctx, w, h) => ctx.drawImage(minimapCache, 0, 0, w, h),
        getAiWaypoints: (team, role, lane) => {
          const isAlly = team === 'ally';
          if (activeSpawnLayout === 'corner_vs_forest') {
            if (isAlly) {
              if (role === 'SNIPER') return lane === 'west' ? { x: -245, z: 210 } : { x: -255, z: -15 };
              if (role === 'FLANKER') return lane === 'west' ? { x: -120, z: -20 } : { x: -95, z: 195 };
              return lane === 'west' ? { x: -65, z: 75 } : { x: -45, z: 165 };
            } else {
              // Enemies from East Forest Treeline: Snipers hold treeline lanes, Brawlers/Flankers push meadow & bridgeheads!
              if (role === 'SNIPER') return lane === 'west' ? { x: 155, z: 175 } : { x: 145, z: -25 };
              if (role === 'FLANKER') return lane === 'west' ? { x: -165, z: -15 } : { x: -145, z: 210 };
              return lane === 'west' ? { x: -55, z: 145 } : { x: -75, z: 25 };
            }
          }
          if (role === 'SNIPER') return isAlly ? (lane === 'west' ? { x: -120, z: 165 } : { x: 115, z: 145 }) : (lane === 'west' ? { x: -125, z: -165 } : { x: 115, z: -145 });
          if (role === 'FLANKER') return isAlly ? (lane === 'west' ? { x: -185, z: -15 } : { x: 185, z: -25 }) : (lane === 'west' ? { x: -185, z: 25 } : { x: 185, z: 35 });
          return isAlly ? { x: lane === 'west' ? -35 : 35, z: -35 } : { x: lane === 'west' ? -35 : 35, z: 35 };
        },
        dispose: () => {
          disposeWorld();
          if (activeEnvRT) {
            activeEnvRT.dispose();
            activeEnvRT = null;
          }
          if (dirLight && dirLight.shadow && dirLight.shadow.map) {
            dirLight.shadow.map.dispose();
            dirLight.shadow.map = null;
          }
          const seenG = new Set(), seenM = new Set();
          while (scene.children.length > 0) {
            const ch = scene.children[scene.children.length - 1];
            scene.remove(ch);
            if (ch.traverse) {
              ch.traverse((o) => {
                if (o.geometry && !seenG.has(o.geometry)) { seenG.add(o.geometry); o.geometry.dispose(); }
                if (o.material) {
                  const arr = Array.isArray(o.material) ? o.material : [o.material];
                  for (let i = 0; i < arr.length; i++) {
                    if (arr[i] && !seenM.has(arr[i])) { seenM.add(arr[i]); if (arr[i].dispose) arr[i].dispose(); }
                  }
                }
              });
            }
          }
        }
      };
    }


    // =========================================================================
    // UPGRADED MAP 2: CLASSIC CITY (500m x 500m) — Ported from Map 2 Upgraded.html
    // Features: Streamlined 4-lane & 2-lane roads, 8 flush level bridges,
    //   multi-stage structural building destruction (damageBuildingAt),
    //   quadrant facade culling (updateBuildingVisibility), spatial-hashed
    //   collision/raycast, dry sky presets, restock anchors, and clean dispose().
    // =========================================================================
        const CityAssets = (() => {
      'use strict';

      const TIER_LEVELS = Object.freeze({
        low: 0,
        medium: 1,
        high: 2,
        ultra: 3
      });

      const TIERS = Object.freeze(['low', 'medium', 'high', 'ultra']);

      /**
       * Metadata catalog for all available assets in this library.
       * All dimensions are in real-world meters (relative to a ~10m modern tank).
       */
      const CATALOG = Object.freeze([
        Object.freeze({
          id: 'minimalistApartment',
          code: '01',
          name: 'Modern Minimalist Apartment Block',
          shortName: 'Minimalist 5F',
          stories: 5,
          width: 16.4,
          depth: 11.6,
          height: 16.65,
          description: 'Concrete & light stucco 5-story block with horizontal balconies, recessed blinds, lobby canopy, and HVAC roof.'
        }),
        Object.freeze({
          id: 'brickTownhouse',
          code: '02',
          name: 'Urban Brick & Glass Mid-Rise',
          shortName: 'Brick 4F',
          stories: 4,
          width: 14.2,
          depth: 11.4,
          height: 13.9,
          description: 'Muted red-brown brick 4-story townhouse with stone base, tall dark window bays, Juliette balconies, and roof terrace.'
        }),
        Object.freeze({
          id: 'steppedTerraceResidence',
          code: '03',
          name: 'Stepped Terrace Modern Residence',
          shortName: 'Stepped 5F',
          stories: 5,
          width: 16.0,
          depth: 12.6,
          height: 16.4,
          description: 'Stacked modern residence with recessed upper terraces, charcoal cladding, warm timber slats, sliding doors, and solar array.'
        }),
        Object.freeze({
          id: 'cornerMixedUse',
          code: '04',
          name: 'Corner Mixed-Use Residential',
          shortName: 'Corner 5F',
          stories: 5,
          width: 16.0,
          depth: 14.0,
          height: 18.7,
          description: 'Chamfered L-shaped corner building with glazed cafe storefront, awnings, concrete pilasters, and rooftop water/vent housing.'
        }),
        Object.freeze({
          id: 'glassOfficeBlock',
          code: '05',
          name: 'Modern Glass Mid-Rise Office Block',
          shortName: 'Office 5F',
          stories: 5,
          width: 16.8,
          depth: 12.0,
          height: 19.2,
          description: 'Dark anodized curtain-wall office mid-rise with tinted glass, interior blinds, cantilevered corporate lobby, and twin cooling towers.'
        }),
        Object.freeze({
          id: 'cafeStudioDuplex',
          code: '06',
          name: 'Ground-Floor Cafe & Studio Duplex',
          shortName: 'Cafe 2F',
          stories: 2,
          width: 15.4,
          depth: 10.6,
          height: 8.7,
          description: 'Low-profile wood-clad ground cafe with angled awning, outdoor planter boxes, dark zinc second-story studio, and single-pitch roof.'
        }),
        Object.freeze({
          id: 'concreteParkingDeck',
          code: '07',
          name: 'Concrete Corner Parking Deck',
          shortName: 'Parking 3F',
          stories: 3,
          width: 17.6,
          depth: 13.6,
          height: 13.4,
          description: 'Semi-open brutalist parking structure with exposed perimeter columns, half-height parapets, interior ramps, stairwell tower, and clearance bar.'
        }),
        Object.freeze({
          id: 'modernSupermarket',
          code: '08',
          name: 'Small Modern Supermarket Hall',
          shortName: 'Market 1-2F',
          stories: 2,
          width: 20.4,
          depth: 13.8,
          height: 7.4,
          description: 'Broad precast concrete retail hall with tall glazed sliding entrance vestibule, graphic fascia band, rear loading bays, and rooftop HVAC.'
        }),
        Object.freeze({
          id: 'twinBlockApartments',
          code: '09',
          name: 'Twin-Block Connected Apartments',
          shortName: 'Twin-Block 4F',
          stories: 4,
          width: 18.4,
          depth: 12.4,
          height: 13.8,
          description: 'H-shaped twin 4-story beige concrete towers with dark slate window surrounds, central glass bridge, ground walkway underpass, and staggered balconies.'
        })
      ]);

      /* ------------------------------------------------------------------------
       * Deterministic Seeded PRNG (Mulberry32) for consistent procedural textures
       * ------------------------------------------------------------------------ */
      function createRng(seed) {
        return createSeededRandom(seed);
      }

      /* ------------------------------------------------------------------------
       * Procedural Canvas Texture Generators
       * ------------------------------------------------------------------------ */
      function makeCanvas(w, h) {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        return { canvas, ctx: canvas.getContext('2d') };
      }

      function toTexture(THREE, canvas, opts = {}) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = opts.wrapS || THREE.RepeatWrapping;
        tex.wrapT = opts.wrapT || THREE.RepeatWrapping;
        if (opts.anisotropy) tex.anisotropy = opts.anisotropy;
        if (opts.srgb) tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        return tex;
      }

      /**
       * Architectural concrete / light stucco texture with subtle panel joints & grain.
       */
      function createConcreteTexture(THREE, cfg) {
        const size = 512;
        const { canvas, ctx } = makeCanvas(size, size);
        const rng = createRng(cfg.seed || 101);

        ctx.fillStyle = cfg.baseColor;
        ctx.fillRect(0, 0, size, size);

        // Subtle tonal clouds for realistic weathering
        for (let i = 0; i < 60; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const r = 30 + rng() * 90;
          const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
          const bright = rng() > 0.5;
          grad.addColorStop(0, bright ? 'rgba(255,255,255,0.045)' : 'rgba(25,28,32,0.055)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }

        // Fine mineral aggregate speckle
        const speckleCount = cfg.speckles || 4500;
        for (let i = 0; i < speckleCount; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const s = 1 + rng() * 1.8;
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,22,26,0.075)';
          ctx.fillRect(x, y, s, s);
        }

        // Optional architectural formwork panel joints & tie holes
        if (cfg.panels) {
          const cols = cfg.panelCols || 2;
          const rows = cfg.panelRows || 4;
          const pw = size / cols;
          const ph = size / rows;
          ctx.strokeStyle = cfg.jointColor || 'rgba(30,34,38,0.18)';
          ctx.lineWidth = cfg.jointWidth || 2;

          for (let r = 0; r <= rows; r++) {
            const y = Math.round(r * ph);
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(size, y);
            ctx.stroke();
          }
          for (let c = 0; c <= cols; c++) {
            const x = Math.round(c * pw);
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, size);
            ctx.stroke();
          }

          if (cfg.tieHoles) {
            ctx.fillStyle = 'rgba(20,24,28,0.22)';
            for (let r = 0; r < rows; r++) {
              for (let c = 0; c < cols; c++) {
                const bx = c * pw;
                const by = r * ph;
                const pts = [
                  [bx + pw * 0.2, by + ph * 0.5],
                  [bx + pw * 0.8, by + ph * 0.5]
                ];
                for (let p = 0; p < pts.length; p++) {
                  ctx.beginPath();
                  ctx.arc(pts[p][0], pts[p][1], 2.2, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
          }
        }

        return toTexture(THREE, canvas, { srgb: true, anisotropy: cfg.anisotropy });
      }

      /**
       * Muted urban red-brown brick albedo + bump pair.
       */
      function createBrickTextures(THREE, anisotropy) {
        const size = 512;
        const albedo = makeCanvas(size, size);
        const bump = makeCanvas(size, size);
        const rng = createRng(404);

        // Mortar base
        albedo.ctx.fillStyle = '#9b968e';
        albedo.ctx.fillRect(0, 0, size, size);
        bump.ctx.fillStyle = '#383838';
        bump.ctx.fillRect(0, 0, size, size);

        const rows = 20;
        const cols = 8;
        const rowH = size / rows;
        const colW = size / cols;
        const mortar = 2.6;

        const palette = [
          [138, 72, 58],
          [126, 65, 52],
          [149, 82, 65],
          [116, 60, 50],
          [132, 76, 62],
          [104, 56, 48],
          [143, 74, 56]
        ];

        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (colW * 0.5);
          for (let c = -1; c <= cols; c++) {
            const x = c * colW + offset;
            const y = r * rowH;
            const base = palette[Math.floor(rng() * palette.length)];
            const delta = Math.floor((rng() - 0.5) * 18);
            const cr = Math.max(40, Math.min(210, base[0] + delta));
            const cg = Math.max(30, Math.min(180, base[1] + Math.floor(delta * 0.7)));
            const cb = Math.max(25, Math.min(165, base[2] + Math.floor(delta * 0.6)));

            albedo.ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
            albedo.ctx.fillRect(x + mortar * 0.5, y + mortar * 0.5, colW - mortar, rowH - mortar);

            // Slight brick face weathering
            if (rng() > 0.45) {
              albedo.ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,235,0.06)' : 'rgba(20,15,12,0.11)';
              albedo.ctx.fillRect(x + mortar * 0.5, y + mortar * 0.5, colW - mortar, (rowH - mortar) * (0.4 + rng() * 0.6));
            }

            // Bump brick height
            const bVal = 190 + Math.floor(rng() * 48);
            bump.ctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
            bump.ctx.fillRect(x + mortar * 0.5, y + mortar * 0.5, colW - mortar, rowH - mortar);
          }
        }

        // Subtle vertical rainwater streaks across brick
        for (let i = 0; i < 24; i++) {
          const sx = rng() * size;
          const sw = 6 + rng() * 20;
          albedo.ctx.fillStyle = 'rgba(25,22,20,0.035)';
          albedo.ctx.fillRect(sx, 0, sw, size);
        }

        return {
          map: toTexture(THREE, albedo.canvas, { srgb: true, anisotropy }),
          bumpMap: toTexture(THREE, bump.canvas, { srgb: false, anisotropy })
        };
      }

      /**
       * Simplified low-LOD brick texture: smooth muted red-brown masonry wash
       * with subtle broad tonal variation and no noisy mortar/bump detail.
       */
      function createBrickLowTexture(THREE, anisotropy) {
        const size = 256;
        const { canvas, ctx } = makeCanvas(size, size);
        const rng = createRng(405);

        ctx.fillStyle = '#834a3c';
        ctx.fillRect(0, 0, size, size);

        // Soft low-frequency masonry bands so it reads cleanly from afar without visual noise
        for (let y = 0; y < size; y += 32) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,235,220,0.035)' : 'rgba(25,14,10,0.045)';
          ctx.fillRect(0, y, size, 32);
        }
        for (let i = 0; i < 18; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const r = 24 + rng() * 52;
          const g = ctx.createRadialGradient(x, y, 2, x, y, r);
          g.addColorStop(0, rng() > 0.5 ? 'rgba(170,100,82,0.08)' : 'rgba(55,28,22,0.08)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Rusticated cut-stone plinth base texture + bump map.
       */
      function createStoneBaseTextures(THREE, anisotropy) {
        const size = 512;
        const albedo = makeCanvas(size, size);
        const bump = makeCanvas(size, size);
        const rng = createRng(707);

        albedo.ctx.fillStyle = '#8b877f';
        albedo.ctx.fillRect(0, 0, size, size);
        bump.ctx.fillStyle = '#404040';
        bump.ctx.fillRect(0, 0, size, size);

        const rows = 8;
        const cols = 4;
        const rh = size / rows;
        const cw = size / cols;
        const gap = 3.5;

        for (let r = 0; r < rows; r++) {
          const offset = (r % 2) * (cw * 0.5);
          for (let c = -1; c <= cols; c++) {
            const x = c * cw + offset;
            const y = r * rh;
            const v = 166 + Math.floor((rng() - 0.5) * 18);
            albedo.ctx.fillStyle = `rgb(${v + 4},${v},${v - 7})`;
            albedo.ctx.fillRect(x + gap * 0.5, y + gap * 0.5, cw - gap, rh - gap);

            const bv = 195 + Math.floor(rng() * 35);
            bump.ctx.fillStyle = `rgb(${bv},${bv},${bv})`;
            bump.ctx.fillRect(x + gap * 0.5, y + gap * 0.5, cw - gap, rh - gap);
          }
        }

        // Fine stone speckle
        for (let i = 0; i < 3000; i++) {
          const x = rng() * size;
          const y = rng() * size;
          albedo.ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(30,28,25,0.08)';
          albedo.ctx.fillRect(x, y, 1.8, 1.8);
        }

        return {
          map: toTexture(THREE, albedo.canvas, { srgb: true, anisotropy }),
          bumpMap: toTexture(THREE, bump.canvas, { srgb: false, anisotropy })
        };
      }

      /**
       * Warm vertical architectural timber-slat accent texture.
       */
      function createTimberSlatTextures(THREE, anisotropy) {
        const size = 512;
        const albedo = makeCanvas(size, size);
        const bump = makeCanvas(size, size);
        const rng = createRng(909);

        albedo.ctx.fillStyle = '#241b15';
        albedo.ctx.fillRect(0, 0, size, size);
        bump.ctx.fillStyle = '#181818';
        bump.ctx.fillRect(0, 0, size, size);

        const slats = 16;
        const sw = size / slats;
        const gap = 5;

        for (let i = 0; i < slats; i++) {
          const x = i * sw;
          const tone = Math.floor((rng() - 0.5) * 26);
          const r = 158 + tone;
          const g = 108 + Math.floor(tone * 0.72);
          const b = 68 + Math.floor(tone * 0.5);

          albedo.ctx.fillStyle = `rgb(${r},${g},${b})`;
          albedo.ctx.fillRect(x + gap * 0.5, 0, sw - gap, size);

          // Vertical wood grain fibers
          for (let f = 0; f < 18; f++) {
            const fx = x + gap * 0.5 + rng() * (sw - gap);
            albedo.ctx.fillStyle = rng() > 0.5 ? 'rgba(255,220,180,0.08)' : 'rgba(45,25,10,0.12)';
            albedo.ctx.fillRect(fx, 0, 1.2, size);
          }

          bump.ctx.fillStyle = '#dcdcdc';
          bump.ctx.fillRect(x + gap * 0.5, 0, sw - gap, size);
        }

        return {
          map: toTexture(THREE, albedo.canvas, { srgb: true, anisotropy }),
          bumpMap: toTexture(THREE, bump.canvas, { srgb: false, anisotropy })
        };
      }

      /**
       * Residential window texture with procedural interior blinds/curtains,
       * interior room depth shading, and frosted/reflective glass sheen.
       */
      function createWindowTexture(THREE, variant, anisotropy) {
        const w = 256;
        const h = 256;
        const { canvas, ctx } = makeCanvas(w, h);
        const rng = createRng(variant === 'A' ? 1201 : variant === 'B' ? 1202 : 1203);

        // Deep interior glass background gradient (cool architectural blue-slate)
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        if (variant === 'A') {
          bg.addColorStop(0, '#3a4b5c');
          bg.addColorStop(0.55, '#25313d');
          bg.addColorStop(1, '#1a232c');
        } else if (variant === 'B') {
          bg.addColorStop(0, '#465768');
          bg.addColorStop(0.5, '#2c3844');
          bg.addColorStop(1, '#1f2831');
        } else {
          // Slightly warmer interior tone for lived-in variety
          bg.addColorStop(0, '#4d5863');
          bg.addColorStop(0.5, '#383d42');
          bg.addColorStop(1, '#25292e');
        }
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Subtle interior ceiling & back wall perspective suggestion
        ctx.fillStyle = 'rgba(210, 220, 230, 0.09)';
        ctx.fillRect(16, 12, w - 32, h * 0.22);

        // Procedural Venetian Blinds (upper portion)
        const blindDrop = variant === 'A' ? 0.42 : variant === 'B' ? 0.65 : 0.26;
        const blindBottom = Math.floor(h * blindDrop);
        const slatH = 7;

        for (let y = 0; y < blindBottom; y += slatH) {
          const shade = 185 + Math.floor((rng() - 0.5) * 14);
          ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.52)`;
          ctx.fillRect(4, y, w - 8, slatH - 2);
          ctx.fillStyle = 'rgba(18, 24, 30, 0.28)';
          ctx.fillRect(4, y + slatH - 2, w - 8, 2);
        }

        // Procedural Sheer Side Curtains
        const curtainW = variant === 'C' ? w * 0.34 : w * 0.22;
        const drawCurtain = (startX, width) => {
          const grad = ctx.createLinearGradient(startX, 0, startX + width, 0);
          grad.addColorStop(0, 'rgba(225, 226, 222, 0.44)');
          grad.addColorStop(0.45, 'rgba(190, 195, 200, 0.24)');
          grad.addColorStop(0.75, 'rgba(220, 222, 218, 0.36)');
          grad.addColorStop(1, 'rgba(170, 180, 190, 0.08)');
          ctx.fillStyle = grad;
          ctx.fillRect(startX, 0, width, h);
        };
        if (variant !== 'B') {
          drawCurtain(0, curtainW);
          drawCurtain(w - curtainW, curtainW);
        }

        // Subtle diagonal sky reflection sweep across glass
        const refl = ctx.createLinearGradient(0, 0, w, h);
        refl.addColorStop(0, 'rgba(200, 228, 255, 0.22)');
        refl.addColorStop(0.32, 'rgba(200, 228, 255, 0.05)');
        refl.addColorStop(0.36, 'rgba(255, 255, 255, 0.14)');
        refl.addColorStop(0.45, 'rgba(255, 255, 255, 0.02)');
        refl.addColorStop(1, 'rgba(15, 22, 30, 0.12)');
        ctx.fillStyle = refl;
        ctx.fillRect(0, 0, w, h);

        // Subtle perimeter glass gasket shadow
        ctx.strokeStyle = 'rgba(12, 16, 20, 0.55)';
        ctx.lineWidth = 8;
        ctx.strokeRect(0, 0, w, h);

        return toTexture(THREE, canvas, {
          srgb: true,
          anisotropy,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
      }

      /**
       * Glazed ground-floor storefront / cafe display window texture.
       */
      function createStorefrontGlassTexture(THREE, anisotropy) {
        const w = 512;
        const h = 256;
        const { canvas, ctx } = makeCanvas(w, h);

        // Warm-neutral cafe interior backdrop behind glass
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#3a424a');
        bg.addColorStop(0.45, '#46413b');
        bg.addColorStop(0.75, '#2f2d2a');
        bg.addColorStop(1, '#1e2022');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Soft warm interior pendant glow spots
        const lampPositions = [0.22, 0.5, 0.78];
        for (let i = 0; i < lampPositions.length; i++) {
          const lx = w * lampPositions[i];
          const ly = h * 0.26;
          const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, 78);
          glow.addColorStop(0, 'rgba(255, 228, 178, 0.42)');
          glow.addColorStop(0.45, 'rgba(235, 198, 145, 0.16)');
          glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(lx - 80, ly - 80, 160, 160);

          // Pendant shade silhouette
          ctx.fillStyle = 'rgba(24, 24, 26, 0.65)';
          ctx.fillRect(lx - 1.5, 0, 3, ly - 6);
          ctx.beginPath();
          ctx.arc(lx, ly, 8, Math.PI, 0);
          ctx.fill();
        }

        // Subtle interior counter & shelving silhouettes
        ctx.fillStyle = 'rgba(22, 22, 24, 0.48)';
        ctx.fillRect(0, h * 0.66, w, h * 0.34);
        ctx.fillStyle = 'rgba(180, 162, 138, 0.14)';
        ctx.fillRect(24, h * 0.46, w - 48, 5);
        ctx.fillRect(24, h * 0.56, w - 48, 4);

        // Crisp diagonal urban sky reflection across display pane
        const refl = ctx.createLinearGradient(0, 0, w * 0.85, h);
        refl.addColorStop(0, 'rgba(198, 224, 248, 0.28)');
        refl.addColorStop(0.28, 'rgba(198, 224, 248, 0.08)');
        refl.addColorStop(0.32, 'rgba(255, 255, 255, 0.2)');
        refl.addColorStop(0.42, 'rgba(255, 255, 255, 0.03)');
        refl.addColorStop(1, 'rgba(20, 26, 32, 0.15)');
        ctx.fillStyle = refl;
        ctx.fillRect(0, 0, w, h);

        return toTexture(THREE, canvas, {
          srgb: true,
          anisotropy,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
      }

      /**
       * Striped architectural canvas awning texture.
       */
      function createAwningTexture(THREE, anisotropy) {
        const size = 256;
        const { canvas, ctx } = makeCanvas(size, size);
        const stripes = 8;
        const sw = size / stripes;
        for (let i = 0; i < stripes; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#394542' : '#5b635e';
          ctx.fillRect(i * sw, 0, sw, size);
        }
        // Subtle woven canvas noise
        const rng = createRng(555);
        for (let i = 0; i < 1600; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
          ctx.fillRect(rng() * size, rng() * size, 2, 1);
        }
        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Reflective blue-grey tinted corporate office curtain-wall glass texture
       * with subtle interior office venetian blinds and fluorescent ceiling glow.
       */
      function createOfficeGlassTexture(THREE, anisotropy) {
        const w = 256;
        const h = 256;
        const { canvas, ctx } = makeCanvas(w, h);
        const rng = createRng(1505);

        // Cool blue-slate architectural reflective tint
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, '#4d657c');
        bg.addColorStop(0.45, '#2f455a');
        bg.addColorStop(0.85, '#1d2d3d');
        bg.addColorStop(1, '#162330');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Soft recessed ceiling light strips inside office floorplate
        ctx.fillStyle = 'rgba(220, 238, 255, 0.16)';
        ctx.fillRect(26, 22, w - 52, 16);
        ctx.fillStyle = 'rgba(210, 228, 245, 0.08)';
        ctx.fillRect(26, 52, w - 52, 10);

        // Subtle horizontal office blinds along upper third
        for (let y = 6; y < h * 0.34; y += 6) {
          ctx.fillStyle = `rgba(182, 200, 218, ${0.22 + rng() * 0.1})`;
          ctx.fillRect(6, y, w - 12, 3.5);
        }

        // Desk-level silhouette band near bottom of bay
        ctx.fillStyle = 'rgba(14, 22, 32, 0.42)';
        ctx.fillRect(0, h * 0.74, w, h * 0.26);

        // Crisp diagonal sky glint reflection
        const glint = ctx.createLinearGradient(0, 0, w, h);
        glint.addColorStop(0, 'rgba(195, 228, 255, 0.26)');
        glint.addColorStop(0.28, 'rgba(195, 228, 255, 0.06)');
        glint.addColorStop(0.34, 'rgba(255, 255, 255, 0.2)');
        glint.addColorStop(0.42, 'rgba(255, 255, 255, 0.02)');
        glint.addColorStop(1, 'rgba(10, 18, 28, 0.14)');
        ctx.fillStyle = glint;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(14, 18, 24, 0.55)';
        ctx.lineWidth = 6;
        ctx.strokeRect(0, 0, w, h);

        return toTexture(THREE, canvas, {
          srgb: true,
          anisotropy,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
      }

      /**
       * Dark architectural standing-seam zinc facade cladding texture + bump.
       */
      function createZincCladdingTextures(THREE, anisotropy) {
        const size = 512;
        const albedo = makeCanvas(size, size);
        const bump = makeCanvas(size, size);
        const rng = createRng(1606);

        albedo.ctx.fillStyle = '#363b41';
        albedo.ctx.fillRect(0, 0, size, size);
        bump.ctx.fillStyle = '#787878';
        bump.ctx.fillRect(0, 0, size, size);

        const seams = 12;
        const sw = size / seams;
        for (let i = 0; i < seams; i++) {
          const x = i * sw;
          const delta = Math.floor((rng() - 0.5) * 10);
          albedo.ctx.fillStyle = `rgb(${54 + delta},${59 + delta},${65 + delta})`;
          albedo.ctx.fillRect(x + 3, 0, sw - 6, size);

          // Standing seam rib highlight & shadow
          albedo.ctx.fillStyle = '#4c535b';
          albedo.ctx.fillRect(x, 0, 2.5, size);
          albedo.ctx.fillStyle = '#202428';
          albedo.ctx.fillRect(x + 2.5, 0, 2.5, size);

          bump.ctx.fillStyle = '#ebebeb';
          bump.ctx.fillRect(x, 0, 4, size);
        }

        // Subtle brushed matte metal patina
        for (let i = 0; i < 2200; i++) {
          albedo.ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
          albedo.ctx.fillRect(rng() * size, rng() * size, 1.5, 10);
        }

        return {
          map: toTexture(THREE, albedo.canvas, { srgb: true, anisotropy }),
          bumpMap: toTexture(THREE, bump.canvas, { srgb: false, anisotropy })
        };
      }

      /**
       * Warm terracotta & charcoal striped cafe awning texture.
       */
      function createCafeAwningTexture(THREE, anisotropy) {
        const size = 256;
        const { canvas, ctx } = makeCanvas(size, size);
        const stripes = 10;
        const sw = size / stripes;
        for (let i = 0; i < stripes; i++) {
          ctx.fillStyle = i % 2 === 0 ? '#7c3c31' : '#d5cfc4';
          ctx.fillRect(i * sw, 0, sw, size);
        }
        const rng = createRng(1610);
        for (let i = 0; i < 1400; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
          ctx.fillRect(rng() * size, rng() * size, 2, 1);
        }
        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Yellow-and-black diagonal clearance hazard stripe texture for parking entry.
       */
      function createHazardStripeTexture(THREE, anisotropy) {
        const w = 512;
        const h = 128;
        const { canvas, ctx } = makeCanvas(w, h);

        ctx.fillStyle = '#d9a41a';
        ctx.fillRect(0, 0, w, h);

        ctx.fillStyle = '#1e2124';
        const stripeW = 36;
        for (let x = -h; x < w + h; x += stripeW * 2) {
          ctx.beginPath();
          ctx.moveTo(x, h);
          ctx.lineTo(x + stripeW, h);
          ctx.lineTo(x + stripeW + h * 0.75, 0);
          ctx.lineTo(x + h * 0.75, 0);
          ctx.closePath();
          ctx.fill();
        }
        // Subtle weathered grime overlay
        ctx.fillStyle = 'rgba(25, 25, 25, 0.14)';
        ctx.fillRect(0, 0, w, 12);
        ctx.fillRect(0, h - 12, w, 12);

        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Abstract clean modern retail fascia signage graphic stripe texture.
       */
      function createRetailFasciaTexture(THREE, anisotropy) {
        const w = 512;
        const h = 128;
        const { canvas, ctx } = makeCanvas(w, h);

        // Grounded slate-charcoal base band
        ctx.fillStyle = '#2d363e';
        ctx.fillRect(0, 0, w, h);

        // Clean architectural teal-green & muted amber graphic accent bars
        ctx.fillStyle = '#3b6d68';
        ctx.fillRect(0, 14, w, 54);
        ctx.fillStyle = '#c88c38';
        ctx.fillRect(0, 74, w, 18);
        ctx.fillStyle = '#d8dee4';
        ctx.fillRect(0, 96, w, 6);

        // Abstract geometric brand rhythm blocks
        ctx.fillStyle = 'rgba(240, 244, 248, 0.22)';
        for (let x = 24; x < w; x += 128) {
          ctx.fillRect(x, 26, 32, 30);
          ctx.fillRect(x + 42, 34, 54, 14);
        }

        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Industrial ribbed sectional steel roll-up loading bay door texture.
       */
      function createRollupDoorTexture(THREE, anisotropy) {
        const size = 256;
        const { canvas, ctx } = makeCanvas(size, size);
        ctx.fillStyle = '#7c8288';
        ctx.fillRect(0, 0, size, size);

        const slats = 14;
        const sh = size / slats;
        for (let i = 0; i < slats; i++) {
          const y = i * sh;
          ctx.fillStyle = i % 2 === 0 ? '#858b92' : '#7b8188';
          ctx.fillRect(0, y + 2, size, sh - 3);
          ctx.fillStyle = '#474c52';
          ctx.fillRect(0, y, size, 2.5);
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(0, y + 2.5, size, 1.5);
        }
        // Bottom weathered rubber seal
        ctx.fillStyle = '#222528';
        ctx.fillRect(0, size - 14, size, 14);

        return toTexture(THREE, canvas, {
          srgb: true,
          anisotropy,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
      }

      /**
       * Photovoltaic solar panel cell grid texture.
       */
      function createSolarPanelTexture(THREE, anisotropy) {
        const size = 256;
        const { canvas, ctx } = makeCanvas(size, size);

        // Deep monocrystalline navy-slate cell base
        ctx.fillStyle = '#182538';
        ctx.fillRect(0, 0, size, size);

        // Cell grid lines
        const cols = 6;
        const rows = 4;
        const cw = size / cols;
        const rh = size / rows;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * cw;
            const y = r * rh;
            ctx.fillStyle = (r + c) % 2 === 0 ? '#1d2d44' : '#19273b';
            ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
          }
        }

        // Crisp silver busbar lines
        ctx.strokeStyle = 'rgba(195, 215, 235, 0.42)';
        ctx.lineWidth = 2;
        for (let c = 1; c < cols; c++) {
          ctx.beginPath();
          ctx.moveTo(c * cw, 0);
          ctx.lineTo(c * cw, size);
          ctx.stroke();
        }
        for (let r = 1; r < rows; r++) {
          ctx.beginPath();
          ctx.moveTo(0, r * rh);
          ctx.lineTo(size, r * rh);
          ctx.stroke();
        }

        // Aluminum outer perimeter frame
        ctx.strokeStyle = '#9aa3ad';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, size - 8, size - 8);

        return toTexture(THREE, canvas, {
          srgb: true,
          anisotropy,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
      }

      /**
       * Mechanical HVAC / ventilation metal louver grille texture.
       */
      function createLouverTexture(THREE, anisotropy) {
        const size = 256;
        const { canvas, ctx } = makeCanvas(size, size);

        ctx.fillStyle = '#5c6268';
        ctx.fillRect(0, 0, size, size);

        const slats = 18;
        const sh = size / slats;
        for (let i = 0; i < slats; i++) {
          const y = i * sh;
          ctx.fillStyle = '#25292e';
          ctx.fillRect(6, y, size - 12, sh * 0.45);
          ctx.fillStyle = '#7e868e';
          ctx.fillRect(6, y + sh * 0.45, size - 12, sh * 0.4);
        }

        ctx.strokeStyle = '#363b40';
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, size - 8, size - 8);

        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Flat roof bitumen / gravel membrane texture.
       */
      function createRoofMembraneTexture(THREE, anisotropy) {
        const size = 512;
        const { canvas, ctx } = makeCanvas(size, size);
        const rng = createRng(808);

        ctx.fillStyle = '#5b5e61';
        ctx.fillRect(0, 0, size, size);

        // Tar membrane sheet seam bands
        ctx.strokeStyle = 'rgba(28, 30, 34, 0.25)';
        ctx.lineWidth = 3;
        for (let y = 0; y < size; y += 128) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(size, y);
          ctx.stroke();
        }

        // Subtle weathering patches & fine gravel aggregate
        for (let i = 0; i < 45; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const r = 24 + rng() * 68;
          const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
          grad.addColorStop(0, rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(18,20,22,0.065)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        for (let i = 0; i < 6000; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(220,224,228,0.06)' : 'rgba(16,18,20,0.08)';
          ctx.fillRect(rng() * size, rng() * size, 1.8, 1.8);
        }

        return toTexture(THREE, canvas, { srgb: true, anisotropy });
      }

      /**
       * Creates the shared PBR material library used across all buildings.
       * Sharing materials ensures minimal GPU state switches and smooth 60 FPS.
       */
      function createMaterialLibrary(THREE, options = {}) {
        const aniso = options.anisotropy || 4;

        const stuccoTex = createConcreteTexture(THREE, {
          baseColor: '#d4d1ca',
          seed: 101,
          speckles: 3800,
          panels: false,
          anisotropy: aniso
        });

        const concreteTex = createConcreteTexture(THREE, {
          baseColor: '#b8babb',
          seed: 202,
          speckles: 4200,
          panels: true,
          panelCols: 2,
          panelRows: 4,
          tieHoles: true,
          anisotropy: aniso
        });

        const concreteDarkTex = createConcreteTexture(THREE, {
          baseColor: '#7b7f83',
          seed: 303,
          speckles: 4500,
          panels: true,
          panelCols: 2,
          panelRows: 2,
          tieHoles: false,
          jointColor: 'rgba(18,20,24,0.22)',
          anisotropy: aniso
        });

        const concreteWarmTex = createConcreteTexture(THREE, {
          baseColor: '#c9c4b9',
          seed: 355,
          speckles: 3400,
          panels: true,
          panelCols: 2,
          panelRows: 3,
          tieHoles: false,
          anisotropy: aniso
        });

        const concreteBeigeTex = createConcreteTexture(THREE, {
          baseColor: '#d0c9bc',
          seed: 399,
          speckles: 3600,
          panels: true,
          panelCols: 3,
          panelRows: 4,
          tieHoles: true,
          jointColor: 'rgba(42,38,32,0.16)',
          anisotropy: aniso
        });

        const brickTex = createBrickTextures(THREE, aniso);
        const brickLowTex = createBrickLowTexture(THREE, aniso);
        const stoneTex = createStoneBaseTextures(THREE, aniso);
        const timberTex = createTimberSlatTextures(THREE, aniso);
        const zincTex = createZincCladdingTextures(THREE, aniso);
        const winATex = createWindowTexture(THREE, 'A', aniso);
        const winBTex = createWindowTexture(THREE, 'B', aniso);
        const winCTex = createWindowTexture(THREE, 'C', aniso);
        const officeGlassTex = createOfficeGlassTexture(THREE, aniso);
        const storeGlassTex = createStorefrontGlassTexture(THREE, aniso);
        const awningTex = createAwningTexture(THREE, aniso);
        const cafeAwningTex = createCafeAwningTexture(THREE, aniso);
        const hazardTex = createHazardStripeTexture(THREE, aniso);
        const retailFasciaTex = createRetailFasciaTexture(THREE, aniso);
        const rollupTex = createRollupDoorTexture(THREE, aniso);
        const solarTex = createSolarPanelTexture(THREE, aniso);
        const louverTex = createLouverTexture(THREE, aniso);
        const roofTex = createRoofMembraneTexture(THREE, aniso);

        const std = (params) => new THREE.MeshStandardMaterial(params);

        return {
          stucco: std({ map: stuccoTex, roughness: 0.88, metalness: 0.02 }),
          concrete: std({ map: concreteTex, roughness: 0.85, metalness: 0.04 }),
          concreteDark: std({ map: concreteDarkTex, roughness: 0.9, metalness: 0.05 }),
          concreteWarm: std({ map: concreteWarmTex, roughness: 0.84, metalness: 0.03 }),
          concreteBeige: std({ map: concreteBeigeTex, roughness: 0.85, metalness: 0.03 }),
          brick: std({
            map: brickTex.map,
            bumpMap: brickTex.bumpMap,
            bumpScale: 0.035,
            roughness: 0.9,
            metalness: 0.02
          }),
          brickLow: std({ map: brickLowTex, roughness: 0.92, metalness: 0.01 }),
          stoneBase: std({
            map: stoneTex.map,
            bumpMap: stoneTex.bumpMap,
            bumpScale: 0.03,
            roughness: 0.88,
            metalness: 0.02
          }),
          stoneBaseLow: std({ color: 0x9e9a91, roughness: 0.9, metalness: 0.02 }),
          charcoal: std({ color: 0x363a40, roughness: 0.72, metalness: 0.16 }),
          slateFrame: std({ color: 0x3e444c, roughness: 0.66, metalness: 0.2 }),
          timber: std({
            map: timberTex.map,
            bumpMap: timberTex.bumpMap,
            bumpScale: 0.025,
            roughness: 0.76,
            metalness: 0.04
          }),
          timberLow: std({ color: 0x996d49, roughness: 0.82, metalness: 0.02 }),
          zincCladding: std({
            map: zincTex.map,
            bumpMap: zincTex.bumpMap,
            bumpScale: 0.022,
            roughness: 0.52,
            metalness: 0.44
          }),
          zincLow: std({ color: 0x3a3f46, roughness: 0.62, metalness: 0.34 }),
          darkSteel: std({ color: 0x262a30, roughness: 0.42, metalness: 0.68 }),
          brushedSteel: std({ color: 0xbac1c8, roughness: 0.3, metalness: 0.84 }),
          zincMetal: std({ color: 0x8d949b, roughness: 0.46, metalness: 0.56 }),
          copperPipe: std({ color: 0x3b4046, roughness: 0.48, metalness: 0.58 }),
          roofMembrane: std({ map: roofTex, roughness: 0.92, metalness: 0.02 }),
          hvacLouver: std({ map: louverTex, roughness: 0.58, metalness: 0.38 }),
          solarPanel: std({ map: solarTex, roughness: 0.24, metalness: 0.35 }),
          windowA: std({ map: winATex, roughness: 0.15, metalness: 0.22 }),
          windowB: std({ map: winBTex, roughness: 0.15, metalness: 0.22 }),
          windowC: std({ map: winCTex, roughness: 0.16, metalness: 0.2 }),
          officeGlass: std({ map: officeGlassTex, roughness: 0.1, metalness: 0.36 }),
          storefrontGlass: std({ map: storeGlassTex, roughness: 0.12, metalness: 0.26 }),
          balconyGlass: std({
            color: 0x5c7182,
            transparent: true,
            opacity: 0.44,
            roughness: 0.18,
            metalness: 0.15,
            depthWrite: false
          }),
          awning: std({ map: awningTex, roughness: 0.88, metalness: 0.02 }),
          cafeAwning: std({ map: cafeAwningTex, roughness: 0.88, metalness: 0.02 }),
          hazardStripe: std({ map: hazardTex, roughness: 0.6, metalness: 0.08 }),
          retailFascia: std({ map: retailFasciaTex, roughness: 0.54, metalness: 0.12 }),
          rollupDoor: std({ map: rollupTex, roughness: 0.52, metalness: 0.48 }),
          woodDoor: std({ color: 0x5d3f2b, roughness: 0.62, metalness: 0.06 }),
          serviceDoor: std({ color: 0x4b5158, roughness: 0.54, metalness: 0.42 }),
          rubberBlack: std({ color: 0x1d2024, roughness: 0.92, metalness: 0.04 }),
          warmLight: std({
            color: 0xf7e1b5,
            emissive: 0xe5ba6c,
            emissiveIntensity: 0.55,
            roughness: 0.3,
            metalness: 0.05
          }),
          foliage: std({ color: 0x4d6645, roughness: 0.88, metalness: 0.02 }),
          soil: std({ color: 0x3b3129, roughness: 0.96, metalness: 0.0 }),
          signBand: std({ color: 0x2b3138, roughness: 0.5, metalness: 0.18 }),
          asphaltRamp: std({ map: concreteDarkTex, color: 0x9aa0a6, roughness: 0.92, metalness: 0.03 })
        };
      }

      /* ------------------------------------------------------------------------
       * Shared World-UV Geometry Cache (Instancing-Ready)
       * ------------------------------------------------------------------------ */
      function createGeometryCache(THREE) {
        const cache = new Map();

        function getUnitBox() {
          if (!cache.has('unitBox')) {
            cache.set('unitBox', new THREE.BoxGeometry(1, 1, 1));
          }
          return { key: 'unitBox', geo: cache.get('unitBox') };
        }

        /**
         * Returns a BoxGeometry whose UVs are scaled to real-world meters so brick,
         * precast panels, stone, zinc, and timber never distort across wall sizes.
         */
        function getWorldUVBox(sx, sy, sz, uvScale) {
          const rx = Math.round(sx * 100) / 100;
          const ry = Math.round(sy * 100) / 100;
          const rz = Math.round(sz * 100) / 100;
          const ru = Math.round(uvScale * 1000) / 1000;
          const key = `box_${rx}_${ry}_${rz}_${ru}`;
          if (!cache.has(key)) {
            const geo = new THREE.BoxGeometry(rx, ry, rz);
            const uv = geo.attributes.uv;
            const norm = geo.attributes.normal;
            const pos = geo.attributes.position;
            for (let i = 0; i < uv.count; i++) {
              const nx = Math.abs(norm.getX(i));
              const ny = Math.abs(norm.getY(i));
              const px = pos.getX(i);
              const py = pos.getY(i);
              const pz = pos.getZ(i);
              let u = 0;
              let v = 0;
              if (nx > 0.5) {
                u = (pz + rz * 0.5) * ru;
                v = (py + ry * 0.5) * ru;
              } else if (ny > 0.5) {
                u = (px + rx * 0.5) * ru;
                v = (pz + rz * 0.5) * ru;
              } else {
                u = (px + rx * 0.5) * ru;
                v = (py + ry * 0.5) * ru;
              }
              uv.setXY(i, u, v);
            }
            uv.needsUpdate = true;
            cache.set(key, geo);
          }
          return { key, geo: cache.get(key) };
        }

        function getCylinder(rTop, rBot, segs) {
          const rt = Math.round(rTop * 1000) / 1000;
          const rb = Math.round(rBot * 1000) / 1000;
          const s = segs || 12;
          const ratio = rb > 0.0001 ? Math.round((rt / rb) * 1000) / 1000 : 1;
          const key = `cyl_${ratio}_${s}`;
          if (!cache.has(key)) {
            cache.set(key, new THREE.CylinderGeometry(ratio, 1, 1, s));
          }
          return { key, geo: cache.get(key) };
        }

        /**
         * Extruded vertical prism from an XZ polygon (counter-clockwise in XZ),
         * bottom resting at local y = 0, top at local y = height, with clean world UVs.
         */
        function getPrism(polyKey, polyXZ, height, uvScale) {
          const rh = Math.round(height * 100) / 100;
          const ru = Math.round((uvScale || 0.25) * 1000) / 1000;
          const key = `prism_${polyKey}_${rh}_${ru}`;
          if (!cache.has(key)) {
            const shape = new THREE.Shape();
            for (let i = 0; i < polyXZ.length; i++) {
              const px = polyXZ[i][0];
              const py = -polyXZ[i][1]; // Map +Z to -Y in shape space before rotateX(-PI/2)
              if (i === 0) shape.moveTo(px, py);
              else shape.lineTo(px, py);
            }
            shape.closePath();

            const geo = new THREE.ExtrudeGeometry(shape, {
              depth: rh,
              bevelEnabled: false,
              curveSegments: 1
            });
            geo.rotateX(-Math.PI * 0.5);

            // Recompute clean world-space UVs so textures align seamlessly on all faces
            const pos = geo.attributes.position;
            const norm = geo.attributes.normal;
            const uv = geo.attributes.uv;
            for (let i = 0; i < uv.count; i++) {
              const nx = Math.abs(norm.getX(i));
              const ny = Math.abs(norm.getY(i));
              const px = pos.getX(i);
              const py = pos.getY(i);
              const pz = pos.getZ(i);
              if (ny > 0.5) {
                uv.setXY(i, px * ru, pz * ru);
              } else {
                const horiz = nx > 0.7 ? pz : (nx > 0.35 ? (px + pz) * 0.7071 : px);
                uv.setXY(i, horiz * ru, py * ru);
              }
            }
            uv.needsUpdate = true;
            geo.computeVertexNormals();
            cache.set(key, geo);
          }
          return { key, geo: cache.get(key) };
        }

        /**
         * Right-triangular roof wedge resting on y = 0, spanning width W along X,
         * depth D along Z, rising from height 0 at z = -D/2 to height H at z = +D/2.
         */
        function getWedge(w, h, d, uvScale) {
          const rw = Math.round(w * 100) / 100;
          const rh = Math.round(h * 100) / 100;
          const rd = Math.round(d * 100) / 100;
          const ru = Math.round((uvScale || 0.25) * 1000) / 1000;
          const key = `wedge_${rw}_${rh}_${rd}_${ru}`;
          if (!cache.has(key)) {
            const shape = new THREE.Shape();
            shape.moveTo(-rd * 0.5, 0);
            shape.lineTo(rd * 0.5, 0);
            shape.lineTo(rd * 0.5, rh);
            shape.closePath();

            const geo = new THREE.ExtrudeGeometry(shape, {
              depth: rw,
              bevelEnabled: false
            });
            geo.translate(0, 0, -rw * 0.5);
            geo.rotateY(-Math.PI * 0.5);

            const pos = geo.attributes.position;
            const norm = geo.attributes.normal;
            const uv = geo.attributes.uv;
            for (let i = 0; i < uv.count; i++) {
              const nx = Math.abs(norm.getX(i));
              const ny = Math.abs(norm.getY(i));
              const px = pos.getX(i);
              const py = pos.getY(i);
              const pz = pos.getZ(i);
              if (ny > 0.5) {
                uv.setXY(i, px * ru, pz * ru);
              } else if (nx > 0.5) {
                uv.setXY(i, pz * ru, py * ru);
              } else {
                uv.setXY(i, px * ru, py * ru);
              }
            }
            uv.needsUpdate = true;
            geo.computeVertexNormals();
            cache.set(key, geo);
          }
          return { key, geo: cache.get(key) };
        }

        return { getUnitBox, getWorldUVBox, getCylinder, getPrism, getWedge };
      }

      /* ------------------------------------------------------------------------
       * Instancing-Ready Architectural Assembler
       * ------------------------------------------------------------------------ */
      function createBuildingAssembler(THREE, options) {
        const tier = TIER_LEVELS[options.tier] !== undefined ? options.tier : 'high';
        const tierNum = TIER_LEVELS[tier];
        const materialLib = options.materialLib;
        const geometryCache = options.geometryCache;

        const batches = new Map();
        const dummyPos = new THREE.Vector3();
        const dummyQuat = new THREE.Quaternion();
        const dummyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
        const dummyScale = new THREE.Vector3();
        const dummyMat = new THREE.Matrix4();

        function has(minTier) {
          return tierNum >= TIER_LEVELS[minTier];
        }

        function pickMat(hiMat, lowMat) {
          return tier === 'low' ? lowMat : hiMat;
        }

        function pushInstance(geoEntry, matKey, px, py, pz, rx, ry, rz, sx, sy, sz) {
          const batchKey = `${geoEntry.key}|${matKey}`;
          let batch = batches.get(batchKey);
          if (!batch) {
            batch = {
              geoKey: geoEntry.key,
              geometry: geoEntry.geo,
              matKey,
              matrices: []
            };
            batches.set(batchKey, batch);
          }
          dummyPos.set(px, py, pz);
          dummyEuler.set(rx || 0, ry || 0, rz || 0, 'YXZ');
          dummyQuat.setFromEuler(dummyEuler);
          dummyScale.set(sx, sy, sz);
          dummyMat.compose(dummyPos, dummyQuat, dummyScale);
          batch.matrices.push(dummyMat.clone());
        }

        function addBox(matKey, sx, sy, sz, x, y, z, opts = {}) {
          const uvScale = opts.uvScale !== undefined ? opts.uvScale : 0.25;
          if (uvScale > 0) {
            const g = geometryCache.getWorldUVBox(sx, sy, sz, uvScale);
            pushInstance(g, matKey, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0, 1, 1, 1);
          } else {
            const g = geometryCache.getUnitBox();
            pushInstance(g, matKey, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0, sx, sy, sz);
          }
        }

        function addCylinder(matKey, rTop, rBot, h, x, y, z, opts = {}) {
          const g = geometryCache.getCylinder(rTop, rBot, opts.segs || 12);
          pushInstance(g, matKey, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0, rBot, h, rBot);
        }

        function addPrism(matKey, polyKey, polyXZ, height, yBottom, opts = {}) {
          const g = geometryCache.getPrism(polyKey, polyXZ, height, opts.uvScale || 0.25);
          pushInstance(g, matKey, opts.x || 0, yBottom, opts.z || 0, 0, opts.ry || 0, 0, 1, 1, 1);
        }

        function addWedge(matKey, w, h, d, x, yBottom, z, opts = {}) {
          const g = geometryCache.getWedge(w, h, d, opts.uvScale || 0.25);
          pushInstance(g, matKey, x, yBottom, z, 0, opts.ry || 0, 0, 1, 1, 1);
        }

        /**
         * Helper to place a box in a facade's local coordinate frame centered at (ox, oy, oz)
         * rotated by ry around Y (local +Z points outward from facade, +X points right).
         */
        function addLocalBox(ox, oy, oz, ry, matKey, sx, sy, sz, lx, ly, lz, opts = {}) {
          const c = Math.cos(ry);
          const s = Math.sin(ry);
          const wx = ox + lx * c + lz * s;
          const wz = oz - lx * s + lz * c;
          addBox(matKey, sx, sy, sz, wx, oy + ly, wz, {
            rx: opts.rx || 0,
            ry: ry + (opts.ry || 0),
            rz: opts.rz || 0,
            uvScale: opts.uvScale !== undefined ? opts.uvScale : 0
          });
        }

        /**
         * Reusable recessed window bay with tier-appropriate framing and interior blinds.
         */
        function addWindowBay(x, y, z, w, h, ry, opts = {}) {
          const glassMat = opts.glassMat || 'windowA';
          const frameMat = opts.frameMat || 'darkSteel';
          const sillMat = opts.sillMat || 'concreteWarm';
          const panes = opts.panes || 2;
          const frameT = opts.frameThick || 0.08;

          // Glass pane slightly proud of facade wall to avoid Z-fighting
          addLocalBox(x, y, z, ry, glassMat, w - frameT * 1.4, h - frameT * 1.4, 0.04, 0, 0, 0.025, { uvScale: 0 });

          if (!has('medium')) {
            // Clean minimal Low-LOD framing: slim top & bottom trim bars only
            addLocalBox(x, y, z, ry, frameMat, w, 0.07, 0.08, 0, h * 0.5 - 0.03, 0.045);
            addLocalBox(x, y, z, ry, sillMat, w + 0.08, 0.08, 0.12, 0, -h * 0.5 - 0.02, 0.055);
            return;
          }

          // Perimeter dark anodized frame
          const dFrame = has('high') ? 0.13 : 0.1;
          addLocalBox(x, y, z, ry, frameMat, w, frameT, dFrame, 0, h * 0.5 - frameT * 0.5, dFrame * 0.45);
          addLocalBox(x, y, z, ry, frameMat, w, frameT, dFrame, 0, -h * 0.5 + frameT * 0.5, dFrame * 0.45);
          addLocalBox(x, y, z, ry, frameMat, frameT, h, dFrame, -w * 0.5 + frameT * 0.5, 0, dFrame * 0.45);
          addLocalBox(x, y, z, ry, frameMat, frameT, h, dFrame, w * 0.5 - frameT * 0.5, 0, dFrame * 0.45);

          // Vertical mullions
          if (panes >= 2) {
            for (let p = 1; p < panes; p++) {
              const mx = -w * 0.5 + (w * p) / panes;
              addLocalBox(x, y, z, ry, frameMat, 0.055, h - frameT * 1.6, 0.09, mx, 0, 0.05);
            }
          }

          // Projecting window sill
          addLocalBox(x, y, z, ry, sillMat, w + 0.16, 0.09, 0.18, 0, -h * 0.5 - 0.045, 0.08, { uvScale: 0.35 });

          // Optional architectural lintel
          if (opts.lintel) {
            addLocalBox(x, y, z, ry, sillMat, w + 0.14, 0.14, 0.14, 0, h * 0.5 + 0.07, 0.06, { uvScale: 0.35 });
          }

          // High tier: horizontal transom bar & inner sash rail
          if (has('high') && h >= 1.5) {
            addLocalBox(x, y, z, ry, frameMat, w - frameT * 1.6, 0.05, 0.08, 0, h * 0.24, 0.05);
          }

          // Ultra tier: upper metal drip flashing & fine architectural reveal fins
          if (has('ultra')) {
            addLocalBox(x, y, z, ry, 'zincMetal', w + 0.18, 0.03, 0.2, 0, -h * 0.5 + 0.005, 0.095);
            addLocalBox(x, y, z, ry, frameMat, 0.035, h + 0.08, 0.17, -w * 0.5 - 0.02, 0, 0.075);
            addLocalBox(x, y, z, ry, frameMat, 0.035, h + 0.08, 0.17, w * 0.5 + 0.02, 0, 0.075);
          }
        }

        /**
         * Hero architectural door assembly shared across all buildings.
         * Bottom sits at `y`, centered at `(x, z)`, facing outward along `ry`.
         * Styles: 'lobby' | 'sliding' | 'wood' | 'cafe' | 'service'
         */
        function addDoor(x, y, z, w, h, ry, opts = {}) {
          const style = opts.style || 'lobby';
          const isDouble = opts.double !== undefined ? opts.double : w >= 1.75;
          const frameMat = opts.frameMat || 'darkSteel';
          const jambT = 0.09;
          const jambD = has('high') ? 0.2 : 0.14;
          const cy = y + h * 0.5;

          const leafMat = style === 'wood'
            ? 'woodDoor'
            : style === 'service'
              ? 'serviceDoor'
              : style === 'cafe'
                ? 'darkSteel'
                : 'darkSteel';

          const glassMat = style === 'cafe' || style === 'sliding' || style === 'lobby'
            ? 'storefrontGlass'
            : 'windowA';

          // Threshold base sill plate
          addLocalBox(x, y, z, ry, 'concreteDark', w + 0.24, 0.06, 0.34, 0, 0.03, 0.1, { uvScale: 0 });
          if (has('high')) {
            addLocalBox(x, y, z, ry, 'brushedSteel', w - 0.04, 0.02, 0.16, 0, 0.065, 0.06);
          }

          // Outer recessed door jamb frame (left, right, top)
          addLocalBox(x, cy, z, ry, frameMat, jambT, h, jambD, -w * 0.5 + jambT * 0.5, 0, jambD * 0.35);
          addLocalBox(x, cy, z, ry, frameMat, jambT, h, jambD, w * 0.5 - jambT * 0.5, 0, jambD * 0.35);
          addLocalBox(x, y + h - jambT * 0.5, z, ry, frameMat, w, jambT, jambD, 0, 0, jambD * 0.35);

          // Optional transom glazing above tall doors (h >= 2.65m)
          const hasTransom = h >= 2.65;
          const doorH = hasTransom ? Math.min(2.32, h - 0.52) : h - jambT - 0.06;
          const leafBottom = y + 0.06;
          const leafCy = leafBottom + doorH * 0.5;
          const innerW = w - jambT * 2;

          if (hasTransom) {
            const transH = h - doorH - jambT * 2 - 0.06;
            const transCy = leafBottom + doorH + jambT * 0.5 + transH * 0.5;
            addLocalBox(x, leafBottom + doorH + jambT * 0.5, z, ry, frameMat, innerW, jambT * 0.85, jambD * 0.85, 0, 0, jambD * 0.3);
            addLocalBox(x, transCy, z, ry, glassMat, innerW - 0.04, Math.max(0.18, transH - 0.04), 0.04, 0, 0, 0.03);
            if (isDouble && has('medium')) {
              addLocalBox(x, transCy, z, ry, frameMat, 0.05, transH, 0.08, 0, 0, 0.05);
            }
          }

          // Door leaves
          const leaves = isDouble ? 2 : 1;
          const leafW = innerW / leaves - 0.02;

          for (let i = 0; i < leaves; i++) {
            const lx = leaves === 2 ? (i === 0 ? -innerW * 0.25 : innerW * 0.25) : 0;
            const handleSide = leaves === 2 ? (i === 0 ? 1 : -1) : 1;

            if (style === 'lobby' || style === 'sliding' || style === 'cafe') {
              // Full-height architectural glazed leaf with stiles, top/bottom rails & kickplate
              addLocalBox(x, leafCy, z, ry, glassMat, leafW - 0.14, doorH - 0.32, 0.035, lx, 0.05, 0.035);
              addLocalBox(x, leafCy, z, ry, leafMat, 0.08, doorH, 0.075, lx - leafW * 0.5 + 0.04, 0, 0.04);
              addLocalBox(x, leafCy, z, ry, leafMat, 0.08, doorH, 0.075, lx + leafW * 0.5 - 0.04, 0, 0.04);
              addLocalBox(x, leafBottom + doorH - 0.06, z, ry, leafMat, leafW, 0.12, 0.075, lx, 0, 0.04);
              addLocalBox(x, leafBottom + 0.14, z, ry, leafMat, leafW, 0.28, 0.08, lx, 0, 0.04);

              // Brushed stainless kickplate & mid-rail
              if (has('medium')) {
                addLocalBox(x, leafBottom + 0.13, z, ry, 'brushedSteel', leafW - 0.06, 0.22, 0.02, lx, 0, 0.085);
                if (style === 'cafe' || style === 'lobby') {
                  addLocalBox(x, leafBottom + 1.02, z, ry, leafMat, leafW - 0.08, 0.07, 0.075, lx, 0, 0.045);
                }
              }

              // Vertical tubular pull handle (except automatic sliding doors which use central gasket)
              if (style !== 'sliding' && has('medium')) {
                const hx = lx + handleSide * (leafW * 0.5 - 0.13);
                addLocalBox(x, leafBottom + 1.08, z, ry, 'brushedSteel', 0.03, 0.54, 0.03, hx, 0, 0.13);
                if (has('high')) {
                  addLocalBox(x, leafBottom + 1.3, z, ry, 'brushedSteel', 0.026, 0.026, 0.09, hx, 0, 0.085);
                  addLocalBox(x, leafBottom + 0.86, z, ry, 'brushedSteel', 0.026, 0.026, 0.09, hx, 0, 0.085);
                }
              }
            } else if (style === 'wood') {
              // Architectural solid timber door with inset upper vision panel & recessed molding
              addLocalBox(x, leafCy, z, ry, 'woodDoor', leafW, doorH, 0.08, lx, 0, 0.035);
              if (has('medium')) {
                // Upper glazed vision lite + metal kickplate
                addLocalBox(x, leafBottom + doorH * 0.67, z, ry, frameMat, leafW * 0.56, doorH * 0.34, 0.095, lx, 0, 0.042);
                addLocalBox(x, leafBottom + doorH * 0.67, z, ry, 'windowC', leafW * 0.46, doorH * 0.28, 0.03, lx, 0, 0.085);
                addLocalBox(x, leafBottom + 0.13, z, ry, 'brushedSteel', leafW - 0.06, 0.2, 0.02, lx, 0, 0.082);
                // Vertical brushed pull bar
                const hx = lx + handleSide * (leafW * 0.5 - 0.14);
                addLocalBox(x, leafBottom + 1.06, z, ry, 'brushedSteel', 0.028, 0.46, 0.028, hx, 0, 0.125);
              }
              if (has('ultra')) {
                // Lower recessed wood molding frame
                addLocalBox(x, leafBottom + 0.58, z, ry, 'timber', leafW * 0.64, 0.44, 0.025, lx, 0, 0.082);
              }
            } else {
              // Powder-coated steel service / fire door with vision slot & crash bar
              addLocalBox(x, leafCy, z, ry, 'serviceDoor', leafW, doorH, 0.08, lx, 0, 0.035);
              if (has('medium')) {
                addLocalBox(x, leafBottom + doorH * 0.72, z, ry, frameMat, 0.24, 0.52, 0.095, lx + handleSide * (leafW * 0.16), 0, 0.042);
                addLocalBox(x, leafBottom + doorH * 0.72, z, ry, 'windowA', 0.17, 0.44, 0.03, lx + handleSide * (leafW * 0.16), 0, 0.085);
                addLocalBox(x, leafBottom + 0.14, z, ry, 'brushedSteel', leafW - 0.06, 0.22, 0.02, lx, 0, 0.082);
                // Horizontal crash bar / handle
                addLocalBox(x, leafBottom + 1.02, z, ry, 'brushedSteel', leafW * 0.68, 0.045, 0.06, lx, 0, 0.105);
              }
            }
          }

          // Sliding door overhead motion sensor header bar
          if (style === 'sliding' && has('medium')) {
            addLocalBox(x, y + h - 0.04, z, ry, frameMat, w + 0.16, 0.18, 0.22, 0, 0, 0.12);
            addLocalBox(x, y + h - 0.02, z, ry, 'rubberBlack', 0.28, 0.07, 0.06, 0, 0, 0.23);
          }

          // High+ tier: protective overhead drip hood & hydraulic closer detail
          if (has('high')) {
            const hoodD = style === 'service' ? 0.28 : 0.34;
            addLocalBox(x, y + h + 0.05, z, ry, 'darkSteel', w + 0.26, 0.07, hoodD, 0, 0, hoodD * 0.45);
            if (style !== 'sliding') {
              addLocalBox(x, leafBottom + doorH - 0.08, z, ry, 'brushedSteel', 0.26, 0.05, 0.05, 0, 0, 0.095);
            }
          }

          // Ultra tier: flanking architectural wall sconces & entry intercom keypad
          if (has('ultra')) {
            const sconceX = w * 0.5 + 0.22;
            const sconceY = y + Math.min(h - 0.3, 2.08);
            [-sconceX, sconceX].forEach((sx) => {
              addLocalBox(x, sconceY, z, ry, 'darkSteel', 0.1, 0.28, 0.11, sx, 0, 0.06);
              addLocalBox(x, sconceY - 0.02, z, ry, 'warmLight', 0.075, 0.18, 0.04, sx, 0, 0.11);
            });
            // Access control intercom / keypad beside right jamb
            addLocalBox(x, y + 1.32, z, ry, 'darkSteel', 0.12, 0.22, 0.05, w * 0.5 + 0.16, 0, 0.035);
            addLocalBox(x, y + 1.35, z, ry, 'brushedSteel', 0.08, 0.12, 0.02, w * 0.5 + 0.16, 0, 0.065);
          }
        }

        /**
         * Horizontal safety / balcony railing spanning (x1, z1) to (x2, z2) at yBottom.
         */
        function addRailingSegment(x1, z1, x2, z2, yBottom, height, opts = {}) {
          const dx = x2 - x1;
          const dz = z2 - z1;
          const len = Math.hypot(dx, dz);
          if (len < 0.15) return;

          const mx = (x1 + x2) * 0.5;
          const mz = (z1 + z2) * 0.5;
          const ry = Math.atan2(-dz, dx);
          const railMat = opts.mat || 'darkSteel';
          const glass = opts.glass && has('high');

          // Top handrail
          addBox(railMat, len, 0.055, 0.055, mx, yBottom + height, mz, { ry, uvScale: 0 });
          // Bottom rail
          addBox(railMat, len, 0.04, 0.04, mx, yBottom + 0.1, mz, { ry, uvScale: 0 });

          // End stanchions + intermediate posts
          const postSpacing = has('high') ? 1.45 : 2.1;
          const segs = Math.max(1, Math.round(len / postSpacing));
          for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            addBox(railMat, 0.045, height, 0.045, x1 + dx * t, yBottom + height * 0.5, z1 + dz * t, { ry, uvScale: 0 });
          }

          if (glass) {
            addBox('balconyGlass', len - 0.08, height - 0.16, 0.025, mx, yBottom + height * 0.52, mz, { ry, uvScale: 0 });
          } else if (has('medium')) {
            // Crisp horizontal mid-bars or fine pickets
            if (opts.pickets && has('high')) {
              const pickets = Math.max(2, Math.floor(len / 0.24));
              for (let p = 1; p < pickets; p++) {
                const t = p / pickets;
                addBox(railMat, 0.02, height - 0.12, 0.02, x1 + dx * t, yBottom + height * 0.52, z1 + dz * t, { ry, uvScale: 0 });
              }
            } else {
              addBox(railMat, len, 0.03, 0.03, mx, yBottom + height * 0.42, mz, { ry, uvScale: 0 });
              addBox(railMat, len, 0.03, 0.03, mx, yBottom + height * 0.72, mz, { ry, uvScale: 0 });
            }
          }
        }

        /**
         * Rooftop HVAC unit with louver grilles, fan shroud, and inertia pad.
         */
        function addHVACUnit(x, yBottom, z, w, h, d, ry = 0) {
          const padH = has('high') ? 0.12 : 0;
          if (padH > 0) {
            addBox('concreteDark', w + 0.18, padH, d + 0.18, x, yBottom + padH * 0.5, z, { ry, uvScale: 0.35 });
          }
          const by = yBottom + padH;
          addBox('zincMetal', w, h, d, x, by + h * 0.5, z, { ry, uvScale: 0 });
          addBox('darkSteel', w + 0.04, 0.05, d + 0.04, x, by + h + 0.02, z, { ry, uvScale: 0 });

          if (has('medium')) {
            // Intake louver grille on front side
            addLocalBox(x, by + h * 0.5, z, ry, 'hvacLouver', w * 0.72, h * 0.64, 0.04, 0, 0, d * 0.5 + 0.015, { uvScale: 0.45 });
            // Top fan shroud cylinder
            addCylinder('darkSteel', Math.min(w, d) * 0.26, Math.min(w, d) * 0.28, 0.16, x, by + h + 0.1, z, { segs: 12 });
          }
          if (has('ultra')) {
            // Insulated duct elbow out the back
            addLocalBox(x, by + h * 0.35, z, ry, 'zincMetal', 0.28, 0.28, 0.45, -w * 0.25, 0, -d * 0.5 - 0.2, { uvScale: 0 });
          }
        }

        /**
         * Compiles all accumulated instance batches into a THREE.Group of InstancedMeshes.
         */
        function finalize(name, meta) {
          const group = new THREE.Group();
          group.name = name;
          const manifest = [];

          batches.forEach((batch) => {
            const mat = materialLib[batch.matKey];
            if (!mat || batch.matrices.length === 0) return;

            const mesh = new THREE.InstancedMesh(batch.geometry, mat, batch.matrices.length);
            mesh.castShadow = batch.matKey !== 'balconyGlass';
            mesh.receiveShadow = true;

            for (let i = 0; i < batch.matrices.length; i++) {
              mesh.setMatrixAt(i, batch.matrices[i]);
            }
            mesh.instanceMatrix.needsUpdate = true;
            group.add(mesh);

            manifest.push({
              geoKey: batch.geoKey,
              geometry: batch.geometry,
              matKey: batch.matKey,
              matrices: batch.matrices
            });
          });

          group.userData = {
            assetId: meta ? meta.id : name,
            tier,
            meta: meta || null,
            instancingManifest: manifest
          };
          return group;
        }

        return {
          tier,
          has,
          pickMat,
          addBox,
          addCylinder,
          addPrism,
          addWedge,
          addLocalBox,
          addWindowBay,
          addDoor,
          addRailingSegment,
          addHVACUnit,
          finalize
        };
      }

      /* ========================================================================
       * BUILDING 1: MODERN MINIMALIST APARTMENT BLOCK (5 STORIES, ~16.65m TALL)
       * ======================================================================== */
      function buildMinimalistApartment(THREE, asm) {
        const W = 16.4;
        const D = 11.6;
        const gfH = 3.45;
        const flH = 3.1;
        const upperFloors = 4;
        const roofY = gfH + flH * upperFloors; // 15.85m
        const parapetH = 0.8; // Total height 16.65m
        const winMats = ['windowA', 'windowB', 'windowC'];

        // 1. Weathered Ground-Floor Concrete Plinth & Recessed Lobby
        asm.addBox('concreteDark', W, gfH, D, 0, gfH * 0.5, 0, { uvScale: 0.25 });
        asm.addBox('concrete', W + 0.24, 0.28, D + 0.24, 0, gfH, 0, { uvScale: 0.25 });

        // Lobby Entrance Canopy & Double Glass Lobby Door (Front +Z)
        const frontZ = D * 0.5;
        const backZ = -D * 0.5;
        asm.addDoor(0, 0, frontZ, 2.7, 2.95, 0, { style: 'lobby', double: true });
        asm.addBox('darkSteel', 4.6, 0.16, 2.2, 0, 3.18, frontZ + 1.1, { uvScale: 0 });
        asm.addBox('balconyGlass', 4.3, 0.05, 1.9, 0, 3.24, frontZ + 1.08, { uvScale: 0 });
        if (asm.has('medium')) {
          // Canopy tension rods anchored to facade
          [-1.85, 1.85].forEach((tx) => {
            asm.addBox('darkSteel', 0.04, 0.04, 1.9, tx, 3.56, frontZ + 0.85, { rx: 0.38, uvScale: 0 });
          });
          // Recessed soffit downlights under canopy
          [-1.1, 0, 1.1].forEach((lx) => {
            asm.addBox('warmLight', 0.22, 0.03, 0.22, lx, 3.09, frontZ + 1.05, { uvScale: 0 });
          });
        }

        // Ground-Floor Windows (Front & Rear) + Rear Service Door
        [-5.4, -3.0, 3.0, 5.4].forEach((wx, idx) => {
          asm.addWindowBay(wx, 1.8, frontZ, 1.8, 1.9, 0, { glassMat: winMats[idx % 3], panes: 2 });
        });
        asm.addDoor(0, 0, backZ, 1.55, 2.35, Math.PI, { style: 'service', double: false });
        [-5.4, -2.8, 2.8, 5.4].forEach((wx, idx) => {
          asm.addWindowBay(wx, 1.8, backZ, 1.85, 1.85, Math.PI, { glassMat: winMats[(idx + 1) % 3], panes: 2 });
        });

        // 2. Upper 4 Stories Light Stucco Core
        const upperH = flH * upperFloors;
        asm.addBox('stucco', W, upperH, D, 0, gfH + upperH * 0.5, 0, { uvScale: 0.22 });

        // 3. Crisp Horizontal Concrete Balcony Ledges, Railings & Recessed Windows
        const balDepth = 1.25;
        for (let f = 0; f < upperFloors; f++) {
          const floorY = gfH + f * flH;
          const winY = floorY + 1.55;

          // Front & Back crisp projecting horizontal balcony slabs
          asm.addBox('concrete', W + 0.16, 0.22, balDepth, 0, floorY + 0.04, frontZ + balDepth * 0.5, { uvScale: 0.25 });
          asm.addBox('concrete', W + 0.16, 0.22, balDepth * 0.82, 0, floorY + 0.04, backZ - balDepth * 0.41, { uvScale: 0.25 });

          // Front balcony railing with divider panels
          const fRailZ = frontZ + balDepth - 0.08;
          asm.addRailingSegment(-W * 0.5 + 0.06, fRailZ, W * 0.5 - 0.06, fRailZ, floorY + 0.15, 1.05, { glass: true });
          asm.addRailingSegment(-W * 0.5 + 0.06, frontZ + 0.02, -W * 0.5 + 0.06, fRailZ, floorY + 0.15, 1.05, { glass: true });
          asm.addRailingSegment(W * 0.5 - 0.06, frontZ + 0.02, W * 0.5 - 0.06, fRailZ, floorY + 0.15, 1.05, { glass: true });

          // Rear balcony railing
          const bRailZ = backZ - balDepth * 0.82 + 0.08;
          asm.addRailingSegment(-W * 0.5 + 0.06, bRailZ, W * 0.5 - 0.06, bRailZ, floorY + 0.15, 1.05, { glass: false });
          asm.addRailingSegment(-W * 0.5 + 0.06, backZ - 0.02, -W * 0.5 + 0.06, bRailZ, floorY + 0.15, 1.05, { glass: false });
          asm.addRailingSegment(W * 0.5 - 0.06, backZ - 0.02, W * 0.5 - 0.06, bRailZ, floorY + 0.15, 1.05, { glass: false });

          // Balcony privacy divider blades (medium+)
          if (asm.has('medium')) {
            [-2.6, 2.6].forEach((dx) => {
              asm.addBox('concrete', 0.14, flH - 0.22, balDepth - 0.08, dx, floorY + flH * 0.5, frontZ + balDepth * 0.5, { uvScale: 0.25 });
            });
          }

          // Front & Back Window Bays (wide glazed terrace doors + bedroom windows)
          [-5.4, 0, 5.4].forEach((wx, idx) => {
            asm.addWindowBay(wx, winY - 0.1, frontZ, 3.1, 2.35, 0, {
              glassMat: winMats[(f + idx) % 3],
              panes: 3
            });
            asm.addWindowBay(wx, winY - 0.05, backZ, 2.9, 2.2, Math.PI, {
              glassMat: winMats[(f + idx + 1) % 3],
              panes: 3
            });
          });

          // Side Elevation Windows (Left & Right)
          [-2.8, 2.8].forEach((sz, sIdx) => {
            asm.addWindowBay(W * 0.5, winY, sz, 2.2, 1.75, Math.PI * 0.5, {
              glassMat: winMats[(f + sIdx) % 3],
              panes: 2
            });
            asm.addWindowBay(-W * 0.5, winY, sz, 2.2, 1.75, -Math.PI * 0.5, {
              glassMat: winMats[(f + sIdx + 2) % 3],
              panes: 2
            });
          });
        }

        // 4. Flat Roof with Low Parapet Wall, Stair Bulkhead & HVAC Clutter
        asm.addBox('roofMembrane', W - 0.4, 0.12, D - 0.4, 0, roofY + 0.06, 0, { uvScale: 0.18 });
        // Perimeter parapet walls
        const pt = 0.34;
        asm.addBox('concrete', W + 0.1, parapetH, pt, 0, roofY + parapetH * 0.5, frontZ - pt * 0.5, { uvScale: 0.25 });
        asm.addBox('concrete', W + 0.1, parapetH, pt, 0, roofY + parapetH * 0.5, backZ + pt * 0.5, { uvScale: 0.25 });
        asm.addBox('concrete', pt, parapetH, D - pt * 2, -W * 0.5 + pt * 0.5, roofY + parapetH * 0.5, 0, { uvScale: 0.25 });
        asm.addBox('concrete', pt, parapetH, D - pt * 2, W * 0.5 - pt * 0.5, roofY + parapetH * 0.5, 0, { uvScale: 0.25 });

        if (asm.has('medium')) {
          // Galvanized parapet coping cap
          asm.addBox('zincMetal', W + 0.18, 0.07, pt + 0.08, 0, roofY + parapetH + 0.03, frontZ - pt * 0.5, { uvScale: 0 });
          asm.addBox('zincMetal', W + 0.18, 0.07, pt + 0.08, 0, roofY + parapetH + 0.03, backZ + pt * 0.5, { uvScale: 0 });
          asm.addBox('zincMetal', pt + 0.08, 0.07, D, -W * 0.5 + pt * 0.5, roofY + parapetH + 0.03, 0, { uvScale: 0 });
          asm.addBox('zincMetal', pt + 0.08, 0.07, D, W * 0.5 - pt * 0.5, roofY + parapetH + 0.03, 0, { uvScale: 0 });
        }

        // Rooftop Stairwell Bulkhead + Service Door
        asm.addBox('concrete', 3.4, 2.35, 3.0, -4.2, roofY + 1.18, -1.6, { uvScale: 0.25 });
        asm.addBox('zincMetal', 3.55, 0.1, 3.15, -4.2, roofY + 2.4, -1.6, { uvScale: 0 });
        asm.addDoor(-4.2, roofY + 0.08, -0.1, 1.05, 2.05, 0, { style: 'service', double: false });

        // Rooftop HVAC Units
        asm.addHVACUnit(3.4, roofY + 0.12, -1.2, 2.5, 1.15, 1.65, 0);
        asm.addHVACUnit(3.4, roofY + 0.12, 1.5, 2.1, 0.95, 1.35, Math.PI * 0.5);

        if (asm.has('high')) {
          // Roof vents & satellite/comms mast
          asm.addCylinder('zincMetal', 0.18, 0.2, 0.85, 0.2, roofY + 0.5, -3.2, { segs: 10 });
          asm.addCylinder('zincMetal', 0.18, 0.2, 0.85, 1.2, roofY + 0.5, -3.2, { segs: 10 });
          asm.addCylinder('darkSteel', 0.04, 0.05, 2.2, -5.6, roofY + 3.4, -2.6, { segs: 8 });
        }
      }

      /* ========================================================================
       * BUILDING 2: URBAN BRICK & GLASS MID-RISE (4 STORIES, ~13.9m TALL)
       * ======================================================================== */
      function buildBrickTownhouse(THREE, asm) {
        const W = 14.2;
        const D = 11.4;
        const gfH = 3.4;
        const flH = 3.15;
        const upperFloors = 3;
        const roofY = gfH + flH * upperFloors; // 12.85m
        const parapetH = 1.05; // Total height 13.9m
        const winMats = ['windowA', 'windowB', 'windowC'];

        const stoneMat = asm.pickMat('stoneBase', 'stoneBaseLow');
        const brickMat = asm.pickMat('brick', 'brickLow');

        // 1. Stone-Trimmed Ground Floor Plinth Base
        asm.addBox(stoneMat, W + 0.18, gfH, D + 0.18, 0, gfH * 0.5, 0, { uvScale: 0.26 });
        asm.addBox('concreteWarm', W + 0.42, 0.26, D + 0.42, 0, gfH + 0.04, 0, { uvScale: 0.25 });

        const baseFrontZ = (D + 0.18) * 0.5;
        const baseBackZ = -(D + 0.18) * 0.5;

        // Ground-Floor Recessed Townhouse Entry Door (Front)
        asm.addBox('concreteDark', 2.6, 0.22, 0.72, -1.55, 0.11, baseFrontZ + 0.34, { uvScale: 0.3 });
        asm.addDoor(-1.55, 0.18, baseFrontZ, 2.05, 2.68, 0, { style: 'wood', double: true });

        // Ground Floor Tall Dark-Framed Windows (Front & Back)
        [-4.65, 1.55, 4.65].forEach((wx, idx) => {
          asm.addWindowBay(wx, 1.82, baseFrontZ, 1.95, 2.15, 0, {
            glassMat: winMats[idx % 3],
            sillMat: 'concreteWarm',
            lintel: true,
            panes: 2
          });
        });
        // Rear Ground Floor Door & Windows
        asm.addDoor(-1.55, 0, baseBackZ, 1.5, 2.35, Math.PI, { style: 'service', double: false });
        [-4.65, 1.55, 4.65].forEach((wx, idx) => {
          asm.addWindowBay(wx, 1.82, baseBackZ, 1.95, 2.1, Math.PI, {
            glassMat: winMats[(idx + 1) % 3],
            sillMat: 'concreteWarm',
            lintel: true,
            panes: 2
          });
        });

        // 2. Upper 3 Stories Warm Muted Red-Brown Brick Volume
        const upperH = flH * upperFloors;
        asm.addBox(brickMat, W, upperH, D, 0, gfH + upperH * 0.5, 0, { uvScale: 0.32 });

        // Stone cornice band beneath roof parapet
        asm.addBox('concreteWarm', W + 0.32, 0.24, D + 0.32, 0, roofY, 0, { uvScale: 0.25 });

        // 3. Tall Dark-Framed Window Bays & Narrow Juliette Balconies
        const frontZ = D * 0.5;
        const backZ = -D * 0.5;
        const sideX = W * 0.5;
        const frontCols = [-4.65, -1.55, 1.55, 4.65];

        for (let f = 0; f < upperFloors; f++) {
          const floorY = gfH + f * flH;
          const winY = floorY + 1.55;

          frontCols.forEach((wx, cIdx) => {
            // Front tall French-window bay + Juliette balcony
            asm.addWindowBay(wx, winY, frontZ, 1.92, 2.35, 0, {
              glassMat: winMats[(f + cIdx) % 3],
              sillMat: 'concreteWarm',
              lintel: true,
              panes: 2
            });

            // Narrow Juliette balcony ledge & dark steel rail
            if (asm.has('medium')) {
              const jW = 2.15;
              const jD = 0.44;
              const jY = floorY + 0.34;
              asm.addBox('concreteWarm', jW, 0.12, jD, wx, jY, frontZ + jD * 0.5, { uvScale: 0.3 });
              asm.addRailingSegment(wx - jW * 0.48, frontZ + jD - 0.04, wx + jW * 0.48, frontZ + jD - 0.04, jY + 0.06, 0.96, {
                pickets: true
              });
              asm.addRailingSegment(wx - jW * 0.48, frontZ + 0.02, wx - jW * 0.48, frontZ + jD - 0.04, jY + 0.06, 0.96);
              asm.addRailingSegment(wx + jW * 0.48, frontZ + 0.02, wx + jW * 0.48, frontZ + jD - 0.04, jY + 0.06, 0.96);
            } else {
              // Simplified Low-LOD Juliette guard bar
              asm.addBox('darkSteel', 2.0, 0.06, 0.16, wx, floorY + 1.18, frontZ + 0.14, { uvScale: 0 });
            }

            // Rear elevation windows
            asm.addWindowBay(wx, winY, backZ, 1.85, 2.1, Math.PI, {
              glassMat: winMats[(f + cIdx + 2) % 3],
              sillMat: 'concreteWarm',
              lintel: true,
              panes: 2
            });
          });

          // Side elevation windows
          [-2.6, 2.6].forEach((sz, sIdx) => {
            asm.addWindowBay(sideX, winY, sz, 1.75, 2.1, Math.PI * 0.5, {
              glassMat: winMats[(f + sIdx) % 3],
              sillMat: 'concreteWarm',
              lintel: true,
              panes: 2
            });
            asm.addWindowBay(-sideX, winY, sz, 1.75, 2.1, -Math.PI * 0.5, {
              glassMat: winMats[(f + sIdx + 2) % 3],
              sillMat: 'concreteWarm',
              lintel: true,
              panes: 2
            });
          });
        }

        // 4. Exterior Corner Downpipes
        const dpCoords = [
          [-W * 0.5 - 0.08, frontZ + 0.06],
          [W * 0.5 + 0.08, frontZ + 0.06],
          [-W * 0.5 - 0.08, backZ - 0.06],
          [W * 0.5 + 0.08, backZ - 0.06]
        ];
        dpCoords.forEach(([dx, dz]) => {
          asm.addCylinder('copperPipe', 0.065, 0.065, roofY - 0.2, dx, (roofY - 0.2) * 0.5 + 0.2, dz, { segs: 8 });
          if (asm.has('medium')) {
            for (let cy = 2.0; cy < roofY; cy += 3.1) {
              asm.addBox('darkSteel', 0.18, 0.06, 0.18, dx, cy, dz, { uvScale: 0 });
            }
          }
          if (asm.has('high')) {
            asm.addBox('copperPipe', 0.24, 0.28, 0.24, dx, roofY - 0.2, dz, { uvScale: 0 });
          }
        });

        // 5. Roof Parapet, Rooftop Terrace Decking, Safety Railing & Access Penthouse
        asm.addBox('roofMembrane', W - 0.4, 0.12, D - 0.4, 0, roofY + 0.06, 0, { uvScale: 0.2 });
        const pt = 0.36;
        asm.addBox(brickMat, W, 0.65, pt, 0, roofY + 0.325, frontZ - pt * 0.5, { uvScale: 0.32 });
        asm.addBox(brickMat, W, 0.65, pt, 0, roofY + 0.325, backZ + pt * 0.5, { uvScale: 0.32 });
        asm.addBox(brickMat, pt, 0.65, D - pt * 2, -sideX + pt * 0.5, roofY + 0.325, 0, { uvScale: 0.32 });
        asm.addBox(brickMat, pt, 0.65, D - pt * 2, sideX - pt * 0.5, roofY + 0.325, 0, { uvScale: 0.32 });

        // Stone parapet coping
        asm.addBox('concreteWarm', W + 0.14, 0.1, pt + 0.08, 0, roofY + 0.69, frontZ - pt * 0.5, { uvScale: 0.3 });
        asm.addBox('concreteWarm', W + 0.14, 0.1, pt + 0.08, 0, roofY + 0.69, backZ + pt * 0.5, { uvScale: 0.3 });
        asm.addBox('concreteWarm', pt + 0.08, 0.1, D, -sideX + pt * 0.5, roofY + 0.69, 0, { uvScale: 0.3 });
        asm.addBox('concreteWarm', pt + 0.08, 0.1, D, sideX - pt * 0.5, roofY + 0.69, 0, { uvScale: 0.3 });

        // Small Rooftop Terrace Timber Deck + Perimeter Railing
        asm.addBox(asm.pickMat('timber', 'timberLow'), 7.2, 0.1, 5.2, 2.2, roofY + 0.16, 1.6, { uvScale: 0.35 });
        asm.addRailingSegment(-sideX + 0.3, frontZ - 0.3, sideX - 0.3, frontZ - 0.3, roofY + 0.74, 0.36);
        asm.addRailingSegment(sideX - 0.3, frontZ - 0.3, sideX - 0.3, -1.6, roofY + 0.74, 0.36);
        asm.addRailingSegment(-1.8, -1.6, sideX - 0.3, -1.6, roofY + 0.16, 0.94);

        // Rooftop Stair Penthouse + Brick Vent Chimney
        asm.addBox('charcoal', 3.2, 2.25, 3.0, -3.8, roofY + 1.15, -2.2, { uvScale: 0.25 });
        asm.addDoor(-2.2, roofY + 0.1, -2.2, 1.05, 2.0, Math.PI * 0.5, { style: 'lobby', double: false });
        asm.addBox(brickMat, 1.1, 1.55, 0.85, 4.4, roofY + 0.8, -3.4, { uvScale: 0.32 });
        if (asm.has('medium')) {
          asm.addBox('concreteWarm', 1.24, 0.1, 0.98, 4.4, roofY + 1.6, -3.4, { uvScale: 0.3 });
          asm.addHVACUnit(1.2, roofY + 0.12, -3.4, 1.8, 0.95, 1.25, 0);
        }
      }

      /* ========================================================================
       * BUILDING 3: STEPPED TERRACE MODERN RESIDENCE (5 STORIES, ~16.4m TALL)
       * ======================================================================== */
      function buildSteppedTerraceResidence(THREE, asm) {
        const W = 16.0;
        const D = 12.6;
        const gfH = 3.4;
        const flH = 3.1;
        const winMats = ['windowA', 'windowB', 'windowC'];
        const timberMat = asm.pickMat('timber', 'timberLow');

        // 1. Lower 3 Stories Main Stacked Volume (Floors 1-3: height 9.6m)
        const baseH = gfH + flH * 2;
        asm.addBox('concreteDark', W + 0.1, 0.65, D + 0.1, 0, 0.325, 0, { uvScale: 0.25 });
        asm.addBox('charcoal', W, baseH - 0.65, D, 0, 0.65 + (baseH - 0.65) * 0.5, 0, { uvScale: 0.22 });

        const frontZ = D * 0.5;
        const backZ = -D * 0.5;

        // Warm Timber-Slat Accent Panels on Lower Facade
        asm.addBox(timberMat, 4.4, baseH - 0.8, 0.16, -4.6, 0.65 + (baseH - 0.8) * 0.5, frontZ + 0.05, { uvScale: 0.32 });
        asm.addBox(timberMat, 3.6, baseH - 0.8, 0.16, 5.2, 0.65 + (baseH - 0.8) * 0.5, frontZ + 0.05, { uvScale: 0.32 });
        asm.addBox(timberMat, 0.16, baseH - 0.8, 4.6, W * 0.5 + 0.05, 0.65 + (baseH - 0.8) * 0.5, 1.4, { uvScale: 0.32 });

        // Ground-Floor Wide Sliding Entrance Door & Concrete Entry Canopy
        asm.addDoor(0.3, 0, frontZ, 3.2, 2.85, 0, { style: 'sliding', double: true });
        asm.addBox('concrete', 4.8, 0.22, 1.85, 0.3, 3.15, frontZ + 0.9, { uvScale: 0.25 });
        asm.addWindowBay(-4.6, 1.85, frontZ + 0.1, 2.8, 2.1, 0, { glassMat: 'windowC', panes: 2 });
        asm.addWindowBay(5.2, 1.85, frontZ + 0.1, 2.4, 2.1, 0, { glassMat: 'windowA', panes: 2 });

        // Rear Ground Service Door & Windows
        asm.addDoor(-3.6, 0, backZ, 1.5, 2.35, Math.PI, { style: 'service', double: false });
        [1.2, 5.0].forEach((wx, idx) => {
          asm.addWindowBay(wx, 1.85, backZ, 2.8, 2.0, Math.PI, { glassMat: winMats[idx % 3], panes: 2 });
        });

        // Floors 2 & 3 Crisp Floor-Edge Trim + Wide Glass Sliding Doors
        for (let f = 1; f <= 2; f++) {
          const fy = gfH + (f - 1) * flH;
          asm.addBox('concrete', W + 0.24, 0.22, D + 0.24, 0, fy, 0, { uvScale: 0.25 });

          // Front wide sliding glass openings
          asm.addWindowBay(-4.6, fy + 1.52, frontZ + 0.1, 3.0, 2.35, 0, { glassMat: winMats[f % 3], panes: 3 });
          asm.addWindowBay(0.3, fy + 1.52, frontZ, 3.4, 2.35, 0, { glassMat: winMats[(f + 1) % 3], panes: 3 });
          asm.addWindowBay(5.2, fy + 1.52, frontZ + 0.1, 2.5, 2.35, 0, { glassMat: winMats[(f + 2) % 3], panes: 2 });

          // Rear & Side windows
          [-4.8, 0.2, 4.8].forEach((wx, idx) => {
            asm.addWindowBay(wx, fy + 1.55, backZ, 2.9, 2.1, Math.PI, { glassMat: winMats[(f + idx) % 3], panes: 3 });
          });
          [-2.8, 2.2].forEach((sz, idx) => {
            asm.addWindowBay(W * 0.5 + (sz > 0 ? 0.1 : 0), fy + 1.55, sz, 2.6, 2.1, Math.PI * 0.5, {
              glassMat: winMats[(f + idx + 1) % 3],
              panes: 2
            });
            asm.addWindowBay(-W * 0.5, fy + 1.55, sz, 2.6, 2.1, -Math.PI * 0.5, {
              glassMat: winMats[(f + idx) % 3],
              panes: 2
            });
          });
        }

        // 2. Floor 4 — Stepped-Back Terrace Level (13.4m x 10.0m, shifted back-left)
        const f4Y = baseH;
        const f4W = 13.4;
        const f4D = 10.0;
        const f4X = -1.1;
        const f4Z = -1.1;

        asm.addBox('concrete', W + 0.28, 0.24, D + 0.28, 0, f4Y, 0, { uvScale: 0.25 });
        asm.addBox('roofMembrane', W - 0.3, 0.08, D - 0.3, 0, f4Y + 0.14, 0, { uvScale: 0.22 });
        asm.addBox('charcoal', f4W, flH, f4D, f4X, f4Y + flH * 0.5, f4Z, { uvScale: 0.22 });
        // Timber slat accent panel on Floor 4
        asm.addBox(timberMat, 3.8, flH - 0.25, 0.16, f4X + 4.4, f4Y + flH * 0.5, f4Z + f4D * 0.5 + 0.05, { uvScale: 0.32 });

        // Floor 4 Open Terrace Timber Deck + Wrap-Around Glass Railings
        asm.addBox(timberMat, W - 0.6, 0.08, 2.1, 0, f4Y + 0.16, frontZ - 1.15, { uvScale: 0.35 });
        asm.addRailingSegment(-W * 0.5 + 0.12, frontZ - 0.1, W * 0.5 - 0.12, frontZ - 0.1, f4Y + 0.14, 1.05, { glass: true });
        asm.addRailingSegment(W * 0.5 - 0.1, frontZ - 0.1, W * 0.5 - 0.1, -D * 0.5 + 0.12, f4Y + 0.14, 1.05, { glass: true });

        // Floor 4 Wide Sliding Terrace Doors
        asm.addWindowBay(f4X - 3.2, f4Y + 1.5, f4Z + f4D * 0.5, 4.2, 2.4, 0, { glassMat: 'windowA', panes: 3 });
        asm.addWindowBay(f4X + 1.6, f4Y + 1.5, f4Z + f4D * 0.5, 3.6, 2.4, 0, { glassMat: 'windowC', panes: 3 });
        asm.addWindowBay(f4X + f4W * 0.5, f4Y + 1.5, f4Z + 1.0, 3.8, 2.35, Math.PI * 0.5, { glassMat: 'windowB', panes: 3 });
        asm.addWindowBay(f4X - 2.4, f4Y + 1.5, f4Z - f4D * 0.5, 3.6, 2.1, Math.PI, { glassMat: 'windowB', panes: 3 });
        asm.addWindowBay(f4X + 2.8, f4Y + 1.5, f4Z - f4D * 0.5, 3.4, 2.1, Math.PI, { glassMat: 'windowA', panes: 2 });

        // 3. Floor 5 — Recessed Penthouse Volume (10.6m x 7.8m)
        const f5Y = f4Y + flH; // 12.7m
        const f5W = 10.6;
        const f5D = 7.8;
        const f5X = -1.6;
        const f5Z = -1.6;
        const roofY = f5Y + flH; // 15.8m

        asm.addBox('concrete', f4W + 0.24, 0.24, f4D + 0.24, f4X, f5Y, f4Z, { uvScale: 0.25 });
        asm.addBox('charcoal', f5W, flH, f5D, f5X, f5Y + flH * 0.5, f5Z, { uvScale: 0.22 });
        asm.addBox(timberMat, 3.4, flH - 0.2, 0.16, f5X - 3.2, f5Y + flH * 0.5, f5Z + f5D * 0.5 + 0.05, { uvScale: 0.32 });

        // Upper Terrace Railings around Floor 5
        const f4Front = f4Z + f4D * 0.5 - 0.1;
        const f4Right = f4X + f4W * 0.5 - 0.1;
        asm.addRailingSegment(f4X - f4W * 0.5 + 0.12, f4Front, f4Right, f4Front, f5Y + 0.12, 1.02, { glass: true });
        asm.addRailingSegment(f4Right, f4Front, f4Right, f4Z - f4D * 0.5 + 0.12, f5Y + 0.12, 1.02, { glass: true });

        // Penthouse Panoramic Sliding Doors
        asm.addWindowBay(f5X + 1.4, f5Y + 1.5, f5Z + f5D * 0.5, 5.2, 2.4, 0, { glassMat: 'officeGlass', panes: 4 });
        asm.addWindowBay(f5X + f5W * 0.5, f5Y + 1.5, f5Z + 0.4, 4.4, 2.35, Math.PI * 0.5, { glassMat: 'windowC', panes: 3 });
        asm.addWindowBay(f5X, f5Y + 1.5, f5Z - f5D * 0.5, 4.8, 2.1, Math.PI, { glassMat: 'windowA', panes: 3 });

        // 4. Penthouse Roof + Angled Rooftop Solar Panel Array (Total ~16.4m)
        asm.addBox('concrete', f5W + 0.3, 0.26, f5D + 0.3, f5X, roofY + 0.06, f5Z, { uvScale: 0.25 });
        asm.addBox('roofMembrane', f5W - 0.3, 0.08, f5D - 0.3, f5X, roofY + 0.2, f5Z, { uvScale: 0.22 });

        // Low dark parapet trim around penthouse roof
        const rParH = 0.42;
        asm.addBox('charcoal', f5W, rParH, 0.24, f5X, roofY + 0.2 + rParH * 0.5, f5Z + f5D * 0.5 - 0.12, { uvScale: 0 });
        asm.addBox('charcoal', f5W, rParH, 0.24, f5X, roofY + 0.2 + rParH * 0.5, f5Z - f5D * 0.5 + 0.12, { uvScale: 0 });
        asm.addBox('charcoal', 0.24, rParH, f5D, f5X - f5W * 0.5 + 0.12, roofY + 0.2 + rParH * 0.5, f5Z, { uvScale: 0 });
        asm.addBox('charcoal', 0.24, rParH, f5D, f5X + f5W * 0.5 - 0.12, roofY + 0.2 + rParH * 0.5, f5Z, { uvScale: 0 });

        // Rooftop Solar Panel Array (2 neat rows of angled PV racks)
        const solarRows = [f5Z - 1.5, f5Z + 1.3];
        const solarCols = [f5X - 2.6, f5X + 0.1, f5X + 2.8];
        solarRows.forEach((sz) => {
          solarCols.forEach((sx) => {
            // Angled solar module
            asm.addBox('solarPanel', 2.3, 0.06, 1.55, sx, roofY + 0.62, sz, { rx: 0.34, uvScale: 0 });
            if (asm.has('medium')) {
              // Dark steel rack struts
              asm.addBox('darkSteel', 0.06, 0.58, 0.06, sx - 0.85, roofY + 0.45, sz - 0.55, { uvScale: 0 });
              asm.addBox('darkSteel', 0.06, 0.58, 0.06, sx + 0.85, roofY + 0.45, sz - 0.55, { uvScale: 0 });
              asm.addBox('darkSteel', 0.06, 0.26, 0.06, sx - 0.85, roofY + 0.29, sz + 0.55, { uvScale: 0 });
              asm.addBox('darkSteel', 0.06, 0.26, 0.06, sx + 0.85, roofY + 0.29, sz + 0.55, { uvScale: 0 });
            }
          });
        });

        if (asm.has('high')) {
          asm.addHVACUnit(f5X - 3.6, roofY + 0.22, f5Z - 2.7, 1.5, 0.72, 1.0, 0);
        }
      }

      /* ========================================================================
       * BUILDING 4: CORNER MIXED-USE RESIDENTIAL (5 STORIES, ~18.7m TALL)
       * ======================================================================== */
      function buildCornerMixedUse(THREE, asm) {
        const gfH = 4.0;
        const flH = 3.2;
        const upperFloors = 4;
        const upperH = upperFloors * flH; // 12.8m
        const roofY = gfH + upperH; // 16.8m
        const winMats = ['windowA', 'windowB', 'windowC'];

        // Chamfered L-shaped corner footprint (16m wide x 14m deep)
        // Front (+Z = +7), Right (+X = +8), Chamfered Street Corner (+4,+7)->(+8,+3)
        // Rear inner courtyard cut out at back-left
        const outerPoly = [
          [-8.0, 7.0],
          [ 4.2, 7.0],
          [ 8.0, 3.2],
          [ 8.0, -7.0],
          [ 0.4, -7.0],
          [ 0.4, -0.6],
          [-8.0, -0.6]
        ];

        // 1. Ground-Floor Storefront / Cafe Base
        asm.addPrism('concreteDark', 'corner_gf', outerPoly, gfH, 0);

        // Storefront Signage Fascia Band + Cornice separating retail from apartments
        asm.addPrism('signBand', 'corner_fascia', outerPoly, 0.62, gfH - 0.68);
        asm.addPrism('concreteWarm', 'corner_belt', outerPoly, 0.24, gfH - 0.06);

        // Front Street Storefront Display Windows & Awnings (z = +7.0)
        [-5.2, -1.6, 1.8].forEach((wx) => {
          asm.addWindowBay(wx, 1.75, 7.0, 2.8, 2.75, 0, {
            glassMat: 'storefrontGlass',
            sillMat: 'concreteDark',
            panes: 2
          });
          // Striped sloped fabric cafe awning
          asm.addBox('awning', 3.0, 0.08, 1.35, wx, 3.16, 7.62, { rx: 0.34, uvScale: 0.5 });
          if (asm.has('medium')) {
            asm.addBox('darkSteel', 3.02, 0.14, 0.04, wx, 2.9, 8.24, { uvScale: 0 });
          }
        });

        // Right Street Storefront Display Windows & Awnings (x = +8.0)
        [0.4, -2.8, -5.4].forEach((wz) => {
          const bw = wz < -4 ? 2.0 : 2.6;
          asm.addWindowBay(8.0, 1.75, wz, bw, 2.75, Math.PI * 0.5, {
            glassMat: 'storefrontGlass',
            sillMat: 'concreteDark',
            panes: 2
          });
          asm.addBox('awning', 1.35, 0.08, bw + 0.16, 8.62, 3.16, wz, { rz: -0.34, uvScale: 0.5 });
        });

        // Chamfered Corner Main Cafe Entrance Door (center at x = 6.1, z = 5.1, facing 45 deg)
        const chamX = 6.1;
        const chamZ = 5.1;
        const chamRy = Math.PI * 0.25;
        asm.addDoor(chamX, 0, chamZ, 2.6, 2.95, chamRy, { style: 'cafe', double: true });
        asm.addBox('darkSteel', 3.4, 0.14, 1.45, chamX + 0.52, 3.18, chamZ + 0.52, { ry: chamRy, uvScale: 0 });
        if (asm.has('medium')) {
          asm.addBox('warmLight', 1.8, 0.03, 0.25, chamX + 0.48, 3.1, chamZ + 0.48, { ry: chamRy, uvScale: 0 });
        }

        // Rear Courtyard Ground Service Doors & Utility Louvers
        asm.addDoor(-4.2, 0, -0.6, 1.4, 2.3, Math.PI, { style: 'service', double: false });
        asm.addBox('hvacLouver', 2.2, 1.4, 0.1, 0.36, 2.1, -3.8, { ry: -Math.PI * 0.5, uvScale: 0.4 });
        asm.addDoor(4.2, 0, -7.0, 1.4, 2.3, Math.PI, { style: 'service', double: false });

        // 2. Upper 4 Stories Uniform Modern Residential Massing (Floors 2-5)
        asm.addPrism('stucco', 'corner_upper', outerPoly, upperH, gfH);

        // Crisp Vertical Concrete Pilasters articulating all primary street elevations
        const pilH = gfH + upperH;
        [-7.85, -3.4, 0.1, 3.95].forEach((px) => {
          asm.addBox('concreteWarm', 0.42, pilH, 0.22, px, pilH * 0.5, 7.05, { uvScale: 0.25 });
        });
        [2.95, -1.1, -4.2, -6.85].forEach((pz) => {
          asm.addBox('concreteWarm', 0.22, pilH, 0.42, 8.05, pilH * 0.5, pz, { uvScale: 0.25 });
        });

        // Uniform Residential Windows across all 4 upper floors
        for (let f = 0; f < upperFloors; f++) {
          const fy = gfH + f * flH;
          const wy = fy + 1.6;

          // Subtle horizontal concrete stringcourse
          if (asm.has('medium')) {
            asm.addBox('concreteWarm', 12.2, 0.14, 0.16, -1.9, fy + 0.04, 7.06, { uvScale: 0.3 });
            asm.addBox('concreteWarm', 0.16, 0.14, 10.2, 8.06, fy + 0.04, -1.9, { uvScale: 0.3 });
          }

          // Front windows (+Z)
          [-5.6, -1.65, 2.0].forEach((wx, idx) => {
            asm.addWindowBay(wx, wy, 7.0, 2.35, 1.95, 0, {
              glassMat: winMats[(f + idx) % 3],
              sillMat: 'concreteWarm',
              panes: 2
            });
          });

          // Chamfered corner window bay (45 deg)
          asm.addWindowBay(chamX, wy, chamZ, 2.55, 2.05, chamRy, {
            glassMat: winMats[(f + 1) % 3],
            sillMat: 'concreteWarm',
            panes: 2
          });

          // Right windows (+X)
          [0.9, -2.65, -5.55].forEach((wz, idx) => {
            asm.addWindowBay(8.0, wy, wz, 2.15, 1.95, Math.PI * 0.5, {
              glassMat: winMats[(f + idx + 2) % 3],
              sillMat: 'concreteWarm',
              panes: 2
            });
          });

          // Left side & inner courtyard windows
          asm.addWindowBay(-8.0, wy, 3.2, 2.4, 1.9, -Math.PI * 0.5, {
            glassMat: winMats[(f + 2) % 3],
            sillMat: 'concreteWarm',
            panes: 2
          });
          [-5.2, -2.0].forEach((wx, idx) => {
            asm.addWindowBay(wx, wy, -0.6, 2.1, 1.85, Math.PI, {
              glassMat: winMats[(f + idx) % 3],
              sillMat: 'concreteWarm',
              panes: 2
            });
          });
          asm.addWindowBay(0.4, wy, -3.8, 2.2, 1.85, -Math.PI * 0.5, {
            glassMat: winMats[f % 3],
            sillMat: 'concreteWarm',
            panes: 2
          });
          asm.addWindowBay(4.2, wy, -7.0, 2.5, 1.85, Math.PI, {
            glassMat: winMats[(f + 1) % 3],
            sillMat: 'concreteWarm',
            panes: 2
          });
        }

        // 3. Flat Roof, Parapet Coping & Rooftop Water/Ventilation Housing
        asm.addPrism('roofMembrane', 'corner_roof', outerPoly, 0.12, roofY);
        asm.addPrism('concreteWarm', 'corner_parapet_trim', outerPoly, 0.72, roofY);
        // Slightly inset dark roof deck above trim so parapet reads clearly around perimeter
        const innerRoofPoly = [
          [-7.6, 6.6],
          [ 4.0, 6.6],
          [ 7.6, 3.0],
          [ 7.6, -6.6],
          [ 0.8, -6.6],
          [ 0.8, -1.0],
          [-7.6, -1.0]
        ];
        asm.addPrism('roofMembrane', 'corner_roof_inner', innerRoofPoly, 0.14, roofY + 0.06);

        // Mechanical & Ventilation Housing Penthouse on Rear-Right Wing
        asm.addBox('concrete', 4.4, 2.45, 4.6, 4.2, roofY + 1.25, -3.6, { uvScale: 0.25 });
        asm.addBox('zincMetal', 4.56, 0.1, 4.76, 4.2, roofY + 2.5, -3.6, { uvScale: 0 });
        asm.addBox('hvacLouver', 2.4, 1.25, 0.08, 4.2, roofY + 1.35, -1.28, { uvScale: 0.45 });
        asm.addDoor(2.0, roofY + 0.12, -3.6, 1.05, 2.0, -Math.PI * 0.5, { style: 'service', double: false });

        // Insulated Rooftop Water Tank on Steel Cradle beside Mechanical Housing
        const wtX = -3.8;
        const wtZ = 2.8;
        asm.addBox('darkSteel', 2.6, 0.16, 2.6, wtX, roofY + 0.72, wtZ, { uvScale: 0 });
        [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].forEach(([lx, lz]) => {
          asm.addBox('darkSteel', 0.14, 0.72, 0.14, wtX + lx, roofY + 0.36, wtZ + lz, { uvScale: 0 });
        });
        asm.addCylinder('zincMetal', 1.18, 1.18, 2.05, wtX, roofY + 0.8 + 1.025, wtZ, { segs: 16 });
        asm.addCylinder('darkSteel', 0.85, 1.2, 0.24, wtX, roofY + 2.95, wtZ, { segs: 16 });

        if (asm.has('medium')) {
          asm.addHVACUnit(3.8, roofY + 0.18, 2.6, 2.0, 1.05, 1.3, Math.PI * 0.25);
          asm.addCylinder('zincMetal', 0.12, 0.12, 4.8, 0.1, roofY + 0.42, 1.8, { rz: Math.PI * 0.5, ry: 0.45, segs: 8 });
        }
        if (asm.has('high')) {
          asm.addCylinder('zincMetal', 0.18, 0.2, 0.95, -5.8, roofY + 0.55, 4.6, { segs: 10 });
          asm.addCylinder('zincMetal', 0.18, 0.2, 0.95, -4.6, roofY + 0.55, 4.6, { segs: 10 });
          asm.addBox('darkSteel', 0.06, 2.8, 0.06, wtX + 1.24, roofY + 1.5, wtZ - 0.18, { uvScale: 0 });
          asm.addBox('darkSteel', 0.06, 2.8, 0.06, wtX + 1.24, roofY + 1.5, wtZ + 0.18, { uvScale: 0 });
        }
        if (asm.has('ultra')) {
          asm.addRailingSegment(0.8, 1.2, 6.8, 1.2, roofY + 0.2, 0.95);
        }
      }

      /* ========================================================================
       * BUILDING 5: MODERN GLASS MID-RISE OFFICE BLOCK (5 STORIES, ~19.2m TALL)
       * ======================================================================== */
      function buildGlassOfficeBlock(THREE, asm) {
        const W = 16.8;
        const D = 12.0;
        const gfH = 4.1;
        const flH = 3.35;
        const upperFloors = 4;
        const upperH = flH * upperFloors; // 13.4m
        const roofY = gfH + upperH; // 17.5m

        // 1. Recessed Corporate Lobby Ground Floor + Perimeter Structural Columns
        const lobbyW = W - 1.6;
        const lobbyD = D - 1.6;
        asm.addBox('concreteDark', W, 0.22, D, 0, 0.11, 0, { uvScale: 0.25 });
        asm.addBox('charcoal', lobbyW, gfH - 0.22, lobbyD, 0, 0.22 + (gfH - 0.22) * 0.5, 0, { uvScale: 0.22 });

        // Perimeter anodized steel/concrete colonnade columns
        const colXs = [-W * 0.5 + 0.38, -2.9, 2.9, W * 0.5 - 0.38];
        const colZs = [-D * 0.5 + 0.38, D * 0.5 - 0.38];
        colXs.forEach((cx) => {
          colZs.forEach((cz) => {
            asm.addBox('concreteDark', 0.56, gfH, 0.56, cx, gfH * 0.5, cz, { uvScale: 0.25 });
          });
        });

        // Corporate Lobby Glazed Wall, Double Sliding Doors & Cantilevered Steel Overhang
        const lobbyFrontZ = lobbyD * 0.5;
        const lobbyBackZ = -lobbyD * 0.5;
        asm.addDoor(0, 0.2, lobbyFrontZ, 3.1, 3.15, 0, { style: 'sliding', double: true });
        [-4.9, 4.9].forEach((wx) => {
          asm.addWindowBay(wx, 2.05, lobbyFrontZ, 4.4, 3.1, 0, { glassMat: 'storefrontGlass', panes: 3 });
          asm.addWindowBay(wx, 2.05, lobbyBackZ, 4.2, 2.8, Math.PI, { glassMat: 'officeGlass', panes: 3 });
        });
        asm.addDoor(0, 0.2, lobbyBackZ, 1.8, 2.5, Math.PI, { style: 'service', double: true });

        // Cantilevered Steel Entrance Overhang Canopy
        asm.addBox('darkSteel', 6.4, 0.24, 2.6, 0, 3.65, D * 0.5 + 1.15, { uvScale: 0 });
        if (asm.has('medium')) {
          asm.addBox('brushedSteel', 6.44, 0.06, 2.64, 0, 3.79, D * 0.5 + 1.15, { uvScale: 0 });
          [-2.0, 0, 2.0].forEach((lx) => {
            asm.addBox('warmLight', 0.8, 0.03, 0.22, lx, 3.52, D * 0.5 + 1.15, { uvScale: 0 });
          });
        }

        // 2. Floors 2-5 Reflective Blue-Grey Curtain-Wall Glass Tower
        asm.addBox('charcoal', W - 0.35, upperH, D - 0.35, 0, gfH + upperH * 0.5, 0, { uvScale: 0.22 });

        // Continuous Glass Curtain Wall Panels + Dark Anodized Spandrel Bands & Vertical Mullions
        const frontZ = D * 0.5;
        const backZ = -D * 0.5;
        const sideX = W * 0.5;

        for (let f = 0; f < upperFloors; f++) {
          const fy = gfH + f * flH;
          // Spandrel horizontal dark anodized aluminum band
          asm.addBox('darkSteel', W + 0.08, 0.68, D + 0.08, 0, fy + 0.34, 0, { uvScale: 0 });

          // Vision glass bands on all 4 facades
          const gH = flH - 0.72;
          const gY = fy + 0.68 + gH * 0.5;
          const fCols = 6;
          const sCols = 4;
          const fPaneW = (W - 0.4) / fCols;
          const sPaneW = (D - 0.4) / sCols;

          for (let c = 0; c < fCols; c++) {
            const px = -W * 0.5 + 0.2 + (c + 0.5) * fPaneW;
            asm.addBox('officeGlass', fPaneW - 0.14, gH, 0.06, px, gY, frontZ - 0.04, { uvScale: 0 });
            asm.addBox('officeGlass', fPaneW - 0.14, gH, 0.06, px, gY, backZ + 0.04, { uvScale: 0 });
          }
          for (let c = 0; c < sCols; c++) {
            const pz = -D * 0.5 + 0.2 + (c + 0.5) * sPaneW;
            asm.addBox('officeGlass', 0.06, gH, sPaneW - 0.14, sideX - 0.04, gY, pz, { uvScale: 0 });
            asm.addBox('officeGlass', 0.06, gH, sPaneW - 0.14, -sideX + 0.04, gY, pz, { uvScale: 0 });
          }
        }

        // Top crown spandrel band
        asm.addBox('darkSteel', W + 0.12, 0.78, D + 0.12, 0, roofY + 0.18, 0, { uvScale: 0 });

        // Continuous Vertical Curtain-Wall Mullion Fins (all tiers for iconic silhouette, finer sub-mullions on High+)
        const finStepF = asm.has('high') ? 12 : 6;
        const finStepS = asm.has('high') ? 8 : 4;
        for (let i = 0; i <= finStepF; i++) {
          const mx = -W * 0.5 + (W * i) / finStepF;
          const isMajor = i % 2 === 0 || !asm.has('high');
          const fw = isMajor ? 0.14 : 0.07;
          const fd = isMajor ? 0.2 : 0.12;
          asm.addBox('darkSteel', fw, upperH + 0.58, fd, mx, gfH + upperH * 0.5 + 0.28, frontZ + fd * 0.25, { uvScale: 0 });
          asm.addBox('darkSteel', fw, upperH + 0.58, fd, mx, gfH + upperH * 0.5 + 0.28, backZ - fd * 0.25, { uvScale: 0 });
        }
        for (let i = 0; i <= finStepS; i++) {
          const mz = -D * 0.5 + (D * i) / finStepS;
          const isMajor = i % 2 === 0 || !asm.has('high');
          const fw = isMajor ? 0.14 : 0.07;
          const fd = isMajor ? 0.2 : 0.12;
          asm.addBox('darkSteel', fd, upperH + 0.58, fw, sideX + fd * 0.25, gfH + upperH * 0.5 + 0.28, mz, { uvScale: 0 });
          asm.addBox('darkSteel', fd, upperH + 0.58, fw, -sideX - fd * 0.25, gfH + upperH * 0.5 + 0.28, mz, { uvScale: 0 });
        }

        // 3. Flat Roof, Perimeter Railings, Service Core & Twin Cooling Towers (Peak ~19.2m)
        asm.addBox('roofMembrane', W - 0.3, 0.12, D - 0.3, 0, roofY + 0.12, 0, { uvScale: 0.2 });

        // Perimeter Roof Safety Railings
        asm.addRailingSegment(-sideX + 0.25, frontZ - 0.25, sideX - 0.25, frontZ - 0.25, roofY + 0.58, 0.92);
        asm.addRailingSegment(-sideX + 0.25, backZ + 0.25, sideX - 0.25, backZ + 0.25, roofY + 0.58, 0.92);
        asm.addRailingSegment(-sideX + 0.25, frontZ - 0.25, -sideX + 0.25, backZ + 0.25, roofY + 0.58, 0.92);
        asm.addRailingSegment(sideX - 0.25, frontZ - 0.25, sideX - 0.25, backZ + 0.25, roofY + 0.58, 0.92);

        // Twin Rooftop Cooling Towers
        [-3.4, 0.4].forEach((tx) => {
          const ctY = roofY + 0.18;
          asm.addBox('zincMetal', 2.8, 1.55, 2.8, tx, ctY + 0.775, -0.6, { uvScale: 0 });
          asm.addBox('hvacLouver', 2.2, 0.95, 2.88, tx, ctY + 0.75, -0.6, { uvScale: 0.45 });
          asm.addCylinder('darkSteel', 0.98, 1.06, 0.45, tx, ctY + 1.55 + 0.225, -0.6, { segs: 16 });
          if (asm.has('high')) {
            asm.addCylinder('zincMetal', 0.22, 0.22, 0.32, tx, ctY + 1.72, -0.6, { segs: 10 });
          }
        });

        // Rooftop Elevator / Stair Core Penthouse + Service Door
        asm.addBox('concreteDark', 3.4, 2.15, 3.4, 4.6, roofY + 1.2, -0.6, { uvScale: 0.25 });
        asm.addDoor(2.9, roofY + 0.18, -0.6, 1.05, 2.0, -Math.PI * 0.5, { style: 'service', double: false });

        if (asm.has('ultra')) {
          // Connecting chilled-water roof manifold pipes between cooling towers and core
          asm.addCylinder('zincMetal', 0.14, 0.14, 6.2, 0.5, roofY + 0.46, 1.5, { rz: Math.PI * 0.5, segs: 10 });
          asm.addCylinder('zincMetal', 0.14, 0.14, 2.1, -3.4, roofY + 0.46, 0.85, { rx: Math.PI * 0.5, segs: 10 });
        }
      }

      /* ========================================================================
       * BUILDING 6: GROUND-FLOOR CAFE & STUDIO DUPLEX (2 STORIES, ~8.7m TALL)
       * ======================================================================== */
      function buildCafeStudioDuplex(THREE, asm) {
        const W = 15.4;
        const D = 10.6;
        const gfH = 3.85;
        const sfLowH = 3.1;
        const slopeRise = 1.65; // Peak ~8.7m
        const timberMat = asm.pickMat('timber', 'timberLow');
        const zincMat = asm.pickMat('zincCladding', 'zincLow');

        const frontZ = D * 0.5;
        const backZ = -D * 0.5;

        // 1. Ground-Floor Warm Wood-Clad Cafe Volume
        asm.addBox('concreteDark', W + 0.14, 0.36, D + 0.14, 0, 0.18, 0, { uvScale: 0.25 });
        asm.addBox('concreteWarm', W, gfH - 0.36, D, 0, 0.36 + (gfH - 0.36) * 0.5, 0, { uvScale: 0.25 });
        // Warm timber cladding wrapping front and partial side return of cafe frontage
        asm.addBox(timberMat, W + 0.08, gfH - 0.36, 0.14, 0, 0.36 + (gfH - 0.36) * 0.5, frontZ + 0.02, { uvScale: 0.34 });
        asm.addBox(timberMat, 0.14, gfH - 0.36, 4.2, W * 0.5 + 0.02, 0.36 + (gfH - 0.36) * 0.5, frontZ - 2.0, { uvScale: 0.34 });
        asm.addBox(timberMat, 0.14, gfH - 0.36, 4.2, -W * 0.5 - 0.02, 0.36 + (gfH - 0.36) * 0.5, frontZ - 2.0, { uvScale: 0.34 });

        // Centered Glazed Cafe Entrance Door + Wide Cafe Windows
        asm.addDoor(0, 0.04, frontZ + 0.08, 2.35, 2.75, 0, { style: 'cafe', double: true });
        [-4.55, 4.55].forEach((wx) => {
          asm.addWindowBay(wx, 1.88, frontZ + 0.08, 4.4, 2.45, 0, {
            glassMat: 'storefrontGlass',
            sillMat: 'concreteDark',
            panes: 3
          });
        });

        // Angled Terracotta & Cream Striped Fabric Cafe Awning
        asm.addBox('cafeAwning', 13.8, 0.09, 1.85, 0, 3.36, frontZ + 0.92, { rx: 0.36, uvScale: 0.45 });
        asm.addBox('darkSteel', 13.86, 0.14, 0.05, 0, 3.04, frontZ + 1.78, { uvScale: 0 });
        if (asm.has('medium')) {
          [-6.4, -2.1, 2.1, 6.4].forEach((ax) => {
            asm.addBox('darkSteel', 0.05, 0.05, 1.55, ax, 3.0, frontZ + 0.82, { rx: 0.18, uvScale: 0 });
          });
        }

        // Outdoor Seating Planter Boxes & Cafe Patio Furniture
        [-5.2, -2.5, 2.5, 5.2].forEach((px) => {
          asm.addBox('concreteWarm', 2.0, 0.62, 0.72, px, 0.31, frontZ + 2.3, { uvScale: 0.35 });
          asm.addBox('soil', 1.82, 0.06, 0.54, px, 0.6, frontZ + 2.3, { uvScale: 0 });
          asm.addBox('foliage', 1.72, 0.42, 0.46, px, 0.82, frontZ + 2.3, { uvScale: 0 });
        });
        if (asm.has('medium')) {
          [-4.2, 4.2].forEach((tx) => {
            // Compact outdoor bistro table & chairs
            asm.addCylinder('darkSteel', 0.04, 0.04, 0.72, tx, 0.36, frontZ + 1.15, { segs: 8 });
            asm.addCylinder('timber', 0.42, 0.42, 0.05, tx, 0.74, frontZ + 1.15, { segs: 12 });
            if (asm.has('high')) {
              [-0.62, 0.62].forEach((cx) => {
                asm.addBox('darkSteel', 0.38, 0.05, 0.38, tx + cx, 0.45, frontZ + 1.15, { uvScale: 0 });
                asm.addBox('darkSteel', 0.05, 0.42, 0.38, tx + cx + (cx > 0 ? 0.17 : -0.17), 0.65, frontZ + 1.15, { uvScale: 0 });
              });
            }
          });
        }

        // Side Studio Entry Door & Rear Kitchen Service Door
        asm.addDoor(W * 0.5, 0, -2.4, 1.3, 2.35, Math.PI * 0.5, { style: 'wood', double: false });
        asm.addDoor(-3.6, 0, backZ, 1.45, 2.3, Math.PI, { style: 'service', double: false });
        asm.addWindowBay(2.8, 1.95, backZ, 3.2, 1.7, Math.PI, { glassMat: 'windowB', panes: 2 });

        // 2. Second-Story Dark Standing-Seam Zinc Studio Level
        asm.addBox('darkSteel', W + 0.24, 0.2, D + 0.24, 0, gfH, 0, { uvScale: 0 });
        asm.addBox(zincMat, W, sfLowH, D, 0, gfH + sfLowH * 0.5, 0, { uvScale: 0.28 });

        // Sloped Single-Pitch Studio Roof Wedge (rises toward front +Z for tall atelier glazing)
        const wedgeY = gfH + sfLowH; // 6.95m
        asm.addWedge(zincMat, W, slopeRise, D, 0, wedgeY, 0, { uvScale: 0.28 });

        // Overhanging Sloped Standing-Seam Roof Deck Panel
        const roofAngle = Math.atan2(slopeRise, D);
        const slopeLen = Math.hypot(D, slopeRise) + 0.9;
        asm.addBox('darkSteel', W + 0.72, 0.18, slopeLen, 0, wedgeY + slopeRise * 0.5 + 0.08, 0, {
          rx: -roofAngle,
          uvScale: 0
        });

        // Second-Story Studio Windows (Front, Back, Sides)
        [-4.6, 0, 4.6].forEach((wx, idx) => {
          asm.addWindowBay(wx, gfH + 1.85, frontZ, 3.4, 2.35, 0, {
            glassMat: idx === 1 ? 'officeGlass' : 'windowA',
            sillMat: 'darkSteel',
            panes: 3
          });
        });
        [-3.8, 3.8].forEach((wx, idx) => {
          asm.addWindowBay(wx, gfH + 1.55, backZ, 3.2, 1.85, Math.PI, {
            glassMat: idx === 0 ? 'windowB' : 'windowC',
            sillMat: 'darkSteel',
            panes: 2
          });
        });
        asm.addWindowBay(W * 0.5, gfH + 1.75, 1.2, 3.2, 2.0, Math.PI * 0.5, { glassMat: 'windowC', sillMat: 'darkSteel', panes: 2 });
        asm.addWindowBay(-W * 0.5, gfH + 1.75, 1.2, 3.2, 2.0, -Math.PI * 0.5, { glassMat: 'windowA', sillMat: 'darkSteel', panes: 2 });

        // Cafe Exhaust Flue & Compact Roof Vent on Rear Slope
        if (asm.has('medium')) {
          asm.addCylinder('zincMetal', 0.22, 0.24, 1.4, -5.2, wedgeY + 0.85, -3.4, { segs: 10 });
          asm.addHVACUnit(4.6, wedgeY + 0.35, -3.0, 1.6, 0.85, 1.15, 0);
        }
      }

      /* ========================================================================
       * BUILDING 7: CONCRETE CORNER PARKING DECK (3 STORIES, ~13.4m TALL)
       * ======================================================================== */
      function buildConcreteParkingDeck(THREE, asm) {
        const W = 17.6;
        const D = 13.6;
        const flH = 3.4;
        const levels = 3;
        const deckTopY = flH * levels; // 10.2m roof parking deck
        const frontZ = D * 0.5;
        const backZ = -D * 0.5;
        const sideX = W * 0.5;

        // 1. Ground Slab & Exposed Brutalist Concrete Column Grid
        asm.addBox('asphaltRamp', W, 0.24, D, 0, 0.12, 0, { uvScale: 0.2 });

        const colXs = [-W * 0.5 + 0.42, -3.1, 2.7, W * 0.5 - 0.42];
        const colZs = [-D * 0.5 + 0.42, 0, D * 0.5 - 0.42];
        const colH = deckTopY + 1.15;

        colXs.forEach((cx, ix) => {
          colZs.forEach((cz, iz) => {
            // Skip center interior column that would block the driving aisle/ramp
            if (iz === 1 && (ix === 1 || ix === 2)) return;
            asm.addBox('concreteDark', 0.68, colH, 0.68, cx, colH * 0.5, cz, { uvScale: 0.25 });
          });
        });

        // 2. Floor Slabs & Half-Height Horizontal Concrete Safety Parapet Walls
        for (let lv = 1; lv <= levels; lv++) {
          const ly = lv * flH;
          // Deck slab (leave small internal ramp cutout impression via overlapping sloped ramp)
          asm.addBox('asphaltRamp', W - 0.3, 0.28, D - 0.3, 0, ly, 0, { uvScale: 0.2 });
          // Exposed perimeter concrete fascia beam
          asm.addBox('concrete', W + 0.08, 0.42, 0.32, 0, ly - 0.04, frontZ - 0.16, { uvScale: 0.25 });
          asm.addBox('concrete', W + 0.08, 0.42, 0.32, 0, ly - 0.04, backZ + 0.16, { uvScale: 0.25 });
          asm.addBox('concrete', 0.32, 0.42, D, -sideX + 0.16, ly - 0.04, 0, { uvScale: 0.25 });
          asm.addBox('concrete', 0.32, 0.42, D, sideX - 0.16, ly - 0.04, 0, { uvScale: 0.25 });

          // Half-height concrete safety parapet walls on each deck level (open sightline slots above!)
          const parH = 1.15;
          const parY = ly + 0.14 + parH * 0.5;
          asm.addBox('concrete', W - 0.2, parH, 0.26, 0, parY, frontZ - 0.22, { uvScale: 0.25 });
          asm.addBox('concrete', W - 0.2, parH, 0.26, 0, parY, backZ + 0.22, { uvScale: 0.25 });
          asm.addBox('concrete', 0.26, parH, D - 0.4, -sideX + 0.22, parY, 0, { uvScale: 0.25 });
          asm.addBox('concrete', 0.26, parH, D - 0.4, sideX - 0.22, parY, 0, { uvScale: 0.25 });

          // Horizontal galvanized steel crash cables / guard rails above parapets (medium+)
          if (asm.has('medium') && lv < levels) {
            asm.addBox('zincMetal', W - 0.6, 0.06, 0.06, 0, ly + 1.75, frontZ - 0.22, { uvScale: 0 });
            asm.addBox('zincMetal', W - 0.6, 0.06, 0.06, 0, ly + 1.75, backZ + 0.22, { uvScale: 0 });
            asm.addBox('zincMetal', 0.06, 0.06, D - 0.6, -sideX + 0.22, ly + 1.75, 0, { uvScale: 0 });
            asm.addBox('zincMetal', 0.06, 0.06, D - 0.6, sideX - 0.22, ly + 1.75, 0, { uvScale: 0 });
          }
        }

        // Ground-floor half-height walls on rear and sides (keeping front entry & right flank open)
        asm.addBox('concrete', W - 0.4, 1.2, 0.26, 0, 0.72, backZ + 0.22, { uvScale: 0.25 });
        asm.addBox('concrete', 0.26, 1.2, D - 0.6, -sideX + 0.22, 0.72, 0, { uvScale: 0.25 });
        asm.addBox('concrete', 5.2, 1.2, 0.26, -5.8, 0.72, frontZ - 0.22, { uvScale: 0.25 });

        // 3. Visible Interior Sloped Concrete Ramps (Level 0->1, Level 1->2, Level 2->3)
        const rampLen = 9.4;
        const rampAngle = Math.atan2(flH, rampLen);
        const rampHyp = Math.hypot(rampLen, flH);
        for (let r = 0; r < levels; r++) {
          const rz = r % 2 === 0 ? -1.8 : 1.6;
          const dir = r % 2 === 0 ? 1 : -1;
          const ry = r * flH + flH * 0.5;
          asm.addBox('asphaltRamp', rampHyp, 0.26, 3.6, -0.4, ry, rz, { rz: dir * rampAngle, uvScale: 0.22 });
          // Concrete ramp curb walls
          asm.addBox('concreteDark', rampHyp, 0.55, 0.2, -0.4, ry + 0.34, rz + 1.72, { rz: dir * rampAngle, uvScale: 0.25 });
          asm.addBox('concreteDark', rampHyp, 0.55, 0.2, -0.4, ry + 0.34, rz - 1.72, { rz: dir * rampAngle, uvScale: 0.25 });
        }

        // 4. Entry Bay Yellow-and-Black Clearance Bar & Concrete Entry Island
        const entryX = 2.6;
        asm.addBox('concreteDark', 0.85, 0.24, 3.8, entryX, 0.22, frontZ - 1.6, { uvScale: 0.3 });
        // Suspended hazard-striped height clearance beam
        asm.addBox('hazardStripe', 5.6, 0.32, 0.24, entryX, 2.75, frontZ + 0.08, { uvScale: 0 });
        if (asm.has('medium')) {
          // Suspension chains/rods & ticket dispenser kiosk
          [-2.2, 2.2].forEach((cx) => {
            asm.addBox('darkSteel', 0.04, 0.55, 0.04, entryX + cx, 3.12, frontZ + 0.08, { uvScale: 0 });
          });
          asm.addBox('darkSteel', 0.45, 1.35, 0.45, entryX, 0.92, frontZ - 0.6, { uvScale: 0 });
          asm.addBox('warmLight', 0.24, 0.16, 0.04, entryX, 1.28, frontZ - 0.36, { uvScale: 0 });
        }

        // 5. Corner Brutalist Stairwell Core Tower with Narrow Vertical Glazing (Height 13.4m)
        const stW = 3.5;
        const stD = 3.6;
        const stH = 13.4;
        const stX = sideX - stW * 0.5 + 0.22;
        const stZ = frontZ - stD * 0.5 + 0.22;

        asm.addBox('concrete', stW, stH, stD, stX, stH * 0.5, stZ, { uvScale: 0.25 });
        asm.addBox('darkSteel', stW + 0.16, 0.14, stD + 0.16, stX, stH + 0.05, stZ, { uvScale: 0 });

        // Narrow Vertical Glazing Strip up the Stairwell Tower (Front & Right)
        asm.addWindowBay(stX, 7.6, stZ + stD * 0.5, 0.82, 8.8, 0, {
          glassMat: 'officeGlass',
          sillMat: 'darkSteel',
          panes: 1
        });
        asm.addWindowBay(stX + stW * 0.5, 7.6, stZ, 0.82, 8.8, Math.PI * 0.5, {
          glassMat: 'officeGlass',
          sillMat: 'darkSteel',
          panes: 1
        });

        // Ground-floor pedestrian stair door & roof deck access door
        asm.addDoor(stX, 0.1, stZ + stD * 0.5, 1.35, 2.35, 0, { style: 'service', double: false });
        asm.addDoor(stX - stW * 0.5, deckTopY + 0.14, stZ, 1.15, 2.1, -Math.PI * 0.5, { style: 'service', double: false });

        // Rooftop Deck Light Poles (high+)
        if (asm.has('high')) {
          [[-6.2, -4.4], [-6.2, 4.4], [5.8, -4.4]].forEach(([lx, lz]) => {
            asm.addCylinder('darkSteel', 0.06, 0.09, 2.6, lx, deckTopY + 1.4, lz, { segs: 8 });
            asm.addBox('darkSteel', 0.55, 0.1, 0.28, lx, deckTopY + 2.72, lz, { uvScale: 0 });
            asm.addBox('warmLight', 0.42, 0.04, 0.18, lx, deckTopY + 2.66, lz, { uvScale: 0 });
          });
        }
      }

      /* ========================================================================
       * BUILDING 8: SMALL MODERN SUPERMARKET / RETAIL HALL (1-2 STORIES, ~7.4m)
       * ======================================================================== */
      function buildModernSupermarket(THREE, asm) {
        const W = 20.4;
        const D = 13.8;
        const wallH = 6.1;
        const parapetH = 0.7; // Main parapet 6.8m, HVAC units peak at 7.4m
        const frontZ = D * 0.5;
        const backZ = -D * 0.5;
        const sideX = W * 0.5;

        // 1. Broad Solid Precast Concrete Retail Hall Volume (great tank cover)
        asm.addBox('concreteDark', W + 0.16, 1.15, D + 0.16, 0, 0.575, 0, { uvScale: 0.25 });
        asm.addBox('concrete', W, wallH - 1.15, D, 0, 1.15 + (wallH - 1.15) * 0.5, 0, { uvScale: 0.22 });

        // Vertical precast concrete wall pilasters along long facades
        if (asm.has('medium')) {
          [-9.6, -5.8, 5.8, 9.6].forEach((px) => {
            asm.addBox('concreteWarm', 0.36, wallH, 0.16, px, wallH * 0.5, frontZ + 0.04, { uvScale: 0.25 });
          });
          [-9.6, -4.8, 0, 4.8, 9.6].forEach((px) => {
            asm.addBox('concreteWarm', 0.36, wallH, 0.16, px, wallH * 0.5, backZ - 0.04, { uvScale: 0.25 });
          });
          [-4.6, 0, 4.6].forEach((pz) => {
            asm.addBox('concreteWarm', 0.16, wallH, 0.36, sideX + 0.04, wallH * 0.5, pz, { uvScale: 0.25 });
            asm.addBox('concreteWarm', 0.16, wallH, 0.36, -sideX - 0.04, wallH * 0.5, pz, { uvScale: 0.25 });
          });
        }

        // 2. Clean Graphic Retail Fascia Signage Band (Front + Corner Returns)
        asm.addBox('retailFascia', W + 0.26, 1.18, 0.18, 0, wallH - 0.58, frontZ + 0.09, { uvScale: 0 });
        asm.addBox('retailFascia', 0.18, 1.18, 4.4, sideX + 0.09, wallH - 0.58, frontZ - 2.1, { uvScale: 0 });
        asm.addBox('retailFascia', 0.18, 1.18, 4.4, -sideX - 0.09, wallH - 0.58, frontZ - 2.1, { uvScale: 0 });

        // 3. Tall Glazed Front Entrance Vestibule with Sliding Doors
        const vestW = 6.8;
        const vestH = 4.45;
        const vestD = 1.65;
        asm.addBox('darkSteel', vestW, vestH, vestD, 0, vestH * 0.5, frontZ + vestD * 0.5, { uvScale: 0 });
        asm.addBox('concrete', vestW + 0.34, 0.24, vestD + 0.34, 0, vestH + 0.1, frontZ + vestD * 0.5 + 0.06, { uvScale: 0.25 });

        // Automatic Double Sliding Entrance Doors on Front of Vestibule
        asm.addDoor(0, 0, frontZ + vestD, 3.2, 3.25, 0, { style: 'sliding', double: true });
        [-2.35, 2.35].forEach((vx) => {
          asm.addWindowBay(vx, 2.15, frontZ + vestD, 1.45, 3.6, 0, { glassMat: 'storefrontGlass', panes: 1 });
        });
        asm.addWindowBay(vestW * 0.5, 2.15, frontZ + vestD * 0.5, 1.2, 3.6, Math.PI * 0.5, { glassMat: 'storefrontGlass', panes: 1 });
        asm.addWindowBay(-vestW * 0.5, 2.15, frontZ + vestD * 0.5, 1.2, 3.6, -Math.PI * 0.5, { glassMat: 'storefrontGlass', panes: 1 });

        // Flanking Front Display Windows & Protective Steel Bollards
        [-7.6, 7.6].forEach((wx) => {
          asm.addWindowBay(wx, 2.75, frontZ, 3.4, 2.35, 0, { glassMat: 'storefrontGlass', sillMat: 'concreteDark', panes: 3 });
        });
        if (asm.has('medium')) {
          [-4.2, -2.6, 2.6, 4.2].forEach((bx) => {
            asm.addCylinder('darkSteel', 0.09, 0.09, 0.92, bx, 0.46, frontZ + vestD + 0.85, { segs: 10 });
            if (asm.has('high')) {
              asm.addCylinder('hazardStripe', 0.095, 0.095, 0.16, bx, 0.74, frontZ + vestD + 0.85, { segs: 10 });
            }
          });
        }

        // Clerestory High Strip Windows along Side Elevations
        [-3.2, 2.8].forEach((sz) => {
          asm.addWindowBay(sideX, 4.35, sz, 3.8, 1.05, Math.PI * 0.5, { glassMat: 'windowA', sillMat: 'darkSteel', panes: 3 });
          asm.addWindowBay(-sideX, 4.35, sz, 3.8, 1.05, -Math.PI * 0.5, { glassMat: 'windowB', sillMat: 'darkSteel', panes: 3 });
        });

        // 4. Rear Steel Loading Bay Roll-Up Doors + Rubber Dock Bumper Pads
        [-4.2, 1.8].forEach((bx) => {
          // Concrete dock apron pad
          asm.addBox('concreteDark', 3.9, 0.36, 0.95, bx, 0.18, backZ - 0.46, { uvScale: 0.3 });
          // Steel roll-up door frame & ribbed sectional leaf
          asm.addBox('darkSteel', 3.45, 3.65, 0.18, bx, 0.36 + 1.825, backZ - 0.04, { uvScale: 0 });
          asm.addBox('rollupDoor', 3.15, 3.45, 0.06, bx, 0.36 + 1.725, backZ - 0.11, { uvScale: 0 });
          // Dock canopy hood
          asm.addBox('darkSteel', 3.8, 0.14, 1.05, bx, 4.18, backZ - 0.52, { uvScale: 0 });
          // Heavy black rubber dock bumper pads
          [-1.55, 1.55].forEach((ox) => {
            asm.addBox('rubberBlack', 0.24, 0.65, 0.24, bx + ox, 0.72, backZ - 0.18, { uvScale: 0 });
          });
        });
        // Rear personnel delivery door
        asm.addDoor(7.0, 0, backZ, 1.45, 2.35, Math.PI, { style: 'service', double: false });

        // 5. Flat Roof Parapet & Multiple Rooftop HVAC Units
        asm.addBox('roofMembrane', W - 0.4, 0.12, D - 0.4, 0, wallH + 0.06, 0, { uvScale: 0.18 });
        const pt = 0.32;
        asm.addBox('concrete', W + 0.1, parapetH, pt, 0, wallH + parapetH * 0.5, frontZ - pt * 0.5, { uvScale: 0.25 });
        asm.addBox('concrete', W + 0.1, parapetH, pt, 0, wallH + parapetH * 0.5, backZ + pt * 0.5, { uvScale: 0.25 });
        asm.addBox('concrete', pt, parapetH, D - pt * 2, -sideX + pt * 0.5, wallH + parapetH * 0.5, 0, { uvScale: 0.25 });
        asm.addBox('concrete', pt, parapetH, D - pt * 2, sideX - pt * 0.5, wallH + parapetH * 0.5, 0, { uvScale: 0.25 });

        // Four Rooftop HVAC Units arranged cleanly across the flat retail roof
        [[-5.8, -2.2], [-1.2, -2.2], [3.6, -2.2], [6.4, 2.2]].forEach(([hx, hz], idx) => {
          asm.addHVACUnit(hx, wallH + 0.12, hz, 2.3, 1.12, 1.55, idx % 2 === 0 ? 0 : Math.PI * 0.5);
        });
        if (asm.has('high')) {
          // Rooftop skylight curbs
          [-4.2, 1.2].forEach((sx) => {
            asm.addBox('darkSteel', 3.2, 0.26, 1.6, sx, wallH + 0.24, 2.6, { uvScale: 0 });
            asm.addBox('officeGlass', 3.0, 0.08, 1.4, sx, wallH + 0.38, 2.6, { uvScale: 0 });
          });
        }
      }

      /* ========================================================================
       * BUILDING 9: TWIN-BLOCK CONNECTED APARTMENTS (4 STORIES, ~13.8m TALL)
       * ======================================================================== */
      function buildTwinBlockApartments(THREE, asm) {
        const totalW = 18.4;
        const D = 12.4;
        const towerW = 6.8;
        const gapW = totalW - towerW * 2; // 4.8m central courtyard gap
        const towerOffset = (gapW + towerW) * 0.5; // 5.8m
        const gfH = 3.5;
        const flH = 3.15;
        const upperFloors = 3;
        const roofY = gfH + flH * upperFloors; // 12.95m
        const parapetH = 0.85; // Total height 13.8m
        const winMats = ['windowA', 'windowB', 'windowC'];

        const frontZ = D * 0.5;
        const backZ = -D * 0.5;

        // 1. Twin 4-Story Pale Beige Concrete Apartment Towers
        [-towerOffset, towerOffset].forEach((tx, tIdx) => {
          // Ground floor darker concrete plinth
          asm.addBox('concreteDark', towerW + 0.08, gfH, D + 0.08, tx, gfH * 0.5, 0, { uvScale: 0.25 });
          // Upper 3 stories pale beige precast panels
          asm.addBox('concreteBeige', towerW, flH * upperFloors, D, tx, gfH + flH * upperFloors * 0.5, 0, { uvScale: 0.24 });

          // Sheltered Ground-Floor Lobby Door inside the Central Covered Underpass
          const innerFaceX = tIdx === 0 ? tx + towerW * 0.5 + 0.04 : tx - towerW * 0.5 - 0.04;
          const innerRy = tIdx === 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
          asm.addDoor(innerFaceX, 0, 0, 2.05, 2.65, innerRy, { style: 'lobby', double: true });

          // Ground-floor Front, Back & Outer Side Windows
          asm.addWindowBay(tx - 1.4, 1.85, frontZ + 0.04, 1.9, 1.95, 0, {
            glassMat: winMats[tIdx % 3],
            frameMat: 'slateFrame',
            sillMat: 'concreteWarm',
            panes: 2
          });
          asm.addWindowBay(tx + 1.4, 1.85, frontZ + 0.04, 1.9, 1.95, 0, {
            glassMat: winMats[(tIdx + 1) % 3],
            frameMat: 'slateFrame',
            sillMat: 'concreteWarm',
            panes: 2
          });
          asm.addDoor(tx, 0, backZ - 0.04, 1.4, 2.3, Math.PI, { style: 'service', double: false });

          // Upper Floors Windows with Dark Slate Surrounds + Staggered Small Balconies
          for (let f = 0; f < upperFloors; f++) {
            const fy = gfH + f * flH;
            const wy = fy + 1.58;
            const staggerSide = (f + tIdx) % 2 === 0 ? -1 : 1;

            // Front & Rear paired bays with bold dark slate window surround frames
            [-1.55, 1.55].forEach((ox, bIdx) => {
              const wx = tx + ox;
              const isBalBay = (ox < 0 && staggerSide < 0) || (ox > 0 && staggerSide > 0);

              if (asm.has('medium')) {
                asm.addBox('slateFrame', 2.48, 2.38, 0.12, wx, wy, frontZ + 0.03, { uvScale: 0 });
                asm.addBox('slateFrame', 2.48, 2.38, 0.12, wx, wy, backZ - 0.03, { uvScale: 0 });
              }

              asm.addWindowBay(wx, wy, frontZ + 0.06, 2.15, isBalBay ? 2.25 : 2.0, 0, {
                glassMat: winMats[(f + tIdx + bIdx) % 3],
                frameMat: 'darkSteel',
                sillMat: 'slateFrame',
                panes: 2
              });
              asm.addWindowBay(wx, wy, backZ - 0.06, 2.15, !isBalBay ? 2.25 : 2.0, Math.PI, {
                glassMat: winMats[(f + tIdx + bIdx + 1) % 3],
                frameMat: 'darkSteel',
                sillMat: 'slateFrame',
                panes: 2
              });

              // Staggered cantilevered small balconies (front on balBay, rear on alternate bay)
              const bW = 2.65;
              const bD = 1.1;
              if (isBalBay) {
                asm.addBox('concreteWarm', bW, 0.18, bD, wx, fy + 0.1, frontZ + bD * 0.5, { uvScale: 0.3 });
                asm.addRailingSegment(wx - bW * 0.48, frontZ + bD - 0.06, wx + bW * 0.48, frontZ + bD - 0.06, fy + 0.19, 1.0, { glass: true });
                asm.addRailingSegment(wx - bW * 0.48, frontZ + 0.02, wx - bW * 0.48, frontZ + bD - 0.06, fy + 0.19, 1.0);
                asm.addRailingSegment(wx + bW * 0.48, frontZ + 0.02, wx + bW * 0.48, frontZ + bD - 0.06, fy + 0.19, 1.0);
              } else {
                asm.addBox('concreteWarm', bW, 0.18, bD, wx, fy + 0.1, backZ - bD * 0.5, { uvScale: 0.3 });
                asm.addRailingSegment(wx - bW * 0.48, backZ - bD + 0.06, wx + bW * 0.48, backZ - bD + 0.06, fy + 0.19, 1.0);
                asm.addRailingSegment(wx - bW * 0.48, backZ - 0.02, wx - bW * 0.48, backZ - bD + 0.06, fy + 0.19, 1.0);
                asm.addRailingSegment(wx + bW * 0.48, backZ - 0.02, wx + bW * 0.48, backZ - bD + 0.06, fy + 0.19, 1.0);
              }
            });

            // Outer side elevation windows
            const outerX = tIdx === 0 ? tx - towerW * 0.5 : tx + towerW * 0.5;
            const outerRy = tIdx === 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
            [-3.0, 3.0].forEach((sz, sIdx) => {
              if (asm.has('medium')) {
                asm.addBox('slateFrame', 0.12, 2.25, 2.35, outerX + (tIdx === 0 ? -0.03 : 0.03), wy, sz, { uvScale: 0 });
              }
              asm.addWindowBay(outerX + (tIdx === 0 ? -0.06 : 0.06), wy, sz, 2.05, 1.95, outerRy, {
                glassMat: winMats[(f + sIdx + tIdx) % 3],
                frameMat: 'darkSteel',
                sillMat: 'slateFrame',
                panes: 2
              });
            });
          }

          // Tower Flat Roof, Parapet & Rooftop Exhaust Vents
          asm.addBox('roofMembrane', towerW - 0.35, 0.12, D - 0.35, tx, roofY + 0.06, 0, { uvScale: 0.2 });
          const pt = 0.32;
          asm.addBox('concreteBeige', towerW + 0.08, parapetH, pt, tx, roofY + parapetH * 0.5, frontZ - pt * 0.5, { uvScale: 0.25 });
          asm.addBox('concreteBeige', towerW + 0.08, parapetH, pt, tx, roofY + parapetH * 0.5, backZ + pt * 0.5, { uvScale: 0.25 });
          asm.addBox('concreteBeige', pt, parapetH, D - pt * 2, tx - towerW * 0.5 + pt * 0.5, roofY + parapetH * 0.5, 0, { uvScale: 0.25 });
          asm.addBox('concreteBeige', pt, parapetH, D - pt * 2, tx + towerW * 0.5 - pt * 0.5, roofY + parapetH * 0.5, 0, { uvScale: 0.25 });

          // Rooftop exhaust vents & compact mechanical housing
          asm.addCylinder('zincMetal', 0.24, 0.28, 1.05, tx - 1.2, roofY + 0.6, -2.6, { segs: 12 });
          asm.addCylinder('zincMetal', 0.24, 0.28, 1.05, tx + 1.2, roofY + 0.6, -2.6, { segs: 12 });
          if (asm.has('medium')) {
            asm.addBox('darkSteel', 0.62, 0.08, 0.62, tx - 1.2, roofY + 1.15, -2.6, { uvScale: 0 });
            asm.addBox('darkSteel', 0.62, 0.08, 0.62, tx + 1.2, roofY + 1.15, -2.6, { uvScale: 0 });
            asm.addHVACUnit(tx, roofY + 0.12, 2.0, 2.0, 0.92, 1.35, 0);
          }
        });

        // 2. Recessed Central Glass Stairwell / Corridor Bridge (Floors 2-4) + Ground Covered Walkway Underpass
        const bridgeD = 4.6;
        const bridgeH = flH * upperFloors - 0.2;
        const bridgeY = gfH + bridgeH * 0.5;

        // Ground walkway paving slab & chamfered concrete underpass haunch brackets
        asm.addBox('concreteWarm', gapW + 0.4, 0.1, D - 1.2, 0, 0.05, 0, { uvScale: 0.25 });
        asm.addBox('concreteDark', gapW + 0.2, 0.36, bridgeD + 0.2, 0, gfH + 0.02, 0, { uvScale: 0.25 });
        // Architectural diagonal concrete underpass arch brackets
        [-1, 1].forEach((side) => {
          [-bridgeD * 0.42, bridgeD * 0.42].forEach((bz) => {
            asm.addBox('concreteDark', 1.1, 0.32, 0.48, side * (gapW * 0.5 - 0.32), gfH - 0.42, bz, {
              rz: side * 0.68,
              uvScale: 0.25
            });
          });
        });
        if (asm.has('medium')) {
          // Sheltered underpass ceiling light
          asm.addBox('warmLight', 1.6, 0.04, 0.32, 0, gfH - 0.17, 0, { uvScale: 0 });
        }

        // Recessed Central Glass Bridge Core
        asm.addBox('charcoal', gapW + 0.1, bridgeH, bridgeD - 0.28, 0, bridgeY, 0, { uvScale: 0.25 });
        asm.addBox('roofMembrane', gapW + 0.1, 0.14, bridgeD, 0, gfH + bridgeH + 0.05, 0, { uvScale: 0.2 });
        asm.addBox('darkSteel', gapW + 0.16, 0.34, bridgeD + 0.16, 0, gfH + bridgeH + 0.2, 0, { uvScale: 0 });

        // Curtain-wall glazing & dark mullions on Front & Back of the central bridge
        for (let f = 0; f < upperFloors; f++) {
          const fy = gfH + f * flH;
          asm.addBox('darkSteel', gapW + 0.14, 0.28, bridgeD + 0.08, 0, fy + 0.14, 0, { uvScale: 0 });
          asm.addBox('officeGlass', gapW - 0.24, flH - 0.34, 0.06, 0, fy + flH * 0.5 + 0.1, bridgeD * 0.5 - 0.04, { uvScale: 0 });
          asm.addBox('officeGlass', gapW - 0.24, flH - 0.34, 0.06, 0, fy + flH * 0.5 + 0.1, -bridgeD * 0.5 + 0.04, { uvScale: 0 });
        }
        // Vertical bridge mullions
        [-1.2, 0, 1.2].forEach((mx) => {
          asm.addBox('darkSteel', 0.09, bridgeH, 0.14, mx, bridgeY, bridgeD * 0.5, { uvScale: 0 });
          asm.addBox('darkSteel', 0.09, bridgeH, 0.14, mx, bridgeY, -bridgeD * 0.5, { uvScale: 0 });
        });
      }

      /* ------------------------------------------------------------------------
       * Asset Builder Registry (Expandable for Town Hall, Park, & More Buildings)
       * ------------------------------------------------------------------------ */
      const builders = {
        minimalistApartment: buildMinimalistApartment,
        brickTownhouse: buildBrickTownhouse,
        steppedTerraceResidence: buildSteppedTerraceResidence,
        cornerMixedUse: buildCornerMixedUse,
        glassOfficeBlock: buildGlassOfficeBlock,
        cafeStudioDuplex: buildCafeStudioDuplex,
        concreteParkingDeck: buildConcreteParkingDeck,
        modernSupermarket: buildModernSupermarket,
        twinBlockApartments: buildTwinBlockApartments
      };

      /**
       * Primary factory method: builds any registered asset at the requested tier.
       */
      function buildBuilding(THREE, assetId, options = {}) {
        const builder = builders[assetId];
        if (!builder) {
          throw new Error(`CityAssets: Unknown assetId "${assetId}"`);
        }
        const meta = CATALOG.find((c) => c.id === assetId) || null;
        const materialLib = options.materialLib || createMaterialLibrary(THREE, options);
        const geometryCache = options.geometryCache || createGeometryCache(THREE);
        const asm = createBuildingAssembler(THREE, {
          tier: options.tier || 'high',
          materialLib,
          geometryCache
        });

        builder(THREE, asm);
        return asm.finalize(assetId, meta);
      }

      /**
       * City-wide Instancing Compiler (for Phase 3 full-map rendering).
       * Merges an array of { id, position, rotationY, scale } placements across all
       * buildings into shared global THREE.InstancedMesh batches for 60 FPS cities.
       */
      function compileCityInstancedBatches(THREE, placements, options = {}) {
        const materialLib = options.materialLib || createMaterialLibrary(THREE, options);
        const geometryCache = options.geometryCache || createGeometryCache(THREE);
        const tier = options.tier || 'high';

        const blueprintCache = new Map();
        const detailMats = new Set([
          'balconyGlass', 'warmLight', 'brushedSteel', 'soil', 'copperPipe', 'darkSteel',
          'zincMetal', 'slateFrame', 'hvacLouver', 'solarPanel', 'timber', 'timberLow',
          'awning', 'cafeAwning', 'retailFascia', 'hazardStripe', 'rollupDoor', 'charcoal',
          'copper', 'terracotta', 'darkMetal'
        ]);
        const noShadowMats = new Set([
          'balconyGlass', 'warmLight', 'brushedSteel', 'soil', 'windowA', 'windowB', 'windowC',
          'officeGlass', 'storefrontGlass', 'copperPipe', 'darkSteel', 'zincMetal', 'slateFrame',
          'hvacLouver', 'solarPanel', 'awning', 'cafeAwning', 'retailFascia', 'hazardStripe',
          'rollupDoor', 'timber', 'timberLow', 'charcoal'
        ]);
        const allowShadows = options.castShadow !== false;

        // 2x2 spatial quadrant grid across [-250..250] cuts City building InstancedMesh draw calls 4x while preserving per-quadrant frustum & detail culling
        const QUAD_CELL = 250;
        const quadrantMap = new Map();
        const buildingSlices = placements.map(() => []);

        const worldMat = new THREE.Matrix4();
        const combinedMat = new THREE.Matrix4();
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const euler = new THREE.Euler(0, 0, 0, 'YXZ');
        const scl = new THREE.Vector3();

        const _identMat = new THREE.Matrix4();
        const mergeBlueprintByMat = (rawManifest, assetId) => {
          if (typeof mergeGeometries !== 'function' || !rawManifest.length) return rawManifest;
          const byMat = new Map();
          for (let i = 0; i < rawManifest.length; i++) {
            const e = rawManifest[i];
            if (!e || !e.geometry || !e.matrices || !e.matrices.length) continue;
            let list = byMat.get(e.matKey);
            if (!list) { list = []; byMat.set(e.matKey, list); }
            for (let m = 0; m < e.matrices.length; m++) {
              const g = e.geometry.index ? e.geometry.toNonIndexed() : e.geometry.clone();
              g.applyMatrix4(e.matrices[m]);
              if (!g.attributes.normal) g.computeVertexNormals();
              if (!g.attributes.uv) {
                const cnt = g.attributes.position.count;
                g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
              }
              for (const ak of Object.keys(g.attributes)) {
                if (ak !== 'position' && ak !== 'normal' && ak !== 'uv') g.deleteAttribute(ak);
              }
              g.morphAttributes = {};
              list.push(g);
            }
          }
          const compact = [];
          byMat.forEach((geos, matKey) => {
            if (!geos.length) return;
            const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
            if (geos.length > 1) {
              for (let j = 0; j < geos.length; j++) geos[j].dispose();
            }
            if (merged) {
              merged.computeBoundingSphere();
              compact.push({ geoKey: `${assetId}|${matKey}`, geometry: merged, matKey, matrices: [_identMat] });
            }
          });
          return compact;
        };

        placements.forEach((p, bIdx) => {
          if (!blueprintCache.has(p.id)) {
            const sample = buildBuilding(THREE, p.id, { tier, materialLib, geometryCache });
            blueprintCache.set(p.id, mergeBlueprintByMat(sample.userData.instancingManifest || [], p.id));
          }
          const manifest = blueprintCache.get(p.id);
          pos.set(p.x || 0, p.y || 0, p.z || 0);
          euler.set(0, p.rotationY || 0, 0, 'YXZ');
          quat.setFromEuler(euler);
          const s = p.scale !== undefined ? p.scale : 1;
          scl.set(s, s, s);
          worldMat.compose(pos, quat, scl);

          const qx = Math.floor(((p.x || 0) + 250) / QUAD_CELL);
          const qz = Math.floor(((p.z || 0) + 250) / QUAD_CELL);
          const qKey = qx + ',' + qz;
          let qEntry = quadrantMap.get(qKey);
          if (!qEntry) {
            qEntry = {
              qx, qz,
              cx: -250 + (qx + 0.5) * QUAD_CELL,
              cz: -250 + (qz + 0.5) * QUAD_CELL,
              radius: QUAD_CELL * 0.78,
              coreBatches: new Map(),
              detailBatches: new Map()
            };
            quadrantMap.set(qKey, qEntry);
          }

          manifest.forEach((entry) => {
            const isDetail = detailMats.has(entry.matKey);
            const targetMap = isDetail ? qEntry.detailBatches : qEntry.coreBatches;
            const key = entry.geoKey + '|' + entry.matKey;
            let gb = targetMap.get(key);
            if (!gb) {
              gb = { geometry: entry.geometry, matKey: entry.matKey, matrices: [], owners: [] };
              targetMap.set(key, gb);
            }
            const start = gb.matrices.length;
            for (let i = 0; i < entry.matrices.length; i++) {
              combinedMat.multiplyMatrices(worldMat, entry.matrices[i]);
              gb.matrices.push(combinedMat.clone());
            }
            gb.owners.push({ bIdx, start, count: entry.matrices.length });
          });
        });

        const cityGroup = new THREE.Group();
        cityGroup.name = 'CompiledCityInstanced';
        const quadrants = [];

        const buildBatchGroup = (batchMap, isDetail) => {
          const grp = new THREE.Group();
          batchMap.forEach((gb) => {
            const mat = materialLib[gb.matKey];
            if (!mat || gb.matrices.length === 0) return;
            const mesh = new THREE.InstancedMesh(gb.geometry, mat, gb.matrices.length);
            mesh.castShadow = allowShadows && !isDetail && !noShadowMats.has(gb.matKey);
            mesh.receiveShadow = true;
            mesh.frustumCulled = true;
            for (let i = 0; i < gb.matrices.length; i++) {
              mesh.setMatrixAt(i, gb.matrices[i]);
            }
            mesh.instanceMatrix.needsUpdate = true;
            if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();
            mesh.userData._isInstancedChunk = true;
            grp.add(mesh);

            for (let o = 0; o < gb.owners.length; o++) {
              const ow = gb.owners[o];
              buildingSlices[ow.bIdx].push({
                mesh,
                start: ow.start,
                count: ow.count,
                isDetail,
                baseMatrices: gb.matrices.slice(ow.start, ow.start + ow.count)
              });
            }
          });
          return grp;
        };

        quadrantMap.forEach((q) => {
          const coreGroup = buildBatchGroup(q.coreBatches, false);
          const detailGroup = buildBatchGroup(q.detailBatches, true);
          cityGroup.add(coreGroup);
          cityGroup.add(detailGroup);
          quadrants.push({
            cx: q.cx,
            cz: q.cz,
            radius: q.radius,
            coreGroup,
            detailGroup
          });
        });

        cityGroup.userData.quadrants = quadrants;
        cityGroup.userData.buildingSlices = buildingSlices;
        return cityGroup;
      }

      /* ------------------------------------------------------------------------
       * Showcase Helpers: Sunlit Concrete/Asphalt Test Plane & Ground Labels
       * ------------------------------------------------------------------------ */
      function createTestPadTexture(THREE, anisotropy) {
        const size = 512;
        const { canvas, ctx } = makeCanvas(size, size);
        const rng = createRng(2026);

        ctx.fillStyle = '#8b9094';
        ctx.fillRect(0, 0, size, size);

        // Soft asphalt/concrete mottling
        for (let i = 0; i < 48; i++) {
          const x = rng() * size;
          const y = rng() * size;
          const r = 24 + rng() * 72;
          const g = ctx.createRadialGradient(x, y, 2, x, y, r);
          g.addColorStop(0, rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(20,24,28,0.045)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }
        for (let i = 0; i < 4500; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(18,22,26,0.05)';
          ctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
        }

        // Subtle concrete expansion joint grid (clean reference scale)
        ctx.strokeStyle = 'rgba(32, 36, 40, 0.16)';
        ctx.lineWidth = 2;
        ctx.strokeRect(1, 1, size - 2, size - 2);
        ctx.strokeStyle = 'rgba(32, 36, 40, 0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(size * 0.5, 0);
        ctx.lineTo(size * 0.5, size);
        ctx.moveTo(0, size * 0.5);
        ctx.lineTo(size, size * 0.5);
        ctx.stroke();

        const tex = toTexture(THREE, canvas, { srgb: true, anisotropy });
        tex.repeat.set(36, 36);
        return tex;
      }

      function createGroundLabel(THREE, meta, anisotropy) {
        const w = 512;
        const h = 148;
        const { canvas, ctx } = makeCanvas(w, h);

        // Dark tactical slate ground plaque
        ctx.fillStyle = 'rgba(20, 24, 29, 0.86)';
        ctx.beginPath();
        ctx.roundRect(6, 6, w - 12, h - 12, 18);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Amber index badge
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.roundRect(22, 24, 54, 42, 10);
        ctx.fill();

        ctx.fillStyle = '#0f172a';
        ctx.font = '700 24px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.code, 49, 46);

        // Building title
        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 22px Inter, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(meta.name, 90, 44);

        // Dimensions & story metadata
        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 18px Inter, sans-serif';
        ctx.fillText(
          `${meta.stories} Stories  ·  ${meta.width.toFixed(1)}m × ${meta.depth.toFixed(1)}m  ·  ${meta.height.toFixed(1)}m H`,
          24,
          106
        );

        const tex = toTexture(THREE, canvas, {
          srgb: true,
          anisotropy,
          wrapS: THREE.ClampToEdgeWrapping,
          wrapT: THREE.ClampToEdgeWrapping
        });
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 3.3), mat);
        mesh.rotation.x = -Math.PI * 0.5;
        return mesh;
      }

      return Object.freeze({
        CATALOG,
        TIERS,
        builders,
        createMaterialLibrary,
        createGeometryCache,
        buildBuilding,
        compileCityInstancedBatches,
        createTestPadTexture,
        createGroundLabel
      });
    })();

    /* ==========================================================================
     * FREE ORBIT / FLY CAMERA CONTROLLER (MOUSE + MULTI-TOUCH + WASD/QE FLY)
     * ========================================================================== */

    function createOriginalMap2(renderer, camera) {
      const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      const scene = new THREE.Scene();
      const mapRoot = new THREE.Group();
      mapRoot.name = 'UpgradedMap2_ClassicCity_Root';
      scene.add(mapRoot);

      const ownedTextures = [];
      const ownedMaterials = [];
      const ownedGeometries = [];

      function mulberry32(seed) {
        return createSeededRandom(seed);
      }

      function makeCanvasTex(w, h, drawFn, repeatX = 1, repeatY = 1) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        drawFn(c.getContext('2d'), w, h);
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.anisotropy = maxAniso;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        ownedTextures.push(tex);
        return tex;
      }

              const sidewalkTex = makeCanvasTex(512, 512, (ctx, w, h) => {
          const rng = mulberry32(9001);
          ctx.fillStyle = '#9b9e9f';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 40; i++) {
            const x = rng() * w, y = rng() * h, r = 24 + rng() * 68;
            const g = ctx.createRadialGradient(x, y, 2, x, y, r);
            g.addColorStop(0, rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(20,22,25,0.05)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
          }
          for (let i = 0; i < 4200; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(20,24,28,0.055)';
            ctx.fillRect(rng() * w, rng() * h, 1.8, 1.8);
          }
          ctx.strokeStyle = 'rgba(40,44,48,0.16)';
          ctx.lineWidth = 2;
          for (let i = 0; i <= 4; i++) {
            const p = Math.round((w * i) / 4);
            ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
          }
        }, 1, 1);

        // Weathered asphalt street texture with subtle aggregate & tire wear
        const asphaltTex = makeCanvasTex(512, 512, (ctx, w, h) => {
          const rng = mulberry32(9002);
          ctx.fillStyle = '#3b4046';
          ctx.fillRect(0, 0, w, h);

          // Subtle darker longitudinal tire-wear wheel tracks
          const tracks = [w * 0.22, w * 0.38, w * 0.62, w * 0.78];
          tracks.forEach((tx) => {
            const tg = ctx.createLinearGradient(tx - 26, 0, tx + 26, 0);
            tg.addColorStop(0, 'rgba(14,16,20,0)');
            tg.addColorStop(0.5, 'rgba(14,16,20,0.13)');
            tg.addColorStop(1, 'rgba(14,16,20,0)');
            ctx.fillStyle = tg;
            ctx.fillRect(tx - 26, 0, 52, h);
          });

          // Weathered tarmac patches
          for (let i = 0; i < 55; i++) {
            const x = rng() * w, y = rng() * h, r = 18 + rng() * 68;
            const g = ctx.createRadialGradient(x, y, 2, x, y, r);
            g.addColorStop(0, rng() > 0.5 ? 'rgba(255,255,255,0.032)' : 'rgba(10,12,15,0.068)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
          }

          // Tar-sealed hairline road cracks
          ctx.strokeStyle = 'rgba(18, 20, 23, 0.34)';
          ctx.lineWidth = 1.4;
          for (let c = 0; c < 7; c++) {
            let cx = rng() * w;
            let cy = rng() * h;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            for (let s = 0; s < 6; s++) {
              cx += (rng() - 0.5) * 44;
              cy += (rng() - 0.5) * 44;
              ctx.lineTo(cx, cy);
            }
            ctx.stroke();
          }

          // Fine crushed-stone mineral aggregate speckle
          for (let i = 0; i < 8200; i++) {
            ctx.fillStyle = rng() > 0.48 ? 'rgba(214,222,228,0.065)' : 'rgba(12,14,16,0.085)';
            ctx.fillRect(rng() * w, rng() * h, 1.6, 1.6);
          }
        }, 1, 1);

        // Civic Plaza warm stone tiles
        const plazaTex = makeCanvasTex(512, 512, (ctx, w, h) => {
          const rng = mulberry32(9003);
          ctx.fillStyle = '#bfb9ac';
          ctx.fillRect(0, 0, w, h);
          const n = 8, s = w / n;
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              const v = 186 + Math.floor((rng() - 0.5) * 16);
              ctx.fillStyle = `rgb(${v + 4},${v},${v - 9})`;
              ctx.fillRect(c * s + 2, r * s + 2, s - 4, s - 4);
            }
          }
          for (let i = 0; i < 2400; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(30,28,24,0.05)';
            ctx.fillRect(rng() * w, rng() * h, 2, 2);
          }
        }, 12, 10);

        // Grassfield Park lush natural lawn texture
        const grassTex = makeCanvasTex(512, 512, (ctx, w, h) => {
          const rng = mulberry32(9004);
          ctx.fillStyle = '#587846';
          ctx.fillRect(0, 0, w, h);
          // Subtle mowed park stripes
          for (let x = 0; x < w; x += 64) {
            ctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(135,175,95,0.09)' : 'rgba(35,55,28,0.08)';
            ctx.fillRect(x, 0, 64, h);
          }
          for (let i = 0; i < 7000; i++) {
            const x = rng() * w, y = rng() * h;
            ctx.fillStyle = rng() > 0.45 ? 'rgba(130,168,88,0.16)' : 'rgba(38,58,28,0.18)';
            ctx.fillRect(x, y, 2, 3.5);
          }
        }, 7, 7);

        // Canal / Ocean Seawall weathered concrete & waterline algae stain texture
        const seawallTex = makeCanvasTex(512, 256, (ctx, w, h) => {
          const rng = mulberry32(9005);
          ctx.fillStyle = '#8b8d8a';
          ctx.fillRect(0, 0, w, h);
          // Vertical stone/concrete blocks
          ctx.strokeStyle = 'rgba(30,34,36,0.28)';
          ctx.lineWidth = 3;
          for (let x = 0; x < w; x += 64) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
          }
          // Waterline damp & moss darkening along bottom half
          const grad = ctx.createLinearGradient(0, h * 0.35, 0, h);
          grad.addColorStop(0, 'rgba(35,44,36,0.0)');
          grad.addColorStop(0.45, 'rgba(38,50,38,0.42)');
          grad.addColorStop(1, 'rgba(20,28,24,0.72)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, h * 0.35, w, h * 0.65);
          for (let i = 0; i < 2500; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(18,22,20,0.08)';
            ctx.fillRect(rng() * w, rng() * h, 2, 2);
          }
        }, 12, 1);

        // Individual destructible red-brick block texture
        const wallBrickTex = makeCanvasTex(256, 128, (ctx, w, h) => {
          const rng = mulberry32(9006);
          ctx.fillStyle = '#979188';
          ctx.fillRect(0, 0, w, h);
          const rows = 3, cols = 4, rh = h / rows, cw = w / cols;
          for (let r = 0; r < rows; r++) {
            const off = (r % 2) * (cw * 0.5);
            for (let c = -1; c <= cols; c++) {
              const d = Math.floor((rng() - 0.5) * 20);
              ctx.fillStyle = `rgb(${138 + d},${70 + Math.floor(d * 0.6)},${56 + Math.floor(d * 0.5)})`;
              ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
            }
          }
        }, 1, 1);

        // Individual destructible cinderblock texture
        const wallCinderTex = makeCanvasTex(256, 128, (ctx, w, h) => {
          const rng = mulberry32(9007);
          ctx.fillStyle = '#6f7377';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#8b9094';
          ctx.fillRect(4, 4, w - 8, h - 8);
          for (let i = 0; i < 1200; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(20,24,28,0.09)';
            ctx.fillRect(rng() * w, rng() * h, 2, 2);
          }
        }, 1, 1);

        /* ----------------------------------------------------------------------

      /* Physical Dry Sky Dome, Volumetric-Style fBM Clouds & Lighting Rig */
      const drySky = createDrySkyDome(THREE, 1250);
      const skyDome = drySky.mesh;
      scene.add(skyDome);

      const dirLight = new THREE.DirectionalLight(0xffebca, 1.50);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.width = 2048;
      dirLight.shadow.mapSize.height = 2048;
      dirLight.shadow.camera.near = 25;
      dirLight.shadow.camera.far = 560;
      dirLight.shadow.camera.left = -95;
      dirLight.shadow.camera.right = 95;
      dirLight.shadow.camera.top = 95;
      dirLight.shadow.camera.bottom = -95;
      dirLight.shadow.bias = -0.00045;
      dirLight.shadow.normalBias = 0.03;
      scene.add(dirLight);
      scene.add(dirLight.target);

      const hemiLight = new THREE.HemisphereLight(0xbcd4ea, 0x70726c, 0.76);
      scene.add(hemiLight);

      const LIGHTING_PRESETS = Object.fromEntries(
        Object.entries(DRY_SKY_PRESETS).map(([k, s]) => {
          const len = Math.hypot(s.sunDir[0], s.sunDir[1], s.sunDir[2]) || 1;
          const d = s.sunDist || 280;
          return [k, {
            label: s.label,
            fogColor: s.horizonColor,
            fogScale: s.city.fogScale,
            skyTop: s.zenithColor,
            skyHorizon: s.horizonColor,
            sunPos: [(s.sunDir[0] / len) * d, (s.sunDir[1] / len) * d, (s.sunDir[2] / len) * d],
            dirColor: s.city.dirColor,
            dirIntensity: s.city.dirIntensity,
            hemiSky: s.city.hemiSky,
            hemiGround: s.city.hemiGround,
            hemiIntensity: s.city.hemiIntensity,
            waterDeep: s.city.waterDeep,
            waterShallow: s.city.waterShallow,
            sunGlint: s.city.sunGlint,
            exposure: s.city.exposure
          }];
        })
      );

      const QUALITY_PRESETS = {
        extra_low: { label: 'Ex Low · Fast', tier: 'low',    shadowRes: 0,    fogDensity: 0.00220, far: 860,  waterDetail: 0.0,  decorVisible: false, facadeDist: 80  },
        low:       { label: 'Low · Entry',   tier: 'low',    shadowRes: 1024, fogDensity: 0.00192, far: 980,  waterDetail: 0.25, decorVisible: false, facadeDist: 112 },
        medium:    { label: 'Med · 2048px',  tier: 'medium', shadowRes: 2048, fogDensity: 0.00165, far: 1120, waterDetail: 0.5,  decorVisible: true,  facadeDist: 145 },
        high:      { label: 'High · 2048px', tier: 'high',   shadowRes: 2048, fogDensity: 0.00135, far: 1350, waterDetail: 1.0,  decorVisible: true,  facadeDist: 215 },
        ultra:     { label: 'Ultra · 2048px',tier: 'ultra',  shadowRes: 2048, fogDensity: 0.00112, far: 1550, waterDetail: 1.0,  decorVisible: true,  facadeDist: 320 }
      };

              const WATER_Y = -1.45;
        const CANAL_BED_Y = -3.2;
        const OCEAN_X = 205;

        const waterUniforms = {
          uTime: { value: 0 },
          uDeepColor: { value: new THREE.Color(0x16415c) },
          uShallowColor: { value: new THREE.Color(0x2c6f82) },
          uSkyColor: { value: new THREE.Color(0xc8daea) },
          uSunDir: { value: new THREE.Vector3(0.55, 0.58, 0.42).normalize() },
          uSunColor: { value: new THREE.Color(0xfff4dc) },
          uSunGlint: { value: 1.0 },
          uFogColor: { value: new THREE.Color(0xc8daea) },
          uFogDensity: { value: 0.00135 },
          uDetail: { value: 1.0 }
        };

        const waterMat = new THREE.ShaderMaterial({
          uniforms: waterUniforms,
          vertexShader: `
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            uniform float uTime;
            uniform vec3 uDeepColor;
            uniform vec3 uShallowColor;
            uniform vec3 uSkyColor;
            uniform vec3 uSunDir;
            uniform vec3 uSunColor;
            uniform float uSunGlint;
            uniform vec3 uFogColor;
            uniform float uFogDensity;
            uniform float uDetail;
            varying vec3 vWorldPos;

            float waveHeight(vec2 p, float t) {
              float w = sin(p.x * 0.16 + t * 1.15) * cos(p.y * 0.14 - t * 0.85) * 0.5;
              w += sin((p.x * 0.34 - p.y * 0.28) + t * 1.6) * 0.25;
              if (uDetail > 0.25) {
                w += sin((p.x * 0.72 + p.y * 0.64) - t * 2.15) * 0.14 * uDetail;
                w += cos((p.x * 1.35 - p.y * 1.1) + t * 2.75) * 0.07 * uDetail;
              }
              return w;
            }

            void main() {
              vec2 p = vWorldPos.xz;
              float eps = 0.22;
              float h0 = waveHeight(p, uTime);
              float hx = waveHeight(p + vec2(eps, 0.0), uTime);
              float hz = waveHeight(p + vec2(0.0, eps), uTime);
              vec3 n = normalize(vec3((h0 - hx) * 0.55, 1.0, (h0 - hz) * 0.55));

              vec3 viewDir = normalize(cameraPosition - vWorldPos);
              float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.6);

              // Shallower teal inside urban canals & near quay wall, deeper blue further into open ocean
              float oceanDist = clamp((vWorldPos.x - 195.0) / 140.0, 0.0, 1.0);
              vec3 waterCol = mix(uShallowColor, uDeepColor, oceanDist);

              // Subtle seawall shoreline foam shimmer near x = 205
              float wallEdge = exp(-abs(vWorldPos.x - 205.5) * 0.85) * step(abs(vWorldPos.z), 255.0);
              float foam = wallEdge * (0.22 + 0.18 * sin(vWorldPos.z * 0.55 + uTime * 2.0));

              vec3 col = mix(waterCol, uSkyColor, clamp(fresnel * 0.72 + 0.08, 0.0, 0.88));

              // Sun specular glint across ripples
              vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
              float spec = pow(max(dot(n, halfVec), 0.0), mix(42.0, 110.0, uDetail));
              col += uSunColor * spec * 0.85 * uSunGlint;
              col += vec3(0.86, 0.92, 0.96) * foam * 0.45;

              // Seamless FogExp2 blend into distant bare ocean horizon
              float dist = length(cameraPosition - vWorldPos);
              float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
              col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

              gl_FragColor = vec4(col, 1.0);
            }
          `
        });

        // Continuous animated bare ocean + urban canal water plane extending to the horizon
        const waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(3800, 3800), waterMat);
        waterMesh.rotation.x = -Math.PI * 0.5;
        waterMesh.position.set(1100, WATER_Y, 0);
        scene.add(waterMesh);

        // Dark underwater canal & ocean bed beneath the water surface
        const canalBed = new THREE.Mesh(
          new THREE.PlaneGeometry(3800, 3800),
          new THREE.MeshBasicMaterial({ color: 0x10202b })
        );
        canalBed.rotation.x = -Math.PI * 0.5;
        canalBed.position.set(700, CANAL_BED_Y, 0);
        scene.add(canalBed);

        const MAP_HALF = 250;

        // 3 Modern Urban Canals (North, South, and Waterfront Connector forming the Venice Island)
        const CANALS = [
          { name: 'North Canal',     xMin: -120, xMax: OCEAN_X + 20, zMin: -92, zMax: -76 },
          { name: 'South Canal',     xMin: -120, xMax: OCEAN_X + 20, zMin:  76, zMax:  94 },
          { name: 'Connector Canal', xMin:   88, xMax: 104,          zMin: -76, zMax:  76 }
        ];

        // 8 Flush Road-Level Canal Bridges (aligned 1-to-1 with every boulevard & street crossing)
        // 4-lane bridges: 20m road + 2m granite sidewalks each side = 24m total width
        // 2-lane bridges: 12m road + 1.8m granite sidewalks each side = 15.6m total width
        const BRIDGES = [
          // North Canal Bridges (z = -84, span = 16m)
          { name: 'NW Arterial Arch Bridge',    axis: 'z', cx: -80, cz: -84, width: 24.0, roadW: 20, span: 16, deckY: 0.03, lanes: 4, arched: true },
          { name: 'North Central Arch Bridge',  axis: 'z', cx:   0, cz: -84, width: 24.0, roadW: 20, span: 16, deckY: 0.03, lanes: 4, arched: true },
          { name: 'North Harbor Bridge',        axis: 'z', cx: 152, cz: -84, width: 15.6, roadW: 12, span: 16, deckY: 0.03, lanes: 2, arched: false },
          // South Canal Bridges (z = +85, span = 18m)
          { name: 'SW Arterial Arch Bridge',    axis: 'z', cx: -80, cz:  85, width: 24.0, roadW: 20, span: 18, deckY: 0.03, lanes: 4, arched: true },
          { name: 'South Central Arch Bridge',  axis: 'z', cx:   0, cz:  85, width: 24.0, roadW: 20, span: 18, deckY: 0.03, lanes: 4, arched: true },
          { name: 'South Harbor Bridge',        axis: 'z', cx: 152, cz:  85, width: 15.6, roadW: 12, span: 18, deckY: 0.03, lanes: 2, arched: false },
          // Connector Canal Bridges (x = +96, span = 16m, linking Mainland & Venice Island)
          { name: 'Grand Boulevard Arch Bridge',axis: 'x', cx:  96, cz:  10, width: 24.0, roadW: 20, span: 16, deckY: 0.03, lanes: 4, arched: true },
          { name: 'Park-to-Venice Bridge',      axis: 'x', cx:  96, cz: -36, width: 15.6, roadW: 12, span: 16, deckY: 0.03, lanes: 2, arched: false }
        ];

        // 4 Team Staging Bases (NW, NE, SW, SE) — cleanly aligned with the road grid
        const SPAWNS = Object.freeze({
          north: Object.freeze({
            name: 'NW Garrison Base',
            bounds: Object.freeze({ xMin: -158, xMax: -94, zMin: -236, zMax: -182 }),
            heading: 0,
            pads: Object.freeze([
              Object.freeze({ x: -146, y: 0.05, z: -204, heading: 0 }),
              Object.freeze({ x: -133, y: 0.05, z: -204, heading: 0 }),
              Object.freeze({ x: -119, y: 0.05, z: -204, heading: 0 }),
              Object.freeze({ x: -106, y: 0.05, z: -204, heading: 0 })
            ])
          }),
          east: Object.freeze({
            name: 'NE Harbor Base',
            bounds: Object.freeze({ xMin: 80, xMax: 144, zMin: -236, zMax: -182 }),
            heading: 0,
            pads: Object.freeze([
              Object.freeze({ x: 92,  y: 0.05, z: -204, heading: 0 }),
              Object.freeze({ x: 105, y: 0.05, z: -204, heading: 0 }),
              Object.freeze({ x: 119, y: 0.05, z: -204, heading: 0 }),
              Object.freeze({ x: 132, y: 0.05, z: -204, heading: 0 })
            ])
          }),
          west: Object.freeze({
            name: 'SW Industrial Base',
            bounds: Object.freeze({ xMin: -158, xMax: -94, zMin: 182, zMax: 236 }),
            heading: Math.PI,
            pads: Object.freeze([
              Object.freeze({ x: -146, y: 0.05, z: 204, heading: Math.PI }),
              Object.freeze({ x: -133, y: 0.05, z: 204, heading: Math.PI }),
              Object.freeze({ x: -119, y: 0.05, z: 204, heading: Math.PI }),
              Object.freeze({ x: -106, y: 0.05, z: 204, heading: Math.PI })
            ])
          }),
          south: Object.freeze({
            name: 'SE Dockyard Base',
            bounds: Object.freeze({ xMin: 80, xMax: 144, zMin: 182, zMax: 236 }),
            heading: Math.PI,
            pads: Object.freeze([
              Object.freeze({ x: 92,  y: 0.05, z: 204, heading: Math.PI }),
              Object.freeze({ x: 105, y: 0.05, z: 204, heading: Math.PI }),
              Object.freeze({ x: 119, y: 0.05, z: 204, heading: Math.PI }),
              Object.freeze({ x: 132, y: 0.05, z: 204, heading: Math.PI })
            ])
          })
        });

        /* ----------------------------------------------------------------------
         * Shared Materials, Geometry Cache, Scene Groups & Collision Registry
         * ---------------------------------------------------------------------- */

      /* Shared Materials, Geometry Cache, Scene Groups & Spatial-Hashed Collision Registry */
      const materialLib = CityAssets.createMaterialLibrary(THREE, { anisotropy: maxAniso });
      const geometryCache = CityAssets.createGeometryCache(THREE);

      const worldStaticGroup = new THREE.Group();
      worldStaticGroup.name = 'ClassicCityTerrainAndRoads';
      mapRoot.add(worldStaticGroup);

      const bridgeShadowGroup = new THREE.Group();
      bridgeShadowGroup.name = 'BridgesAndLandmarks';
      mapRoot.add(bridgeShadowGroup);

      const rubbleRoot = new THREE.Group();
      rubbleRoot.name = 'DestroyedBuildingsRubble';
      mapRoot.add(rubbleRoot);

      const staticBoxes = [];
      const staticCircles = [];
      const buildingRecords = [];
      const cityPropBatches = [];
      let cityTreeCount = 0;
      let cityBushCount = 0;

      const COLLIDER_CELL = 20;
      const boxGrid = new Map();
      const circleGrid = new Map();
      const wallGrid = new Map();

      function insertIntoGrid(grid, minX, maxX, minZ, maxZ, item) {
        const gx0 = Math.floor(minX / COLLIDER_CELL);
        const gx1 = Math.floor(maxX / COLLIDER_CELL);
        const gz0 = Math.floor(minZ / COLLIDER_CELL);
        const gz1 = Math.floor(maxZ / COLLIDER_CELL);
        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const key = gx * 10007 + gz;
            let cell = grid.get(key);
            if (!cell) {
              cell = [];
              grid.set(key, cell);
            }
            cell.push(item);
          }
        }
      }

      function addBoxCollider(cx, cz, w, d, height = 14.0, tag = 'building') {
        const baseY = getTerrainHeight(cx, cz);
        const box = {
          xMin: cx - w * 0.5,
          xMax: cx + w * 0.5,
          yMin: Math.min(-0.5, baseY - 0.5),
          yMax: baseY + height,
          zMin: cz - d * 0.5,
          zMax: cz + d * 0.5,
          tag,
          disabled: false
        };
        staticBoxes.push(box);
        insertIntoGrid(boxGrid, box.xMin, box.xMax, box.zMin, box.zMax, box);
        return box;
      }

      function addCircleCollider(x, z, r, height = 3.0, tag = 'prop') {
        const baseY = getTerrainHeight(x, z);
        const circ = { x, z, r, yMin: baseY - 0.5, yMax: baseY + height, tag };
        staticCircles.push(circ);
        insertIntoGrid(circleGrid, x - r, x + r, z - r, z + r, circ);
        return circ;
      }

      function createInstancedBatch(geo, mat, transforms, parent, castShadow = false, opts = null) {
        if (!transforms || transforms.length === 0) return null;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const useColor = Boolean(opts && opts.useColor) || transforms.some((t) => t.color !== undefined || t.tint !== undefined);
        const defaultHex = (opts && opts.defaultHex !== undefined) ? opts.defaultHex : 0xffffff;
        const jitter = (opts && opts.colorJitter) || 0;

        // Compute world XZ bounds to split large instanced prop groups into 2x2 or 4x4 spatial chunks
        let gMinX = Infinity, gMaxX = -Infinity, gMinZ = Infinity, gMaxZ = -Infinity;
        for (let i = 0; i < transforms.length; i++) {
          const px = transforms[i].x || 0, pz = transforms[i].z || 0;
          if (px < gMinX) gMinX = px; if (px > gMaxX) gMaxX = px;
          if (pz < gMinZ) gMinZ = pz; if (pz > gMaxZ) gMaxZ = pz;
        }
        const spanX = Math.max(1, gMaxX - gMinX);
        const spanZ = Math.max(1, gMaxZ - gMinZ);
        const maxSpan = Math.max(spanX, spanZ);
        const gridN = (opts && opts.gridN)
          ? opts.gridN
          : ((transforms.length >= 240 && maxSpan > 220) ? 4 : ((transforms.length >= 28 && maxSpan > 90) ? 2 : 1));

        const buckets = new Map();
        for (let i = 0; i < transforms.length; i++) {
          const t = transforms[i];
          const gx = gridN > 1 ? Math.min(gridN - 1, Math.max(0, Math.floor((((t.x || 0) - gMinX) / spanX) * gridN))) : 0;
          const gz = gridN > 1 ? Math.min(gridN - 1, Math.max(0, Math.floor((((t.z || 0) - gMinZ) / spanZ) * gridN))) : 0;
          const key = `${gx}_${gz}`;
          let arr = buckets.get(key);
          if (!arr) { arr = []; buckets.set(key, arr); }
          arr.push(t);
        }

        const dummy = new THREE.Object3D();
        const cTmp = new THREE.Color();
        let firstMesh = null;

        for (const list of buckets.values()) {
          const mesh = new THREE.InstancedMesh(geo, mat, list.length);
          mesh.castShadow = castShadow;
          mesh.receiveShadow = true;
          mesh.frustumCulled = true;
          mesh.userData._isInstancedChunk = true;
          let sumX = 0, sumZ = 0;
          for (let i = 0; i < list.length; i++) {
            const t = list[i];
            const px = t.x || 0, py = t.y || 0, pz = t.z || 0;
            const sx = t.sx !== undefined ? t.sx : 1;
            const sy = t.sy !== undefined ? t.sy : 1;
            const sz = t.sz !== undefined ? t.sz : 1;
            sumX += px; sumZ += pz;
            dummy.position.set(px, py, pz);
            dummy.rotation.set(t.rx || 0, t.ry || 0, t.rz || 0);
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
            if (useColor) {
              if (t.color !== undefined) cTmp.set(t.color);
              else if (t.tint !== undefined) cTmp.setRGB(t.tint, t.tint, t.tint);
              else cTmp.setHex(defaultHex);
              if (jitter > 0) {
                const h = Math.sin(px * 12.9898 + pz * 78.233 + i * 3.17) * 43758.5453;
                const j = ((h - Math.floor(h)) - 0.5) * 2 * jitter;
                cTmp.multiplyScalar(1 + j);
              }
              mesh.setColorAt(i, cTmp);
            }
          }
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          if (typeof mesh.computeBoundingSphere === 'function') mesh.computeBoundingSphere();
          const bs = mesh.boundingSphere;
          parent.add(mesh);
          cityPropBatches.push({
            mesh,
            cx: bs ? bs.center.x : (sumX / list.length),
            cy: bs ? bs.center.y : 0,
            cz: bs ? bs.center.z : (sumZ / list.length),
            radius: bs ? bs.radius : 20,
            count: list.length
          });
          if (!firstMesh) firstMesh = mesh;
        }
        return firstMesh;
      }

              function isInWaterXZ(x, z) {
          if (x > OCEAN_X) return true;
          for (let i = 0; i < CANALS.length; i++) {
            const c = CANALS[i];
            if (x >= c.xMin && x <= c.xMax && z >= c.zMin && z <= c.zMax) {
              return true;
            }
          }
          return false;
        }

        function getBridgeHeight(x, z) {
          for (let i = 0; i < BRIDGES.length; i++) {
            const b = BRIDGES[i];
            const halfW = (b.roadW || b.width) * 0.5 + 0.6;
            const halfSpan = b.span * 0.5 + 1.4;
            const along = b.axis === 'z' ? Math.abs(z - b.cz) : Math.abs(x - b.cx);
            const across = b.axis === 'z' ? Math.abs(x - b.cx) : Math.abs(z - b.cz);
            if (across <= halfW && along <= halfSpan) {
              return b.deckY;
            }
          }
          return null;
        }

        function getTerrainHeight(x, z) {
          const bh = getBridgeHeight(x, z);
          if (bh !== null) return bh;
          if (isInWaterXZ(x, z)) return CANAL_BED_Y;
          if (x >= 10 && x <= 74 && z >= -69 && z <= -4) return 0.08;
          if (x >= -68 && x <= 10 && z >= -71 && z <= -1) return 0.05;
          return 0.02;
        }

        /* ----------------------------------------------------------------------
         * 1. CITY LANDMASS ISLANDS, BARE OCEAN SEAWALL QUAY & CANAL EMBANKMENTS
         * ---------------------------------------------------------------------- */
        (function buildLandmassAndSeawalls() {
          const slabH = Math.abs(CANAL_BED_Y); // 3.2m from canal bed up to y = 0.0
          const seawallMat = new THREE.MeshStandardMaterial({
            map: seawallTex,
            roughness: 0.9,
            metalness: 0.03
          });

          // 5 exact non-overlapping land slabs covering [-250..205] x [-250..250] minus the 3 urban canals
          const LAND_SLABS = [
            { xMin: -250, xMax: -120, zMin: -250, zMax:  250 }, // West Mainland
            { xMin: -120, xMax:  205, zMin: -250, zMax:  -92 }, // North District
            { xMin: -120, xMax:  205, zMin:   94, zMax:  250 }, // South District
            { xMin: -120, xMax:   88, zMin:  -76, zMax:   76 }, // Central Civic & Midtown District
            { xMin:  104, xMax:  205, zMin:  -76, zMax:   76 }  // Venice Waterfront Island
          ];

          LAND_SLABS.forEach((s) => {
            const w = s.xMax - s.xMin;
            const d = s.zMax - s.zMin;
            const cx = (s.xMin + s.xMax) * 0.5;
            const cz = (s.zMin + s.zMax) * 0.5;

            const topTex = sidewalkTex.clone();
            topTex.repeat.set(Math.max(1, w / 16), Math.max(1, d / 16));
            topTex.needsUpdate = true;
            const topMat = new THREE.MeshStandardMaterial({
              map: topTex,
              roughness: 0.9,
              metalness: 0.02
            });

            // BoxGeometry material order: [+X, -X, +Y (top), -Y, +Z, -Z]
            const mats = [seawallMat, seawallMat, topMat, seawallMat, seawallMat, seawallMat];
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, slabH, d), mats);
            mesh.position.set(cx, -slabH * 0.5, cz);
            mesh.receiveShadow = true;
            worldStaticGroup.add(mesh);
          });

          // Stone Seawall Coping Cap along the Bare Ocean Quay (x = 205) & Canal Embankments
          const copingTransforms = [];
          // Ocean seawall coping (skipping North & South canal mouths)
          [
            [-1650, -250],
            [-250, -92],
            [-76,   76],
            [ 94,  250],
            [ 250, 1650]
          ].forEach(([z0, z1]) => {
            const len = z1 - z0;
            copingTransforms.push({ x: OCEAN_X - 0.35, y: 0.09, z: (z0 + z1) * 0.5, sx: 0.72, sy: 0.18, sz: len });
          });

          // Seamless Extended Out-of-Bounds Urban Outskirts (West, North, South land to ±1650m; East remains open ocean)
          const OUTER_EXT = 1650;
          const outerCityGroundMat = new THREE.MeshLambertMaterial({ color: 0x5c6168 });
          const OUTER_SLABS = [
            { xMin: -OUTER_EXT, xMax: -250,    zMin: -OUTER_EXT, zMax:  OUTER_EXT }, // Far West Metropolis
            { xMin: -250,       xMax: OCEAN_X, zMin: -OUTER_EXT, zMax: -250       }, // Far North District
            { xMin: -250,       xMax: OCEAN_X, zMin:  250,       zMax:  OUTER_EXT }  // Far South District
          ];
          OUTER_SLABS.forEach((s) => {
            const w = s.xMax - s.xMin;
            const d = s.zMax - s.zMin;
            const cx = (s.xMin + s.xMax) * 0.5;
            const cz = (s.zMin + s.zMax) * 0.5;
            const slab = new THREE.Mesh(
              new THREE.BoxGeometry(w, slabH, d),
              [seawallMat, seawallMat, outerCityGroundMat, seawallMat, seawallMat, seawallMat]
            );
            slab.position.set(cx, -slabH * 0.5, cz);
            slab.receiveShadow = false;
            slab.castShadow = false;
            worldStaticGroup.add(slab);
          });

          // Distant instanced outer skyline blocks strictly outside [-250..250] (2 draw calls total)
          (function buildOuterCitySkyline() {
            const count = 280;
            const bGeo = new THREE.BoxGeometry(1, 1, 1);
            bGeo.translate(0, 0.5, 0);
            const rGeo = new THREE.BoxGeometry(1.02, 0.6, 1.02);
            const bMat = new THREE.MeshLambertMaterial({ color: 0x7b838d });
            const rMat = new THREE.MeshLambertMaterial({ color: 0x3b424c });
            const bMesh = new THREE.InstancedMesh(bGeo, bMat, count);
            const rMesh = new THREE.InstancedMesh(rGeo, rMat, count);
            bMesh.castShadow = false; bMesh.receiveShadow = false;
            rMesh.castShadow = false; rMesh.receiveShadow = false;
            const dummy = new THREE.Object3D();
            const cTmp = new THREE.Color();
            const palette = [0x8b929a, 0x767f8a, 0x9c968a, 0x67707b, 0x847e77, 0x5c6670];
            let seed = 884213;
            const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
            let placed = 0;
            for (let tries = 0; tries < 950 && placed < count; tries++) {
              const side = Math.floor(rng() * 3); // 0=West, 1=North, 2=South
              const distOut = 18 + rng() * 460;
              let bx = 0, bz = 0;
              if (side === 0) {
                bx = -(250 + distOut);
                bz = (rng() * 2 - 1) * 760;
              } else if (side === 1) {
                bx = -720 + rng() * (OCEAN_X - 18 + 720);
                bz = -(250 + distOut);
              } else {
                bx = -720 + rng() * (OCEAN_X - 18 + 720);
                bz = (250 + distOut);
              }
              if (bx > OCEAN_X - 18) continue;
              const bw = 14 + rng() * 26;
              const bd = 14 + rng() * 26;
              const bh = 10 + rng() * (distOut < 160 ? 32 : 48);
              dummy.position.set(bx, 0, bz);
              dummy.rotation.set(0, 0, 0);
              dummy.scale.set(bw, bh, bd);
              dummy.updateMatrix();
              bMesh.setMatrixAt(placed, dummy.matrix);
              cTmp.setHex(palette[Math.floor(rng() * palette.length)]).offsetHSL(0, 0, (rng() - 0.5) * 0.08);
              bMesh.setColorAt(placed, cTmp);

              dummy.position.set(bx, bh, bz);
              dummy.scale.set(bw, 1, bd);
              dummy.updateMatrix();
              rMesh.setMatrixAt(placed, dummy.matrix);
              placed++;
            }
            bMesh.count = placed;
            rMesh.count = placed;
            bMesh.instanceMatrix.needsUpdate = true;
            rMesh.instanceMatrix.needsUpdate = true;
            if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
            worldStaticGroup.add(bMesh, rMesh);
          })();

          // Canal embankment stone coping edges (leaving flush bridge crossings unobstructed)
          const addEdgeCopingX = (zPos, spans) => {
            spans.forEach(([x0, x1]) => {
              copingTransforms.push({ x: (x0 + x1) * 0.5, y: 0.08, z: zPos, sx: x1 - x0, sy: 0.16, sz: 0.65 });
            });
          };
          const nsBridgeClearSpans = [[-120, -92], [-68, -12], [12, 88], [104, 144], [160, 205]];
          addEdgeCopingX(-92.32, [[-120, -92], [-68, -12], [12, 144], [160, 205]]);
          addEdgeCopingX(-75.68, nsBridgeClearSpans);
          addEdgeCopingX( 75.68, nsBridgeClearSpans);
          addEdgeCopingX( 94.32, [[-120, -92], [-68, -12], [12, 144], [160, 205]]);

          // Connector Canal West & East embankment coping (skipping Grand Boulevard & Park-to-Venice Bridges)
          const connSpans = [[-76, -44], [-28, -2], [22, 76]];
          connSpans.forEach(([z0, z1]) => {
            copingTransforms.push({ x:  87.68, y: 0.08, z: (z0 + z1) * 0.5, sx: 0.65, sy: 0.16, sz: z1 - z0 });
            copingTransforms.push({ x: 104.32, y: 0.08, z: (z0 + z1) * 0.5, sx: 0.65, sy: 0.16, sz: z1 - z0 });
          });

          createInstancedBatch(
            new THREE.BoxGeometry(1, 1, 1),
            materialLib.concreteWarm,
            copingTransforms,
            worldStaticGroup,
            false
          );
        })();

        /* ----------------------------------------------------------------------
         * 2. STREAMLINED 4-LANE BOULEVARDS & 2-LANE STREETS (HIGH DETAIL)
         * ---------------------------------------------------------------------- */
        const ROAD_RECTS = [];

        (function buildRoadNetwork() {
          const yellowTransforms = [];
          const whiteTransforms = [];
          const curbTransforms = [];
          const grateTransforms = [];
          const manholeTransforms = [];
          const arrowShaftTransforms = [];
          const arrowHeadTransforms = [];
          const signalPoleTransforms = [];
          const signalArmTransforms = [];
          const signalBoxTransforms = [];
          const signalRedTransforms = [];
          const signalGreenTransforms = [];

          // Streamlined tactical road grid: fewer roads = much larger packed urban fighting blocks!
          const ROADS = [
            // North-South Arterials (only 3 clean corridors)
            { axis: 'z', pos:  -80, min: -248, max:  248, width: 20, lanes: 4 },
            { axis: 'z', pos:    0, min: -248, max:  -71, width: 20, lanes: 4 },
            { axis: 'z', pos:    0, min:    0, max:  248, width: 20, lanes: 4 },
            { axis: 'z', pos:  152, min: -248, max:  248, width: 12, lanes: 2 },
            // East-West Boulevards & Park Connector (only 4 clean corridors)
            { axis: 'x', pos: -168, min: -248, max:  192, width: 20, lanes: 4 },
            { axis: 'x', pos:  -36, min:   74, max:  152, width: 12, lanes: 2 },
            { axis: 'x', pos:   10, min: -248, max:  192, width: 20, lanes: 4 },
            { axis: 'x', pos:  168, min: -248, max:  192, width: 20, lanes: 4 }
          ];

          // Cut road spans cleanly around canals so flush bridges take over over water
          function clipAgainstCanals(r) {
            let segs = [[r.min, r.max]];
            CANALS.forEach((c) => {
              const next = [];
              segs.forEach(([a, b]) => {
                const overlap = r.axis === 'z'
                  ? (r.pos + r.width * 0.5 > c.xMin && r.pos - r.width * 0.5 < c.xMax)
                  : (r.pos + r.width * 0.5 > c.zMin && r.pos - r.width * 0.5 < c.zMax);
                if (!overlap) { next.push([a, b]); return; }
                const cMin = r.axis === 'z' ? c.zMin : c.xMin;
                const cMax = r.axis === 'z' ? c.zMax : c.xMax;
                if (b <= cMin || a >= cMax) { next.push([a, b]); return; }
                if (a < cMin) next.push([a, cMin]);
                if (b > cMax) next.push([cMax, b]);
              });
              segs = next;
            });
            return segs;
          }

          function nearCrossroad(r, coord) {
            if (r.axis === 'z') {
              const zs = r.pos === 152 ? [-168, -36, 10, 168] : [-168, 10, 168];
              for (let i = 0; i < zs.length; i++) {
                if (Math.abs(coord - zs[i]) < 13.5) return true;
              }
            } else {
              const xs = [-80, 0, 152];
              for (let i = 0; i < xs.length; i++) {
                if (Math.abs(coord - xs[i]) < 13.5) return true;
              }
            }
            return false;
          }

          ROADS.forEach((r) => {
            const pad = 2.0; // Crisp sidewalk setback for building facades
            if (r.axis === 'z') {
              ROAD_RECTS.push({ xMin: r.pos - r.width * 0.5 - pad, xMax: r.pos + r.width * 0.5 + pad, zMin: r.min, zMax: r.max });
            } else {
              ROAD_RECTS.push({ xMin: r.min, xMax: r.max, zMin: r.pos - r.width * 0.5 - pad, zMax: r.pos + r.width * 0.5 + pad });
            }

            const segs = clipAgainstCanals(r);
            segs.forEach(([a, b]) => {
              const len = b - a;
              if (len < 2) return;
              const mid = (a + b) * 0.5;
              const tex = asphaltTex.clone();
              tex.repeat.set(Math.max(1, (r.axis === 'z' ? r.width : len) / 14), Math.max(1, (r.axis === 'z' ? len : r.width) / 14));
              tex.needsUpdate = true;
              const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0.04 });
              const w = r.axis === 'z' ? r.width : len;
              const d = r.axis === 'z' ? len : r.width;
              const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
              mesh.rotation.x = -Math.PI * 0.5;
              mesh.position.set(r.axis === 'z' ? r.pos : mid, r.lanes === 4 ? 0.028 : 0.024, r.axis === 'z' ? mid : r.pos);
              mesh.receiveShadow = true;
              worldStaticGroup.add(mesh);

              const ry = r.axis === 'z' ? 0 : Math.PI * 0.5;
              const halfW = r.width * 0.5;

              // Raised granite sidewalk curbs + roadside storm drain grates
              let segIdx = 0;
              for (let p = a + 5; p <= b - 5; p += 10) {
                segIdx++;
                if (nearCrossroad(r, p)) continue;
                [-1, 1].forEach((side) => {
                  const off = side * (halfW + 0.22);
                  const cx = r.axis === 'z' ? r.pos + off : p;
                  const cz = r.axis === 'z' ? p : r.pos + off;
                  curbTransforms.push({ x: cx, y: 0.095, z: cz, ry, sx: 0.42, sy: 0.17, sz: 9.7 });

                  // Storm drain grate set along gutter every 20m
                  if (segIdx % 2 === 0) {
                    const gOff = side * (halfW - 0.58);
                    grateTransforms.push({
                      x: r.axis === 'z' ? r.pos + gOff : p,
                      y: 0.036,
                      z: r.axis === 'z' ? p : r.pos + gOff,
                      ry
                    });
                  }
                });

                // Recessed cast-iron manhole covers every 30m in traffic lane
                if (segIdx % 3 === 1) {
                  const mOff = (segIdx % 2 === 0 ? 1 : -1) * (r.lanes === 4 ? 2.4 : 1.6);
                  manholeTransforms.push({
                    x: r.axis === 'z' ? r.pos + mOff : p,
                    y: 0.035,
                    z: r.axis === 'z' ? p : r.pos + mOff
                  });
                }
              }

              // Detailed Painted Lane Markings
              for (let p = a + 4; p <= b - 4; p += 7.5) {
                if (nearCrossroad(r, p)) continue;
                if (r.lanes === 4) {
                  // Solid double-yellow boulevard centerline
                  [-0.22, 0.22].forEach((off) => {
                    yellowTransforms.push({
                      x: r.axis === 'z' ? r.pos + off : p,
                      y: 0.036,
                      z: r.axis === 'z' ? p : r.pos + off,
                      ry, sx: 0.15, sy: 1, sz: 7.5
                    });
                  });
                  // White dashed lane dividers at +/-4.7m
                  [-4.7, 4.7].forEach((off) => {
                    whiteTransforms.push({
                      x: r.axis === 'z' ? r.pos + off : p,
                      y: 0.036,
                      z: r.axis === 'z' ? p : r.pos + off,
                      ry, sx: 0.15, sy: 1, sz: 3.5
                    });
                  });
                  // Crisp white shoulder lines
                  [-9.15, 9.15].forEach((off) => {
                    whiteTransforms.push({
                      x: r.axis === 'z' ? r.pos + off : p,
                      y: 0.036,
                      z: r.axis === 'z' ? p : r.pos + off,
                      ry, sx: 0.18, sy: 1, sz: 7.5
                    });
                  });
                } else {
                  // 2-lane amber dashed center line + white shoulders
                  yellowTransforms.push({
                    x: r.axis === 'z' ? r.pos : p,
                    y: 0.034,
                    z: r.axis === 'z' ? p : r.pos,
                    ry, sx: 0.15, sy: 1, sz: 3.5
                  });
                  [-5.25, 5.25].forEach((off) => {
                    whiteTransforms.push({
                      x: r.axis === 'z' ? r.pos + off : p,
                      y: 0.034,
                      z: r.axis === 'z' ? p : r.pos + off,
                      ry, sx: 0.15, sy: 1, sz: 7.5
                    });
                  });
                }
              }
            });
          });

          // Detailed Major 4-Lane Intersections: Zebra Crosswalks, Solid Stop Bars, Painted Lane Arrows & Overhead Traffic Signal Gantries
          const majorCrossings = [
            [-80, -168], [0, -168], [-80, 10], [0, 10], [-80, 168], [0, 168]
          ];
          majorCrossings.forEach(([ix, iz]) => {
            // 4-way Zebra Crosswalks + Solid White Stop Bars + Directional Lane Arrows
            [-1, 1].forEach((dir) => {
              const cwOff = dir * 11.6;
              const stopOff = dir * 14.0;
              const arrOff = dir * 18.6;

              for (let s = -7.6; s <= 7.6; s += 1.9) {
                // North/South crosswalk bars
                if (!(ix === 0 && iz === 10 && dir === -1)) {
                  whiteTransforms.push({ x: ix + s, y: 0.038, z: iz + cwOff, ry: 0, sx: 0.78, sy: 1, sz: 2.8 });
                }
                // East/West crosswalk bars
                whiteTransforms.push({ x: ix + cwOff, y: 0.038, z: iz + s, ry: Math.PI * 0.5, sx: 0.78, sy: 1, sz: 2.8 });
              }

              // Solid White Stop Bars across incoming right-hand lanes
              if (!(ix === 0 && iz === 10 && dir === -1)) {
                whiteTransforms.push({ x: ix + dir * 4.8, y: 0.038, z: iz + stopOff, ry: 0, sx: 8.6, sy: 1, sz: 0.48 });
                // Painted white forward lane arrows
                [2.4, 7.0].forEach((laneOff) => {
                  const ax = ix + dir * laneOff;
                  const az = iz + arrOff;
                  const aRy = dir > 0 ? 0 : Math.PI;
                  arrowShaftTransforms.push({ x: ax, y: 0.038, z: az, ry: aRy });
                  arrowHeadTransforms.push({ x: ax, y: 0.038, z: az - dir * 1.45, ry: aRy });
                });
              }
              whiteTransforms.push({ x: ix + stopOff, y: 0.038, z: iz - dir * 4.8, ry: Math.PI * 0.5, sx: 8.6, sy: 1, sz: 0.48 });
              [2.4, 7.0].forEach((laneOff) => {
                const ax = ix + arrOff;
                const az = iz - dir * laneOff;
                const aRy = dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
                arrowShaftTransforms.push({ x: ax, y: 0.038, z: az, ry: aRy });
                arrowHeadTransforms.push({ x: ax - dir * 1.45, y: 0.038, z: az, ry: aRy });
              });
            });

            // Cantilevered Steel Traffic Signal Gantries on diagonal intersection corners
            [
              { x: ix + 11.4, z: iz + 11.4, ry: -Math.PI * 0.5, isGreen: true },
              { x: ix - 11.4, z: iz - 11.4, ry:  Math.PI * 0.5, isGreen: true },
              { x: ix - 11.4, z: iz + 11.4, ry:  0,             isGreen: false },
              { x: ix + 11.4, z: iz - 11.4, ry:  Math.PI,       isGreen: false }
            ].forEach((sig) => {
              const c = Math.cos(sig.ry), s = Math.sin(sig.ry);
              signalPoleTransforms.push({ x: sig.x, y: 3.1, z: sig.z });
              signalArmTransforms.push({ x: sig.x + s * 2.4, y: 6.0, z: sig.z + c * 2.4, ry: sig.ry });
              const bx = sig.x + s * 3.8;
              const bz = sig.z + c * 3.8;
              signalBoxTransforms.push({ x: bx, y: 5.55, z: bz, ry: sig.ry });
              if (sig.isGreen) {
                signalGreenTransforms.push({ x: bx + c * 0.18, y: 5.32, z: bz - s * 0.18, ry: sig.ry });
              } else {
                signalRedTransforms.push({ x: bx + c * 0.18, y: 5.76, z: bz - s * 0.18, ry: sig.ry });
              }
            });
          });

          // Secondary 2-lane Harbor Road Intersections (crosswalks at [152, -168], [152, 10], [152, 168])
          [[152, -168], [152, 10], [152, 168]].forEach(([ix, iz]) => {
            [-11.4, 11.4].forEach((off) => {
              for (let s = -4.2; s <= 4.2; s += 1.65) {
                whiteTransforms.push({ x: ix + s, y: 0.036, z: iz + off, ry: 0, sx: 0.68, sy: 1, sz: 2.4 });
              }
            });
          });

          const yellowMat = new THREE.MeshBasicMaterial({ color: 0xe3b93d });
          const whiteMat = new THREE.MeshBasicMaterial({ color: 0xdfe5eb });
          const markGeo = new THREE.PlaneGeometry(1, 1);
          markGeo.rotateX(-Math.PI * 0.5);

          const arrowHeadGeo = new THREE.ConeGeometry(0.55, 1.05, 3);
          arrowHeadGeo.rotateX(-Math.PI * 0.5);
          arrowHeadGeo.scale(1, 0.04, 1);

          const grateMat = new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.55, metalness: 0.68 });
          const manholeMat = new THREE.MeshStandardMaterial({ color: 0x454a50, roughness: 0.62, metalness: 0.55 });
          const redGlowMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
          const greenGlowMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });

          createInstancedBatch(markGeo, yellowMat, yellowTransforms, worldStaticGroup, false);
          createInstancedBatch(markGeo, whiteMat, whiteTransforms, worldStaticGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(1, 1, 1), materialLib.concreteWarm, curbTransforms, worldStaticGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.65, 0.03, 0.95), grateMat, grateTransforms, worldStaticGroup, false);
          createInstancedBatch(new THREE.CylinderGeometry(0.42, 0.42, 0.025, 12), manholeMat, manholeTransforms, worldStaticGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.32, 0.02, 2.2), whiteMat, arrowShaftTransforms, worldStaticGroup, false);
          createInstancedBatch(arrowHeadGeo, whiteMat, arrowHeadTransforms, worldStaticGroup, false);

          createInstancedBatch(new THREE.CylinderGeometry(0.11, 0.16, 6.2, 8), materialLib.darkSteel, signalPoleTransforms, bridgeShadowGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.14, 0.14, 4.9), materialLib.darkSteel, signalArmTransforms, bridgeShadowGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.34, 1.05, 0.34), materialLib.charcoal, signalBoxTransforms, bridgeShadowGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.12, 0.22, 0.22), redGlowMat, signalRedTransforms, bridgeShadowGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.12, 0.22, 0.22), greenGlowMat, signalGreenTransforms, bridgeShadowGroup, false);
        })();

        /* ----------------------------------------------------------------------
         * 3. FLUSH ROAD-LEVEL ARCHITECTURAL STEEL-ARCH & GIRDER CANAL BRIDGES
         * ---------------------------------------------------------------------- */
        const bridgeSteelMat = new THREE.MeshStandardMaterial({ color: 0x353e47, roughness: 0.44, metalness: 0.66 });
        const bridgeSteelAccent = new THREE.MeshStandardMaterial({ color: 0x525d68, roughness: 0.48, metalness: 0.58 });
        const bridgeMarkYellow = new THREE.MeshBasicMaterial({ color: 0xe3b93d });
        const bridgeMarkWhite = new THREE.MeshBasicMaterial({ color: 0xdfe5eb });

        BRIDGES.forEach((b) => {
          const g = new THREE.Group();
          g.position.set(b.cx, 0, b.cz);
          if (b.axis === 'x') g.rotation.y = Math.PI * 0.5;

          const deckY = b.deckY;
          const roadW = b.roadW;
          const walkW = (b.width - roadW) * 0.5;
          const spanOverlap = b.span + 1.2; // Seamless overlap into stone canal embankment

          // 1. Flush Reinforced Concrete Deck Slab & Road-Level Asphalt Surface
          const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.62, spanOverlap), materialLib.concrete);
          deck.position.set(0, deckY - 0.31, 0);
          deck.castShadow = true;
          deck.receiveShadow = true;
          g.add(deck);

          const deckTex = asphaltTex.clone();
          deckTex.repeat.set(Math.max(1, roadW / 14), Math.max(1, spanOverlap / 14));
          deckTex.needsUpdate = true;
          const deckRoadMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.88, metalness: 0.04 });
          const deckRoad = new THREE.Mesh(new THREE.PlaneGeometry(roadW, spanOverlap), deckRoadMat);
          deckRoad.rotation.x = -Math.PI * 0.5;
          deckRoad.position.set(0, deckY + 0.008, 0);
          deckRoad.receiveShadow = true;
          g.add(deckRoad);

          // Continuous Lane Markings seamlessly matching the 4-lane / 2-lane road markings
          if (b.lanes === 4) {
            [-0.22, 0.22].forEach((ox) => {
              const yl = new THREE.Mesh(new THREE.PlaneGeometry(0.15, spanOverlap), bridgeMarkYellow);
              yl.rotation.x = -Math.PI * 0.5;
              yl.position.set(ox, deckY + 0.015, 0);
              g.add(yl);
            });
            [-4.7, 4.7].forEach((ox) => {
              for (let z = -b.span * 0.36; z <= b.span * 0.36; z += 5.5) {
                const wl = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 3.0), bridgeMarkWhite);
                wl.rotation.x = -Math.PI * 0.5;
                wl.position.set(ox, deckY + 0.015, z);
                g.add(wl);
              }
            });
            [-9.15, 9.15].forEach((ox) => {
              const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.18, spanOverlap), bridgeMarkWhite);
              sh.rotation.x = -Math.PI * 0.5;
              sh.position.set(ox, deckY + 0.015, 0);
              g.add(sh);
            });
          } else {
            for (let z = -b.span * 0.36; z <= b.span * 0.36; z += 5.5) {
              const yl = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 3.0), bridgeMarkYellow);
              yl.rotation.x = -Math.PI * 0.5;
              yl.position.set(0, deckY + 0.015, z);
              g.add(yl);
            }
            [-5.25, 5.25].forEach((ox) => {
              const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.15, spanOverlap), bridgeMarkWhite);
              sh.rotation.x = -Math.PI * 0.5;
              sh.position.set(ox, deckY + 0.015, 0);
              g.add(sh);
            });
          }

          // Heavy Steel Finger Expansion Joints at both ends where road meets bridge deck
          [-1, 1].forEach((dir) => {
            const joint = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.03, 0.38), bridgeSteelAccent);
            joint.position.set(0, deckY + 0.012, dir * (b.span * 0.5 + 0.12));
            g.add(joint);

            // Cut-Stone Canal Embankment Abutments & Underwater Pier Footings
            const abut = new THREE.Mesh(new THREE.BoxGeometry(b.width + 1.4, 3.6, 2.2), materialLib.stoneBase);
            abut.position.set(0, deckY - 1.82, dir * (b.span * 0.5 + 0.85));
            abut.receiveShadow = true;
            g.add(abut);

            // Ornamental Stone Bridgehead Corner Piers with Classic Lanterns
            [-1, 1].forEach((side) => {
              const px = side * (b.width * 0.5 - 0.62);
              const pz = dir * (b.span * 0.5 + 0.65);
              const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.85, 1.38), materialLib.stoneBase);
              plinth.position.set(px, deckY + 0.92, pz);
              plinth.castShadow = true;
              plinth.receiveShadow = true;
              g.add(plinth);

              const cap = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 1.56), materialLib.concreteWarm);
              cap.position.set(px, deckY + 1.92, pz);
              g.add(cap);

              // Classic European Bridge Lamp Post + Warm Glowing Lantern Globe
              const lPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.75, 8), bridgeSteelMat);
              lPost.position.set(px, deckY + 2.85, pz);
              g.add(lPost);

              const globe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), materialLib.warmLight);
              globe.position.set(px, deckY + 3.82, pz);
              g.add(globe);

              const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.22, 8), bridgeSteelMat);
              finial.position.set(px, deckY + 4.1, pz);
              g.add(finial);
            });
          });

          // 2. Underwater Stone-Faced Mid-Canal Support Piers with Cutwater Noses & Steel Underside Girders
          const pierOffsets = b.lanes === 4 ? [-7.2, 0, 7.2] : [-4.2, 4.2];
          pierOffsets.forEach((px) => {
            const girder = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, spanOverlap + 0.4), bridgeSteelMat);
            girder.position.set(px, deckY - 0.88, 0);
            g.add(girder);

            const subPier = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.92, 3.1, 8), materialLib.stoneBase);
            subPier.position.set(px, deckY - 2.05, 0);
            g.add(subPier);
          });

          // Lateral steel underside cross-beams tying the girders together
          [-b.span * 0.28, 0, b.span * 0.28].forEach((cz) => {
            const xBeam = new THREE.Mesh(new THREE.BoxGeometry(b.width - 0.6, 0.45, 0.32), bridgeSteelAccent);
            xBeam.position.set(0, deckY - 0.82, cz);
            g.add(xBeam);
          });

          // 3. Raised Granite Pedestrian Sidewalks, Ornamental Guard Railings & Parabolic Steel-Truss Arches
          const archRise = 6.2;
          const archSegs = 10;
          [-1, 1].forEach((side) => {
            const walkX = side * (roadW * 0.5 + walkW * 0.5);
            const railX = side * (b.width * 0.5 - 0.34);

            // Raised granite pedestrian sidewalk + beveled curb
            const walk = new THREE.Mesh(new THREE.BoxGeometry(walkW, 0.22, spanOverlap), materialLib.concreteWarm);
            walk.position.set(walkX, deckY + 0.11, 0);
            walk.receiveShadow = true;
            g.add(walk);

            // Outer structural steel fascia plate beam along bridge flank
            const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.15, spanOverlap), bridgeSteelMat);
            fascia.position.set(side * (b.width * 0.5 - 0.12), deckY - 0.32, 0);
            g.add(fascia);

            // Multi-bar European steel guard railing + vertical balusters
            const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, b.span), bridgeSteelMat);
            topRail.position.set(railX, deckY + 1.24, 0);
            topRail.castShadow = true;
            g.add(topRail);

            const midRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, b.span), bridgeSteelAccent);
            midRail.position.set(railX, deckY + 0.72, 0);
            g.add(midRail);

            const lowKick = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, b.span), materialLib.concreteDark);
            lowKick.position.set(railX, deckY + 0.34, 0);
            g.add(lowKick);

            const postCount = Math.floor(b.span / 1.8);
            for (let p = 1; p < postCount; p++) {
              const pz = -b.span * 0.5 + (b.span * p) / postCount;
              const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.94, 0.1), bridgeSteelMat);
              post.position.set(railX, deckY + 0.76, pz);
              g.add(post);
            }

            // Majestic Twin Parabolic Steel-Truss Arches on 4-Lane Arterial Bridges
            if (b.arched) {
              const archX = side * (b.width * 0.5 - 0.52);
              for (let s = 0; s < archSegs; s++) {
                const t0 = s / archSegs;
                const t1 = (s + 1) / archSegs;
                const z0 = (t0 - 0.5) * b.span;
                const z1 = (t1 - 0.5) * b.span;
                const y0 = deckY + 0.45 + Math.sin(t0 * Math.PI) * archRise;
                const y1 = deckY + 0.45 + Math.sin(t1 * Math.PI) * archRise;
                const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.14;
                const segPitch = -Math.atan2(y1 - y0, z1 - z0);

                // Heavy riveted steel arch rib
                const rib = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, segLen), bridgeSteelMat);
                rib.position.set(archX, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
                rib.rotation.x = segPitch;
                rib.castShadow = true;
                g.add(rib);

                // Vertical tension hanger rod down to deck
                if (s > 0 && s < archSegs) {
                  const hH = y0 - (deckY + 0.22);
                  const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, hH, 8), bridgeSteelAccent);
                  hanger.position.set(archX, deckY + 0.22 + hH * 0.5, z0);
                  g.add(hanger);
                }
              }
            }

            // Side parapet collider keeping full roadW open while preventing tanks from falling off the bridge edge
            if (b.axis === 'z') {
              addBoxCollider(b.cx + railX, b.cz, 0.9, spanOverlap);
            } else {
              addBoxCollider(b.cx, b.cz - railX, spanOverlap, 0.9);
            }
          });

          // Overhead Lateral Wind-Bracing Truss Struts connecting the twin arches (high ~6.5m clearance for tanks)
          if (b.arched) {
            const archSpanX = b.width - 1.04;
            [-0.22, 0, 0.22].forEach((zFrac) => {
              const t = zFrac + 0.5;
              const y = deckY + 0.45 + Math.sin(t * Math.PI) * archRise;
              const strut = new THREE.Mesh(new THREE.BoxGeometry(archSpanX, 0.36, 0.36), bridgeSteelMat);
              strut.position.set(0, y, zFrac * b.span);
              strut.castShadow = true;
              g.add(strut);
            });
          }

          bridgeShadowGroup.add(g);
        });

        /* ----------------------------------------------------------------------
         * 4. MODERN CIVIC TOWN HALL & ADJACENT GRASSFIELD PARK
         * ---------------------------------------------------------------------- */
        (function buildTownHallAndPark() {
          const civicGroup = new THREE.Group();
          civicGroup.name = 'TownHallAndGrassfieldPark';

          // --- Stone Civic Courtyard Plaza (x: -68..10, z: -71..-1) ---
          const plazaW = 78;
          const plazaD = 70;
          const plazaMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(plazaW, plazaD),
            new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.86, metalness: 0.02 })
          );
          plazaMesh.rotation.x = -Math.PI * 0.5;
          plazaMesh.position.set(-29, 0.05, -36);
          plazaMesh.receiveShadow = true;
          civicGroup.add(plazaMesh);

          // --- Modern Civic Town Hall Centerpiece (centered at x = -36, z = -46) ---
          const thX = -36;
          const thZ = -46;
          const thGroup = new THREE.Group();
          thGroup.position.set(thX, 0.05, thZ);

          // Elevated stone podium plinth (38m wide x 26m deep x 1.45m high)
          const podium = new THREE.Mesh(new THREE.BoxGeometry(38, 1.45, 26), materialLib.stoneBase);
          podium.position.set(0, 0.725, 0);
          podium.castShadow = true;
          podium.receiveShadow = true;
          thGroup.add(podium);

          // Wide ceremonial stone front steps (z = +13 to +21.5 -> world z = -33..-24.5)
          const stepCount = 6;
          for (let s = 0; s < stepCount; s++) {
            const sh = 1.45 * ((stepCount - s) / stepCount);
            const step = new THREE.Mesh(new THREE.BoxGeometry(26, sh, 0.9), materialLib.concreteWarm);
            step.position.set(0, sh * 0.5, 13.45 + s * 0.85);
            step.receiveShadow = true;
            thGroup.add(step);
          }

          // Main Civic Hall Massing (Warm Concrete + Recessed Glazed Atrium)
          const mainBody = new THREE.Mesh(new THREE.BoxGeometry(32, 13.5, 19), materialLib.concreteWarm);
          mainBody.position.set(0, 1.45 + 6.75, -1.5);
          mainBody.castShadow = true;
          mainBody.receiveShadow = true;
          thGroup.add(mainBody);

          // Tall Glazed Civic Atrium Front Facade
          const atrium = new THREE.Mesh(new THREE.BoxGeometry(18.5, 10.6, 0.4), materialLib.officeGlass);
          atrium.position.set(0, 1.45 + 5.5, 8.05);
          thGroup.add(atrium);

          // Monumental Front Colonnade Portico Columns (8 fluted stone/concrete columns)
          for (let i = 0; i < 8; i++) {
            const cx = -13.65 + i * 3.9;
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 12.6, 12), materialLib.stucco);
            col.position.set(cx, 1.45 + 6.3, 11.4);
            col.castShadow = true;
            col.receiveShadow = true;
            thGroup.add(col);
          }

          // Deep Overhanging Roof Cornice & Portico Entablature
          const cornice = new THREE.Mesh(new THREE.BoxGeometry(36.4, 1.55, 25.2), materialLib.concrete);
          cornice.position.set(0, 1.45 + 13.3, 0.5);
          cornice.castShadow = true;
          cornice.receiveShadow = true;
          thGroup.add(cornice);

          // Modern Rooftop Clock & Bell Pavilion Tower
          const clockBase = new THREE.Mesh(new THREE.BoxGeometry(8.6, 5.4, 8.6), materialLib.concreteWarm);
          clockBase.position.set(0, 1.45 + 14.0 + 2.7, -1.0);
          clockBase.castShadow = true;
          thGroup.add(clockBase);

          const clockCrown = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.45, 9.2), materialLib.darkSteel);
          clockCrown.position.set(0, 1.45 + 19.6, -1.0);
          thGroup.add(clockCrown);

          // Illuminated clock faces on North & South sides
          [-4.34, 4.34].forEach((cz) => {
            const face = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.12, 20), materialLib.warmLight);
            face.rotation.x = Math.PI * 0.5;
            face.position.set(0, 1.45 + 16.9, -1.0 + cz);
            thGroup.add(face);
          });

          // Ceremonial Flagpole on Plaza Forecourt
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 14, 8), materialLib.brushedSteel);
          pole.position.set(0, 7.0, 26.5);
          thGroup.add(pole);

          civicGroup.add(thGroup);
          addBoxCollider(thX, thZ, 38.6, 26.6);
          addCircleCollider(thX, thZ + 26.5, 0.5);

          // --- Compact Grassfield Park beside Town Hall (x: 10..74, z: -69..-4) ---
          const parkCx = 42;
          const parkCz = -36.5;
          const parkW = 64;
          const parkD = 65;

          const grassMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(parkW, parkD),
            new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94, metalness: 0.0 })
          );
          grassMesh.rotation.x = -Math.PI * 0.5;
          grassMesh.position.set(parkCx, 0.08, parkCz);
          grassMesh.receiveShadow = true;
          civicGroup.add(grassMesh);

          // Low Stone Park Edging Curb around perimeter
          const edgeMat = materialLib.concreteWarm;
          const edgeH = 0.24;
          [
            [parkCx, -69.1, parkW + 0.6, 0.5],
            [parkCx, -3.9,  parkW + 0.6, 0.5],
            [9.9,    parkCz, 0.5, parkD],
            [74.1,   parkCz, 0.5, parkD]
          ].forEach(([ex, ez, ew, ed]) => {
            const curb = new THREE.Mesh(new THREE.BoxGeometry(ew, edgeH, ed), edgeMat);
            curb.position.set(ex, 0.08 + edgeH * 0.5, ez);
            curb.receiveShadow = true;
            civicGroup.add(curb);
          });

          // Clean Cross-Park Stone Walkways preserving open tank sightlines across the grass
          const walkMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.88 });
          const pathEW = new THREE.Mesh(new THREE.PlaneGeometry(parkW - 1.2, 4.6), walkMat);
          pathEW.rotation.x = -Math.PI * 0.5;
          pathEW.position.set(parkCx, 0.095, parkCz);
          pathEW.receiveShadow = true;
          civicGroup.add(pathEW);

          const pathNS = new THREE.Mesh(new THREE.PlaneGeometry(4.6, parkD - 1.2), walkMat);
          pathNS.rotation.x = -Math.PI * 0.5;
          pathNS.position.set(parkCx, 0.096, parkCz);
          pathNS.receiveShadow = true;
          civicGroup.add(pathNS);

          // Low Central Park Reflection Basin / Fountain Ring (low profile so sightlines stay clear)
          const basinRing = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.6, 0.52, 24), materialLib.stoneBase);
          basinRing.position.set(parkCx, 0.34, parkCz);
          basinRing.receiveShadow = true;
          civicGroup.add(basinRing);

          const basinWater = new THREE.Mesh(
            new THREE.CylinderGeometry(3.85, 3.85, 0.1, 24),
            new THREE.MeshStandardMaterial({ color: 0x3b7b90, roughness: 0.15, metalness: 0.25 })
          );
          basinWater.position.set(parkCx, 0.54, parkCz);
          civicGroup.add(basinWater);
          addCircleCollider(parkCx, parkCz, 4.6);

          bridgeShadowGroup.add(civicGroup);
        })();

        /* ----------------------------------------------------------------------
         * 5. FOUR TEAM BASES (NW, NE, SW, SE STAGING YARDS & COMMAND POSTS)
         * ---------------------------------------------------------------------- */
        function buildTeamBase(spawnCfg, accentHex) {
          const b = spawnCfg.bounds;
          const bw = b.xMax - b.xMin;
          const bd = b.zMax - b.zMin;
          const cx = (b.xMin + b.xMax) * 0.5;
          const cz = (b.zMin + b.zMax) * 0.5;

          // Flattened reinforced concrete military staging apron
          const pad = new THREE.Mesh(
            new THREE.PlaneGeometry(bw, bd),
            new THREE.MeshStandardMaterial({ map: plazaTex, color: 0x959b9f, roughness: 0.9, metalness: 0.03 })
          );
          pad.rotation.x = -Math.PI * 0.5;
          pad.position.set(cx, 0.036, cz);
          pad.receiveShadow = true;
          worldStaticGroup.add(pad);

          // Perimeter yellow-and-black hazard border lines on staging yard
          const borderMat = materialLib.hazardStripe;
          const frontZ = spawnCfg.heading === 0 ? b.zMax - 0.6 : b.zMin + 0.6;
          const frontBorder = new THREE.Mesh(new THREE.PlaneGeometry(bw - 4, 0.6), borderMat);
          frontBorder.rotation.x = -Math.PI * 0.5;
          frontBorder.position.set(cx, 0.044, frontZ);
          worldStaticGroup.add(frontBorder);

          // Painted Tank Spawn Pads (4 bays spaced for ~10m long modern/WWII tanks)
          const padMarkMat = new THREE.MeshBasicMaterial({ color: accentHex });
          const padSurfMat = new THREE.MeshStandardMaterial({ color: 0x4d5257, roughness: 0.88 });

          spawnCfg.pads.forEach((p) => {
            const bay = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 12.4), padSurfMat);
            bay.rotation.x = -Math.PI * 0.5;
            bay.position.set(p.x, 0.046, p.z);
            bay.receiveShadow = true;
            worldStaticGroup.add(bay);

            // Front directional chevron strip + corner brackets
            const frontDir = Math.cos(p.heading);
            const strip = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 0.58), padMarkMat);
            strip.rotation.x = -Math.PI * 0.5;
            strip.position.set(p.x, 0.054, p.z + frontDir * 5.7);
            worldStaticGroup.add(strip);
          });

          // Reinforced Concrete Command Pillbox Bunker + Steel Radio/Radar Tower on Rear Flank
          const rearZ = spawnCfg.heading === 0 ? b.zMin + 6.2 : b.zMax - 6.2;
          const bunkerX = cx - 20;
          const bunker = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.3, 5.8), materialLib.concreteDark);
          bunker.position.set(bunkerX, 1.65, rearZ);
          bunker.castShadow = true;
          bunker.receiveShadow = true;
          bridgeShadowGroup.add(bunker);

          // Bunker overhanging blast slab & observation slit
          const slab = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.45, 6.4), materialLib.concrete);
          slab.position.set(bunkerX, 3.45, rearZ);
          slab.castShadow = true;
          bridgeShadowGroup.add(slab);

          const slitZ = rearZ + (spawnCfg.heading === 0 ? 2.92 : -2.92);
          const slit = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.42, 0.16), materialLib.rubberBlack);
          slit.position.set(bunkerX, 2.35, slitZ);
          bridgeShadowGroup.add(slit);
          addBoxCollider(bunkerX, rearZ, 9.6, 6.2);

          // Communications Mast + Dish
          const mastX = bunkerX + 6.6;
          const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.24, 15.5, 8), materialLib.darkSteel);
          mast.position.set(mastX, 7.75, rearZ);
          bridgeShadowGroup.add(mast);
          const cross = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 0.14), materialLib.brushedSteel);
          cross.position.set(mastX, 13.8, rearZ);
          bridgeShadowGroup.add(cross);
          addCircleCollider(mastX, rearZ, 0.65);

          // Rear Ammo / Fuel Depot Shelter on opposite flank
          const depotX = cx + 21;
          const depot = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.9, 4.8), materialLib.concreteWarm);
          depot.position.set(depotX, 1.45, rearZ);
          depot.castShadow = true;
          depot.receiveShadow = true;
          bridgeShadowGroup.add(depot);
          addBoxCollider(depotX, rearZ, 8.0, 5.2);
        }

        buildTeamBase(SPAWNS.north, 0x34d399);
        buildTeamBase(SPAWNS.east,  0x38bdf8);
        buildTeamBase(SPAWNS.west,  0xfbbf24);
        buildTeamBase(SPAWNS.south, 0xfb7185);

        /* ----------------------------------------------------------------------
         * 6. PACKED WWII-STYLE CITY BLOCKS (ALL 9 CityAssets BUILDINGS INSTANCED)
         * ---------------------------------------------------------------------- */
        // Pre-declare destructible wall locations in courtyards, park edges, alleys & all 4 base exits
        const WALL_BLUEPRINTS = [
          // Grassfield Park Street Perimeter Brick Walls (breachable into park!)
          { x: 24,   z: -70.2, len: 14, rows: 3, ry: 0, type: 'brick' },
          { x: 60,   z: -70.2, len: 14, rows: 3, ry: 0, type: 'brick' },
          { x: 24,   z: -2.6,  len: 14, rows: 3, ry: 0, type: 'brick' },
          { x: 60,   z: -2.6,  len: 14, rows: 3, ry: 0, type: 'brick' },
          // Town Hall Courtyard Flanking Low Brick Walls
          { x: -64,  z: -2.6,  len: 10, rows: 3, ry: 0, type: 'brick' },
          { x: -12,  z: -2.6,  len: 10, rows: 3, ry: 0, type: 'brick' },
          // Urban Alley & Courtyard Tactical Walls inside the expanded city quarters
          { x: -146, z: -78,   len: 10, rows: 4, ry: 0, type: 'brick' },
          { x: -146, z:  84,   len: 10, rows: 4, ry: 0, type: 'cinder' },
          { x: -40,  z:  48,   len: 9,  rows: 4, ry: Math.PI * 0.5, type: 'cinder' },
          { x:  48,  z:  48,   len: 9,  rows: 4, ry: Math.PI * 0.5, type: 'brick' },
          { x: -40,  z: -126,  len: 9,  rows: 4, ry: Math.PI * 0.5, type: 'brick' },
          { x:  74,  z: -126,  len: 10, rows: 4, ry: Math.PI * 0.5, type: 'cinder' },
          { x: -40,  z:  126,  len: 9,  rows: 4, ry: Math.PI * 0.5, type: 'brick' },
          { x:  74,  z:  126,  len: 10, rows: 4, ry: Math.PI * 0.5, type: 'cinder' },
          { x: 118,  z: -22,   len: 9,  rows: 4, ry: 0, type: 'brick' },
          { x: 118,  z:  44,   len: 9,  rows: 4, ry: Math.PI * 0.5, type: 'brick' },
          { x: 191,  z: -20,   len: 11, rows: 3, ry: Math.PI * 0.5, type: 'brick' },
          { x: 191,  z:  38,   len: 11, rows: 3, ry: Math.PI * 0.5, type: 'brick' },
          // Forward Cinderblock Defense Walls across all 4 Team Bases (breachable exit lanes!)
          { x: -142, z: -180.5, len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: -108, z: -180.5, len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: 96,   z: -180.5, len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: 126,  z: -180.5, len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: -142, z: 180.5,  len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: -108, z: 180.5,  len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: 96,   z: 180.5,  len: 12, rows: 4, ry: 0, type: 'cinder' },
          { x: 126,  z: 180.5,  len: 12, rows: 4, ry: 0, type: 'cinder' }
        ];

        const buildingPlacements = [];
        const placedFootprints = []; // { xMin, xMax, zMin, zMax }
        const catalogById = Object.fromEntries(CityAssets.CATALOG.map((c) => [c.id, c]));
        const allBuildingIds = CityAssets.CATALOG.map((c) => c.id);

        function overlapsRect(a, b, pad = 0) {
          return !(a.xMax + pad <= b.xMin || a.xMin - pad >= b.xMax || a.zMax + pad <= b.zMin || a.zMin - pad >= b.zMax);
        }

        // Build slim clearance zones around destructible walls
        const wallClearZones = WALL_BLUEPRINTS.map((w) => {
          const rot = Math.abs(Math.sin(w.ry)) > 0.7;
          const hw = (rot ? 1.8 : w.len * 0.5 + 1.2);
          const hd = (rot ? w.len * 0.5 + 1.2 : 1.8);
          return { xMin: w.x - hw, xMax: w.x + hw, zMin: w.z - hd, zMax: w.z + hd };
        });

        // Forbidden zones for city buildings (canals, ocean, civic plaza/park, all 4 team bases, quay promenade, roads, walls)
        const NO_BUILD_ZONES = [
          { xMin: OCEAN_X - 15, xMax: 400, zMin: -300, zMax: 300 }, // Ocean & Quay Promenade
          { xMin: -123, xMax: 220, zMin: -95, zMax: -73 },          // North Canal & embankments
          { xMin: -123, xMax: 220, zMin: 73, zMax: 97 },            // South Canal & embankments
          { xMin: 85, xMax: 107, zMin: -78, zMax: 78 },             // Connector Canal & embankments
          { xMin: -70, xMax: 78, zMin: -74, zMax: 1 },              // Town Hall Plaza & Grassfield Park
          ...Object.values(SPAWNS).map((sp) => ({
            xMin: sp.bounds.xMin - 4,
            xMax: sp.bounds.xMax + 4,
            zMin: sp.bounds.zMin - 4,
            zMax: sp.bounds.zMax + 4
          })),
          ...ROAD_RECTS,
          ...wallClearZones
        ];

        function tryPlaceBuilding(id, x, z, rotationY, minGap = 1.35) {
          const meta = catalogById[id];
          if (!meta) return false;
          const quarter = Math.round((rotationY / (Math.PI * 0.5)) % 4);
          const rotated = Math.abs(quarter) % 2 === 1;
          const bw = rotated ? meta.depth : meta.width;
          const bd = rotated ? meta.width : meta.depth;
          const box = { xMin: x - bw * 0.5, xMax: x + bw * 0.5, zMin: z - bd * 0.5, zMax: z + bd * 0.5 };

          // Stay cleanly inside the 500m x 500m city perimeter
          if (box.xMin < -246 || box.xMax > 190 || box.zMin < -246 || box.zMax > 246) return false;

          for (let i = 0; i < NO_BUILD_ZONES.length; i++) {
            if (overlapsRect(box, NO_BUILD_ZONES[i], 0.35)) return false;
          }
          for (let i = 0; i < placedFootprints.length; i++) {
            if (overlapsRect(box, placedFootprints[i], minGap)) return false;
          }

          const bIdx = buildingPlacements.length;
          const bh = meta.height || 15.0;
          buildingPlacements.push({ id, x, y: 0, z, rotationY, bw, bd, bh });
          placedFootprints.push(box);
          const colBox = addBoxCollider(x, z, bw + 0.5, bd + 0.5, bh, 'building');
          buildingRecords.push({
            id: 'bldg_' + bIdx,
            assetId: id,
            bIdx,
            x, z, bw, bd, bh,
            hp: Math.round(680 + (meta.stories || 4) * 140),
            maxHp: Math.round(680 + (meta.stories || 4) * 140),
            stage: 0,
            colliderBox: colBox,
            rubbleGroup: null
          });
          return true;
        }

        // Dense WWII European Urban Block Packer — packs buildings tightly across the larger road-reduced quarters
        (function generatePackedClassicCity() {
          const rng = mulberry32(202611);
          let typeCursor = 0;

          // 1. Curated Hero Landmarks facing Town Hall, Park, Bridges & Waterfront
          const heroSpots = [
            // Venice Waterfront Island facing Bare Ocean & Canals
            ['cornerMixedUse',          117, -11, Math.PI * 0.5],
            ['cafeStudioDuplex',        176, -11, Math.PI * 0.5],
            ['steppedTerraceResidence', 176, -62, Math.PI * 0.5],
            ['brickTownhouse',          117, -62, 0],
            ['glassOfficeBlock',        176,  31, Math.PI * 0.5],
            ['minimalistApartment',     117,  31, Math.PI],
            ['twinBlockApartments',     126,  64, Math.PI],
            ['cafeStudioDuplex',        176,  64, Math.PI * 0.5],

            // Grand 4-Lane Boulevard Frontage directly across from Town Hall & Grassfield Park
            ['glassOfficeBlock',        -58,  30, Math.PI],
            ['cornerMixedUse',          -22,  30, Math.PI],
            ['modernSupermarket',        24,  30, Math.PI],
            ['concreteParkingDeck',      69,  30, Math.PI],

            // Iconic North & South Canal Embankment Facades
            ['glassOfficeBlock',        -58, -106, 0],
            ['steppedTerraceResidence', -22, -106, 0],
            ['cornerMixedUse',           24, -106, 0],
            ['brickTownhouse',           69, -106, 0],
            ['twinBlockApartments',     124, -106, 0],
            ['brickTownhouse',          -58,  108, Math.PI],
            ['minimalistApartment',     -22,  108, Math.PI],
            ['glassOfficeBlock',         24,  108, Math.PI],
            ['cornerMixedUse',           69,  108, Math.PI],
            ['concreteParkingDeck',     176,  108, Math.PI]
          ];
          heroSpots.forEach(([id, x, z, ry]) => tryPlaceBuilding(id, x, z, ry, 1.15));

          // 2. Expanded WWII-Style City Quarters (freed up by removing redundant side streets!)
          // Deliberately split the deepest western quarters with narrow unpaved combat alleys
          // so tanks have tight flanking lanes while overall building count rises significantly.
          const CITY_BLOCKS = [
            // Far West Outer Corner Blocks (flanking NW & SW Bases)
            { x0: -245, x1: -163, z0: -245, z1: -181 },
            { x0: -245, x1: -163, z0:  181, z1:  245 },

            // Deep West-North Urban Quarter (x: -245..-93, z: -155..-3) with narrow combat cross-alleys
            { x0: -245, x1: -175, z0: -155, z1:  -85 },
            { x0: -166, x1:  -93, z0: -155, z1:  -85 },
            { x0: -245, x1: -175, z0:  -73, z1:   -3 },
            { x0: -166, x1:  -93, z0:  -73, z1:   -3 },

            // Deep West-South Urban Quarter (x: -245..-93, z: 23..155)
            { x0: -245, x1: -175, z0:   23, z1:   77 },
            { x0: -166, x1:  -93, z0:   23, z1:   77 },
            { x0: -245, x1: -175, z0:   89, z1:  155 },
            { x0: -166, x1:  -93, z0:   89, z1:  155 },

            // Central-West Quarter (x: -67..-13) — solid continuous blocks now without mid-block roads!
            { x0:  -67, x1:  -13, z0: -245, z1: -181 },
            { x0:  -67, x1:  -13, z0: -155, z1:  -96 },
            { x0:  -67, x1:  -13, z0:   23, z1:   72 },
            { x0:  -67, x1:  -13, z0:   98, z1:  155 },
            { x0:  -67, x1:  -13, z0:  181, z1:  245 },

            // Central-East Quarter (x: 13..143 north/south of canals; x: 13..84 midtown)
            { x0:   13, x1:   76, z0: -245, z1: -181 },
            { x0:   13, x1:   70, z0: -155, z1:  -96 },
            { x0:   79, x1:  143, z0: -155, z1:  -96 },
            { x0:   13, x1:   84, z0:   23, z1:   72 },
            { x0:   13, x1:   70, z0:   98, z1:  155 },
            { x0:   79, x1:  143, z0:   98, z1:  155 },
            { x0:   13, x1:   76, z0:  181, z1:  245 },

            // Venice Waterfront Island & Oceanfront Strip (x: 108..143 and x: 161..189)
            { x0:  108, x1:  143, z0:  -72, z1:  -44 },
            { x0:  108, x1:  143, z0:  -27, z1:   -3 },
            { x0:  108, x1:  143, z0:   23, z1:   72 },
            { x0:  161, x1:  189, z0: -245, z1: -181 },
            { x0:  161, x1:  189, z0: -155, z1:  -96 },
            { x0:  161, x1:  189, z0:  -72, z1:   -3 },
            { x0:  161, x1:  189, z0:   23, z1:   72 },
            { x0:  161, x1:  189, z0:   98, z1:  155 },
            { x0:  161, x1:  189, z0:  181, z1:  245 }
          ];

          // Compact fallback order so narrow urban gaps still pack tightly
          const compactOrder = [
            'brickTownhouse', 'cafeStudioDuplex', 'minimalistApartment',
            'steppedTerraceResidence', 'cornerMixedUse', 'glassOfficeBlock',
            'concreteParkingDeck', 'twinBlockApartments', 'modernSupermarket'
          ];

          // Pack every block tightly shoulder-to-shoulder (1.15m alley gap) for dense WWII urban density
          CITY_BLOCKS.forEach((blk) => {
            const stepX = 14.4;
            const stepZ = 13.6;

            for (let z = blk.z0 + 6.2; z <= blk.z1 - 5.8; z += stepZ) {
              for (let x = blk.x0 + 6.8; x <= blk.x1 - 6.4; x += stepX) {
                // Orient each facade cleanly toward the nearest street/canal edge of its block
                const dN = Math.abs(z - blk.z0);
                const dS = Math.abs(blk.z1 - z);
                const dW = Math.abs(x - blk.x0);
                const dE = Math.abs(blk.x1 - x);
                const minD = Math.min(dN, dS, dW, dE);
                let prefRy = 0;
                if (minD === dN) prefRy = Math.PI;
                else if (minD === dS) prefRy = 0;
                else if (minD === dE) prefRy = Math.PI * 0.5;
                else prefRy = -Math.PI * 0.5;

                // Try varied CityAssets types & orientations to maximize tight urban fill
                let placed = false;
                for (let attempt = 0; attempt < 12 && !placed; attempt++) {
                  const id = attempt < 5
                    ? allBuildingIds[(typeCursor + attempt + Math.floor(rng() * 3)) % allBuildingIds.length]
                    : compactOrder[(typeCursor + attempt) % compactOrder.length];
                  const ry = attempt % 2 === 0 ? prefRy : prefRy + Math.PI * 0.5;
                  if (tryPlaceBuilding(id, x, z, ry, 1.15)) {
                    typeCursor = (typeCursor + 1) % allBuildingIds.length;
                    placed = true;
                  }
                }
              }
            }
          });

          const countEl = document.getElementById('bldg-count-badge');
          if (countEl) countEl.textContent = `· ${buildingPlacements.length} Bldgs`;
        })();

        const buildingsRoot = new THREE.Group();
        buildingsRoot.name = 'InstancedCityBuildings';
        scene.add(buildingsRoot);

        let activeCompiledBuildings = null;
        function rebuildBuildings(qualityKey) {
          const qp = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.high;
          while (buildingsRoot.children.length > 0) {
            const oldChild = buildingsRoot.children.pop();
            oldChild.traverse((n) => {
              if (n.isInstancedMesh && n.dispose) n.dispose();
            });
          }
          const compiled = CityAssets.compileCityInstancedBatches(THREE, buildingPlacements, {
            tier: qp.tier,
            materialLib,
            geometryCache,
            castShadow: qp.shadowRes > 0
          });
          activeCompiledBuildings = compiled;
          buildingsRoot.add(compiled);
          // Re-apply any existing structural damage states after quality swap
          for (let i = 0; i < buildingRecords.length; i++) {
            const rec = buildingRecords[i];
            if (rec.stage > 0) applyBuildingVisualStage(rec);
          }
        }

        /* ----------------------------------------------------------------------
         * 7. DESTRUCTIBLE BRICK & CINDERBLOCK WALL SYSTEM (SHOT OR RAMMED)
         * ---------------------------------------------------------------------- */
        const wallBrickMat = new THREE.MeshStandardMaterial({ map: wallBrickTex, roughness: 0.9, metalness: 0.02 });
        const wallCinderMat = new THREE.MeshStandardMaterial({ map: wallCinderTex, roughness: 0.92, metalness: 0.02 });

        const BLOCK_W = 0.96;
        const BLOCK_H = 0.52;
        const BLOCK_D = 0.44;
        const blockGeo = new THREE.BoxGeometry(BLOCK_W, BLOCK_H, BLOCK_D);

        const wallBlocks = []; // Individual breakable block records
        let brickInstMesh = null;
        let cinderInstMesh = null;
        let intactBlockCount = 0;

        // Lightweight dust & brick shard blast particle pool
        const MAX_PARTICLES = 180;
        const particleGeo = new THREE.BoxGeometry(0.32, 0.32, 0.32);
        const particleMat = new THREE.MeshStandardMaterial({ color: 0xb9aa98, roughness: 0.95 });
        const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, MAX_PARTICLES);
        particleMesh.frustumCulled = false;
        scene.add(particleMesh);
        const particles = [];
        const pDummy = new THREE.Object3D();

        for (let i = 0; i < MAX_PARTICLES; i++) {
          particles.push({ active: false, x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 0 });
          pDummy.position.set(0, -50, 0);
          pDummy.scale.set(0, 0, 0);
          pDummy.updateMatrix();
          particleMesh.setMatrixAt(i, pDummy.matrix);
        }
        particleMesh.instanceMatrix.needsUpdate = true;

        function spawnBlastParticles(x, y, z, count = 26) {
          let spawned = 0;
          for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
            const p = particles[i];
            if (!p.active) {
              p.active = true;
              p.x = x + (Math.random() - 0.5) * 1.4;
              p.y = y + Math.random() * 0.8;
              p.z = z + (Math.random() - 0.5) * 1.4;
              const ang = Math.random() * Math.PI * 2;
              const spd = 2.5 + Math.random() * 8.5;
              p.vx = Math.cos(ang) * spd;
              p.vy = 2.5 + Math.random() * 6.5;
              p.vz = Math.sin(ang) * spd;
              p.maxLife = 0.55 + Math.random() * 0.65;
              p.life = p.maxLife;
              p.scale = 0.65 + Math.random() * 1.35;
              spawned++;
            }
          }
        }

        function initDestructibleWalls() {
          if (brickInstMesh) scene.remove(brickInstMesh);
          if (cinderInstMesh) scene.remove(cinderInstMesh);
          wallBlocks.length = 0;
          wallGrid.clear();

          let brickCount = 0;
          let cinderCount = 0;

          WALL_BLUEPRINTS.forEach((wb, wallIdx) => {
            const cols = Math.max(3, Math.floor(wb.len / BLOCK_W));
            const cosR = Math.cos(wb.ry);
            const sinR = Math.sin(wb.ry);

            for (let row = 0; row < wb.rows; row++) {
              const stagger = (row % 2) * (BLOCK_W * 0.45) - (BLOCK_W * 0.22);
              for (let col = 0; col < cols; col++) {
                const localX = -((cols - 1) * BLOCK_W) * 0.5 + col * BLOCK_W + stagger;
                const wx = wb.x + localX * cosR;
                const wz = wb.z - localX * sinR;
                const groundY = getTerrainHeight(wx, wz);
                const wy = groundY + BLOCK_H * 0.5 + row * (BLOCK_H + 0.015);

                const isBrick = wb.type === 'brick';
                const instIdx = isBrick ? brickCount++ : cinderCount++;

                wallBlocks.push({
                  wallIdx,
                  row,
                  col,
                  isBrick,
                  instIdx,
                  state: 'intact', // 'intact' | 'dynamic' | 'settled'
                  x: wx, y: wy, z: wz,
                  rx: 0, ry: wb.ry, rz: 0,
                  vx: 0, vy: 0, vz: 0,
                  avx: 0, avy: 0, avz: 0,
                  sleepTimer: 0,
                  hx: Math.abs(cosR) * (BLOCK_W * 0.5) + Math.abs(sinR) * (BLOCK_D * 0.5),
                  hy: BLOCK_H * 0.5,
                  hz: Math.abs(sinR) * (BLOCK_W * 0.5) + Math.abs(cosR) * (BLOCK_D * 0.5)
                });
                const wbRec = wallBlocks[wallBlocks.length - 1];
                insertIntoGrid(wallGrid, wbRec.x - wbRec.hx, wbRec.x + wbRec.hx, wbRec.z - wbRec.hz, wbRec.z + wbRec.hz, wbRec);
              }
            }
          });

          brickInstMesh = new THREE.InstancedMesh(blockGeo, wallBrickMat, Math.max(1, brickCount));
          cinderInstMesh = new THREE.InstancedMesh(blockGeo, wallCinderMat, Math.max(1, cinderCount));
          // Selective shadows: walls receive shadows cleanly without bogging down shadow map
          brickInstMesh.castShadow = false;
          brickInstMesh.receiveShadow = true;
          brickInstMesh.frustumCulled = false;
          cinderInstMesh.castShadow = false;
          cinderInstMesh.receiveShadow = true;
          cinderInstMesh.frustumCulled = false;
          brickInstMesh.userData.isDestructibleWall = true;
          cinderInstMesh.userData.isDestructibleWall = true;

          const tmpObj = new THREE.Object3D();
          wallBlocks.forEach((b) => {
            tmpObj.position.set(b.x, b.y, b.z);
            tmpObj.rotation.set(b.rx, b.ry, b.rz);
            tmpObj.scale.set(1, 1, 1);
            tmpObj.updateMatrix();
            (b.isBrick ? brickInstMesh : cinderInstMesh).setMatrixAt(b.instIdx, tmpObj.matrix);
          });
          brickInstMesh.instanceMatrix.needsUpdate = true;
          cinderInstMesh.instanceMatrix.needsUpdate = true;

          scene.add(brickInstMesh);
          scene.add(cinderInstMesh);

          intactBlockCount = wallBlocks.length;
          const statEl = document.getElementById('blocks-stat');
          if (statEl) statEl.textContent = `Intact: ${intactBlockCount}`;
        }

        /**
         * INTEGRATION HOOK 2: Destructible Wall Damage / Tank Shell or Ramming Breach
         * Detaches struck blocks, collapses unsupported upper bricks, and tumbles rubble.
         */
        function damageWallAt(x, y, z, radius = 3.2, force = 12.0) {
          const r2 = radius * radius;
          const hitWalls = new Set();
          let newlyBroken = 0;

          for (let i = 0; i < wallBlocks.length; i++) {
            const b = wallBlocks[i];
            if (b.state === 'settled') continue;
            const dx = b.x - x;
            const dy = b.y - y;
            const dz = b.z - z;
            const dist2 = dx * dx + dy * dy + dz * dz;
            if (dist2 <= r2) {
              const dist = Math.max(0.25, Math.sqrt(dist2));
              const falloff = 1 - dist / radius;
              const impulse = force * (0.45 + 0.85 * falloff);

              if (b.state === 'intact') {
                b.state = 'dynamic';
                intactBlockCount--;
                newlyBroken++;
                hitWalls.add(b.wallIdx);
              }
              b.vx += (dx / dist) * impulse + (Math.random() - 0.5) * 3.2;
              b.vy += Math.max(1.8, (dy / dist) * impulse * 0.65 + 2.8 + Math.random() * 3.6);
              b.vz += (dz / dist) * impulse + (Math.random() - 0.5) * 3.2;
              b.avx += (Math.random() - 0.5) * 9.5;
              b.avy += (Math.random() - 0.5) * 9.5;
              b.avz += (Math.random() - 0.5) * 9.5;
              b.sleepTimer = 0;
            }
          }

          // Gravity support pass: detach any intact upper blocks left floating above a breach
          if (hitWalls.size > 0) {
            const intactMap = new Set();
            for (let i = 0; i < wallBlocks.length; i++) {
              const b = wallBlocks[i];
              if (b.state === 'intact' && hitWalls.has(b.wallIdx)) {
                intactMap.add(`${b.wallIdx}_${b.row}_${b.col}`);
              }
            }
            for (let pass = 0; pass < 3; pass++) {
              for (let i = 0; i < wallBlocks.length; i++) {
                const b = wallBlocks[i];
                if (b.state !== 'intact' || b.row === 0 || !hitWalls.has(b.wallIdx)) continue;
                const hasBelow = intactMap.has(`${b.wallIdx}_${b.row - 1}_${b.col}`) ||
                                 intactMap.has(`${b.wallIdx}_${b.row - 1}_${b.col - 1}`) ||
                                 intactMap.has(`${b.wallIdx}_${b.row - 1}_${b.col + 1}`);
                if (!hasBelow) {
                  b.state = 'dynamic';
                  intactMap.delete(`${b.wallIdx}_${b.row}_${b.col}`);
                  intactBlockCount--;
                  newlyBroken++;
                  b.vx = (Math.random() - 0.5) * 2.2;
                  b.vy = 0.4 + Math.random() * 1.2;
                  b.vz = (Math.random() - 0.5) * 2.2;
                  b.avx = (Math.random() - 0.5) * 4.5;
                  b.avz = (Math.random() - 0.5) * 4.5;
                }
              }
            }
          }

          if (newlyBroken > 0) {
            spawnBlastParticles(x, Math.max(0.5, y), z, Math.min(36, 14 + newlyBroken));
            const statEl = document.getElementById('blocks-stat');
            if (statEl) statEl.textContent = `Intact: ${intactBlockCount}`;
          }
          return newlyBroken;
        }

        const physObj = new THREE.Object3D();
        function stepDestructionPhysics(dt) {
          const stepDt = Math.min(dt, 0.033);
          let brickDirty = false;
          let cinderDirty = false;

          for (let i = 0; i < wallBlocks.length; i++) {
            const b = wallBlocks[i];
            if (b.state !== 'dynamic') continue;

            b.vy -= 21.0 * stepDt; // Snappy realistic brick gravity
            b.x += b.vx * stepDt;
            b.y += b.vy * stepDt;
            b.z += b.vz * stepDt;
            b.rx += b.avx * stepDt;
            b.ry += b.avy * stepDt;
            b.rz += b.avz * stepDt;

            const floorY = getTerrainHeight(b.x, b.z) + BLOCK_D * 0.46;
            if (b.y < floorY) {
              b.y = floorY;
              if (Math.abs(b.vy) > 1.4) {
                b.vy = -b.vy * 0.28;
              } else {
                b.vy = 0;
              }
              b.vx *= 0.72;
              b.vz *= 0.72;
              b.avx *= 0.65;
              b.avy *= 0.65;
              b.avz *= 0.65;
            }

            const speedSq = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
            if (speedSq < 0.04 && Math.abs(b.y - floorY) < 0.08) {
              b.sleepTimer += stepDt;
              if (b.sleepTimer > 0.35) {
                b.state = 'settled';
              }
            } else {
              b.sleepTimer = 0;
            }

            physObj.position.set(b.x, b.y, b.z);
            physObj.rotation.set(b.rx, b.ry, b.rz);
            physObj.scale.set(1, 1, 1);
            physObj.updateMatrix();
            if (b.isBrick) {
              brickInstMesh.setMatrixAt(b.instIdx, physObj.matrix);
              brickDirty = true;
            } else {
              cinderInstMesh.setMatrixAt(b.instIdx, physObj.matrix);
              cinderDirty = true;
            }
          }

          if (brickDirty) brickInstMesh.instanceMatrix.needsUpdate = true;
          if (cinderDirty) cinderInstMesh.instanceMatrix.needsUpdate = true;

          // Step dust/debris particles
          let pDirty = false;
          for (let i = 0; i < MAX_PARTICLES; i++) {
            const p = particles[i];
            if (!p.active) continue;
            p.life -= stepDt;
            if (p.life <= 0) {
              p.active = false;
              pDummy.position.set(0, -50, 0);
              pDummy.scale.set(0, 0, 0);
            } else {
              p.vy -= 14.5 * stepDt;
              p.x += p.vx * stepDt;
              p.y = Math.max(0.1, p.y + p.vy * stepDt);
              p.z += p.vz * stepDt;
              const s = p.scale * (p.life / p.maxLife);
              pDummy.position.set(p.x, p.y, p.z);
              pDummy.rotation.set(p.life * 4, p.life * 3, 0);
              pDummy.scale.set(s, s, s);
            }
            pDummy.updateMatrix();
            particleMesh.setMatrixAt(i, pDummy.matrix);
            pDirty = true;
          }
          if (pDirty) particleMesh.instanceMatrix.needsUpdate = true;
        }

        /* ----------------------------------------------------------------------
         * 8. DETAILED TREES, STREET INFRASTRUCTURE & WWII WAR DEFENSES
         * ---------------------------------------------------------------------- */
        const propsGroup = new THREE.Group();
        propsGroup.name = 'WarDefenseAndStreetProps';
        scene.add(propsGroup);

        const decorGroup = new THREE.Group();
        decorGroup.name = 'OptionalStreetDecor';
        scene.add(decorGroup);

        // Procedural textured tree bark & burlap sandbag materials
        const barkTex = makeCanvasTex(128, 256, (ctx, w, h) => {
          const rng = mulberry32(7711);
          ctx.fillStyle = '#4c3a2d';
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 95; i++) {
            ctx.fillStyle = rng() > 0.45 ? 'rgba(24,15,10,0.48)' : 'rgba(118,96,76,0.32)';
            ctx.fillRect(rng() * w, 0, 1.5 + rng() * 4.5, h);
          }
          for (let i = 0; i < 240; i++) {
            ctx.fillStyle = 'rgba(20,14,10,0.28)';
            ctx.fillRect(rng() * w, rng() * h, 6 + rng() * 14, 1.5);
          }
        }, 1, 2);

        // Rich procedural dappled leaf-cluster texture so foliage reads like dense natural leaves close-up
        const foliageTex = makeCanvasTex(256, 256, (ctx, w, h) => {
          const rng = mulberry32(7733);
          ctx.fillStyle = '#6f8f54';
          ctx.fillRect(0, 0, w, h);
          const leafCols = [
            'rgba(48, 76, 36, 0.72)',
            'rgba(66, 102, 48, 0.75)',
            'rgba(92, 128, 62, 0.72)',
            'rgba(122, 152, 78, 0.65)',
            'rgba(34, 54, 26, 0.62)'
          ];
          for (let i = 0; i < 1400; i++) {
            const lx = rng() * w;
            const ly = rng() * h;
            const lr = 3.2 + rng() * 6.5;
            ctx.fillStyle = leafCols[Math.floor(rng() * leafCols.length)];
            ctx.beginPath();
            ctx.ellipse(lx, ly, lr, lr * 0.58, rng() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
          }
        }, 2, 2);

        const burlapTex = makeCanvasTex(128, 128, (ctx, w, h) => {
          const rng = mulberry32(7722);
          ctx.fillStyle = '#a99a7e';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = 'rgba(70,58,42,0.22)';
          ctx.lineWidth = 1;
          for (let i = 0; i < w; i += 6) {
            ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
          }
          for (let i = 0; i < 450; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,225,0.08)' : 'rgba(40,32,22,0.1)';
            ctx.fillRect(rng() * w, rng() * h, 2, 2);
          }
        }, 1, 1);

        // True tapered New Jersey concrete barrier geometry (trapezoidal cross-section)
        const jerseyGeo = (() => {
          const s = new THREE.Shape();
          s.moveTo(-0.36, 0);
          s.lineTo( 0.36, 0);
          s.lineTo( 0.30, 0.24);
          s.lineTo( 0.14, 0.96);
          s.lineTo(-0.14, 0.96);
          s.lineTo(-0.30, 0.24);
          s.closePath();
          const g = new THREE.ExtrudeGeometry(s, { depth: 2.8, bevelEnabled: false });
          g.translate(0, 0, -1.4);
          g.rotateY(Math.PI * 0.5);
          g.computeVertexNormals();
          return g;
        })();

        // Rounded sandbag geometry (flattened ellipsoid sphere for authentic stacked WWII bags)
        const sandbagGeo = new THREE.SphereGeometry(0.42, 8, 6);
        sandbagGeo.scale(1.1, 0.38, 0.62);

        (function buildWarDefenseAndStreetProps() {
          const sandbagTransforms = [];
          const stakeTransforms = [];
          const jerseyTransforms = [];
          const jerseyStripeTransforms = [];
          const hedgehogTransforms = [];
          const hedgehogPlateTransforms = [];
          const dragonTeethTransforms = [];
          const wireFrameTransforms = [];
          const crateTransforms = [];
          const drumTransforms = [];
          const benchSeatTransforms = [];
          const benchBackTransforms = [];
          const benchLegTransforms = [];
          const lampBaseTransforms = [];
          const lampPoleTransforms = [];
          const lampArmTransforms = [];
          const lampCowlTransforms = [];
          const lampGlowTransforms = [];
          const bollardTransforms = [];
          const bollardCapTransforms = [];
          const hydrantTransforms = [];
          const utilBoxTransforms = [];
          const shelterFrameTransforms = [];
          const shelterRoofTransforms = [];
          const shelterGlassTransforms = [];
          const pillboxBodyTransforms = [];
          const pillboxRoofTransforms = [];
          const pillboxSlitTransforms = [];
          const treeGrateTransforms = [];
          const treeTrunkTransforms = [];
          const treeRootTransforms = [];
          const treeBranchTransforms = [];
          const treeSubBranchTransforms = [];
          const canopyDeepTransforms = [];
          const canopyDarkTransforms = [];
          const canopyMidTransforms = [];
          const canopyLightTransforms = [];
          const cypressTrunkTransforms = [];
          const cypressFoliageTransforms = [];
          const bushTransforms = [];

          // Helper: Rounded Stacked WWII Sandbag Bunker Arc with Wooden Support Stakes
          function addSandbagArc(cx, cz, ry, radius = 3.2, count = 8) {
            const groundY = getTerrainHeight(cx, cz);
            const cosR = Math.cos(ry);
            const sinR = Math.sin(ry);
            for (let row = 0; row < 3; row++) {
              const bagsInRow = count - (row === 2 ? 1 : 0);
              for (let i = 0; i < bagsInRow; i++) {
                const frac = bagsInRow > 1 ? (i / (bagsInRow - 1)) - 0.5 : 0;
                const ang = frac * 1.5;
                const lx = Math.sin(ang) * radius;
                const lz = Math.cos(ang) * radius - radius;
                const wx = cx + lx * cosR + lz * sinR;
                const wz = cz - lx * sinR + lz * cosR;
                sandbagTransforms.push({
                  x: wx,
                  y: groundY + 0.14 + row * 0.24,
                  z: wz,
                  ry: ry + ang + ((i + row) % 2 ? 0.06 : -0.06)
                });
                if (row === 0 && i % 3 === 0) {
                  stakeTransforms.push({
                    x: wx - sinR * 0.34,
                    y: groundY + 0.44,
                    z: wz - cosR * 0.34
                  });
                }
              }
            }
            addCircleCollider(cx, cz, 1.55);
          }

          // Helper: Tapered Concrete Jersey Barrier with Top Hazard Reflector Cap
          function addJerseyBarrier(x, z, ry) {
            const gy = getTerrainHeight(x, z);
            jerseyTransforms.push({ x, y: gy, z, ry });
            jerseyStripeTransforms.push({ x, y: gy + 0.96, z, ry });
            const rot = Math.abs(Math.sin(ry)) > 0.7;
            addBoxCollider(x, z, rot ? 0.85 : 2.9, rot ? 2.9 : 0.85);
          }

          // Helper: Gusseted Steel Czech Anti-Tank Hedgehog
          function addHedgehog(x, z, ry = 0) {
            const gy = getTerrainHeight(x, z);
            const y = gy + 0.76;
            hedgehogTransforms.push({ x, y, z, rx: 0.68, ry: ry, rz: 0.52 });
            hedgehogTransforms.push({ x, y, z, rx: -0.68, ry: ry + 2.09, rz: 0.52 });
            hedgehogTransforms.push({ x, y, z, rx: 0.68, ry: ry + 4.19, rz: -0.52 });
            hedgehogPlateTransforms.push({ x, y, z, ry });
            addCircleCollider(x, z, 0.95);
          }

          // Helper: Reinforced Concrete Bridgehead Guard Pillbox
          function addBridgePillbox(x, z, ry) {
            const gy = getTerrainHeight(x, z);
            const cosR = Math.cos(ry);
            const sinR = Math.sin(ry);
            pillboxBodyTransforms.push({ x, y: gy + 1.35, z, ry });
            pillboxRoofTransforms.push({ x, y: gy + 2.86, z, ry });
            pillboxSlitTransforms.push({ x: x + sinR * 1.72, y: gy + 1.88, z: z + cosR * 1.72, ry });
            addBoxCollider(x, z, 3.6, 3.6);
          }

          // Helper: Concrete Anti-Tank Dragon's Teeth Row with Barbed-Wire Frames
          function addDragonTeethRow(x1, z1, x2, z2, count = 5) {
            const ry = Math.atan2(x2 - x1, z2 - z1);
            for (let i = 0; i < count; i++) {
              const t = count > 1 ? i / (count - 1) : 0.5;
              const x = x1 + (x2 - x1) * t;
              const z = z1 + (z2 - z1) * t;
              const gy = getTerrainHeight(x, z);
              dragonTeethTransforms.push({ x, y: gy + 0.59, z, ry: ry + Math.PI * 0.25 });
              addCircleCollider(x, z, 0.65);
              if (i < count - 1) {
                const nt = (i + 0.5) / (count - 1);
                const wx = x1 + (x2 - x1) * nt;
                const wz = z1 + (z2 - z1) * nt;
                wireFrameTransforms.push({ x: wx, y: gy + 0.52, z: wz, ry: ry + Math.PI * 0.5 });
              }
            }
          }

          // Helper: Military Supply Crate & Fuel Oil Drum Cluster
          function addSupplyCluster(x, z, ry = 0) {
            const gy = getTerrainHeight(x, z);
            const c = Math.cos(ry);
            const s = Math.sin(ry);
            crateTransforms.push({ x, y: gy + 0.525, z, ry });
            crateTransforms.push({ x: x + c * 1.18, y: gy + 0.525, z: z - s * 1.18, ry: ry + 0.14 });
            crateTransforms.push({ x: x + c * 0.55, y: gy + 1.575, z: z - s * 0.55, ry: ry - 0.18 });
            drumTransforms.push({ x: x - c * 1.05 + s * 0.4, y: gy + 0.48, z: z + s * 1.05 + c * 0.4 });
            drumTransforms.push({ x: x - c * 1.05 - s * 0.42, y: gy + 0.48, z: z + s * 1.05 - c * 0.42 });
            addCircleCollider(x, z, 1.45);
          }

          // Helper: Slatted Timber & Cast-Iron Park / Promenade Bench
          function addBench(x, z, ry = 0) {
            const gy = getTerrainHeight(x, z);
            const c = Math.cos(ry);
            const s = Math.sin(ry);
            benchSeatTransforms.push({ x, y: gy + 0.48, z, ry });
            benchBackTransforms.push({ x: x - s * 0.24, y: gy + 0.76, z: z - c * 0.24, rx: -0.16, ry });
            benchLegTransforms.push({ x: x - c * 0.82, y: gy + 0.24, z: z + s * 0.82, ry });
            benchLegTransforms.push({ x: x + c * 0.82, y: gy + 0.24, z: z - s * 0.82, ry });
          }

          // Helper: Glazed Modern Urban Transit Shelter
          function addTransitShelter(x, z, ry = 0) {
            const gy = getTerrainHeight(x, z);
            const c = Math.cos(ry);
            const s = Math.sin(ry);
            const posts = [[-1.78, -0.75], [1.78, -0.75], [-1.78, 0.75], [1.78, 0.75]];
            posts.forEach(([lx, lz]) => {
              shelterFrameTransforms.push({
                x: x + lx * c + lz * s,
                y: gy + 1.34,
                z: z - lx * s + lz * c,
                ry
              });
            });
            shelterRoofTransforms.push({ x, y: gy + 2.72, z, ry });
            shelterGlassTransforms.push({ x: x - s * 0.75, y: gy + 1.38, z: z - c * 0.75, ry });
            const rot = Math.abs(s) > 0.7;
            addBoxCollider(x, z, rot ? 1.8 : 3.9, rot ? 3.9 : 1.8);
          }

          // Helper: Detailed Fluted Urban Streetlight with Cantilever Arm & Glowing Cowl
          function addStreetlight(x, z, ry = 0, collide = false) {
            const gy = getTerrainHeight(x, z);
            const c = Math.cos(ry);
            const s = Math.sin(ry);
            lampBaseTransforms.push({ x, y: gy + 0.45, z });
            lampPoleTransforms.push({ x, y: gy + 3.55, z });
            lampArmTransforms.push({ x: x + s * 0.95, y: gy + 7.05, z: z + c * 0.95, ry });
            lampCowlTransforms.push({ x: x + s * 1.85, y: gy + 7.02, z: z + c * 1.85, ry });
            lampGlowTransforms.push({ x: x + s * 1.85, y: gy + 6.94, z: z + c * 1.85, ry });
            if (collide) addCircleCollider(x, z, 0.32);
          }

          // Helper: High-Detail Multi-Branch European Shade Tree (Root Flare, Boughs, Sub-Branches & 10 Sculpted Leaf Clusters)
          const treeRng = mulberry32(31415);
          function addDetailedTree(x, z, scale = 1.0, hasGrate = false) {
            const gy = getTerrainHeight(x, z);
            if (hasGrate) {
              treeGrateTransforms.push({ x, y: gy + 0.06, z });
            }

            // Flared buttress root base + slightly tilted organic bark trunk
            const tiltX = (treeRng() - 0.5) * 0.07;
            const tiltZ = (treeRng() - 0.5) * 0.07;
            treeRootTransforms.push({
              x, y: gy + 0.34 * scale, z,
              ry: treeRng() * 6,
              sx: scale, sy: scale, sz: scale
            });
            treeTrunkTransforms.push({
              x, y: gy + 1.85 * scale, z,
              rx: tiltX, rz: tiltZ,
              sx: scale, sy: scale, sz: scale
            });

            // 4 Primary Structural Boughs + 4 Upper Secondary Limbs reaching into the crown
            const baseAng = treeRng() * Math.PI * 2;
            for (let b = 0; b < 4; b++) {
              const a = baseAng + (b * Math.PI * 0.5) + (treeRng() - 0.5) * 0.34;
              const bx = x + Math.cos(a) * 0.68 * scale;
              const bz = z + Math.sin(a) * 0.68 * scale;
              treeBranchTransforms.push({
                x: bx,
                y: gy + 3.15 * scale,
                z: bz,
                rx: Math.sin(a) * 0.62,
                ry: a,
                rz: -Math.cos(a) * 0.62,
                sx: 0.72 * scale,
                sy: 1.08 * scale,
                sz: 0.72 * scale
              });

              const a2 = a + (b % 2 === 0 ? 0.45 : -0.45);
              treeSubBranchTransforms.push({
                x: x + Math.cos(a) * 1.18 * scale + Math.cos(a2) * 0.25 * scale,
                y: gy + 3.92 * scale,
                z: z + Math.sin(a) * 1.18 * scale + Math.sin(a2) * 0.25 * scale,
                rx: Math.sin(a2) * 0.78,
                ry: a2,
                rz: -Math.cos(a2) * 0.78,
                sx: 0.55 * scale,
                sy: 0.9 * scale,
                sz: 0.55 * scale
              });
            }

            // 10 Layered Organic Leaf Sub-Clusters across 4 natural sunlit-to-shaded green tones
            // Deep shaded inner/lower crown
            canopyDeepTransforms.push({
              x: x + (treeRng() - 0.5) * 0.3 * scale, y: gy + 3.95 * scale, z: z + (treeRng() - 0.5) * 0.3 * scale,
              ry: treeRng() * 6, sx: 1.26 * scale, sy: 0.78 * scale, sz: 1.24 * scale
            });
            canopyDeepTransforms.push({
              x: x - 0.72 * scale, y: gy + 3.72 * scale, z: z - 0.64 * scale,
              ry: treeRng() * 6, sx: 0.84 * scale, sy: 0.64 * scale, sz: 0.82 * scale
            });

            // Lower-mid perimeter foliage boughs
            for (let c = 0; c < 3; c++) {
              const ca = baseAng + (c * Math.PI * 2) / 3 + 0.3;
              const rad = (0.95 + treeRng() * 0.35) * scale;
              canopyDarkTransforms.push({
                x: x + Math.cos(ca) * rad,
                y: gy + (4.15 + (treeRng() - 0.5) * 0.35) * scale,
                z: z + Math.sin(ca) * rad,
                ry: treeRng() * 6,
                sx: (0.86 + treeRng() * 0.16) * scale,
                sy: (0.68 + treeRng() * 0.14) * scale,
                sz: (0.84 + treeRng() * 0.16) * scale
              });
            }

            // Rich mid-upper canopy crown
            for (let c = 0; c < 3; c++) {
              const ca = baseAng + (c * Math.PI * 2) / 3 + 1.35;
              const rad = (0.68 + treeRng() * 0.32) * scale;
              canopyMidTransforms.push({
                x: x + Math.cos(ca) * rad,
                y: gy + (4.92 + (treeRng() - 0.5) * 0.32) * scale,
                z: z + Math.sin(ca) * rad,
                ry: treeRng() * 6,
                sx: (0.94 + treeRng() * 0.18) * scale,
                sy: (0.76 + treeRng() * 0.14) * scale,
                sz: (0.92 + treeRng() * 0.18) * scale
              });
            }

            // Sun-dappled outer crown peaks
            canopyLightTransforms.push({
              x: x + 0.28 * scale, y: gy + 5.72 * scale, z: z + 0.18 * scale,
              ry: treeRng() * 6, sx: 0.92 * scale, sy: 0.68 * scale, sz: 0.88 * scale
            });
            canopyLightTransforms.push({
              x: x - 0.45 * scale, y: gy + 5.45 * scale, z: z - 0.32 * scale,
              ry: treeRng() * 6, sx: 0.72 * scale, sy: 0.58 * scale, sz: 0.72 * scale
            });

            addCircleCollider(x, z, 0.58 * scale);
          }

          // Helper: Tall Slender Venice/Mediterranean Cypress Accent Tree
          function addCypressTree(x, z, scale = 1.0) {
            const gy = getTerrainHeight(x, z);
            cypressTrunkTransforms.push({ x, y: gy + 0.9 * scale, z, sx: scale, sy: scale, sz: scale });
            // Tapered 3-tier narrow columnar foliage spire
            cypressFoliageTransforms.push({ x, y: gy + 2.35 * scale, z, ry: treeRng() * 6, sx: 0.85 * scale, sy: 1.45 * scale, sz: 0.85 * scale });
            cypressFoliageTransforms.push({ x, y: gy + 4.15 * scale, z, ry: treeRng() * 6, sx: 0.72 * scale, sy: 1.55 * scale, sz: 0.72 * scale });
            cypressFoliageTransforms.push({ x, y: gy + 5.75 * scale, z, ry: treeRng() * 6, sx: 0.46 * scale, sy: 1.25 * scale, sz: 0.46 * scale });
            addCircleCollider(x, z, 0.48 * scale);
          }

          // --- 1. Bridgehead & Intersection Sandbag Bunkers (leaving wide tank driving lanes!) ---
          [
            [-66, -98, 0], [14, -98, 0], [140, -98, 0],
            [-66, 100, Math.PI], [14, 100, Math.PI], [140, 100, Math.PI],
            [80, 24, -Math.PI * 0.5], [112, 24, Math.PI * 0.5],
            [-64, -1, 0.5], [-6, -1, -0.5], [72, -1, -0.4],
            [-156, -156, 0.6], [140, 156, -2.5], [140, -156, -0.6], [-156, 156, 2.5]
          ].forEach(([x, z, ry]) => addSandbagArc(x, z, ry));

          // --- 2. Reinforced Concrete Bridgehead Guard Pillboxes ---
          [
            [-94, -99, 0.45], [14, -99, -0.45],
            [-94, 101, 2.65], [14, 101, -2.65],
            [81, -4, 1.15],   [111, 24, -1.95]
          ].forEach(([x, z, ry]) => addBridgePillbox(x, z, ry));

          // --- 3. Tapered Concrete Jersey Barriers on Boulevard Shoulders & All 4 Base Perimeters ---
          [
            [-91, -104, 0.14], [-69, -104, -0.14], [-11, -104, 0.12], [11, -104, -0.12],
            [-91, 105, -0.14], [-69, 105, 0.14],   [-11, 105, -0.12], [11, 105, 0.12],
            [142, -102, 0.1],  [162, -102, -0.1],  [142, 103, -0.1],  [162, 103, 0.1],
            // NW, NE, SW, SE Base Entrance Chicanes (wide center exit clear for tanks)
            [-154, -184, 0], [-149, -184, 0], [-102, -184, 0], [-97, -184, 0],
            [86, -184, 0],   [91, -184, 0],   [134, -184, 0],  [139, -184, 0],
            [-154, 184, 0],  [-149, 184, 0],  [-102, 184, 0],  [-97, 184, 0],
            [86, 184, 0],    [91, 184, 0],    [134, 184, 0],   [139, 184, 0],
            [78, -2, Math.PI * 0.5], [114, -2, Math.PI * 0.5]
          ].forEach(([x, z, ry]) => addJerseyBarrier(x, z, ry));

          // --- 4. Steel Czech Hedgehogs & Dragon's Teeth Flank Obstacles ---
          [
            [-92, -96], [-68, -96], [14, -96], [138, -96],
            [-92, 98],  [-68, 98],  [14, 98],  [138, 98],
            [82, -62],  [82, 34],   [110, -24], [110, 62],
            [196, -14], [196, 36]
          ].forEach(([x, z], i) => addHedgehog(x, z, i * 0.5));

          // Dragon's teeth + wire frames protecting all 4 base side flanks
          addDragonTeethRow(-156, -192, -156, -216, 5);
          addDragonTeethRow(-96,  -192, -96,  -216, 5);
          addDragonTeethRow(82,   -192, 82,   -216, 5);
          addDragonTeethRow(140,  -192, 140,  -216, 5);
          addDragonTeethRow(-156,  192, -156,  216, 5);
          addDragonTeethRow(-96,   192, -96,   216, 5);
          addDragonTeethRow(82,    192, 82,    216, 5);
          addDragonTeethRow(140,   192, 140,   216, 5);

          // --- 5. Military Supply Crates & Oil Drum Depots ---
          [
            [-150, -226, 0.1], [-102, -226, -0.2], [90, -226, 0.2], [132, -226, -0.15],
            [-150,  226, 0.2], [-102,  226, -0.1], [90,  226, 0.2], [132,  226, -0.15],
            [-64, -16, 0.3],   [72, -12, -0.4],    [116, -2, 0.5],  [194, -6, 0.1],
            [-94, 24, -0.2],   [14, 24, 0.4]
          ].forEach(([x, z, ry]) => addSupplyCluster(x, z, ry));

          // --- 6. High-Detail Park, Plaza, Boulevard & Waterfront Trees ---
          const parkTreeCoords = [
            // Grassfield Park Perimeter (keeping the center lawn open for crisp tank sightlines)
            [15, -64, 1.15], [27, -65, 0.98], [57, -65, 1.06], [69, -64, 1.16],
            [15, -9,  1.1],  [27, -8,  0.96], [57, -8,  1.04], [69, -9,  1.12],
            [14, -50, 1.0],  [14, -23, 1.04], [70, -52, 1.06], [70, -20, 1.0],
            // Town Hall Courtyard Framing Shade Trees
            [-63, -64, 1.12], [-63, -44, 0.98], [-63, -22, 1.04],
            [-9,  -64, 1.1],  [-9,  -44, 0.98], [-9,  -22, 1.0]
          ];
          parkTreeCoords.forEach(([x, z, s]) => addDetailedTree(x, z, s, false));

          // Tall Mediterranean Cypress Trees framing Town Hall steps & Venice Canal promenades
          [
            [-53, -30, 1.08], [-19, -30, 1.08],
            [-53, -18, 0.96], [-19, -18, 0.96],
            [84, -66, 1.04],  [84, -10, 1.02],  [107, -66, 1.04], [107, -10, 1.02],
            [194, -68, 1.1],  [194, -4, 1.05],  [194, 24, 1.05],  [194, 68, 1.1]
          ].forEach(([x, z, s]) => addCypressTree(x, z, s));

          // Sidewalk Boulevard & Waterfront Quay Trees with iron tree grates
          [
            [-66, -156], [-20, -156], [22, -156], [68, -156],
            [-66,  156], [-20,  156], [22,  156], [68,  156],
            [-212, -2],  [-142, -2],  [-212, 22], [-142, 22],
            [194, -52],  [194, -22],  [194, 40],  [194, -142],
            [194, -112], [194, 114],  [194, 144]
          ].forEach(([x, z]) => addDetailedTree(x, z, 0.88, true));

          // Park Ornamental Bushes & Corner Hedges
          [
            [18, -62], [22, -64], [62, -64], [66, -61],
            [18, -11], [22, -9],  [62, -9],  [66, -12],
            [35, -30], [49, -30], [35, -43], [49, -43],
            [-55, -22], [-17, -22], [193, -44], [193, 44]
          ].forEach(([x, z]) => {
            const gy = getTerrainHeight(x, z);
            bushTransforms.push({ x, y: gy + 0.44, z, sx: 1.35, sy: 0.88, sz: 1.22 });
          });

          // Park, Plaza & Quay Slatted Benches
          [
            [32, -33.2, 0], [52, -33.2, 0], [32, -39.8, Math.PI], [52, -39.8, Math.PI],
            [38.6, -24, Math.PI * 0.5], [45.4, -24, -Math.PI * 0.5],
            [38.6, -49, Math.PI * 0.5], [45.4, -49, -Math.PI * 0.5],
            [-54, -14, 0], [-18, -14, 0],
            [196, -42, -Math.PI * 0.5], [196, -8, -Math.PI * 0.5], [196, 36, -Math.PI * 0.5]
          ].forEach(([x, z, ry]) => addBench(x, z, ry));

          // --- 7. Boulevard Transit Shelters, Fire Hydrants & Utility Transformer Cabinets ---
          [
            [-42, -1.6, 0], [32, 21.6, Math.PI], [-128, 21.6, Math.PI],
            [-42, -156.2, 0], [32, 156.2, Math.PI], [136, 21.6, Math.PI]
          ].forEach(([x, z, ry]) => addTransitShelter(x, z, ry));

          [
            [-69, -156], [-11, -156], [11, -156], [-69, 21], [11, 21], [78, 21],
            [-69, 156],  [11, 156],   [144, 21],  [-158, 21], [194, 0]
          ].forEach(([x, z]) => {
            const gy = getTerrainHeight(x, z);
            hydrantTransforms.push({ x, y: gy + 0.36, z });
          });

          [
            [-68, -73, 0], [82, -73, 0], [-68, 73, Math.PI], [82, 73, Math.PI],
            [107, -73, 0], [107, 73, Math.PI], [-92, -120, Math.PI * 0.5], [-92, 120, Math.PI * 0.5]
          ].forEach(([x, z, ry]) => {
            const gy = getTerrainHeight(x, z);
            utilBoxTransforms.push({ x, y: gy + 0.72, z, ry });
            addCircleCollider(x, z, 0.65);
          });

          // --- 8. Bare Ocean Seawall Mooring Bollards & Waterfront Cargo Crane Landmark ---
          for (let z = -238; z <= 238; z += 14) {
            if ((z > -93 && z < -75) || (z > 75 && z < 95)) continue;
            bollardTransforms.push({ x: OCEAN_X - 0.95, y: 0.42, z });
            bollardCapTransforms.push({ x: OCEAN_X - 0.95, y: 0.86, z });
            addCircleCollider(OCEAN_X - 0.95, z, 0.34);
          }
          for (let x = -112; x <= 194; x += 20) {
            if (Math.abs(x - (-80)) < 16 || Math.abs(x) < 16 || Math.abs(x - 152) < 12 || (x > 84 && x < 108)) continue;
            bollardTransforms.push({ x, y: 0.4, z: -93.1 });
            bollardTransforms.push({ x, y: 0.4, z: -74.9 });
            bollardTransforms.push({ x, y: 0.4, z: 74.9 });
            bollardTransforms.push({ x, y: 0.4, z: 95.1 });
          }

          // Waterfront Industrial Harbor Gantry Crane overlooking the Bare Ocean Quay (at x = 198, z = 128)
          (function addWaterfrontCrane(cx, cz) {
            const crane = new THREE.Group();
            crane.position.set(cx, 0, cz);
            const steel = materialLib.darkSteel;
            const paint = new THREE.MeshStandardMaterial({ color: 0x5c6870, roughness: 0.55, metalness: 0.45 });
            [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]].forEach(([lx, lz]) => {
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.5, 0.45), steel);
              leg.position.set(lx * 0.8, 3.75, lz * 0.8);
              leg.castShadow = true;
              crane.add(leg);
            });
            const cab = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 3.8), paint);
            cab.position.set(0, 8.8, 0);
            cab.castShadow = true;
            crane.add(cab);
            const boom = new THREE.Mesh(new THREE.BoxGeometry(16.5, 0.75, 0.85), paint);
            boom.position.set(6.5, 13.8, 0);
            boom.rotation.z = 0.38;
            boom.castShadow = true;
            crane.add(boom);
            bridgeShadowGroup.add(crane);
            addBoxCollider(cx, cz, 4.8, 4.8);
          })(198.5, 128);

          // --- 9. Instanced Streetlights along the Streamlined Road Grid ---
          for (let z = -224; z <= 224; z += 30) {
            if ((z > -98 && z < -70) || (z > 70 && z < 100) || Math.abs(z - 10) < 16 || Math.abs(z - (-168)) < 16 || Math.abs(z - 168) < 16) continue;
            addStreetlight(-91.2, z, Math.PI * 0.5, false);
            addStreetlight(-68.8, z, -Math.PI * 0.5, false);
            if (z < -76 || z > 18) {
              addStreetlight(-11.2, z, Math.PI * 0.5, false);
              addStreetlight(11.2, z, -Math.PI * 0.5, false);
            }
            if (Math.abs(z - (-36)) > 12) {
              addStreetlight(144.8, z, Math.PI * 0.5, false);
              addStreetlight(159.2, z, -Math.PI * 0.5, false);
            }
          }
          for (let x = -224; x <= 184; x += 32) {
            if (Math.abs(x - (-80)) < 16 || Math.abs(x) < 16 || (x > 78 && x < 114) || Math.abs(x - 152) < 14) continue;
            addStreetlight(x, -1.2, 0, false);
            addStreetlight(x, 21.2, Math.PI, false);
            addStreetlight(x, -156.8, Math.PI, false);
            addStreetlight(x, 156.8, 0, false);
          }
          // Waterfront Quay Promenade Lights
          for (let z = -220; z <= 220; z += 36) {
            if ((z > -96 && z < -72) || (z > 72 && z < 98)) continue;
            addStreetlight(193.2, z, Math.PI * 0.5, false);
          }
          // Major Crossroads & Plaza Corner Streetlights so intersections are brightly illuminated too!
          const crossPts = [
            [-91.2, -1.2, Math.PI * 0.25], [-68.8, 21.2, -Math.PI * 0.75],
            [-11.2, -1.2, Math.PI * 0.25], [11.2, 21.2, -Math.PI * 0.75],
            [144.8, -1.2, Math.PI * 0.25], [159.2, 21.2, -Math.PI * 0.75],
            [-91.2, -156.8, Math.PI * 0.25], [11.2, -156.8, -Math.PI * 0.25], [144.8, -156.8, Math.PI * 0.25],
            [-91.2, 156.8, Math.PI * 0.25],  [11.2, 156.8, -Math.PI * 0.25],  [144.8, 156.8, Math.PI * 0.25]
          ];
          for (let ci = 0; ci < crossPts.length; ci++) {
            addStreetlight(crossPts[ci][0], crossPts[ci][1], crossPts[ci][2], false);
          }

          // Compile all upgraded infrastructure, war defenses & high-detail leaf-textured trees into InstancedMesh batches
          // Reuse ONE shared foliage material across all shade trees, cypresses & bushes using per-instance setColorAt!
          const sandbagMat = new THREE.MeshStandardMaterial({ map: burlapTex, roughness: 0.94, metalness: 0.01 });
          const jerseyMat = materialLib.concrete;
          const steelMat = materialLib.darkSteel;
          const crateMat = new THREE.MeshStandardMaterial({ color: 0x5c664e, roughness: 0.85, metalness: 0.08 });
          const drumMat = new THREE.MeshStandardMaterial({ color: 0x3f535f, roughness: 0.52, metalness: 0.48 });
          const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.94 });
          const sharedFoliageMat = new THREE.MeshStandardMaterial({ map: foliageTex, color: 0xffffff, roughness: 0.87, metalness: 0.01 });
          const hydrantMat = new THREE.MeshStandardMaterial({ color: 0x9d342b, roughness: 0.48, metalness: 0.35 });
          const utilBoxMat = new THREE.MeshStandardMaterial({ color: 0x6c757b, roughness: 0.6, metalness: 0.38 });

          // Core Tactical Cover & Defenses (subtle per-instance weathering via setColorAt)
          createInstancedBatch(sandbagGeo, sandbagMat, sandbagTransforms, propsGroup, false, { useColor: true, defaultHex: 0xffffff, colorJitter: 0.09 });
          createInstancedBatch(new THREE.CylinderGeometry(0.05, 0.05, 0.88, 6), trunkMat, stakeTransforms, decorGroup, false);
          createInstancedBatch(jerseyGeo, jerseyMat, jerseyTransforms, propsGroup, false, { useColor: true, defaultHex: 0xffffff, colorJitter: 0.06 });
          createInstancedBatch(new THREE.BoxGeometry(2.72, 0.08, 0.24), materialLib.hazardStripe, jerseyStripeTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.15, 1.92, 0.15), steelMat, hedgehogTransforms, propsGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.38, 0.38, 0.38), steelMat, hedgehogPlateTransforms, propsGroup, false);
          createInstancedBatch(new THREE.ConeGeometry(0.72, 1.18, 4), materialLib.concreteDark, dragonTeethTransforms, propsGroup, false, { useColor: true, defaultHex: 0xffffff, colorJitter: 0.08 });
          createInstancedBatch(new THREE.TorusGeometry(0.45, 0.05, 5, 10), steelMat, wireFrameTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(3.4, 2.7, 3.4), materialLib.concreteDark, pillboxBodyTransforms, propsGroup, true);
          createInstancedBatch(new THREE.BoxGeometry(3.85, 0.36, 3.85), materialLib.concrete, pillboxRoofTransforms, propsGroup, true);
          createInstancedBatch(new THREE.BoxGeometry(1.75, 0.32, 0.14), materialLib.rubberBlack, pillboxSlitTransforms, propsGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(1.05, 1.05, 1.05), crateMat, crateTransforms, propsGroup, false, { useColor: true, defaultHex: 0xffffff, colorJitter: 0.10 });
          createInstancedBatch(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 10), drumMat, drumTransforms, propsGroup, false, { useColor: true, defaultHex: 0xffffff, colorJitter: 0.12 });
          createInstancedBatch(new THREE.CylinderGeometry(0.22, 0.28, 0.84, 10), steelMat, bollardTransforms, propsGroup, false);
          createInstancedBatch(new THREE.SphereGeometry(0.24, 8, 6), materialLib.brushedSteel, bollardCapTransforms, decorGroup, false);

          // High-Detail Multi-Branch Shade Trees + Mediterranean Cypresses + Bushes
          // ONE shared MeshStandardMaterial + single InstancedMesh for all 4 canopy tone layers via setColorAt!
          const canopyGeo = new THREE.DodecahedronGeometry(1.52, 1);
          const cypressGeo = new THREE.DodecahedronGeometry(1.15, 1);
          createInstancedBatch(new THREE.BoxGeometry(1.65, 0.08, 1.65), materialLib.concreteDark, treeGrateTransforms, decorGroup, false);
          createInstancedBatch(new THREE.CylinderGeometry(0.26, 0.56, 0.72, 7), trunkMat, treeRootTransforms, propsGroup, false);
          cityTreeCount += treeTrunkTransforms.length;
          createInstancedBatch(new THREE.CylinderGeometry(0.17, 0.32, 3.7, 8), trunkMat, treeTrunkTransforms, propsGroup, true);
          createInstancedBatch(new THREE.CylinderGeometry(0.08, 0.16, 2.2, 6), trunkMat, treeBranchTransforms, propsGroup, false);
          createInstancedBatch(new THREE.CylinderGeometry(0.04, 0.08, 1.45, 5), trunkMat, treeSubBranchTransforms, decorGroup, false);

          const mergedCanopyTransforms = [];
          for (let i = 0; i < canopyDeepTransforms.length; i++) mergedCanopyTransforms.push({ ...canopyDeepTransforms[i], color: 0x45633a });
          for (let i = 0; i < canopyDarkTransforms.length; i++) mergedCanopyTransforms.push({ ...canopyDarkTransforms[i], color: 0x5a7f49 });
          for (let i = 0; i < canopyMidTransforms.length; i++) mergedCanopyTransforms.push({ ...canopyMidTransforms[i], color: 0x769f5c });
          for (let i = 0; i < canopyLightTransforms.length; i++) mergedCanopyTransforms.push({ ...canopyLightTransforms[i], color: 0x97be70 });
          createInstancedBatch(canopyGeo, sharedFoliageMat, mergedCanopyTransforms, propsGroup, true, { useColor: true, colorJitter: 0.07 });

          cityTreeCount += cypressTrunkTransforms.length;
          createInstancedBatch(new THREE.CylinderGeometry(0.11, 0.2, 1.85, 7), trunkMat, cypressTrunkTransforms, propsGroup, false);
          createInstancedBatch(cypressGeo, sharedFoliageMat, cypressFoliageTransforms, propsGroup, true, { useColor: true, defaultHex: 0x3a5c38, colorJitter: 0.08 });
          cityBushCount += bushTransforms.length;
          createInstancedBatch(new THREE.DodecahedronGeometry(0.72, 1), sharedFoliageMat, bushTransforms, decorGroup, false, { useColor: true, defaultHex: 0x678f50, colorJitter: 0.09 });

          // Street Furniture, Transit Shelters, Hydrants, Utility Cabinets & Detailed Streetlights
          createInstancedBatch(new THREE.BoxGeometry(2.0, 0.1, 0.52), materialLib.timber, benchSeatTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(2.0, 0.36, 0.08), materialLib.timber, benchBackTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.1, 0.48, 0.48), steelMat, benchLegTransforms, decorGroup, false);
          createInstancedBatch(new THREE.CylinderGeometry(0.16, 0.24, 0.9, 8), steelMat, lampBaseTransforms, propsGroup, false);
          createInstancedBatch(new THREE.CylinderGeometry(0.075, 0.13, 7.1, 8), steelMat, lampPoleTransforms, propsGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.1, 0.1, 2.05), steelMat, lampArmTransforms, propsGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.42, 0.12, 0.78), steelMat, lampCowlTransforms, propsGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.32, 0.06, 0.56), materialLib.warmLight, lampGlowTransforms, propsGroup, false);

          // Night-mode glowing streetlight ground pools & lamp halos covering ALL city streets & intersections (1 draw call each!)
          const nightStreetPoolGroup = new THREE.Group();
          nightStreetPoolGroup.name = 'CityNightStreetPools';
          nightStreetPoolGroup.visible = false;
          const poolCanvas = document.createElement('canvas');
          poolCanvas.width = 128; poolCanvas.height = 128;
          const pCtx = poolCanvas.getContext('2d');
          const pGrad = pCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
          pGrad.addColorStop(0.0, 'rgba(255, 224, 156, 0.78)');
          pGrad.addColorStop(0.32, 'rgba(255, 198, 108, 0.44)');
          pGrad.addColorStop(0.68, 'rgba(255, 178, 84, 0.16)');
          pGrad.addColorStop(1.0, 'rgba(255, 168, 72, 0.0)');
          pCtx.fillStyle = pGrad;
          pCtx.fillRect(0, 0, 128, 128);
          const poolTex = new THREE.CanvasTexture(poolCanvas);
          poolTex.colorSpace = THREE.SRGBColorSpace;
          const poolMat = new THREE.MeshBasicMaterial({
            map: poolTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: 0.88
          });
          const haloMat = new THREE.MeshBasicMaterial({
            map: poolTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            opacity: 0.94
          });
          const poolGeo = new THREE.PlaneGeometry(34.0, 34.0);
          poolGeo.rotateX(-Math.PI / 2);
          const haloGeo = new THREE.PlaneGeometry(4.8, 4.8);
          haloGeo.rotateX(-Math.PI / 2);
          const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, lampGlowTransforms.length);
          const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, lampGlowTransforms.length);
          poolMesh.frustumCulled = false;
          haloMesh.frustumCulled = false;
          poolMesh.renderOrder = 2;
          haloMesh.renderOrder = 3;
          const _pdummy = new THREE.Object3D();
          for (let li = 0; li < lampGlowTransforms.length; li++) {
            const lg = lampGlowTransforms[li];
            const gy = getTerrainHeight(lg.x, lg.z);
            _pdummy.position.set(lg.x, gy + 0.14, lg.z);
            _pdummy.rotation.set(0, 0, 0);
            _pdummy.scale.set(1, 1, 1);
            _pdummy.updateMatrix();
            poolMesh.setMatrixAt(li, _pdummy.matrix);
            _pdummy.position.set(lg.x, lg.y - 0.10, lg.z);
            _pdummy.updateMatrix();
            haloMesh.setMatrixAt(li, _pdummy.matrix);
          }
          poolMesh.instanceMatrix.needsUpdate = true;
          haloMesh.instanceMatrix.needsUpdate = true;
          nightStreetPoolGroup.add(poolMesh, haloMesh);
          propsGroup.add(nightStreetPoolGroup);
          mapRoot.userData.nightStreetPoolGroup = nightStreetPoolGroup;
          mapRoot.userData.cityWarmLightMat = materialLib.warmLight;
          mapRoot.userData.streetlightPositions = lampGlowTransforms.map((lg) => ({ x: lg.x, y: lg.y - 0.25, z: lg.z }));
          createInstancedBatch(new THREE.CylinderGeometry(0.14, 0.18, 0.72, 8), hydrantMat, hydrantTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(1.15, 1.44, 0.72), utilBoxMat, utilBoxTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(0.1, 2.68, 0.1), steelMat, shelterFrameTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(4.0, 0.14, 1.85), steelMat, shelterRoofTransforms, decorGroup, false);
          createInstancedBatch(new THREE.BoxGeometry(3.6, 2.25, 0.06), materialLib.balconyGlass, shelterGlassTransforms, decorGroup, false);
        })();

        /* ----------------------------------------------------------------------
         * 9. INTEGRATION HOOK 3: TANK & PROJECTILE COLLISION CHECKER
         * ---------------------------------------------------------------------- */

      // Move top-level scene additions into mapRoot for clean single-node teardown
      if (waterMesh && waterMesh.parent === scene) { scene.remove(waterMesh); mapRoot.add(waterMesh); }
      if (canalBed && canalBed.parent === scene) { scene.remove(canalBed); mapRoot.add(canalBed); }
      if (buildingsRoot && buildingsRoot.parent === scene) { scene.remove(buildingsRoot); mapRoot.add(buildingsRoot); }
      if (particleMesh && particleMesh.parent === scene) { scene.remove(particleMesh); mapRoot.add(particleMesh); }
      if (propsGroup && propsGroup.parent === scene) { scene.remove(propsGroup); mapRoot.add(propsGroup); }
      if (decorGroup && decorGroup.parent === scene) { scene.remove(decorGroup); mapRoot.add(decorGroup); }

      // Batch all static non-destructible Map 2 infrastructure (roads, curbs, seawalls, bridges, Town Hall, park, bases) into 120m spatial chunks!
      const cityStaticBatch = TankGeoOpt.batchStaticSceneBySpatialChunks(mapRoot, 120, {
        skipObjects: new Set([waterMesh, canalBed, buildingsRoot, particleMesh, propsGroup, decorGroup]),
        maxMeshRadius: 110,
        ownedGeos: ownedGeometries,
        groupName: 'Map2_StaticChunks120m'
      });
      const cityStaticChunks = cityStaticBatch.chunks || [];

      /* ----------------------------------------------------------------------
       * MULTI-STAGE STRUCTURAL BUILDING DESTRUCTION (damageBuildingAt)
       * Stage 0: Intact | Stage 1: Cracked/Scorched | Stage 2: Partial Collapse
       * Stage 3: Breached Rubble (opens isPositionBlocked & raycastSolid lanes!)
       * ---------------------------------------------------------------------- */
      const _bDummyPos = new THREE.Vector3();
      const _bDummyQuat = new THREE.Quaternion();
      const _bDummyScale = new THREE.Vector3();
      const _bZeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
      const _bWorkMat = new THREE.Matrix4();
      const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x5c5852, roughness: 0.95, metalness: 0.04 });
      const rubbleDarkMat = new THREE.MeshStandardMaterial({ color: 0x3b3834, roughness: 0.96, metalness: 0.05 });
      const rubbleBlockGeo = new THREE.BoxGeometry(1, 1, 1);
      ownedMaterials.push(rubbleMat, rubbleDarkMat);
      ownedGeometries.push(rubbleBlockGeo);

      function buildCollapsedRubblePile(rec) {
        const g = new THREE.Group();
        g.position.set(rec.x, 0.04, rec.z);
        const rng = mulberry32((rec.bIdx + 1) * 4919);
        // Low passable scorched slab base
        const slab = new THREE.Mesh(rubbleBlockGeo, rubbleDarkMat);
        slab.scale.set(rec.bw * 0.92, 0.22, rec.bd * 0.92);
        slab.position.y = 0.11;
        slab.receiveShadow = true;
        g.add(slab);
        // Low scattered masonry chunks around perimeter so tanks roll cleanly across breached lane
        for (let k = 0; k < 14; k++) {
          const ch = new THREE.Mesh(rubbleBlockGeo, k % 3 === 0 ? rubbleDarkMat : rubbleMat);
          const sx = 0.9 + rng() * 1.9;
          const sy = 0.24 + rng() * 0.42;
          const sz = 0.8 + rng() * 1.7;
          ch.scale.set(sx, sy, sz);
          ch.position.set((rng() - 0.5) * rec.bw * 0.84, sy * 0.5, (rng() - 0.5) * rec.bd * 0.84);
          ch.rotation.set((rng() - 0.5) * 0.35, rng() * Math.PI, (rng() - 0.5) * 0.35);
          ch.receiveShadow = true;
          g.add(ch);
        }
        return g;
      }

      function applyBuildingVisualStage(rec) {
        if (!activeCompiledBuildings || !activeCompiledBuildings.userData.buildingSlices) return;
        const slices = activeCompiledBuildings.userData.buildingSlices[rec.bIdx];
        if (!slices) return;

        if (rec.stage === 3) {
          // Completely breached: hide all standing building instances & open collider immediately!
          for (let s = 0; s < slices.length; s++) {
            const sl = slices[s];
            for (let i = 0; i < sl.count; i++) {
              sl.mesh.setMatrixAt(sl.start + i, _bZeroMat);
            }
            sl.mesh.instanceMatrix.needsUpdate = true;
          }
          if (rec.colliderBox) rec.colliderBox.disabled = true;
          if (!rec.rubbleGroup) {
            rec.rubbleGroup = buildCollapsedRubblePile(rec);
            rubbleRoot.add(rec.rubbleGroup);
          }
          rec.rubbleGroup.visible = true;
        } else if (rec.stage === 2) {
          // Heavily damaged: compress upper stories downward (~38%) & drop detail parts
          for (let s = 0; s < slices.length; s++) {
            const sl = slices[s];
            for (let i = 0; i < sl.count; i++) {
              if (sl.isDetail && (i % 2 === 0)) {
                sl.mesh.setMatrixAt(sl.start + i, _bZeroMat);
              } else {
                sl.baseMatrices[i].decompose(_bDummyPos, _bDummyQuat, _bDummyScale);
                _bDummyPos.y *= 0.62;
                _bDummyScale.y *= 0.68;
                _bWorkMat.compose(_bDummyPos, _bDummyQuat, _bDummyScale);
                sl.mesh.setMatrixAt(sl.start + i, _bWorkMat);
              }
            }
            sl.mesh.instanceMatrix.needsUpdate = true;
          }
          if (rec.colliderBox) {
            rec.colliderBox.disabled = false;
            rec.colliderBox.yMax = rec.bh * 0.65;
          }
        } else if (rec.stage === 1) {
          // Cracked/damaged: slight settling + knock off some outer detail fixtures
          for (let s = 0; s < slices.length; s++) {
            const sl = slices[s];
            if (!sl.isDetail) continue;
            for (let i = 0; i < sl.count; i++) {
              if (i % 3 === 0) sl.mesh.setMatrixAt(sl.start + i, _bZeroMat);
            }
            sl.mesh.instanceMatrix.needsUpdate = true;
          }
        } else {
          // Stage 0: restore intact matrices & solid collider
          for (let s = 0; s < slices.length; s++) {
            const sl = slices[s];
            for (let i = 0; i < sl.count; i++) {
              sl.mesh.setMatrixAt(sl.start + i, sl.baseMatrices[i]);
            }
            sl.mesh.instanceMatrix.needsUpdate = true;
          }
          if (rec.colliderBox) {
            rec.colliderBox.disabled = false;
            rec.colliderBox.yMax = rec.bh;
          }
          if (rec.rubbleGroup) rec.rubbleGroup.visible = false;
        }
      }

      function damageBuildingAt(x, y, z, radius = 5.0, damage = 260, roundType = 'HE') {
        const code = String(roundType || 'HE').toUpperCase();
        const mult = (code === 'HE' || code === 'HESH') ? 1.55 : (code === 'HEAT' ? 1.15 : (code === 'MG' || code === 'AC' ? 0.25 : 0.78));
        const effDmg = Math.max(15, damage * mult);
        let damagedCount = 0;
        let collapsedCount = 0;

        for (let i = 0; i < buildingRecords.length; i++) {
          const rec = buildingRecords[i];
          if (rec.stage >= 3) continue;
          const dx = Math.max(0, Math.abs(x - rec.x) - rec.bw * 0.5);
          const dz = Math.max(0, Math.abs(z - rec.z) - rec.bd * 0.5);
          const dist = Math.hypot(dx, dz);
          if (dist > radius) continue;

          const falloff = 1 - dist / (radius + 0.01);
          rec.hp = Math.max(0, rec.hp - effDmg * (0.45 + 0.55 * falloff));
          const ratio = rec.hp / Math.max(1, rec.maxHp);
          const newStage = ratio <= 0 ? 3 : (ratio <= 0.36 ? 2 : (ratio <= 0.72 ? 1 : 0));
          damagedCount++;

          if (newStage !== rec.stage) {
            rec.stage = newStage;
            applyBuildingVisualStage(rec);
            spawnBlastParticles(rec.x, Math.max(1.2, y), rec.z, newStage === 3 ? 42 : 24);
            if (newStage === 3) collapsedCount++;
          } else {
            spawnBlastParticles(x, Math.max(0.8, y), z, 12);
          }
        }
        return { damagedCount, collapsedCount };
      }

      function resetBuildings() {
        for (let i = 0; i < buildingRecords.length; i++) {
          const rec = buildingRecords[i];
          rec.hp = rec.maxHp;
          if (rec.stage !== 0) {
            rec.stage = 0;
            applyBuildingVisualStage(rec);
          }
        }
      }

      /* ----------------------------------------------------------------------
       * FACADE CULLING & SPATIAL GRID VISIBILITY THROTTLING
       * ---------------------------------------------------------------------- */
      const debugStats = {
        activeMap: 'map2',
        qualityTier: 'High',
        within100mCount: 0,
        outside100mLodCount: 0,
        treeInstanceCount: cityTreeCount,
        bushGrassInstanceCount: cityBushCount,
        playerSideSpawn: '(-133, 204)',
        enemySideSpawn: '(105, -204)'
      };

      const TIER_LABELS = { extra_low: 'Ex Low', low: 'Low', medium: 'Med', high: 'High', ultra: 'Ultra' };
      function normalizeTier(q) {
        const k = String(q || 'high').toLowerCase();
        if (k === 'extra_low' || k === 'ex_low' || k === 'exlow') return 'extra_low';
        if (k === 'med') return 'medium';
        return QUALITY_PRESETS[k] ? k : 'high';
      }

      const _camFwd = new THREE.Vector3();
      const _cityCullSphere = new THREE.Sphere();
      function updateBuildingVisibility(cameraPos, cameraDir, scopeZoomed = false, qualityTier = null, frustum = null, cullEnabled = false, padRadius = 2.0) {
        if (!cameraPos || !activeCompiledBuildings) return;
        const qk = normalizeTier(qualityTier || currentQuality);
        const qp = QUALITY_PRESETS[qk] || QUALITY_PRESETS.high;
        const baseDetailDist = qk === 'medium' ? Math.min(qp.facadeDist, 95) : qp.facadeDist;
        const detailDist = baseDetailDist * (scopeZoomed ? 1.85 : 1.0);
        const quadrants = activeCompiledBuildings.userData.quadrants || [];
        const doCull = !!(cullEnabled && frustum);

        let within100 = 0;
        let outside100 = 0;
        for (let i = 0; i < quadrants.length; i++) {
          const q = quadrants[i];
          const dx = q.cx - cameraPos.x;
          const dz = q.cz - cameraPos.z;
          const dist = Math.hypot(dx, dz);
          const edgeDist = Math.max(0, dist - q.radius);
          if (edgeDist <= 100) within100++; else outside100++;

          let inCone = true;
          if (doCull) {
            _cityCullSphere.center.set(q.cx, 12, q.cz);
            _cityCullSphere.radius = q.radius + padRadius + 16.0;
            inCone = frustum.intersectsSphere(_cityCullSphere);
          } else if (cameraDir && edgeDist > 30) {
            const invD = 1 / Math.max(1, dist);
            const dot = (dx * invD) * cameraDir.x + (dz * invD) * cameraDir.z;
            inCone = dot > (scopeZoomed ? 0.15 : -0.25);
          }
          q.coreGroup.visible = inCone || edgeDist < 36;
          q.detailGroup.visible = qk !== 'low' && inCone && edgeDist <= detailDist;
        }
        // Frustum-cull & distance-LOD the 120m static City infrastructure chunks!
        for (let i = 0; i < cityStaticChunks.length; i++) {
          const sc = cityStaticChunks[i];
          const distEdge = Math.max(0, Math.hypot(cameraPos.x - sc.cx, cameraPos.z - sc.cz) - sc.radius);
          if (sc.isDecor && distEdge > (scopeZoomed ? 210 : 115)) {
            sc.mesh.visible = false;
          } else if (doCull) {
            _cityCullSphere.center.set(sc.cx, sc.cy, sc.cz);
            _cityCullSphere.radius = sc.radius + padRadius + 8.0;
            sc.mesh.visible = frustum.intersectsSphere(_cityCullSphere);
          } else {
            sc.mesh.visible = true;
          }
        }
        // Gate city prop chunk shadow casting strictly to the active sun shadow frustum
        const cityShadowCut = (dirLight.shadow && dirLight.shadow.camera ? Math.abs(dirLight.shadow.camera.right) : 95) + 18;
        for (let i = 0; i < cityPropBatches.length; i++) {
          const b = cityPropBatches[i];
          if (!b || !b.mesh) continue;
          if (b.baseCastShadow === undefined) b.baseCastShadow = !!b.mesh.castShadow;
          if (b.baseCastShadow) {
            const distEdge = Math.max(0, Math.hypot(b.cx - cameraPos.x, b.cz - cameraPos.z) - (b.radius || 0));
            b.mesh.castShadow = distEdge <= cityShadowCut;
          }
        }
        debugStats.within100mCount = within100;
        debugStats.outside100mLodCount = outside100;
      }

      /* ----------------------------------------------------------------------
       * SPATIAL-HASHED COLLISION, SMOOTH WALL SLIDING & 3D SOLID RAYCAST
       * ---------------------------------------------------------------------- */
      function isWaterBlockedXZ(x, z, r) {
        const r85 = r * 0.85;
        if (isInWaterXZ(x, z) && getBridgeHeight(x, z) === null) return true;
        if (isInWaterXZ(x + r85, z) && getBridgeHeight(x + r85, z) === null) return true;
        if (isInWaterXZ(x - r85, z) && getBridgeHeight(x - r85, z) === null) return true;
        if (isInWaterXZ(x, z + r85) && getBridgeHeight(x, z + r85) === null) return true;
        if (isInWaterXZ(x, z - r85) && getBridgeHeight(x, z - r85) === null) return true;
        return false;
      }

      function isPositionBlocked(x, z, radius = 1.95) {
        if (x - radius < -MAP_HALF || z - radius < -MAP_HALF || z + radius > MAP_HALF) return true;
        if (isWaterBlockedXZ(x, z, radius)) return true;

        const gx0 = Math.floor((x - radius - 1.5) / COLLIDER_CELL);
        const gx1 = Math.floor((x + radius + 1.5) / COLLIDER_CELL);
        const gz0 = Math.floor((z - radius - 1.5) / COLLIDER_CELL);
        const gz1 = Math.floor((z + radius + 1.5) / COLLIDER_CELL);

        for (let gx = gx0; gx <= gx1; gx++) {
          for (let gz = gz0; gz <= gz1; gz++) {
            const key = gx * 10007 + gz;
            const bCell = boxGrid.get(key);
            if (bCell) {
              for (let i = 0; i < bCell.length; i++) {
                const b = bCell[i];
                if (b.disabled) continue;
                if (x + radius > b.xMin && x - radius < b.xMax && z + radius > b.zMin && z - radius < b.zMax) return true;
              }
            }
            const cCell = circleGrid.get(key);
            if (cCell) {
              for (let i = 0; i < cCell.length; i++) {
                const c = cCell[i];
                const dx = x - c.x, dz = z - c.z;
                const minD = radius + c.r;
                if (dx * dx + dz * dz < minD * minD) return true;
              }
            }
            const wCell = wallGrid.get(key);
            if (wCell) {
              for (let i = 0; i < wCell.length; i++) {
                const b = wCell[i];
                if (b.state !== 'intact') continue;
                if (x + radius > b.x - b.hx && x - radius < b.x + b.hx && z + radius > b.z - b.hz && z - radius < b.z + b.hz) return true;
              }
            }
          }
        }
        return false;
      }

      function resolveTankMovement(prevX, prevZ, nextX, nextZ, radius = 1.95, speed = 0) {
        let rx = nextX, rz = nextZ;
        let collided = false;
        let breachedWall = false;

        for (let pass = 0; pass < 2; pass++) {
          const gx0 = Math.floor((rx - radius - 1.5) / COLLIDER_CELL);
          const gx1 = Math.floor((rx + radius + 1.5) / COLLIDER_CELL);
          const gz0 = Math.floor((rz - radius - 1.5) / COLLIDER_CELL);
          const gz1 = Math.floor((rz + radius + 1.5) / COLLIDER_CELL);

          for (let gx = gx0; gx <= gx1; gx++) {
            for (let gz = gz0; gz <= gz1; gz++) {
              const key = gx * 10007 + gz;
              const bCell = boxGrid.get(key);
              if (bCell) {
                for (let i = 0; i < bCell.length; i++) {
                  const b = bCell[i];
                  if (b.disabled) continue;
                  const cx = rx < b.xMin ? b.xMin : (rx > b.xMax ? b.xMax : rx);
                  const cz = rz < b.zMin ? b.zMin : (rz > b.zMax ? b.zMax : rz);
                  const dx = rx - cx, dz = rz - cz;
                  const dSq = dx * dx + dz * dz;
                  if (dSq < radius * radius) {
                    if (dSq > 1e-6) {
                      const d = Math.sqrt(dSq);
                      const push = (radius - d) + 0.008;
                      rx += (dx / d) * push;
                      rz += (dz / d) * push;
                    } else {
                      const pL = Math.abs(rx - b.xMin), pR = Math.abs(b.xMax - rx);
                      const pT = Math.abs(rz - b.zMin), pB = Math.abs(b.zMax - rz);
                      const m = Math.min(pL, pR, pT, pB);
                      if (m === pL) rx = b.xMin - radius - 0.01;
                      else if (m === pR) rx = b.xMax + radius + 0.01;
                      else if (m === pT) rz = b.zMin - radius - 0.01;
                      else rz = b.zMax + radius + 0.01;
                    }
                    collided = true;
                  }
                }
              }
              const cCell = circleGrid.get(key);
              if (cCell) {
                for (let i = 0; i < cCell.length; i++) {
                  const c = cCell[i];
                  const dx = rx - c.x, dz = rz - c.z;
                  const minD = radius + c.r;
                  const dSq = dx * dx + dz * dz;
                  if (dSq < minD * minD) {
                    const d = Math.sqrt(dSq);
                    if (d > 1e-4) {
                      const push = (minD - d) + 0.008;
                      rx += (dx / d) * push;
                      rz += (dz / d) * push;
                    } else {
                      rx = prevX; rz = prevZ;
                    }
                    collided = true;
                  }
                }
              }
              const wCell = wallGrid.get(key);
              if (wCell) {
                for (let i = 0; i < wCell.length; i++) {
                  const b = wCell[i];
                  if (b.state !== 'intact') continue;
                  const minX = b.x - b.hx, maxX = b.x + b.hx;
                  const minZ = b.z - b.hz, maxZ = b.z + b.hz;
                  const cx = rx < minX ? minX : (rx > maxX ? maxX : rx);
                  const cz = rz < minZ ? minZ : (rz > maxZ ? maxZ : rz);
                  const dx = rx - cx, dz = rz - cz;
                  const dSq = dx * dx + dz * dz;
                  if (dSq < radius * radius) {
                    if (Math.abs(speed) > 4.2) {
                      damageWallAt(b.x, b.y, b.z, 2.7, Math.min(13.5, Math.abs(speed) * 1.15));
                      breachedWall = true;
                    } else {
                      const d = Math.sqrt(dSq);
                      if (d > 1e-4) {
                        const push = (radius - d) + 0.008;
                        rx += (dx / d) * push;
                        rz += (dz / d) * push;
                      } else {
                        rx = prevX; rz = prevZ;
                      }
                      collided = true;
                    }
                  }
                }
              }
            }
          }
        }

        rx = Math.max(-MAP_HALF + radius, Math.min(MAP_HALF - radius, rx));
        rz = Math.max(-MAP_HALF + radius, Math.min(MAP_HALF - radius, rz));
        if (isWaterBlockedXZ(rx, rz, radius)) {
          if (!isWaterBlockedXZ(rx, prevZ, radius)) rz = prevZ;
          else if (!isWaterBlockedXZ(prevX, rz, radius)) rx = prevX;
          else { rx = prevX; rz = prevZ; }
          collided = true;
        }
        return { x: rx, z: rz, collided, breachedWall };
      }

      function intersectRayAABB3D(ox, oy, oz, invDx, invDy, invDz, xMin, xMax, yMin, yMax, zMin, zMax, maxT) {
        let t1 = (xMin - ox) * invDx;
        let t2 = (xMax - ox) * invDx;
        let tmin = t1 < t2 ? t1 : t2;
        let tmax = t1 > t2 ? t1 : t2;
        t1 = (yMin - oy) * invDy;
        t2 = (yMax - oy) * invDy;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmax < 0 || tmin > tmax || tmin > maxT) return -1;
        t1 = (zMin - oz) * invDz;
        t2 = (zMax - oz) * invDz;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmax < 0 || tmin > tmax || tmin > maxT) return -1;
        return tmin >= 0 ? tmin : (tmax <= maxT ? 0 : -1);
      }

      const _rayVisitedCells = new Set();
      function raycastSolid(ox, oy, oz, dx, dy, dz, maxDist, padRadius = 0.05) {
        const invDx = Math.abs(dx) > 1e-8 ? 1 / dx : (dx >= 0 ? 1e8 : -1e8);
        const invDy = Math.abs(dy) > 1e-8 ? 1 / dy : (dy >= 0 ? 1e8 : -1e8);
        const invDz = Math.abs(dz) > 1e-8 ? 1 / dz : (dz >= 0 ? 1e8 : -1e8);
        const aXZ = dx * dx + dz * dz;

        let bestT = maxDist + 1;
        let bestType = null;
        _rayVisitedCells.clear();
        const steps = Math.max(1, Math.min(80, Math.ceil(maxDist / (COLLIDER_CELL * 0.5))));
        for (let s = 0; s <= steps; s++) {
          const curT = (s / steps) * maxDist;
          if (curT > bestT + COLLIDER_CELL) break;
          const sx = ox + dx * curT;
          const sz = oz + dz * curT;
          const cgx = Math.floor(sx / COLLIDER_CELL);
          const cgz = Math.floor(sz / COLLIDER_CELL);
          for (let gx = cgx - 1; gx <= cgx + 1; gx++) {
            for (let gz = cgz - 1; gz <= cgz + 1; gz++) {
              const key = gx * 10007 + gz;
              if (_rayVisitedCells.has(key)) continue;
              _rayVisitedCells.add(key);

              const bCell = boxGrid.get(key);
              if (bCell) {
                for (let i = 0; i < bCell.length; i++) {
                  const b = bCell[i];
                  if (b.disabled) continue;
                  const tHit = intersectRayAABB3D(
                    ox, oy, oz, invDx, invDy, invDz,
                    b.xMin - padRadius, b.xMax + padRadius,
                    b.yMin, b.yMax + padRadius,
                    b.zMin - padRadius, b.zMax + padRadius,
                    bestT
                  );
                  if (tHit >= 0 && tHit < bestT) {
                    bestT = tHit;
                    bestType = b.tag || 'building';
                  }
                }
              }
              const wCell = wallGrid.get(key);
              if (wCell) {
                for (let i = 0; i < wCell.length; i++) {
                  const b = wCell[i];
                  if (b.state !== 'intact') continue;
                  const tHit = intersectRayAABB3D(
                    ox, oy, oz, invDx, invDy, invDz,
                    b.x - b.hx - padRadius, b.x + b.hx + padRadius,
                    b.y - b.hy - padRadius, b.y + b.hy + padRadius,
                    b.z - b.hz - padRadius, b.z + b.hz + padRadius,
                    bestT
                  );
                  if (tHit >= 0 && tHit < bestT) {
                    bestT = tHit;
                    bestType = 'wall_block';
                  }
                }
              }
              const cCell = circleGrid.get(key);
              if (cCell && aXZ > 1e-8) {
                for (let i = 0; i < cCell.length; i++) {
                  const c = cCell[i];
                  const r = c.r + padRadius;
                  const ocx = ox - c.x, ocz = oz - c.z;
                  const bb = 2 * (ocx * dx + ocz * dz);
                  const cc = ocx * ocx + ocz * ocz - r * r;
                  const disc = bb * bb - 4 * aXZ * cc;
                  if (disc >= 0) {
                    const tHit = (-bb - Math.sqrt(disc)) / (2 * aXZ);
                    if (tHit >= 0 && tHit < bestT) {
                      const hy = oy + dy * tHit;
                      if (hy >= c.yMin && hy <= c.yMax + padRadius) {
                        bestT = tHit;
                        bestType = c.tag || 'prop';
                      }
                    }
                  }
                }
              }
            }
          }
        }
        if (bestT <= maxDist) {
          return { t: bestT, x: ox + dx * bestT, y: oy + dy * bestT, z: oz + dz * bestT, type: bestType };
        }
        return null;
      }

      /* Lighting & Quality Controllers */
      let currentLighting = 'morning';
      let currentQuality = 'high';

      function applyLighting(mode) {
        const key = normalizeSkyPreset(mode);
        const p = LIGHTING_PRESETS[key] || LIGHTING_PRESETS.morning;
        currentLighting = key;
        const qp = QUALITY_PRESETS[currentQuality] || QUALITY_PRESETS.high;
        const effFog = qp.fogDensity * (p.fogScale || 1.0);

        scene.background = new THREE.Color(p.fogColor);
        scene.fog = new THREE.FogExp2(p.fogColor, effFog);
        drySky.applyPreset(key);

        dirLight.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);
        dirLight.color.setHex(p.dirColor);
        dirLight.intensity = p.dirIntensity;
        hemiLight.color.setHex(p.hemiSky);
        hemiLight.groundColor.setHex(p.hemiGround);
        hemiLight.intensity = p.hemiIntensity;

        waterUniforms.uDeepColor.value.setHex(p.waterDeep);
        waterUniforms.uShallowColor.value.setHex(p.waterShallow);
        waterUniforms.uSkyColor.value.setHex(p.skyHorizon);
        waterUniforms.uSunDir.value.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
        waterUniforms.uSunColor.value.setHex(p.dirColor);
        waterUniforms.uSunGlint.value = p.sunGlint;
        waterUniforms.uFogColor.value.setHex(p.fogColor);
        waterUniforms.uFogDensity.value = effFog;
        renderer.toneMappingExposure = p.exposure;
      if (key === 'clearDay') scene.environmentIntensity = 0.95;
        const isNight = key === 'night';
        if (mapRoot.userData?.nightStreetPoolGroup) {
          mapRoot.userData.nightStreetPoolGroup.visible = isNight;
        }
        if (mapRoot.userData?.cityWarmLightMat) {
          mapRoot.userData.cityWarmLightMat.emissiveIntensity = isNight ? 3.8 : 0.55;
        }
      }

      function applyQuality(qualityKey) {
        const qk = normalizeTier(qualityKey);
        const qp = QUALITY_PRESETS[qk] || QUALITY_PRESETS.high;
        currentQuality = qk;
        camera.far = Math.max(camera.far || 1350, qp.far);
        camera.updateProjectionMatrix();
        if (scene.fog) scene.fog.density = qp.fogDensity;
        waterUniforms.uFogDensity.value = qp.fogDensity;
        waterUniforms.uDetail.value = qp.waterDetail;
        decorGroup.visible = qp.decorVisible;

        const shadowsOn = qp.shadowRes > 0;
        renderer.shadowMap.enabled = shadowsOn;
        dirLight.castShadow = shadowsOn;
        if (shadowsOn && dirLight.shadow.mapSize.width !== qp.shadowRes) {
          dirLight.shadow.mapSize.width = qp.shadowRes;
          dirLight.shadow.mapSize.height = qp.shadowRes;
          if (dirLight.shadow.map) {
            dirLight.shadow.map.dispose();
            dirLight.shadow.map = null;
          }
        }
        rebuildBuildings(qk);
        // Sync shared ProceduralPBRCache urban asphalt/brick/concrete PBR maps cleanly to Scenery tier
        const pbrConcrete = ProceduralPBRCache.getSet('terrain_map2_concrete', qk);
        const pbrBrick = ProceduralPBRCache.getSet('terrain_map2_brick', qk);
        const pbrAsphalt = ProceduralPBRCache.getSet('terrain_map2_asphalt', qk);
        if (materialLib) {
          ['concrete', 'concreteDark', 'concreteWarm', 'concreteBeige'].forEach((k) => {
            const m = materialLib[k];
            if (!m) return;
            if (!m.userData._origMap) m.userData._origMap = m.map;
            m.map = qk === 'extra_low' ? null : (pbrConcrete ? pbrConcrete.map : m.userData._origMap);
            m.normalMap = pbrConcrete ? pbrConcrete.normalMap : null;
            m.roughnessMap = pbrConcrete ? pbrConcrete.roughnessMap : null;
            m.needsUpdate = true;
          });
          if (materialLib.brick) {
            const m = materialLib.brick;
            if (!m.userData._origMap) m.userData._origMap = m.map;
            m.map = qk === 'extra_low' ? null : (pbrBrick ? pbrBrick.map : m.userData._origMap);
            m.normalMap = pbrBrick ? pbrBrick.normalMap : null;
            m.roughnessMap = pbrBrick ? pbrBrick.roughnessMap : null;
            m.needsUpdate = true;
          }
        }
        if (mapRoot && pbrAsphalt !== undefined) {
          mapRoot.traverse((o) => {
            if (o.isMesh && o.material && o.material.isMeshStandardMaterial && o.material.color) {
              const hex = o.material.color.getHex();
              if (hex === 0x2a2f35 || hex === 0x262b31 || hex === 0x2d3339) {
                o.material.map = qk === 'extra_low' ? null : (pbrAsphalt ? pbrAsphalt.map : null);
                o.material.normalMap = pbrAsphalt ? pbrAsphalt.normalMap : null;
                o.material.roughnessMap = pbrAsphalt ? pbrAsphalt.roughnessMap : null;
                o.material.needsUpdate = true;
              }
            }
          });
        }
        debugStats.qualityTier = TIER_LABELS[qk] || 'High';
      }

      // Build 10-slot opposite-side spawns (SW + SE for Allies, NW + NE for Enemies) supporting 3v3/5v5/1v5/1v7/1v9!
      const extraSouth = [
        { x: -133, y: 0.05, z: 218, heading: Math.PI },
        { x: 105,  y: 0.05, z: 218, heading: Math.PI }
      ];
      const extraNorth = [
        { x: -133, y: 0.05, z: -218, heading: 0 },
        { x: 105,  y: 0.05, z: -218, heading: 0 }
      ];
      const southPads = [...SPAWNS.west.pads, ...SPAWNS.south.pads, ...extraSouth];
      const northPads = [...SPAWNS.north.pads, ...SPAWNS.east.pads, ...extraNorth];
      const normalizedSpawns = {
        south: {
          x: SPAWNS.west.pads[1].x, y: 0.05, z: SPAWNS.west.pads[1].z,
          heading: Math.PI,
          slots: southPads.map((p) => ({ x: p.x, y: p.y, z: p.z, heading: Math.PI }))
        },
        north: {
          x: SPAWNS.east.pads[1].x, y: 0.05, z: SPAWNS.east.pads[1].z,
          heading: 0,
          slots: northPads.map((p) => ({ x: p.x, y: p.y, z: p.z, heading: 0 }))
        }
      };

      initDestructibleWalls();
      if (brickInstMesh && brickInstMesh.parent === scene) { scene.remove(brickInstMesh); mapRoot.add(brickInstMesh); }
      if (cinderInstMesh && cinderInstMesh.parent === scene) { scene.remove(cinderInstMesh); mapRoot.add(cinderInstMesh); }
      applyLighting('morning');
      applyQuality('high');

      // Pre-bake authentic upgraded Classic City top-down minimap (streamlined boulevards, canals, 8 flush bridges, park, buildings)
      const minimapCache = document.createElement('canvas');
      minimapCache.width = 172;
      minimapCache.height = 172;
      (function bakeMinimap() {
        const w = 172, h = 172, ctx = minimapCache.getContext('2d');
        const toPx = (wx, wz) => [((wx + MAP_HALF) / (MAP_HALF * 2)) * w, ((wz + MAP_HALF) / (MAP_HALF * 2)) * h];
        ctx.fillStyle = '#384047';
        ctx.fillRect(0, 0, w, h);

        // Streamlined asphalt road corridors
        ctx.fillStyle = '#252b31';
        for (let i = 0; i < ROAD_RECTS.length; i++) {
          const r = ROAD_RECTS[i];
          const [rx0, rz0] = toPx(r.xMin, r.zMin), [rx1, rz1] = toPx(r.xMax, r.zMax);
          ctx.fillRect(rx0, rz0, rx1 - rx0, rz1 - rz0);
        }

        // Grassfield Park & Town Hall Plaza
        const [px0, pz0] = toPx(10, -69), [px1, pz1] = toPx(74, -4);
        ctx.fillStyle = '#395d36';
        ctx.fillRect(px0, pz0, px1 - px0, pz1 - pz0);
        const [tx0, tz0] = toPx(-68, -71), [tx1, tz1] = toPx(10, -1);
        ctx.fillStyle = '#5c584e';
        ctx.fillRect(tx0, tz0, tx1 - tx0, tz1 - tz0);

        // Bare Ocean & 3 Canals
        const [ox] = toPx(OCEAN_X, 0);
        ctx.fillStyle = '#194964';
        ctx.fillRect(ox, 0, w - ox, h);
        for (let i = 0; i < CANALS.length; i++) {
          const c = CANALS[i];
          const [x0, z0] = toPx(c.xMin, c.zMin), [x1, z1] = toPx(c.xMax, c.zMax);
          ctx.fillStyle = '#235e78';
          ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
        }

        // 8 Flush Level Bridges
        ctx.fillStyle = '#cbd5e1';
        for (let i = 0; i < BRIDGES.length; i++) {
          const b = BRIDGES[i];
          const [bx, bz] = toPx(b.cx, b.cz);
          const bw = b.axis === 'z' ? (b.lanes === 4 ? 7 : 5) : 6;
          const bh = b.axis === 'z' ? 6 : (b.lanes === 4 ? 7 : 5);
          ctx.fillRect(bx - bw * 0.5, bz - bh * 0.5, bw, bh);
        }

        // City Buildings
        ctx.fillStyle = '#737d87';
        for (let i = 0; i < buildingPlacements.length; i++) {
          const bp = buildingPlacements[i];
          const [bx, bz] = toPx(bp.x, bp.z);
          const bw = Math.max(3, (bp.bw / 500) * w);
          const bd = Math.max(3, (bp.bd / 500) * h);
          ctx.fillRect(bx - bw * 0.5, bz - bd * 0.5, bw, bd);
        }
      })();

      function updateDistanceLOD(camPos, qualityKey, frustum = null, cullEnabled = false, padRadius = 2.0, scopeZoomed = false) {
        if (camera && camera.getWorldDirection) camera.getWorldDirection(_camFwd);
        updateBuildingVisibility(camPos || camera.position, _camFwd, scopeZoomed, qualityKey || currentQuality, frustum, cullEnabled, padRadius);
        debugStats.treeInstanceCount = cityTreeCount;
        debugStats.bushGrassInstanceCount = cityBushCount;
        debugStats.playerSideSpawn = '(' + Math.round(normalizedSpawns.south.x) + ', ' + Math.round(normalizedSpawns.south.z) + ')';
        debugStats.enemySideSpawn = '(' + Math.round(normalizedSpawns.north.x) + ', ' + Math.round(normalizedSpawns.north.z) + ')';
        return debugStats;
      }

      let map2LodTimer = 0;
      let _m2LastFwdX = 0, _m2LastFwdZ = 0, _m2LastZoom = false;
      function update(dt, elapsed, camPos, focusTarget, frustum = null, cullEnabled = false, padRadius = 2.0, scopeZoomed = false) {
        waterUniforms.uTime.value += dt;
        drySky.uniforms.uTime.value = waterUniforms.uTime.value;
        if (camPos) skyDome.position.copy(camPos);
        // Snap directional shadow frustum to texel increments following player to stop shadow shimmering & cut GPU cost
        if (focusTarget && dirLight.castShadow) {
          const p = LIGHTING_PRESETS[currentLighting] || LIGHTING_PRESETS.morning;
          const mapSz = Math.max(512, dirLight.shadow.mapSize.width || 1024);
          const frustSpan = (dirLight.shadow.camera.right - dirLight.shadow.camera.left) || 290;
          const texelWorld = frustSpan / mapSz;
          const sx = Math.round(focusTarget.x / texelWorld) * texelWorld;
          const sy = Math.round(focusTarget.y / texelWorld) * texelWorld;
          const sz = Math.round(focusTarget.z / texelWorld) * texelWorld;
          dirLight.target.position.set(sx, sy, sz);
          dirLight.position.set(sx + p.sunPos[0], sy + p.sunPos[1], sz + p.sunPos[2]);
        }
        stepDestructionPhysics(dt);
        if (camera && camera.getWorldDirection) camera.getWorldDirection(_camFwd);
        const rotDot = _camFwd.x * _m2LastFwdX + _camFwd.z * _m2LastFwdZ;
        const zoomChanged = _m2LastZoom !== scopeZoomed;
        map2LodTimer += dt;
        if (map2LodTimer >= 0.14 || rotDot < 0.992 || zoomChanged) {
          map2LodTimer = 0;
          _m2LastFwdX = _camFwd.x;
          _m2LastFwdZ = _camFwd.z;
          _m2LastZoom = scopeZoomed;
          updateDistanceLOD(camPos, currentQuality, frustum, cullEnabled, padRadius, scopeZoomed);
        }
      }

      function getCameraPreset(key) {
        if (key === 'northCorner') return { target: new THREE.Vector3(-126, 4, -206), yaw: 0.36, pitch: 0.48, dist: 92 };
        if (key === 'southCorner') return { target: new THREE.Vector3(112, 4, 208), yaw: 3.48, pitch: 0.48, dist: 92 };
        if (key === 'steelBridge' || key === 'woodenBridges') return { target: new THREE.Vector3(68, 4, 34), yaw: -0.52, pitch: 0.46, dist: 120 };
        if (key === 'trenches') return { target: new THREE.Vector3(168, 6, 0), yaw: 1.18, pitch: 0.42, dist: 125 };
        if (key === 'centerTracks') return { target: new THREE.Vector3(2, 8, -32), yaw: 0.34, pitch: 0.46, dist: 105 };
        return { target: new THREE.Vector3(0, 10, 0), yaw: 0.58, pitch: 0.56, dist: 310 };
      }

      function dispose() {
        // Remove mapRoot from scene FIRST before freeing GPU buffers
        if (mapRoot && mapRoot.parent) mapRoot.parent.remove(mapRoot);
        if (skyDome && skyDome.parent) skyDome.parent.remove(skyDome);
        if (dirLight && dirLight.parent) dirLight.parent.remove(dirLight);
        if (hemiLight && hemiLight.parent) hemiLight.parent.remove(hemiLight);
        if (dirLight.shadow && dirLight.shadow.map) { dirLight.shadow.map.dispose(); dirLight.shadow.map = null; }

        const seenGeos = new Set();
        const seenMats = new Set();
        const disposeSubtree = (root) => {
          if (!root) return;
          root.traverse((obj) => {
            if (obj.geometry && !seenGeos.has(obj.geometry)) {
              seenGeos.add(obj.geometry);
              obj.geometry.dispose();
            }
            if (obj.material) {
              const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (let i = 0; i < arr.length; i++) {
                const m = arr[i];
                if (m && !seenMats.has(m)) {
                  seenMats.add(m);
                  if (m.map && !m.map.userData?._sharedCached && m.map.dispose) m.map.dispose();
                  if (m.normalMap && !m.normalMap.userData?._sharedCached && m.normalMap.dispose) m.normalMap.dispose();
                  if (m.roughnessMap && !m.roughnessMap.userData?._sharedCached && m.roughnessMap.dispose) m.roughnessMap.dispose();
                  if (m.bumpMap && !m.bumpMap.userData?._sharedCached && m.bumpMap.dispose) m.bumpMap.dispose();
                  m.dispose();
                }
              }
            }
          });
        };
        disposeSubtree(mapRoot);
        disposeSubtree(skyDome);
        ownedGeometries.forEach((g) => { if (!seenGeos.has(g)) g.dispose(); });
        ownedMaterials.forEach((m) => { if (!seenMats.has(m)) m.dispose(); });
        ownedTextures.forEach((t) => { if (t && t.dispose) t.dispose(); });
        Object.values(materialLib).forEach((m) => { if (m && !seenMats.has(m) && m.dispose) m.dispose(); });
        boxGrid.clear();
        circleGrid.clear();
        wallGrid.clear();
        staticBoxes.length = 0;
        staticCircles.length = 0;
        buildingRecords.length = 0;
        wallBlocks.length = 0;
        cityPropBatches.length = 0;
      }

      return {
        id: 'map2',
        name: 'Map 2 · Classic City (500m)',
        size: MAP_HALF * 2,
        half: MAP_HALF,
        waterLevel: WATER_Y,
        scene,
        mapRoot,
        drySky,
        CityAssets,
        SPAWNS: normalizedSpawns,
        rawSpawns: SPAWNS,
        CANALS,
        BRIDGES,
        getTerrainHeight,
        getDriveSurfaceHeight: getTerrainHeight,
        isPositionBlocked,
        resolveTankMovement,
        raycastSolid,
        damageBridgeAt: (x, y, z, r, f) => damageWallAt(x, y, z, r || 4.0, f || 13.5),
        damageWallAt,
        damageBuildingAt,
        updateBuildingVisibility,
        resetWalls: () => { initDestructibleWalls(); if (brickInstMesh && brickInstMesh.parent === scene) { scene.remove(brickInstMesh); mapRoot.add(brickInstMesh); } if (cinderInstMesh && cinderInstMesh.parent === scene) { scene.remove(cinderInstMesh); mapRoot.add(cinderInstMesh); } resetBuildings(); },
        resetBuildings,
        getBuildingRecords: () => buildingRecords,
        getBridgeStatus: () => BRIDGES.map((b, i) => ({ id: 'city_bridge_' + i, name: b.name, x: b.cx, z: b.cz, destructible: false, passable: true })),
        getSurfaceType: (x, z) => {
          if (getBridgeHeight(x, z) !== null) return 'asphalt';
          for (let i = 0; i < ROAD_RECTS.length; i++) {
            const r = ROAD_RECTS[i];
            if (x >= r.xMin && x <= r.xMax && z >= r.zMin && z <= r.zMax) return 'asphalt';
          }
          if (x >= 10 && x <= 74 && z >= -69 && z <= -4) return 'offroad';
          if (x > OCEAN_X - 6) return 'mud';
          if (x < -165 && Math.abs(z) < 155) return 'dirt_track';
          return 'asphalt';
        },
        getZoneLabel: (x, z) => {
          if (x > OCEAN_X - 18) return 'EASTERN WATERFRONT';
          if (x >= 10 && x <= 74 && z >= -69 && z <= -4) return 'GRASSFIELD PARK';
          if (x >= -68 && x <= 10 && z >= -71 && z <= -1) return 'TOWN HALL PLAZA';
          if (z < -150) return 'NORTH GARRISON SECTOR';
          if (z > 150) return 'SOUTH DOCKYARD SECTOR';
          if (x > 96) return 'VENICE CANAL ISLAND';
          return 'CLASSIC CITY AVENUES';
        },
        setLighting: (mode) => applyLighting(normalizeSkyPreset(mode)),
        setSkyPreset: (mode) => applyLighting(normalizeSkyPreset(mode)),
        setQuality: (q) => { applyQuality(q); applyLighting(currentLighting); updateDistanceLOD(camera.position, q); },
        update,
        updateDistanceLOD,
        getCameraPreset,
        getDebugStats: () => debugStats,
        getRestockAnchors: () => {
          const sSp = normalizedSpawns.south || { x: -126, z: 204 };
          const nSp = normalizedSpawns.north || { x: 112, z: -204 };
          const pickClear = (bx, bz, ox, oz) => {
            let x = bx + ox, z = bz + oz;
            for (let t = 0; t < 14 && isPositionBlocked(x, z, 3.4); t++) {
              const a = t * 0.72;
              x = bx + ox + Math.cos(a) * (4.5 + t * 2.2);
              z = bz + oz + Math.sin(a) * (4.5 + t * 2.2);
            }
            return { x, y: getTerrainHeight(x, z), z };
          };
          return [
            { id: 'restock_ally',  team: 'ally',  label: 'SOUTH BASE RESTOCK', ...pickClear(sSp.x, sSp.z, 22, -24), radius: 9.0 },
            { id: 'restock_enemy', team: 'enemy', label: 'NORTH BASE RESTOCK', ...pickClear(nSp.x, nSp.z, -22, 24), radius: 9.0 }
          ];
        },
        drawMinimapBase: (ctx, w, h) => ctx.drawImage(minimapCache, 0, 0, w, h),
        getAiWaypoints: (team, role, lane) => {
          const isAlly = team === 'ally';
          if (role === 'SNIPER') return isAlly ? (lane === 'west' ? { x: -80, z: 122 } : { x: 152, z: 118 }) : (lane === 'west' ? { x: -80, z: -122 } : { x: 152, z: -118 });
          if (role === 'FLANKER') return isAlly ? (lane === 'west' ? { x: -80, z: -36 } : { x: 152, z: -36 }) : (lane === 'west' ? { x: -80, z: 36 } : { x: 152, z: 36 });
          return isAlly ? { x: lane === 'west' ? 0 : 44, z: -18 } : { x: lane === 'west' ? 0 : 44, z: 18 };
        },
        dispose
      };
    }


    // =========================================================================
    // NEW MAP 3: ARID DESERT RIDGE & WADI — Ported from Map3.html (STRICTLY LAZY)
    // Zero meshes/textures built at Hangar boot; instantiated on demand only!
    // =========================================================================
    let _lazyDesertRuntime = null;
    function getDesertRuntime() {
      if (_lazyDesertRuntime) return _lazyDesertRuntime;
      const VALID_TIERS = ['extra_low', 'low', 'medium', 'high', 'ultra'];
      const TIER_IDX = { extra_low: 0, low: 0, medium: 1, high: 2, ultra: 3 };

    // Deterministic PRNG (Mulberry32) so shapes stay consistent across tiers & reloads
    function createRng(seed) {
      return createSeededRandom(seed);
    }

    // Smooth deterministic 3D pseudo-noise for rock displacement
    function rockNoise(x, y, z, seed = 1) {
      return (
        Math.sin(x * 1.9 + seed) * Math.cos(z * 1.7 - seed * 0.7) * 0.5 +
        Math.sin((x + z) * 3.1 + y * 2.3 + seed * 1.3) * 0.3 +
        Math.cos(x * 4.7 - y * 3.9 + z * 4.1) * 0.2
      );
    }

    // Multi-octave angular ridged noise for realistic fractured desert sandstone
    function ridgedRockNoise(x, y, z, seed = 1) {
      const n1 = Math.sin(x * 1.6 + seed) * Math.cos(z * 1.5 - seed * 0.8) + Math.sin(y * 2.1 + x * 0.9) * 0.4;
      const n2 = Math.sin(x * 3.7 - z * 3.2 + seed * 1.7) * Math.cos(y * 3.9 + z * 2.4);
      const n3 = Math.cos(x * 7.3 + y * 6.5 - z * 6.9 + seed * 2.9);
      const r1 = 1.0 - Math.abs(Math.max(-1, Math.min(1, n1 * 0.72)));
      const r2 = 1.0 - Math.abs(n2);
      const r3 = 1.0 - Math.abs(n3);
      return (r1 * 0.55 + r2 * 0.30 + r3 * 0.15) * 2.0 - 1.0;
    }

    // Collider metadata for all 12 assets (1 unit = 1 meter)
    const COLLIDER_META = {
      mesa_butte:    { radius: 8.2,  width: 16.0, height: 14.0, depth: 13.6, destructible: false, concealment: false, penetrable: false },
      rock_boulder:  { radius: 1.75, width: 3.4,  height: 2.8,  depth: 3.0,  destructible: false, concealment: false, penetrable: false },
      rock_cluster:  { radius: 2.35, width: 4.6,  height: 2.3,  depth: 3.8,  destructible: false, concealment: false, penetrable: false },
      rock_slab:     { radius: 2.65, width: 5.2,  height: 1.4,  depth: 3.8,  destructible: false, concealment: false, penetrable: false },
      scrub_bush:    { radius: 0.85, width: 1.6,  height: 1.1,  depth: 1.5,  destructible: false, concealment: true,  penetrable: true  },
      dry_grass:     { radius: 0.45, width: 0.85, height: 0.7,  depth: 0.85, destructible: false, concealment: false, penetrable: true  },
      date_palm:     { radius: 0.55, width: 1.1,  height: 8.5,  depth: 1.1,  destructible: true,  concealment: false, penetrable: false },
      dead_wood:     { radius: 1.35, width: 2.6,  height: 0.75, depth: 1.2,  destructible: true,  concealment: false, penetrable: true  },
      mudbrick_wall: { radius: 2.05, width: 4.0,  height: 2.1,  depth: 0.65, destructible: true,  concealment: false, penetrable: false },
      sandbag_wall:  { radius: 1.85, width: 3.6,  height: 1.1,  depth: 1.05, destructible: true,  concealment: false, penetrable: false },
      metal_shed:    { radius: 2.65, width: 4.2,  height: 2.8,  depth: 3.2,  destructible: true,  concealment: false, penetrable: true  },
      fuel_depot:    { radius: 1.35, width: 2.4,  height: 1.4,  depth: 1.45, destructible: true,  concealment: false, penetrable: false, flammable: true }
    };

    const ASSET_IDS = Object.keys(COLLIDER_META);

    // Count total triangles in a Three.js Group
    function countGroupTriangles(group) {
      let tris = 0;
      group.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry) return;
        const g = obj.geometry;
        if (g.index) {
          tris += g.index.count / 3;
        } else if (g.attributes.position) {
          tris += g.attributes.position.count / 3;
        }
      });
      return Math.round(tris);
    }

    // Normalize and merge non-indexed geometries for THREE.InstancedMesh batching
    function mergeGeometriesNormalized(geos) {
      let totalVerts = 0;
      const prepared = geos.map((raw) => {
        const g = raw.index ? raw.toNonIndexed() : raw.clone();
        if (!g.attributes.normal) g.computeVertexNormals();
        const count = g.attributes.position.count;
        if (!g.attributes.uv) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        totalVerts += count;
        return g;
      });

      const hasColor = prepared.some((g) => Boolean(g.attributes.color));
      const pos = new Float32Array(totalVerts * 3);
      const norm = new Float32Array(totalVerts * 3);
      const uv = new Float32Array(totalVerts * 2);
      const col = hasColor ? new Float32Array(totalVerts * 3) : null;

      let offset = 0;
      for (const g of prepared) {
        const count = g.attributes.position.count;
        pos.set(g.attributes.position.array, offset * 3);
        norm.set(g.attributes.normal.array, offset * 3);
        uv.set(g.attributes.uv.array, offset * 2);
        if (hasColor) {
          if (g.attributes.color) {
            col.set(g.attributes.color.array, offset * 3);
          } else {
            col.fill(1.0, offset * 3, (offset + count) * 3);
          }
        }
        offset += count;
        g.dispose();
      }

      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      if (hasColor) {
        merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      return merged;
    }

    // Factory creating the side-effect-free DesertAssets API with internal texture/material caching
    function createDesertAssetsLibrary() {
      const textureCache = new Map();
      const materialCache = new Map();
      const instancedCache = new Map();

      // Shared procedural CanvasTextures (created lazily for medium/high/ultra tiers)
      function getTexture(name) {
        if (textureCache.has(name)) return textureCache.get(name);

        const size = (name === 'sandstoneGrain' || name === 'sandstoneBump' || name === 'palmBarkTex' || name === 'palmBarkBump') ? 512 : 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const rng = createRng(name.split('').reduce((s, c) => s * 31 + c.charCodeAt(0), 7));

        if (name === 'sandstoneGrain') {
          // Soft, irregular noise-blended desert sandstone (muted terracotta, warm sandstone, dusty tan, pale shale)
          const grad = ctx.createLinearGradient(0, 0, size * 0.25, size);
          grad.addColorStop(0.0, '#d6c19e');
          grad.addColorStop(0.28, '#c59e76');
          grad.addColorStop(0.56, '#b78962');
          grad.addColorStop(0.80, '#cbb593');
          grad.addColorStop(1.0, '#d6c19e');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, size, size);

          // Large irregular blotched mineral washes to eliminate artificial zebra stripes
          const blotchColors = [
            [176, 118, 84],  // muted terracotta
            [202, 162, 116], // warm sandstone
            [212, 190, 152], // dusty tan
            [184, 174, 154]  // pale shale
          ];
          for (let i = 0; i < 160; i++) {
            const px = rng() * size;
            const py = rng() * size;
            const rx = 28 + rng() * 90;
            const ry = 14 + rng() * 44;
            const col = blotchColors[Math.floor(rng() * blotchColors.length)];
            const g = ctx.createRadialGradient(px, py, 2, px, py, rx);
            g.addColorStop(0, `rgba(${col[0]},${col[1]},${col[2]},${0.16 + rng() * 0.14})`);
            g.addColorStop(1, `rgba(${col[0]},${col[1]},${col[2]},0)`);
            ctx.save();
            ctx.translate(px, py);
            ctx.scale(1, ry / rx);
            ctx.translate(-px, -py);
            ctx.fillStyle = g;
            ctx.fillRect(px - rx, py - rx, rx * 2, rx * 2);
            ctx.restore();
          }

          // Subtle broken geological fractures (soft, never uniform)
          for (let i = 0; i < 14; i++) {
            const y = rng() * size;
            const x0 = rng() * size * 0.5;
            const len = 80 + rng() * 240;
            ctx.strokeStyle = `rgba(82, 54, 36, ${0.10 + rng() * 0.12})`;
            ctx.lineWidth = 1 + rng() * 1.4;
            ctx.beginPath();
            ctx.moveTo(x0, y);
            for (let x = x0; x <= x0 + len; x += 28) {
              ctx.lineTo(x, y + Math.sin(x * 0.03 + i * 2.1) * 5.0);
            }
            ctx.stroke();
          }
          // Fine quartz & iron-oxide grit speckles
          for (let i = 0; i < 10000; i++) {
            const x = rng() * size;
            const y = rng() * size;
            const shade = rng() > 0.5 ? 'rgba(255,244,225,0.13)' : 'rgba(72,48,30,0.14)';
            ctx.fillStyle = shade;
            ctx.fillRect(x, y, 2, 2);
          }
        } else if (name === 'sandstoneBump') {
          // High-relief stratified sandstone fracture & pitted wind-erosion bump map
          ctx.fillStyle = '#808080';
          ctx.fillRect(0, 0, size, size);

          for (let y = 0; y < size; y += 2) {
            const ridge = Math.floor(110 + Math.sin(y * 0.14) * 28 + (rng() - 0.5) * 44);
            ctx.fillStyle = `rgb(${ridge},${ridge},${ridge})`;
            ctx.fillRect(0, y, size, 2);
          }
          // Deep recessed horizontal bedding cracks
          for (let i = 0; i < 32; i++) {
            const y = rng() * size;
            ctx.strokeStyle = `rgba(28,28,28,${0.35 + rng() * 0.35})`;
            ctx.lineWidth = 1.2 + rng() * 2.4;
            ctx.beginPath();
            ctx.moveTo(0, y);
            for (let x = 0; x <= size; x += 24) {
              ctx.lineTo(x, y + Math.sin(x * 0.05 + i * 1.7) * 4.0);
            }
            ctx.stroke();
          }
          // Granular pockmarks & micro-grit
          for (let i = 0; i < 14000; i++) {
            const x = rng() * size;
            const y = rng() * size;
            const b = Math.floor(55 + rng() * 155);
            ctx.fillStyle = `rgba(${b},${b},${b},0.28)`;
            ctx.fillRect(x, y, 2, 2);
          }
        } else if (name === 'palmBarkTex' || name === 'palmBarkBump') {
          // Authentic overlapping diamond leaf-scar scale pattern for Date Palm trunk
          const isBump = name === 'palmBarkBump';
          ctx.fillStyle = isBump ? '#323232' : '#523c29';
          ctx.fillRect(0, 0, size, size);

          const cols = 8;
          const rows = 14;
          const cw = size / cols;
          const ch = size / rows;

          for (let r = -1; r <= rows + 1; r++) {
            for (let c = -1; c <= cols + 1; c++) {
              const cx = (c + (r % 2 === 0 ? 0 : 0.5)) * cw;
              const cy = r * ch;
              const jx = (rng() - 0.5) * 4;
              const jy = (rng() - 0.5) * 3;

              ctx.beginPath();
              ctx.moveTo(cx + jx, cy - ch * 0.56 + jy);
              ctx.lineTo(cx + cw * 0.52 + jx, cy + jy);
              ctx.lineTo(cx + jx, cy + ch * 0.58 + jy);
              ctx.lineTo(cx - cw * 0.52 + jx, cy + jy);
              ctx.closePath();

              if (isBump) {
                const g = ctx.createLinearGradient(cx, cy - ch * 0.55, cx, cy + ch * 0.55);
                g.addColorStop(0.0, '#626262');
                g.addColorStop(0.32, '#e2e2e2');
                g.addColorStop(0.75, '#9b9b9b');
                g.addColorStop(1.0, '#2a2a2a');
                ctx.fillStyle = g;
                ctx.fill();
                ctx.strokeStyle = '#181818';
                ctx.lineWidth = 3;
                ctx.stroke();
              } else {
                const tone = Math.floor(112 + (rng() - 0.5) * 28);
                const g = ctx.createLinearGradient(cx, cy - ch * 0.55, cx, cy + ch * 0.55);
                g.addColorStop(0.0, `rgb(${tone + 26}, ${Math.floor((tone + 26) * 0.83)}, ${Math.floor((tone + 26) * 0.65)})`);
                g.addColorStop(0.45, `rgb(${tone}, ${Math.floor(tone * 0.78)}, ${Math.floor(tone * 0.58)})`);
                g.addColorStop(1.0, `rgb(${Math.floor(tone * 0.62)}, ${Math.floor(tone * 0.46)}, ${Math.floor(tone * 0.34)})`);
                ctx.fillStyle = g;
                ctx.fill();
                ctx.strokeStyle = 'rgba(42, 28, 17, 0.75)';
                ctx.lineWidth = 2.5;
                ctx.stroke();
              }
            }
          }
          // Vertical fibrous strands across bark
          for (let i = 0; i < 900; i++) {
            const x = rng() * size;
            const y = rng() * size;
            ctx.fillStyle = isBump ? 'rgba(180,180,180,0.18)' : 'rgba(195,172,140,0.14)';
            ctx.fillRect(x, y, 1.5, 8 + rng() * 14);
          }
        } else if (name === 'surfaceBump') {
          // Versatile directional grain & weathered bump map (wood, corrugated metal, burlap, adobe)
          ctx.fillStyle = '#808080';
          ctx.fillRect(0, 0, size, size);
          for (let i = 0; i < 240; i++) {
            const y = rng() * size;
            const b = Math.floor(90 + rng() * 75);
            ctx.fillStyle = `rgba(${b},${b},${b},0.35)`;
            ctx.fillRect(0, y, size, 1 + rng() * 2.5);
          }
          for (let i = 0; i < 5000; i++) {
            const x = rng() * size;
            const y = rng() * size;
            const b = Math.floor(55 + rng() * 150);
            ctx.fillStyle = `rgba(${b},${b},${b},0.28)`;
            ctx.fillRect(x, y, 2, 2);
          }
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        if (name === 'sandstoneGrain' || name === 'palmBarkTex') {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        if (name === 'palmBarkTex' || name === 'palmBarkBump') {
          tex.repeat.set(1, 3.5);
        } else {
          tex.repeat.set(2, 2);
        }
        textureCache.set(name, tex);
        return tex;
      }

      // Material registry with tier-aware caching (matte on Low, procedural textures on Med/High/Ultra)
      const MAT_DEFS = {
        sandstoneLight: { color: 0xc9a374, roughness: 0.94, metalness: 0.0, tex: 'sandstoneGrain', bump: 'sandstoneBump', bumpScale: 0.10 },
        sandstoneMid:   { color: 0xb68657, roughness: 0.95, metalness: 0.0, tex: 'sandstoneGrain', bump: 'sandstoneBump', bumpScale: 0.12 },
        sandstoneDark:  { color: 0x94633f, roughness: 0.96, metalness: 0.0, tex: 'sandstoneGrain', bump: 'sandstoneBump', bumpScale: 0.13 },
        sandstoneReal:  { color: 0xffffff, roughness: 0.93, metalness: 0.0, tex: 'sandstoneGrain', bump: 'sandstoneBump', bumpScale: 0.18, vertexColors: true },
        scrubOlive:     { color: 0x6f7356, roughness: 0.92, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.04 },
        scrubSage:      { color: 0x838468, roughness: 0.93, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.04 },
        dryStraw:       { color: 0xc8a964, roughness: 0.90, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.03, doubleSide: true },
        dryStrawDark:   { color: 0xa6894b, roughness: 0.92, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.03, doubleSide: true },
        palmBark:       { color: 0x7d6146, roughness: 0.95, metalness: 0.0, tex: 'palmBarkTex', bump: 'palmBarkBump', bumpScale: 0.12 },
        palmBarkReal:   { color: 0xffffff, roughness: 0.94, metalness: 0.0, tex: 'palmBarkTex', bump: 'palmBarkBump', bumpScale: 0.18, vertexColors: true },
        palmFrond:      { color: 0x5d7a42, roughness: 0.82, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.03, doubleSide: true },
        palmFrondReal:  { color: 0xffffff, roughness: 0.76, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.04, doubleSide: true, vertexColors: true },
        palmFrondDry:   { color: 0xa28852, roughness: 0.92, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.04, doubleSide: true },
        dateFruit:      { color: 0xb56d2a, roughness: 0.66, metalness: 0.0 },
        dateStalk:      { color: 0xc98c38, roughness: 0.78, metalness: 0.0 },
        deadWood:       { color: 0xb9aa96, roughness: 0.92, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.07 },
        adobeWall:      { color: 0xc8a57a, roughness: 0.95, metalness: 0.0, tex: 'sandstoneGrain', bump: 'surfaceBump', bumpScale: 0.08 },
        adobeBrick:     { color: 0xa67c52, roughness: 0.96, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.07 },
        sandbagA:       { color: 0xbda782, roughness: 0.95, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.06 },
        sandbagB:       { color: 0xab9570, roughness: 0.96, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.06 },
        corrugatedRoof: { color: 0x8e928f, roughness: 0.62, metalness: 0.55, bump: 'surfaceBump', bumpScale: 0.05, doubleSide: true },
        rustSteel:      { color: 0x6b4b38, roughness: 0.78, metalness: 0.42, bump: 'surfaceBump', bumpScale: 0.06 },
        concrete:       { color: 0x9b9589, roughness: 0.94, metalness: 0.0, bump: 'surfaceBump', bumpScale: 0.05 },
        drumOlive:      { color: 0x5d6448, roughness: 0.64, metalness: 0.48, bump: 'surfaceBump', bumpScale: 0.04 },
        drumRustRed:    { color: 0x8e3f2d, roughness: 0.68, metalness: 0.45, bump: 'surfaceBump', bumpScale: 0.04 },
        drumSand:       { color: 0xb3945f, roughness: 0.66, metalness: 0.45, bump: 'surfaceBump', bumpScale: 0.04 },
        hazardYellow:   { color: 0xd49b2a, roughness: 0.65, metalness: 0.30 }
      };

      function getMaterial(key, tier) {
        const normT = ProceduralPBRCache.normTier(tier);
        const isExLow = normT === 'extra_low';
        const isRock = key.startsWith('sandstone');
        const isPalmBark = key.startsWith('palmBark');
        const isPalmFrond = key.startsWith('palmFrond');
        const cacheKey = `${key}_${normT}`;
        if (materialCache.has(cacheKey)) return materialCache.get(cacheKey);

        const def = MAT_DEFS[key];
        const params = {
          color: def.color,
          roughness: def.roughness,
          metalness: def.metalness,
          flatShading: isExLow && isRock,
          vertexColors: Boolean(def.vertexColors),
          side: def.doubleSide ? THREE.DoubleSide : THREE.FrontSide
        };

        if (!isExLow) {
          if (isRock) {
            const pbr = ProceduralPBRCache.getSet('rock_sandstone', normT);
            const rCfg = LayeredRockDisplacement.getTierRockConfig(normT);
            if (pbr) {
              if (pbr.map) params.map = pbr.map;
              if (rCfg.useNormal && pbr.normalMap) {
                params.normalMap = pbr.normalMap;
                params.normalScale = new THREE.Vector2(1.05, 1.05);
              }
              if (rCfg.useRough && pbr.roughnessMap) params.roughnessMap = pbr.roughnessMap;
              if (rCfg.gpuDisp && pbr.heightMap) {
                params.displacementMap = pbr.heightMap;
                params.displacementScale = 0.20;
                params.displacementBias = -0.08;
              }
            }
          } else if (isPalmBark) {
            const pbr = ProceduralPBRCache.getSet('bark_palm', normT);
            if (pbr) {
              if (pbr.map) params.map = pbr.map;
              if (pbr.normalMap) params.normalMap = pbr.normalMap;
              if (pbr.roughnessMap) params.roughnessMap = pbr.roughnessMap;
            }
          } else if (TIER_IDX[normT] >= 1) {
            if (def.tex) params.map = getTexture(def.tex);
            if (def.bump) {
              params.bumpMap = getTexture(def.bump);
              params.bumpScale = def.bumpScale;
            }
          }
        }

        const mat = isExLow
          ? new THREE.MeshLambertMaterial({ color: params.color, flatShading: params.flatShading, vertexColors: params.vertexColors, side: params.side })
          : new THREE.MeshStandardMaterial(params);

        // Subtle GPU vertex wind sway on Ultra palm fronds!
        if (normT === 'ultra' && isPalmFrond && !mat.userData._windAttached) {
          mat.userData._windAttached = true;
          const uWindTime = { value: 0 };
          mat.userData._windUniform = uWindTime;
          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uPalmWindTime = uWindTime;
            shader.vertexShader = shader.vertexShader
              .replace('#include <common>', '#include <common>\nuniform float uPalmWindTime;')
              .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nfloat palmSway = clamp((position.y - 4.5) * 0.14, 0.0, 1.0);\ntransformed.x += sin(uPalmWindTime * 1.65 + position.z * 0.7) * 0.12 * palmSway;\ntransformed.z += cos(uPalmWindTime * 1.35 + position.x * 0.7) * 0.08 * palmSway;'
              );
          };
        }

        materialCache.set(cacheKey, mat);
        return mat;
      }

      // Helper: create a mesh with standard shadow flags
      function makeMesh(geo, mat, castShadow = true, receiveShadow = true) {
        const m = new THREE.Mesh(geo, mat);
        m.castShadow = castShadow;
        m.receiveShadow = receiveShadow;
        return m;
      }

      // Helper: apply realistic noise-blended desert rock coloring (muted terracotta, warm sandstone, dusty tan, pale shale)
      function applySandstoneVertexColors(geo, seed, strataScale = 1.6, dustBlend = 0.36) {
        geo.computeVertexNormals();
        const pos = geo.attributes.position;
        const norm = geo.attributes.normal;
        const colors = new Float32Array(pos.count * 3);

        const cTerracotta = new THREE.Color(0xb27550);
        const cSandstone  = new THREE.Color(0xc9a070);
        const cDustyTan   = new THREE.Color(0xd5bd94);
        const cPaleShale  = new THREE.Color(0xc2b69e);
        const cCrevice    = new THREE.Color(0x7c573c);
        const tmp = new THREE.Color();

        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
          const ny = norm.getY(i);

          // Soft irregular 3D noise patches blended with gentle, broken geological bedding
          const warp = rockNoise(x * 0.24, y * 0.22, z * 0.24, seed) * 1.35;
          const patch = rockNoise(x * 0.16, y * 0.14, z * 0.16, seed + 41) * 0.5 + 0.5;
          const softBed = Math.sin((y + warp) * strataScale * 0.45 + seed * 0.5) * 0.5 + 0.5;
          const shaleMask = THREE.MathUtils.smoothstep(rockNoise(x * 0.32, y * 0.28, z * 0.32, seed + 89), 0.12, 0.72);

          tmp.copy(cTerracotta).lerp(cSandstone, softBed * 0.65 + patch * 0.35);
          tmp.lerp(cPaleShale, shaleMask * 0.42);

          // Subtle crevice ambient occlusion & weathered desert varnish
          const cavity = ridgedRockNoise(x * 0.65, y * 0.75, z * 0.65, seed + 13);
          const ao = THREE.MathUtils.clamp(0.84 + cavity * 0.14 + Math.min(0, ny) * 0.22, 0.60, 1.05);
          tmp.lerp(cCrevice, Math.max(0, -cavity) * 0.22);
          tmp.multiplyScalar(ao);

          // Upward-facing dusty sandstone ledges & ground-contact sand drift
          const topDust = THREE.MathUtils.smoothstep(ny, 0.54, 0.90) * dustBlend;
          const baseDust = (1.0 - THREE.MathUtils.smoothstep(y, 0.0, 0.65)) * 0.38;
          tmp.lerp(cDustyTan, Math.min(0.64, topDust + baseDust));

          colors[i * 3] = tmp.r;
          colors[i * 3 + 1] = tmp.g;
          colors[i * 3 + 2] = tmp.b;
        }

        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        return geo;
      }

      // Helper: build angular displaced desert sandstone rock geometry resting cleanly at y = 0
      function makeSandstoneRockGeo(radius, detail, seed, sx, sy, sz, flatTop = 0.72, realistic = false) {
        const geo = new THREE.IcosahedronGeometry(radius, detail);
        const pos = geo.attributes.position;
        const rng = createRng(seed * 73 + 19);

        // Precompute random rock cleavage fracture planes for realistic angular rock faces
        const planes = [];
        if (realistic) {
          for (let p = 0; p < 5; p++) {
            const dir = new THREE.Vector3(rng() - 0.5, (rng() - 0.3) * 0.65, rng() - 0.5).normalize();
            planes.push({ dir, dist: radius * (0.72 + rng() * 0.22) });
          }
        }

        let minY = Infinity;
        for (let i = 0; i < pos.count; i++) {
          let x = pos.getX(i);
          let y = pos.getY(i);
          let z = pos.getZ(i);

          if (realistic) {
            // Sharp ridged displacement + horizontal sedimentary bedding shelves
            const ridge = ridgedRockNoise(x * 1.15, y * 1.55, z * 1.15, seed);
            const strataStep = Math.sin(y * 5.2 + seed) * 0.055 + Math.sin(y * 11.5) * 0.02;
            const scale = 1.0 + ridge * 0.22 + strataStep;
            x *= scale;
            y *= 1.0 + ridge * 0.14;
            z *= scale;

            // Flatten along angular cleavage planes for authentic chiseled sandstone facets
            for (const pl of planes) {
              const d = x * pl.dir.x + y * pl.dir.y + z * pl.dir.z;
              if (d > pl.dist) {
                const push = (d - pl.dist) * 0.62;
                x -= pl.dir.x * push;
                y -= pl.dir.y * push;
                z -= pl.dir.z * push;
              }
            }
            x *= sx;
            y *= sy;
            z *= sz;
          } else {
            const n = rockNoise(x * 1.4, y * 1.8, z * 1.4, seed);
            const scale = 1.0 + n * 0.24;
            x *= scale * sx;
            y *= scale * sy;
            z *= scale * sz;
          }

          // Flat-top weathering & flattened bottom seating
          if (y > radius * sy * flatTop) {
            y = radius * sy * flatTop + (y - radius * sy * flatTop) * 0.25;
          }
          if (y < -radius * sy * 0.55) {
            y = -radius * sy * 0.55 + (y + radius * sy * 0.55) * 0.14;
          }

          pos.setXYZ(i, x, y, z);
          if (y < minY) minY = y;
        }

        // Shift so lowest vertex touches y = 0
        geo.translate(0, -minY, 0);
        if (realistic) {
          applySandstoneVertexColors(geo, seed, 3.2, 0.34);
        } else {
          geo.computeVertexNormals();
        }
        return geo;
      }

      // Helper: add small base stones / scree scatter
      function addBaseStones(group, count, minR, maxR, seed, tier, realistic = false) {
        const rng = createRng(seed);
        const mats = realistic
          ? [getMaterial('sandstoneReal', tier)]
          : [getMaterial('sandstoneLight', tier), getMaterial('sandstoneMid', tier)];
        for (let i = 0; i < count; i++) {
          const ang = rng() * Math.PI * 2;
          const dist = minR + rng() * (maxR - minR);
          const r = 0.11 + rng() * 0.21;
          const geo = makeSandstoneRockGeo(r, realistic ? 1 : 0, seed + i * 17, 1.35, 0.62, 1.08, 0.68, realistic);
          const m = makeMesh(geo, mats[i % mats.length], false, true); // Micro scatter pebbles never cast shadows
          m.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
          m.rotation.y = rng() * Math.PI * 2;
          group.add(m);
        }
      }

      // Helper: small dry desert grass sprig for realistic rock/tree bases
      function addBaseGrassSprig(group, x, z, scale, seed, tier) {
        const rng = createRng(seed);
        const mat = getMaterial('dryStraw', tier);
        const blades = 6;
        for (let i = 0; i < blades; i++) {
          const a = (i / blades) * Math.PI * 2 + rng() * 0.4;
          const h = (0.28 + rng() * 0.22) * scale;
          const w = 0.032 * scale;
          const bGeo = new THREE.ConeGeometry(w, h, 3, 1);
          bGeo.translate(0, h * 0.5, 0);
          const m = makeMesh(bGeo, mat, false, true);
          m.position.set(x + Math.cos(a) * 0.04, 0, z + Math.sin(a) * 0.04);
          m.rotation.y = a;
          m.rotation.z = 0.26 + rng() * 0.28;
          group.add(m);
        }
      }

      /* =======================================================================
         12 ASSET BUILDERS (ONE BUILDER PER ASSET ACCEPTING `tier`)
         Tier Baseline: Low = old Med, Med = old High, High & Ultra = Upgraded Realism
      ======================================================================= */

      // 1. MESA BUTTE (~14 m tall layered flat-top sandstone cliff)
      function buildMesaButte(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const matLight = getMaterial('sandstoneLight', tier);
        const matMid = getMaterial('sandstoneMid', tier);
        const matDark = getMaterial('sandstoneDark', tier);

        // Low (= old Medium) & Medium (= old High)
        if (t <= 1) {
          const radSegs = t === 0 ? 12 : 18;
          const hSegs = t === 0 ? 2 : 3;
          const layers = [
            { y0: 0.0,  h: 4.2, rBot: 7.9, rTop: 6.4, mat: matLight, seed: 11 },
            { y0: 4.0,  h: 3.4, rBot: 6.6, rTop: 5.7, mat: matMid,   seed: 23 },
            { y0: 7.2,  h: 3.8, rBot: 5.9, rTop: 5.0, mat: matDark,  seed: 37 },
            { y0: 10.8, h: 3.2, rBot: 5.2, rTop: 4.8, mat: matLight, seed: 51 }
          ];

          for (const layer of layers) {
            const geo = new THREE.CylinderGeometry(layer.rTop, layer.rBot, layer.h, radSegs, hSegs, false);
            const pos = geo.attributes.position;
            for (let i = 0; i < pos.count; i++) {
              const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
              if (Math.hypot(x, z) > 0.05) {
                const ang = Math.atan2(z, x);
                const flute =
                  Math.sin(ang * 3 + 0.4) * 0.11 +
                  Math.cos(ang * 5 - 1.1) * 0.08 +
                  Math.sin(ang * 8 + layer.seed * 0.1) * 0.04;
                const vJit = Math.sin(y * 1.4 + ang * 4) * 0.03;
                const radialScale = 1.0 + flute + vJit;
                pos.setXYZ(i, x * radialScale * 1.02, y, z * radialScale * 0.86);
              }
            }
            geo.computeVertexNormals();
            const mesh = makeMesh(geo, layer.mat);
            mesh.position.y = layer.y0 + layer.h * 0.5;
            g.add(mesh);
          }

          const rng = createRng(104);
          const buttressCount = t === 0 ? 4 : 6;
          for (let i = 0; i < buttressCount; i++) {
            const a = (i / buttressCount) * Math.PI * 2 + rng() * 0.35;
            const r = 6.2 + rng() * 1.2;
            const geo = makeSandstoneRockGeo(1.1 + rng() * 0.65, t === 1 ? 1 : 0, 200 + i, 1.4, 0.85, 1.15, 0.65, false);
            const m = makeMesh(geo, i % 2 === 0 ? matMid : matLight);
            m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.86);
            m.rotation.y = rng() * Math.PI * 2;
            g.add(m);
          }
          return g;
        }

        // High & Ultra: Realistic sculpted stratified mesa with vertical gullies, overhanging caprock & talus apron
        const matReal = getMaterial('sandstoneReal', tier);
        const radSegs = t === 2 ? 32 : 44;
        const hSegs = t === 2 ? 16 : 24;
        const mesaH = 14.0;

        const geo = new THREE.CylinderGeometry(4.85, 7.95, mesaH, radSegs, hSegs, false);
        geo.translate(0, mesaH * 0.5, 0);
        const pos = geo.attributes.position;

        for (let i = 0; i < pos.count; i++) {
          let x = pos.getX(i);
          let y = pos.getY(i);
          let z = pos.getZ(i);
          const r = Math.hypot(x, z);
          const yn = y / mesaH;

          if (r > 0.08) {
            const ang = Math.atan2(z, x);

            // Profile curve: wide sloped talus base -> steep recessed cliff -> protruding hard caprock rim
            let profile = 1.0;
            if (yn < 0.28) {
              const f = 1.0 - yn / 0.28;
              profile += f * f * 0.18; // Talus fan apron
            } else if (yn < 0.78) {
              profile -= 0.06; // Recessed middle sandstone cliff
            } else {
              profile += 0.055 * Math.sin(((yn - 0.78) / 0.22) * Math.PI * 0.85); // Overhanging caprock band
            }

            // Sharp vertical erosion chimneys / canyon ribs
            const rib1 = Math.sin(ang * 3 + 0.4) * 0.11 + Math.cos(ang * 5 - 1.1) * 0.08;
            const gully = (1.0 - Math.abs(Math.sin(ang * 7 + 0.6))) * 0.075 - 0.04;
            const microRib = Math.sin(ang * 13 + y * 0.18) * 0.022;

            // Subtle irregular rock ledges (softened so mesas never read as zebra cones)
            const strataStep =
              Math.sin(yn * Math.PI * 4.5 + ang * 1.5) * 0.024 +
              rockNoise(x * 0.32, y * 0.28, z * 0.32, 31) * 0.036;

            const ridge3D = ridgedRockNoise(x * 0.24, y * 0.28, z * 0.24, 77) * 0.052;
            const radialScale = profile + rib1 + gully + microRib + strataStep + ridge3D;

            x *= radialScale * 1.01;
            z *= radialScale * 0.86;

            // Slightly undulated natural flat-top plateau surface
            if (yn > 0.96) {
              y += rockNoise(x * 0.35, 0, z * 0.35, 19) * 0.24;
            }
          } else if (yn > 0.96) {
            y += 0.16;
          }
          pos.setXYZ(i, x, Math.max(0, y), z);
        }

        applySandstoneVertexColors(geo, 77, 1.45, 0.42);
        g.add(makeMesh(geo, matReal));

        // Rugged vertical cliff-face rock buttress ribs & talus boulders around base
        const rng = createRng(104);
        const buttressCount = t === 2 ? 9 : 14;
        for (let i = 0; i < buttressCount; i++) {
          const a = (i / buttressCount) * Math.PI * 2 + rng() * 0.25;
          const r = 6.0 + rng() * 1.45;
          const rad = 1.05 + rng() * 0.8;
          const bGeo = makeSandstoneRockGeo(rad, t === 3 ? 2 : 1, 210 + i, 1.35, 0.92 + rng() * 0.5, 1.12, 0.66, true);
          const m = makeMesh(bGeo, matReal);
          m.position.set(Math.cos(a) * r * 1.0, 0, Math.sin(a) * r * 0.85);
          m.rotation.y = rng() * Math.PI * 2;
          g.add(m);
        }

        // Fractured caprock shoulder slabs near rim
        const capCount = t === 2 ? 3 : 6;
        for (let i = 0; i < capCount; i++) {
          const a = (i / capCount) * Math.PI * 2 + 0.5;
          const cGeo = makeSandstoneRockGeo(1.15 + rng() * 0.45, 1, 320 + i, 1.45, 0.42, 1.05, 0.6, true);
          const c = makeMesh(cGeo, matReal);
          c.position.set(Math.cos(a) * 3.2, 13.55, Math.sin(a) * 2.65);
          c.rotation.y = a + 0.3;
          g.add(c);
        }

        // Talus scree stones & leeward desert vegetation on Ultra
        addBaseStones(g, t === 2 ? 12 : 22, 6.2, 8.3, 901, tier, true);

        if (t === 3) {
          const tuftMat = getMaterial('scrubOlive', tier);
          for (let i = 0; i < 6; i++) {
            const a = i * 1.08 + 0.4;
            const sx = Math.cos(a) * 7.45;
            const sz = Math.sin(a) * 6.35;
            const tuft = makeMesh(new THREE.DodecahedronGeometry(0.42, 1), tuftMat);
            tuft.scale.set(1.25, 0.68, 1.1);
            tuft.position.set(sx, 0.24, sz);
            g.add(tuft);
            addBaseGrassSprig(g, sx + 0.35, sz - 0.2, 1.15, 950 + i, tier);
          }
        }

        return g;
      }

      // 2. ROCK BOULDER (~2.8 m tall angular weathered cover boulder)
      function buildRockBoulder(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];

        // Low (= old Medium) & Medium (= old High)
        if (t <= 1) {
          const detail = t === 0 ? 1 : 2;
          const matMain = getMaterial('sandstoneMid', tier);
          const matSub = getMaterial('sandstoneLight', tier);

          const mainGeo = makeSandstoneRockGeo(1.5, detail, 42, 1.12, 1.05, 0.98, 0.72, false);
          mainGeo.computeBoundingBox();
          const hScale = 2.8 / (mainGeo.boundingBox.max.y - mainGeo.boundingBox.min.y);
          mainGeo.scale(1.0, hScale, 1.0);
          g.add(makeMesh(mainGeo, matMain));

          const subGeo = makeSandstoneRockGeo(0.75, Math.max(0, detail - 1), 88, 1.25, 0.82, 1.05, 0.68, false);
          const sub = makeMesh(subGeo, matSub);
          sub.position.set(1.05, 0, 0.45);
          sub.rotation.y = 0.7;
          g.add(sub);
          return g;
        }

        // High & Ultra: Realistic fractured angular stratified cover boulder
        const matReal = getMaterial('sandstoneReal', tier);
        const detail = t === 2 ? 3 : 4;

        const mainGeo = makeSandstoneRockGeo(1.5, detail, 42, 1.12, 1.06, 0.98, 0.72, true);
        mainGeo.computeBoundingBox();
        const hScale = 2.8 / (mainGeo.boundingBox.max.y - mainGeo.boundingBox.min.y);
        mainGeo.scale(1.0, hScale, 1.0);
        applySandstoneVertexColors(mainGeo, 42, 3.4, 0.35);
        g.add(makeMesh(mainGeo, matReal));

        // Wedged companion fractured shoulder slab
        const sub1 = makeMesh(makeSandstoneRockGeo(0.78, t === 3 ? 2 : 1, 88, 1.25, 0.82, 1.02, 0.68, true), matReal);
        sub1.position.set(1.04, 0, 0.42);
        sub1.rotation.y = 0.7;
        g.add(sub1);

        // Cleaved low flank block on opposite side
        const sub2 = makeMesh(makeSandstoneRockGeo(0.58, t === 3 ? 2 : 1, 134, 1.32, 0.64, 0.95, 0.64, true), matReal);
        sub2.position.set(-0.96, 0, -0.52);
        sub2.rotation.y = -0.9;
        g.add(sub2);

        addBaseStones(g, t === 2 ? 6 : 11, 1.15, 1.92, 312, tier, true);

        if (t === 3) {
          // Perched flat weathered cap splinter + sheltered dry grass tuft
          const cap = makeMesh(makeSandstoneRockGeo(0.45, 2, 177, 1.55, 0.35, 1.15, 0.6, true), matReal);
          cap.position.set(-0.22, 2.38, 0.14);
          cap.rotation.set(0.08, 0.5, -0.1);
          g.add(cap);
          addBaseGrassSprig(g, 0.85, -0.82, 1.0, 341, tier);
        }

        return g;
      }

      // 3. ROCK CLUSTER (stacked sandstone rocks + angular base stones)
      function buildRockCluster(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];

        const specs = [
          { x: -0.55, y: 0.0,  z: -0.15, r: 1.15, sx: 1.25, sy: 1.05, sz: 1.05, ry: 0.2,  seed: 10 },
          { x:  1.05, y: 0.0,  z:  0.35, r: 0.95, sx: 1.15, sy: 0.92, sz: 1.10, ry: 1.4,  seed: 25 },
          { x: -0.10, y: 0.82, z:  0.10, r: 0.85, sx: 1.10, sy: 0.88, sz: 0.95, ry: 2.3,  seed: 41 },
          { x: -1.45, y: 0.0,  z:  0.75, r: 0.68, sx: 1.20, sy: 0.72, sz: 0.95, ry: 0.8,  seed: 63 },
          { x:  0.55, y: 0.0,  z: -1.05, r: 0.72, sx: 1.10, sy: 0.76, sz: 1.00, ry: 2.8,  seed: 79 },
          { x: -0.68, y: 0.0,  z:  1.12, r: 0.54, sx: 1.30, sy: 0.58, sz: 0.92, ry: 1.9,  seed: 95 }
        ];

        // Low (= old Medium) & Medium (= old High)
        if (t <= 1) {
          const mats = [
            getMaterial('sandstoneMid', tier),
            getMaterial('sandstoneLight', tier),
            getMaterial('sandstoneDark', tier)
          ];
          const count = t === 0 ? 4 : 5;
          for (let i = 0; i < count; i++) {
            const s = specs[i];
            const geo = makeSandstoneRockGeo(s.r, 1, s.seed, s.sx, s.sy, s.sz, 0.7, false);
            const m = makeMesh(geo, mats[i % mats.length]);
            m.position.set(s.x, s.y, s.z);
            m.rotation.y = s.ry;
            g.add(m);
          }
          if (t === 1) addBaseStones(g, 4, 1.3, 2.3, 455, tier, false);
          return g;
        }

        // High & Ultra: Realistic interlocking fractured sandstone outcrop
        const matReal = getMaterial('sandstoneReal', tier);
        const detail = t === 2 ? 2 : 3;
        const count = t === 2 ? 5 : 6;

        for (let i = 0; i < count; i++) {
          const s = specs[i];
          const geo = makeSandstoneRockGeo(s.r, detail, s.seed, s.sx, s.sy, s.sz, 0.68, true);
          const m = makeMesh(geo, matReal);
          m.position.set(s.x, s.y, s.z);
          m.rotation.set(i === 2 ? 0.08 : 0, s.ry, i === 2 ? -0.06 : 0);
          g.add(m);
        }

        addBaseStones(g, t === 2 ? 8 : 15, 1.25, 2.35, 455, tier, true);

        if (t === 3) {
          addBaseGrassSprig(g, 0.35, 1.15, 0.95, 471, tier);
          addBaseGrassSprig(g, -1.25, -0.55, 0.85, 479, tier);
        }

        return g;
      }

      // 4. ROCK SLAB (~1.4 m tall low sloped bedrock ledge)
      function buildRockSlab(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const realistic = t >= 2;

        // Promoted segment progression: Low = old Med, Med = old High, High/Ultra = terraced fractured bedrock
        const sxSeg = [4, 7, 14, 20][t];
        const sySeg = [2, 3, 5, 7][t];
        const szSeg = [3, 5, 10, 14][t];

        const geo = new THREE.BoxGeometry(5.1, 1.35, 3.6, sxSeg, sySeg, szSeg);
        const pos = geo.attributes.position;
        let minY = Infinity;

        for (let i = 0; i < pos.count; i++) {
          let x = pos.getX(i);
          let y = pos.getY(i);
          let z = pos.getZ(i);

          const zn = (z + 1.8) / 3.6;
          const rampHeight = 0.30 + (1.0 - zn) * 0.80;
          y = (y + 0.675) * rampHeight;

          if (realistic) {
            const rn = ridgedRockNoise(x * 0.58, y * 1.4, z * 0.68, 91);
            // Stepped horizontal sedimentary strata terraces on the sloped slab
            const terrace = Math.sin(y * 9.5 + x * 0.35) * 0.048;
            // Subtle fracture crack running diagonally across slab
            const crack = Math.exp(-Math.pow((x * 0.45 - z * 0.65 - 0.15) * 3.8, 2)) * (y > 0.25 ? 0.12 : 0);
            x += rn * 0.22;
            z += Math.sin(x * 0.9 + 0.5) * 0.24 + rn * 0.12;
            if (y > 0.12) y += rn * 0.09 + terrace - crack;
          } else {
            const n = rockNoise(x * 0.55, y * 1.1, z * 0.65, 91);
            x += n * 0.24;
            z += Math.sin(x * 0.9 + 0.5) * 0.22;
            if (y > 0.12) y += n * 0.11;
          }

          pos.setXYZ(i, x, Math.max(0, y), z);
          if (y < minY) minY = y;
        }
        geo.translate(0, -Math.min(0, minY), 0);

        if (realistic) {
          applySandstoneVertexColors(geo, 91, 4.4, 0.40);
          g.add(makeMesh(geo, getMaterial('sandstoneReal', tier)));
        } else {
          geo.computeVertexNormals();
          g.add(makeMesh(geo, getMaterial('sandstoneLight', tier)));
        }

        // Layered sedimentary cap plates
        const capMat = realistic ? getMaterial('sandstoneReal', tier) : getMaterial('sandstoneMid', tier);
        const cap1 = makeMesh(makeSandstoneRockGeo(1.0, t >= 2 ? 2 : t, 121, 1.85, 0.36, 0.95, 0.60, realistic), capMat);
        cap1.position.set(-0.35, 0.80, -0.75);
        cap1.rotation.x = 0.14;
        g.add(cap1);

        if (realistic) {
          const cap2 = makeMesh(makeSandstoneRockGeo(0.75, t === 3 ? 2 : 1, 155, 1.6, 0.30, 0.85, 0.58, true), capMat);
          cap2.position.set(1.15, 0.66, -0.62);
          cap2.rotation.set(0.16, -0.25, -0.08);
          g.add(cap2);

          // Fractured cliff-edge talus rubble
          const rng = createRng(522);
          const rubbleCount = t === 2 ? 6 : 11;
          for (let i = 0; i < rubbleCount; i++) {
            const fg = makeSandstoneRockGeo(0.20 + rng() * 0.20, t === 3 ? 1 : 0, 600 + i, 1.45, 0.52, 1.0, 0.68, true);
            const m = makeMesh(fg, capMat);
            m.position.set(-2.2 + (i / (rubbleCount - 1)) * 4.4, 0, -1.78 - rng() * 0.38);
            m.rotation.y = rng() * Math.PI;
            g.add(m);
          }

          if (t === 3) {
            const cap3 = makeMesh(makeSandstoneRockGeo(0.62, 2, 188, 1.45, 0.24, 0.82, 0.56, true), capMat);
            cap3.position.set(-1.35, 0.58, -0.28);
            cap3.rotation.set(0.18, 0.3, 0.06);
            g.add(cap3);
            addBaseGrassSprig(g, 0.55, -1.85, 0.9, 533, tier);
          }
        }

        return g;
      }

      // 5. SCRUB BUSH (~1.6 m wide dry olive-grey desert shrub, concealment: true)
      function buildScrubBush(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const rng = createRng(501);
        const matOlive = getMaterial('scrubOlive', tier);
        const matSage = getMaterial('scrubSage', tier);
        const matWood = getMaterial('deadWood', tier);

        // Promoted baseline: Low = old Med (3 branches), Med = old High (5), High = old Ultra (7), Ultra (9)
        const branchCount = [3, 5, 7, 9][t];
        for (let i = 0; i < branchCount; i++) {
          const a = (i / branchCount) * Math.PI * 2 + rng() * 0.4;
          const len = 0.55 + rng() * 0.26;
          const bGeo = new THREE.CylinderGeometry(0.016, 0.042, len, t >= 1 ? 6 : 4);
          bGeo.translate(0, len * 0.5, 0);
          const b = makeMesh(bGeo, matWood);
          b.rotation.z = 0.46 + rng() * 0.28;
          b.rotation.y = a;
          g.add(b);
        }

        const clusterCount = [6, 10, 15, 20][t];
        const geoDetail = [0, 1, 1, 2][t];

        for (let i = 0; i < clusterCount; i++) {
          const isCenter = i === 0;
          const a = (i / Math.max(1, clusterCount - 1)) * Math.PI * 2 + rng() * 0.4;
          const dist = isCenter ? 0 : 0.26 + rng() * 0.36;
          const r = isCenter ? 0.47 : 0.25 + rng() * 0.16;

          const fGeo = new THREE.IcosahedronGeometry(r, geoDetail);
          const pos = fGeo.attributes.position;
          for (let k = 0; k < pos.count; k++) {
            const vx = pos.getX(k), vy = pos.getY(k), vz = pos.getZ(k);
            const n = 1.0 + rockNoise(vx * 4, vy * 4, vz * 4, 50 + i) * 0.26;
            pos.setXYZ(k, vx * n * 1.18, vy * n * 0.78, vz * n * 1.12);
          }
          fGeo.computeVertexNormals();

          const m = makeMesh(fGeo, i % 2 === 0 ? matOlive : matSage);
          const yPos = isCenter ? 0.58 : 0.30 + rng() * 0.38;
          m.position.set(Math.cos(a) * dist, yPos, Math.sin(a) * dist);
          m.rotation.set(rng() * 0.4, rng() * Math.PI, rng() * 0.4);
          g.add(m);
        }

        if (t >= 2) {
          addBaseStones(g, t === 2 ? 5 : 8, 0.35, 0.75, 588, tier, t === 3);
        }

        return g;
      }

      // 6. DRY GRASS (~0.7 m tall crossed golden straw grass tuft)
      function buildDryGrass(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const rng = createRng(606);
        const matA = getMaterial('dryStraw', tier);
        const matB = getMaterial('dryStrawDark', tier);

        // Promoted baseline: Low = old Med, Med = old High, High = old Ultra, Ultra = lush dense tuft
        const bladeCount = [9, 15, 24, 34][t];
        const segs = [2, 3, 4, 5][t];

        for (let i = 0; i < bladeCount; i++) {
          const angle = (i / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
          const h = 0.44 + rng() * 0.27;
          const baseW = 0.042 + rng() * 0.028;
          const droop = 0.20 + rng() * 0.26;
          const rOff = rng() * 0.14;

          const verts = [];
          const uvs = [];
          const indices = [];

          for (let s = 0; s <= segs; s++) {
            const f = s / segs;
            const w = baseW * (1.0 - f * 0.92);
            const y = Math.sin(f * Math.PI * 0.52) * h;
            const bend = f * f * droop;
            verts.push(-w * 0.5, y, bend);
            verts.push( w * 0.5, y, bend);
            uvs.push(0, f, 1, f);
            if (s < segs) {
              const row = s * 2;
              indices.push(row, row + 1, row + 2, row + 1, row + 3, row + 2);
            }
          }

          const bGeo = new THREE.BufferGeometry();
          bGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
          bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          bGeo.setIndex(indices);
          bGeo.computeVertexNormals();

          const blade = makeMesh(bGeo, i % 3 === 0 ? matB : matA, t >= 1, true);
          blade.position.set(Math.cos(angle) * rOff, 0, Math.sin(angle) * rOff);
          blade.rotation.y = angle;
          g.add(blade);
        }

        if (t >= 2) {
          const stalkCount = t === 2 ? 5 : 8;
          for (let i = 0; i < stalkCount; i++) {
            const a = (i / stalkCount) * Math.PI * 2 + 0.3;
            const stalk = makeMesh(new THREE.CylinderGeometry(0.005, 0.01, 0.66, 4), matB, false, true);
            stalk.position.set(Math.cos(a) * 0.08, 0.32, Math.sin(a) * 0.08);
            stalk.rotation.z = 0.18;
            stalk.rotation.y = a;
            g.add(stalk);

            const head = makeMesh(new THREE.ConeGeometry(0.022, 0.11, 5), matA, false, true);
            head.position.set(Math.cos(a) * 0.19, 0.65, Math.sin(a) * 0.19);
            head.rotation.z = 0.25;
            head.rotation.y = a;
            g.add(head);
          }
        }

        return g;
      }

      // 7. DATE PALM (~8.5 m tall curved ringed trunk + feathery pinnate frond crown)
      function buildDatePalm(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const trunkH = 7.35;

        // Smooth natural S-curved trunk spine
        const spine = (u) => new THREE.Vector3(
          Math.sin(u * Math.PI * 0.85) * 0.62,
          u * trunkH,
          Math.sin(u * Math.PI * 0.5) * 0.22
        );
        const crownCenter = spine(1.0);

        // Low (= old Medium) & Medium (= old High)
        if (t <= 1) {
          const matBark = getMaterial('palmBark', tier);
          const matFrond = getMaterial('palmFrond', tier);
          const matDry = getMaterial('palmFrondDry', tier);
          const matDate = getMaterial('dateFruit', tier);

          const ringCount = t === 0 ? 11 : 16;
          const radSegs = t === 0 ? 7 : 9;

          for (let i = 0; i < ringCount; i++) {
            const u0 = i / ringCount;
            const u1 = (i + 1) / ringCount;
            const p0 = spine(u0), p1 = spine(u1);
            const dir = new THREE.Vector3().subVectors(p1, p0);
            const segLen = dir.length() * 1.08;
            const baseR = 0.42 * (1.0 - u0 * 0.44);
            const rGeo = new THREE.CylinderGeometry(baseR * 1.13, baseR * 0.92, segLen, radSegs, 1);
            const m = makeMesh(rGeo, matBark);
            m.position.copy(p0).addScaledVector(dir, 0.5);
            m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
            g.add(m);
          }

          const bulb = makeMesh(new THREE.DodecahedronGeometry(0.42, t === 1 ? 1 : 0), matDry);
          bulb.scale.set(1.0, 1.15, 1.0);
          bulb.position.copy(crownCenter);
          g.add(bulb);

          const frondCount = t === 0 ? 10 : 14;
          const frondSegs = t === 0 ? 4 : 6;
          for (let i = 0; i < frondCount; i++) {
            const layer = i % 3;
            const yaw = (i / frondCount) * Math.PI * 2 + layer * 0.22;
            const len = 2.45 + (layer === 1 ? 0.32 : 0) - (layer === 0 ? 0.22 : 0);
            const lift = layer === 0 ? 1.15 : layer === 1 ? 0.65 : 0.12;
            const droop = layer === 0 ? 0.55 : layer === 1 ? 1.25 : 1.85;

            const verts = [], uvs = [], indices = [];
            for (let s = 0; s <= frondSegs; s++) {
              const f = s / frondSegs;
              const z = f * len;
              const y = Math.sin(f * Math.PI * 0.65) * lift - f * f * droop;
              const halfW = Math.sin(Math.pow(f, 0.72) * Math.PI) * 0.44;
              const vDrop = halfW * 0.36;
              verts.push(-halfW, y - vDrop, z, 0, y, z, halfW, y - vDrop, z);
              uvs.push(0, f, 0.5, f, 1, f);
              if (s < frondSegs) {
                const r0 = s * 3, r1 = (s + 1) * 3;
                indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
                indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
              }
            }
            const fGeo = new THREE.BufferGeometry();
            fGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
            fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
            fGeo.setIndex(indices);
            fGeo.computeVertexNormals();
            const frond = makeMesh(fGeo, matFrond);
            frond.position.copy(crownCenter).add(new THREE.Vector3(0, 0.12, 0));
            frond.rotation.y = yaw;
            g.add(frond);
          }

          if (t === 1) {
            for (let i = 0; i < 2; i++) {
              const a = i * Math.PI + 0.6;
              const bunch = makeMesh(new THREE.ConeGeometry(0.18, 0.55, 6), matDate);
              bunch.position.set(crownCenter.x + Math.cos(a) * 0.42, crownCenter.y - 0.38, crownCenter.z + Math.sin(a) * 0.42);
              bunch.rotation.x = Math.PI;
              g.add(bunch);
            }
          }
          return g;
        }

        // High & Ultra: Realistic sculpted diamond-bark trunk, fibrous crown, & feathery individual-leaflet pinnate fronds
        const matBarkReal = getMaterial('palmBarkReal', tier);
        const matFrondReal = getMaterial('palmFrondReal', tier);
        const matDry = getMaterial('palmFrondDry', tier);
        const matDate = getMaterial('dateFruit', tier);
        const matStalk = getMaterial('dateStalk', tier);

        // 1) Continuous sculpted helical diamond-scale trunk with flared organic root base
        const rings = t === 2 ? 22 : 32;
        const radSegs = t === 2 ? 12 : 16;
        const tVerts = [];
        const tUvs = [];
        const tCols = [];
        const tIdx = [];

        const cRootDust = new THREE.Color(0xb89b78);
        const cMidBark = new THREE.Color(0x9a7d5e);
        const cUpperBark = new THREE.Color(0x6e5138);
        const tmpCol = new THREE.Color();

        for (let r = 0; r <= rings; r++) {
          const u = r / rings;
          const p = spine(u);
          const pNext = spine(Math.min(1, u + 0.02));
          const pPrev = spine(Math.max(0, u - 0.02));
          const tangent = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
          const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 0, 1), tangent).normalize();
          const fwd = new THREE.Vector3().crossVectors(tangent, right).normalize();

          // Natural flared root mound near ground, slender slightly bowed mid-trunk, wider crown base
          const rootFlare = Math.pow(Math.max(0, 1.0 - u / 0.16), 2.0) * 0.22;
          const crownSwelling = Math.pow(Math.max(0, (u - 0.85) / 0.15), 2.0) * 0.08;
          const baseRadius = 0.34 * (1.0 - u * 0.34) + rootFlare + crownSwelling;

          for (let c = 0; c <= radSegs; c++) {
            const v = c / radSegs;
            const ang = v * Math.PI * 2;
            // Helical phyllotaxis diamond petiole-scar ridges
            const diamond = Math.abs(Math.sin(ang * 4.0 + u * 26.0) * Math.sin(ang * 4.0 - u * 26.0));
            const ridgeAmp = (t === 3 ? 0.048 : 0.036) * (0.4 + 0.6 * u);
            const rootLobe = rootFlare > 0.01 ? Math.sin(ang * 5.0) * rootFlare * 0.22 : 0;
            const rad = baseRadius + diamond * ridgeAmp + rootLobe;

            const vx = p.x + (right.x * Math.cos(ang) + fwd.x * Math.sin(ang)) * rad;
            const vy = Math.max(0, p.y + (right.y * Math.cos(ang) + fwd.y * Math.sin(ang)) * rad);
            const vz = p.z + (right.z * Math.cos(ang) + fwd.z * Math.sin(ang)) * rad;
            tVerts.push(vx, vy, vz);
            tUvs.push(v, u);

            // Height & crevice vertex shading
            tmpCol.copy(cMidBark).lerp(cUpperBark, THREE.MathUtils.smoothstep(u, 0.55, 1.0));
            tmpCol.lerp(cRootDust, 1.0 - THREE.MathUtils.smoothstep(u, 0.0, 0.14));
            const scaleShade = 0.78 + diamond * 0.28;
            tCols.push(tmpCol.r * scaleShade, tmpCol.g * scaleShade, tmpCol.b * scaleShade);
          }
        }

        const stride = radSegs + 1;
        for (let r = 0; r < rings; r++) {
          for (let c = 0; c < radSegs; c++) {
            const a = r * stride + c;
            const b = a + 1;
            const d = (r + 1) * stride + c;
            const e = d + 1;
            tIdx.push(a, d, b, b, d, e);
          }
        }

        const trunkGeo = new THREE.BufferGeometry();
        trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(tVerts, 3));
        trunkGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUvs, 2));
        trunkGeo.setAttribute('color', new THREE.Float32BufferAttribute(tCols, 3));
        trunkGeo.setIndex(tIdx);
        trunkGeo.computeVertexNormals();
        g.add(makeMesh(trunkGeo, matBarkReal));

        // 2) Woody severed petiole boot stubs ringing the upper trunk beneath the crown
        const stubCount = t === 2 ? 12 : 20;
        for (let i = 0; i < stubCount; i++) {
          const u = 0.84 + (i / stubCount) * 0.14;
          const p = spine(u);
          const a = i * 2.39996; // Golden angle phyllotaxis spiral
          const stub = makeMesh(new THREE.BoxGeometry(0.14, 0.07, 0.26), matDry);
          stub.position.set(p.x + Math.cos(a) * 0.30, p.y, p.z + Math.sin(a) * 0.30);
          stub.rotation.y = -a + Math.PI * 0.5;
          stub.rotation.x = -0.52;
          g.add(stub);
        }

        // Fibrous crown heart
        const heart = makeMesh(new THREE.DodecahedronGeometry(0.38, 1), matDry);
        heart.scale.set(1.0, 1.25, 1.0);
        heart.position.copy(crownCenter);
        g.add(heart);

        // 3) Helper to build a realistic feathery pinnate palm frond (curved 3D rachis + paired individual leaflets)
        function buildPinnateFrondMesh(len, lift, droop, pairs, leafSegs, isDry, seed) {
          const rng = createRng(seed);
          const verts = [];
          const uvs = [];
          const cols = [];
          const indices = [];
          let vIdx = 0;

          const cStem = isDry ? new THREE.Color(0x9b804e) : new THREE.Color(0x888446);
          const cBase = isDry ? new THREE.Color(0xb09459) : new THREE.Color(0x4b6e32);
          const cMid  = isDry ? new THREE.Color(0xc4a96d) : new THREE.Color(0x63853f);
          const cTip  = isDry ? new THREE.Color(0x8c7344) : new THREE.Color(0x85904b);
          const cTmp  = new THREE.Color();

          const curvePt = (f) => new THREE.Vector3(
            Math.sin(f * Math.PI) * (rng() * 0.02),
            Math.sin(f * Math.PI * 0.62) * lift - f * f * droop,
            f * len
          );
          // Smooth deterministic curve without per-call jitter
          const swayX = (rng() - 0.5) * 0.18;
          const getPt = (f) => new THREE.Vector3(
            f * f * swayX,
            Math.sin(f * Math.PI * 0.62) * lift - f * f * droop,
            f * len
          );

          // Curved woody rachis stem (3-sided tapered spine)
          const stemSteps = Math.max(6, Math.floor(pairs * 0.55));
          for (let s = 0; s <= stemSteps; s++) {
            const f = s / stemSteps;
            const p = getPt(f);
            const r = 0.036 * (1.0 - f * 0.82);
            verts.push(p.x - r, p.y - r * 0.5, p.z);
            verts.push(p.x + r, p.y - r * 0.5, p.z);
            verts.push(p.x,     p.y + r * 0.9, p.z);
            uvs.push(0, f, 1, f, 0.5, f);
            for (let k = 0; k < 3; k++) cols.push(cStem.r, cStem.g, cStem.b);
            if (s < stemSteps) {
              const a = vIdx + s * 3;
              const b = a + 3;
              indices.push(a, a + 1, b, a + 1, b + 1, b);
              indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
              indices.push(a + 2, a, b + 2, a, b, b + 2);
            }
          }
          vIdx += (stemSteps + 1) * 3;

          // Individual paired pinnate leaflets fanning outward from rachis
          const maxLeafLen = isDry ? 0.52 : 0.62;
          const maxLeafW = isDry ? 0.032 : 0.044;

          for (let i = 0; i < pairs; i++) {
            const f = 0.11 + 0.87 * (i / Math.max(1, pairs - 1));
            const p0 = getPt(f);
            const p1 = getPt(Math.min(1, f + 0.025));
            const fwd = new THREE.Vector3().subVectors(p1, p0).normalize();
            const up = new THREE.Vector3(0, 1, 0);
            const sideVec = new THREE.Vector3().crossVectors(up, fwd).normalize();
            const localUp = new THREE.Vector3().crossVectors(fwd, sideVec).normalize();

            const env = Math.sin(Math.pow(f, 0.66) * Math.PI);
            const lLen = Math.max(0.14, env * maxLeafLen * (0.86 + rng() * 0.26));
            const lWidth = maxLeafW * (0.55 + 0.45 * env);

            for (const side of [-1, 1]) {
              // Natural forward sweep + upward V-angle + slight organic flutter
              const sweepFwd = 0.42 + f * 0.34 + (rng() - 0.5) * 0.1;
              const vLift = (isDry ? -0.18 : 0.36) + (rng() - 0.5) * 0.14;
              const leafDir = new THREE.Vector3()
                .addScaledVector(sideVec, side * 0.86)
                .addScaledVector(fwd, sweepFwd)
                .addScaledVector(localUp, vLift)
                .normalize();

              const widthDir = new THREE.Vector3().crossVectors(leafDir, localUp).normalize();
              const leafGravity = (isDry ? 0.26 : 0.18) * lLen;

              if (leafSegs === 1) {
                // High tier: crisp tapered 2-triangle pointed leaflet with mid-bend
                const pMid = p0.clone().addScaledVector(leafDir, lLen * 0.52);
                pMid.y -= leafGravity * 0.35;
                const pTip = p0.clone().addScaledVector(leafDir, lLen);
                pTip.y -= leafGravity;

                const w0 = lWidth * 0.48;
                const w1 = lWidth * 0.65;
                const bL = p0.clone().addScaledVector(widthDir, -w0);
                const bR = p0.clone().addScaledVector(widthDir,  w0);
                const mL = pMid.clone().addScaledVector(widthDir, -w1);
                const mR = pMid.clone().addScaledVector(widthDir,  w1);

                const baseI = vIdx;
                verts.push(bL.x, bL.y, bL.z, bR.x, bR.y, bR.z, mL.x, mL.y, mL.z, mR.x, mR.y, mR.z, pTip.x, pTip.y, pTip.z);
                uvs.push(0, 0, 1, 0, 0, 0.5, 1, 0.5, 0.5, 1);

                const shade = 0.90 + rng() * 0.18;
                cols.push(cBase.r * shade, cBase.g * shade, cBase.b * shade);
                cols.push(cBase.r * shade, cBase.g * shade, cBase.b * shade);
                cols.push(cMid.r * shade,  cMid.g * shade,  cMid.b * shade);
                cols.push(cMid.r * shade,  cMid.g * shade,  cMid.b * shade);
                cols.push(cTip.r * shade,  cTip.g * shade,  cTip.b * shade);

                indices.push(baseI, baseI + 1, baseI + 2, baseI + 1, baseI + 3, baseI + 2);
                indices.push(baseI + 2, baseI + 3, baseI + 4);
                vIdx += 5;
              } else {
                // Ultra tier: smoothly arching 3-step curved leaflet with organic droop
                const baseI = vIdx;
                const shade = 0.88 + rng() * 0.22;
                const steps = 3;
                for (let k = 0; k < steps; k++) {
                  const lf = k / steps;
                  const pt = p0.clone().addScaledVector(leafDir, lLen * lf);
                  pt.y -= leafGravity * lf * lf;
                  const hw = lWidth * (k === 0 ? 0.45 : k === 1 ? 0.68 : 0.42);
                  const ptL = pt.clone().addScaledVector(widthDir, -hw);
                  const ptR = pt.clone().addScaledVector(widthDir,  hw);
                  verts.push(ptL.x, ptL.y, ptL.z, ptR.x, ptR.y, ptR.z);
                  uvs.push(0, lf, 1, lf);
                  cTmp.copy(cBase).lerp(cMid, lf).multiplyScalar(shade);
                  cols.push(cTmp.r, cTmp.g, cTmp.b, cTmp.r, cTmp.g, cTmp.b);
                }
                const tip = p0.clone().addScaledVector(leafDir, lLen);
                tip.y -= leafGravity;
                verts.push(tip.x, tip.y, tip.z);
                uvs.push(0.5, 1);
                cols.push(cTip.r * shade, cTip.g * shade, cTip.b * shade);

                indices.push(baseI, baseI + 1, baseI + 2, baseI + 1, baseI + 3, baseI + 2);
                indices.push(baseI + 2, baseI + 3, baseI + 4, baseI + 3, baseI + 5, baseI + 4);
                indices.push(baseI + 4, baseI + 5, baseI + 6);
                vIdx += 7;
              }
            }
          }

          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
          geo.setIndex(indices);
          geo.computeVertexNormals();
          return makeMesh(geo, matFrondReal);
        }

        // Layered green crown fronds (central upright spears + upper arch + wide middle + lower drooping)
        const leafSegs = t === 2 ? 1 : 2;
        const frondSpecs = [
          // Inner upright young spear fronds (brings crown top cleanly to ~8.5m)
          { count: t === 2 ? 4 : 5,  len: 1.85, lift: 1.42, droop: 0.28, pairs: t === 2 ? 12 : 16, yOff: 0.24, roll: 0.08 },
          // Upper gracefully arching fronds
          { count: t === 2 ? 6 : 8,  len: 2.48, lift: 1.18, droop: 0.72, pairs: t === 2 ? 14 : 19, yOff: 0.16, roll: 0.14 },
          // Full wide mid-canopy fronds
          { count: t === 2 ? 7 : 9,  len: 2.82, lift: 0.64, droop: 1.38, pairs: t === 2 ? 15 : 21, yOff: 0.08, roll: 0.18 },
          // Lower mature drooping fronds
          { count: t === 2 ? 5 : 6,  len: 2.58, lift: 0.16, droop: 1.92, pairs: t === 2 ? 13 : 18, yOff: -0.04, roll: 0.22 }
        ];

        let fSeed = 710;
        frondSpecs.forEach((tierSpec, layerIdx) => {
          for (let i = 0; i < tierSpec.count; i++) {
            const yaw = (i / tierSpec.count) * Math.PI * 2 + layerIdx * 0.47;
            const frond = buildPinnateFrondMesh(
              tierSpec.len, tierSpec.lift, tierSpec.droop, tierSpec.pairs, leafSegs, false, fSeed++
            );
            frond.position.copy(crownCenter).add(new THREE.Vector3(0, tierSpec.yOff, 0));
            frond.rotation.y = yaw;
            frond.rotation.z = ((i % 2 === 0 ? 1 : -1) * tierSpec.roll);
            g.add(frond);
          }
        });

        // 4) Hanging dry sun-bleached skirt fronds tucked beneath green canopy
        const dryCount = t === 2 ? 6 : 9;
        for (let i = 0; i < dryCount; i++) {
          const yaw = (i / dryCount) * Math.PI * 2 + 0.28;
          const dryFrond = buildPinnateFrondMesh(1.65, -0.10, 1.72, t === 2 ? 9 : 13, 1, true, fSeed++);
          dryFrond.position.copy(crownCenter).add(new THREE.Vector3(0, -0.18, 0));
          dryFrond.rotation.y = yaw;
          g.add(dryFrond);
        }

        // 5) Hanging curved orange-gold date stalks with clustered fruit pods
        const bunchCount = t === 2 ? 4 : 5;
        const rngDate = createRng(777);
        for (let i = 0; i < bunchCount; i++) {
          const a = (i / bunchCount) * Math.PI * 2 + 0.55;
          const stalk = makeMesh(new THREE.CylinderGeometry(0.018, 0.024, 0.62, 6), matStalk);
          const bx = crownCenter.x + Math.cos(a) * 0.44;
          const by = crownCenter.y - 0.34;
          const bz = crownCenter.z + Math.sin(a) * 0.44;
          stalk.position.set(bx, by + 0.14, bz);
          stalk.rotation.z = Math.cos(a) * 0.38;
          stalk.rotation.x = -Math.sin(a) * 0.38;
          g.add(stalk);

          const pods = t === 2 ? 7 : 12;
          for (let p = 0; p < pods; p++) {
            const pa = (p / pods) * Math.PI * 2 + rngDate() * 0.4;
            const pr = 0.05 + rngDate() * 0.11;
            const py = -0.05 - rngDate() * 0.34;
            const pod = makeMesh(new THREE.IcosahedronGeometry(0.055 + rngDate() * 0.025, 0), matDate);
            pod.scale.set(0.85, 1.35, 0.85);
            pod.position.set(bx + Math.cos(a) * 0.12 + Math.cos(pa) * pr, by + py, bz + Math.sin(a) * 0.12 + Math.sin(pa) * pr);
            g.add(pod);
          }
        }

        // 6) Base stones & desert grass accents at root mound
        addBaseStones(g, t === 2 ? 5 : 9, 0.44, 0.92, 707, tier, true);
        if (t === 3) {
          addBaseGrassSprig(g, 0.48, 0.35, 1.05, 788, tier);
          addBaseGrassSprig(g, -0.52, -0.28, 0.9, 795, tier);
        }

        return g;
      }

      // 8. DEAD WOOD (~2.6 m wide bleached fallen dry desert branch)
      function buildDeadWood(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const matWood = getMaterial('deadWood', tier);
        // Promoted baseline: Low = old Med, Med = old High, High = old Ultra, Ultra = extra fine twigs
        const radSegs = [7, 9, 12, 14][t];
        const mainSteps = [5, 7, 10, 12][t];

        function addLimb(pts, rStart, rEnd) {
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[i], p1 = pts[i + 1];
            const dir = new THREE.Vector3().subVectors(p1, p0);
            const len = dir.length() * 1.06;
            const f0 = i / (pts.length - 1);
            const f1 = (i + 1) / (pts.length - 1);
            const r0 = THREE.MathUtils.lerp(rStart, rEnd, f0);
            const r1 = THREE.MathUtils.lerp(rStart, rEnd, f1);
            const geo = new THREE.CylinderGeometry(r1, r0, len, radSegs, 1);
            const m = makeMesh(geo, matWood);
            m.position.copy(p0).addScaledVector(dir, 0.5);
            m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
            g.add(m);
          }
        }

        const mainPts = [];
        for (let i = 0; i <= mainSteps; i++) {
          const u = i / mainSteps;
          const x = -1.28 + u * 2.56;
          const y = 0.10 + Math.sin(u * Math.PI) * 0.16 + Math.sin(u * Math.PI * 2) * 0.03;
          const z = Math.sin(u * Math.PI * 1.35) * 0.28 - 0.08;
          mainPts.push(new THREE.Vector3(x, y, z));
        }
        addLimb(mainPts, 0.14, 0.055);

        addLimb([
          new THREE.Vector3(-0.22, 0.24, 0.16),
          new THREE.Vector3(0.25, 0.44, 0.46),
          new THREE.Vector3(0.74, 0.62, 0.55)
        ], 0.085, 0.025);

        addLimb([
          new THREE.Vector3(0.32, 0.22, 0.12),
          new THREE.Vector3(0.68, 0.28, -0.34),
          new THREE.Vector3(1.04, 0.11, -0.54)
        ], 0.072, 0.022);

        if (t >= 1) {
          addLimb([
            new THREE.Vector3(-0.68, 0.20, 0.06),
            new THREE.Vector3(-0.88, 0.45, -0.26),
            new THREE.Vector3(-0.98, 0.72, -0.36)
          ], 0.065, 0.018);
        }

        if (t >= 2) {
          addLimb([
            new THREE.Vector3(0.25, 0.44, 0.46),
            new THREE.Vector3(0.18, 0.68, 0.62)
          ], 0.03, 0.01);
          addLimb([
            new THREE.Vector3(-0.1, 0.24, 0.14),
            new THREE.Vector3(-0.22, 0.12, -0.34)
          ], 0.04, 0.014);
          addBaseStones(g, t === 2 ? 5 : 8, 0.25, 1.15, 808, tier, t === 3);
        }

        if (t >= 3) {
          addLimb([
            new THREE.Vector3(-1.18, 0.12, -0.02),
            new THREE.Vector3(-1.35, 0.28, 0.24)
          ], 0.045, 0.012);
          addBaseGrassSprig(g, -0.45, 0.28, 0.75, 818, tier);
        }

        return g;
      }

      // 9. MUDBRICK WALL (~4.0 m wide, 2.1 m tall weathered adobe wall, destructible: true)
      function buildMudbrickWall(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const matAdobe = getMaterial('adobeWall', tier);
        const matBrick = getMaterial('adobeBrick', tier);
        const matWood = getMaterial('palmBark', tier);

        function makeBatteredBox(w, h, dBot, dTop, segX, segY) {
          const geo = new THREE.BoxGeometry(w, h, 1.0, segX, segY, 1);
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const yn = (y + h * 0.5) / h;
            const depth = THREE.MathUtils.lerp(dBot, dTop, yn);
            const erode = rockNoise(x * 1.4, y * 1.9, z * 2.0, 90) * 0.032;
            pos.setXYZ(i, x + erode * 0.5, y + (yn > 0.95 ? erode : 0), z * depth + erode);
          }
          geo.translate(0, h * 0.5, 0);
          geo.computeVertexNormals();
          return geo;
        }

        // Promoted baseline: Low = old Med, Med = old High, High = old Ultra, Ultra = extra brickwork
        const segX = [4, 8, 12, 16][t];
        const segY = [3, 5, 7, 9][t];

        const mainWall = makeMesh(makeBatteredBox(3.05, 2.08, 0.64, 0.48, segX, segY), matAdobe);
        mainWall.position.x = -0.47;
        g.add(mainWall);

        const breachWall = makeMesh(makeBatteredBox(0.98, 1.28, 0.64, 0.54, Math.max(2, segX >> 1), Math.max(2, segY >> 1)), matAdobe);
        breachWall.position.x = 1.51;
        g.add(breachWall);

        const plinth = makeMesh(new THREE.BoxGeometry(4.04, 0.22, 0.70), matBrick);
        plinth.position.y = 0.11;
        g.add(plinth);

        const brickCoords = [
          [1.08, 1.38, 0.02], [1.14, 1.56, -0.04], [1.06, 1.74, 0.03], [1.34, 1.36, 0.01]
        ];
        for (const [bx, by, bz] of brickCoords) {
          const b = makeMesh(new THREE.BoxGeometry(0.34, 0.15, 0.44), matBrick);
          b.position.set(bx, by, bz);
          b.rotation.y = (bx - 1.1) * 0.25;
          g.add(b);
        }

        if (t >= 1) {
          for (let i = 0; i < 3; i++) {
            const beam = makeMesh(new THREE.CylinderGeometry(0.065, 0.072, 0.92, 8), matWood);
            beam.rotation.x = Math.PI * 0.5;
            beam.position.set(-1.45 + i * 0.95, 1.78, 0);
            g.add(beam);
          }
          const patch = makeMesh(new THREE.BoxGeometry(0.75, 0.46, 0.58), matBrick);
          patch.position.set(-0.65, 0.85, 0.02);
          g.add(patch);
        }

        if (t >= 2) {
          const rng = createRng(919);
          const rubbleCount = t === 2 ? 10 : 16;
          for (let i = 0; i < rubbleCount; i++) {
            const rubble = makeMesh(new THREE.BoxGeometry(0.24 + rng() * 0.12, 0.12, 0.18 + rng() * 0.1), matBrick);
            rubble.position.set(1.0 + rng() * 1.15, 0.06 + rng() * 0.14, (rng() - 0.5) * 0.95);
            rubble.rotation.set(rng() * 0.5, rng() * Math.PI, rng() * 0.4);
            g.add(rubble);
          }
          addBaseStones(g, t === 2 ? 6 : 10, 0.4, 1.9, 929, tier, t === 3);
        }

        if (t >= 3) {
          // Exposed top course mudbricks & weathered base grass
          for (let i = 0; i < 6; i++) {
            const capB = makeMesh(new THREE.BoxGeometry(0.42, 0.10, 0.50), matBrick);
            capB.position.set(-1.75 + i * 0.49, 2.09, 0);
            g.add(capB);
          }
          addBaseGrassSprig(g, -1.65, 0.42, 0.8, 944, tier);
        }

        return g;
      }

      // 10. SANDBAG WALL (~3.6 m wide, 1.1 m tall curved stacked sandbag barrier)
      function buildSandbagWall(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const matA = getMaterial('sandbagA', tier);
        const matB = getMaterial('sandbagB', tier);
        const matStake = getMaterial('palmBark', tier);

        const arcRadius = 4.2;
        const maxAngle = 0.44;

        function makeBagGeo(w, h, d, segs) {
          const geo = new THREE.BoxGeometry(w, h, d, segs, Math.max(1, segs - 1), Math.max(1, segs - 1));
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const nx = x / (w * 0.5);
            const ny = y / (h * 0.5);
            const nz = z / (d * 0.5);
            const pillow = Math.cos(nx * 1.15) * Math.cos(nz * 1.1);
            const sy = 0.62 + pillow * 0.46;
            const sz = 0.78 + Math.cos(nx * 1.2) * 0.26;
            pos.setXYZ(i, x, y * sy, z * sz * (1.0 - ny * ny * 0.14));
          }
          geo.computeVertexNormals();
          return geo;
        }

        // Promoted baseline: Low = old Med (individual pillowed bags), Med = old High, High = old Ultra, Ultra = extra polish
        const bagSegs = [2, 3, 4, 5][t];
        const bagGeo = makeBagGeo(0.58, 0.27, 0.44, bagSegs);
        const rows = 4;

        for (let row = 0; row < rows; row++) {
          const bagsInRow = row % 2 === 0 ? 6 : 5;
          const rowSpan = maxAngle * (1.0 - row * 0.04);
          const y = 0.13 + row * 0.255;

          for (let i = 0; i < bagsInRow; i++) {
            const u = bagsInRow === 1 ? 0.5 : i / (bagsInRow - 1);
            const a = -rowSpan + u * (rowSpan * 2);
            const m = makeMesh(bagGeo.clone(), (i + row) % 2 === 0 ? matA : matB);
            m.position.set(
              Math.sin(a) * arcRadius,
              y,
              Math.cos(a) * arcRadius - arcRadius + 0.22
            );
            m.rotation.y = a + (((i * 13 + row * 7) % 5) - 2) * 0.025;
            g.add(m);
          }
        }
        bagGeo.dispose();

        if (t >= 1) {
          const rearGeo = makeBagGeo(0.56, 0.26, 0.40, bagSegs);
          for (let i = 0; i < 4; i++) {
            const a = -0.32 + (i / 3) * 0.64;
            const m = makeMesh(rearGeo.clone(), i % 2 === 0 ? matB : matA);
            m.position.set(Math.sin(a) * (arcRadius - 0.44), 0.13, Math.cos(a) * (arcRadius - 0.44) - arcRadius + 0.22);
            m.rotation.y = a;
            g.add(m);
          }
          rearGeo.dispose();
        }

        if (t >= 2) {
          const stakeAngles = t === 2 ? [-0.30, 0.0, 0.30] : [-0.36, -0.12, 0.12, 0.36];
          for (const ang of stakeAngles) {
            const stake = makeMesh(new THREE.CylinderGeometry(0.032, 0.038, 1.05, 8), matStake);
            stake.position.set(Math.sin(ang) * (arcRadius - 0.34), 0.52, Math.cos(ang) * (arcRadius - 0.34) - arcRadius + 0.22);
            g.add(stake);
          }
          addBaseStones(g, t === 2 ? 6 : 10, 0.6, 1.75, 1010, tier, t === 3);
        }

        return g;
      }

      // 11. METAL SHED (~4.2 m wide, 2.8 m tall corrugated sheet awning on steel posts, penetrable: true)
      function buildMetalShed(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const matRoof = getMaterial('corrugatedRoof', tier);
        const matSteel = getMaterial('rustSteel', tier);
        const matConc = getMaterial('concrete', tier);

        const W = 4.2, D = 3.1;
        const postX = 1.92, postZ = 1.38;
        const frontH = 2.72, rearH = 2.34;
        const slopeAngle = Math.atan2(frontH - rearH, postZ * 2);

        const postCoords = [
          [-postX, -postZ, rearH],
          [ postX, -postZ, rearH],
          [-postX,  postZ, frontH],
          [ postX,  postZ, frontH]
        ];
        // Promoted baseline: Low = old Med, Med = old High, High = old Ultra, Ultra = extra structure
        const postSides = [6, 8, 10, 12][t];

        for (const [px, pz, ph] of postCoords) {
          const post = makeMesh(new THREE.CylinderGeometry(0.055, 0.058, ph, postSides), matSteel);
          post.position.set(px, ph * 0.5, pz);
          g.add(post);

          const pad = makeMesh(new THREE.BoxGeometry(0.32, 0.14, 0.32), matConc);
          pad.position.set(px, 0.07, pz);
          g.add(pad);

          if (t >= 2) {
            const plate = makeMesh(new THREE.BoxGeometry(0.20, 0.03, 0.20), matSteel);
            plate.position.set(px, 0.155, pz);
            g.add(plate);
          }
        }

        const frontBeam = makeMesh(new THREE.BoxGeometry(W - 0.12, 0.09, 0.09), matSteel);
        frontBeam.position.set(0, frontH - 0.04, postZ);
        g.add(frontBeam);

        const rearBeam = makeMesh(new THREE.BoxGeometry(W - 0.12, 0.09, 0.09), matSteel);
        rearBeam.position.set(0, rearH - 0.04, -postZ);
        g.add(rearBeam);

        const rafterLen = Math.hypot(postZ * 2 + 0.3, frontH - rearH);
        const rafterXs = t >= 3 ? [-postX, -0.64, 0.64, postX] : [-postX, 0, postX];
        for (const rx of rafterXs) {
          const rafter = makeMesh(new THREE.BoxGeometry(0.07, 0.08, rafterLen), matSteel);
          rafter.position.set(rx, (frontH + rearH) * 0.5 - 0.02, 0);
          rafter.rotation.x = -slopeAngle;
          g.add(rafter);
        }

        const roofLen = Math.hypot(D, frontH - rearH) + 0.22;
        const corrSegs = [18, 36, 56, 72][t];
        const roofGeo = new THREE.BoxGeometry(W, 0.024, roofLen, corrSegs, 1, 1);
        const pos = roofGeo.attributes.position;
        const waveFreq = t === 0 ? 14 : 26;
        for (let i = 0; i < pos.count; i++) {
          pos.setY(i, pos.getY(i) + Math.sin(pos.getX(i) * waveFreq) * 0.026);
        }
        roofGeo.computeVertexNormals();
        const roof = makeMesh(roofGeo, matRoof);
        roof.position.set(0, (frontH + rearH) * 0.5 + 0.055, 0);
        roof.rotation.x = -slopeAngle;
        g.add(roof);

        if (t >= 1) {
          for (const sx of [-1, 1]) {
            for (const [pz, ph] of [[-postZ, rearH], [postZ, frontH]]) {
              const brace = makeMesh(new THREE.BoxGeometry(0.55, 0.045, 0.045), matSteel);
              brace.position.set(sx * (postX - 0.22), ph - 0.25, pz);
              brace.rotation.z = sx * 0.78;
              g.add(brace);
            }
          }
        }

        if (t >= 2) {
          const panelGeo = new THREE.BoxGeometry(0.024, 1.35, postZ * 2, 1, 24, 1);
          const pPos = panelGeo.attributes.position;
          for (let i = 0; i < pPos.count; i++) {
            pPos.setX(i, pPos.getX(i) + Math.sin(pPos.getY(i) * 24) * 0.02);
          }
          panelGeo.computeVertexNormals();
          const panel = makeMesh(panelGeo, matRoof);
          panel.position.set(-postX - 0.04, 1.48, 0);
          g.add(panel);

          addBaseStones(g, t === 2 ? 5 : 9, 1.4, 2.2, 1111, tier, t === 3);
        }

        if (t >= 3) {
          // Cross tension rods along rear bay
          const rod1 = makeMesh(new THREE.CylinderGeometry(0.014, 0.014, 4.1, 6), matSteel);
          rod1.position.set(0, 1.25, -postZ);
          rod1.rotation.z = 1.04;
          g.add(rod1);
          const rod2 = makeMesh(new THREE.CylinderGeometry(0.014, 0.014, 4.1, 6), matSteel);
          rod2.position.set(0, 1.25, -postZ);
          rod2.rotation.z = -1.04;
          g.add(rod2);
        }

        return g;
      }

      // 12. FUEL DEPOT (~2.4 m wide, 1.4 m tall rusted steel oil drums in a rack, destructible & flammable)
      function buildFuelDepot(tier) {
        const g = new THREE.Group();
        const t = TIER_IDX[tier];
        const matSteel = getMaterial('rustSteel', tier);
        const matOlive = getMaterial('drumOlive', tier);
        const matRed = getMaterial('drumRustRed', tier);
        const matSand = getMaterial('drumSand', tier);
        const matHazard = getMaterial('hazardYellow', tier);

        // Promoted baseline: Low = old Med, Med = old High, High = old Ultra, Ultra = extra fittings
        const drumSegs = [12, 18, 26, 32][t];

        const skidBase = makeMesh(new THREE.BoxGeometry(2.35, 0.12, 1.38), matSteel);
        skidBase.position.y = 0.06;
        g.add(skidBase);

        const railH = 0.68;
        for (const [rx, rz] of [[-1.14, -0.65], [1.14, -0.65], [-1.14, 0.65], [1.14, 0.65]]) {
          const post = makeMesh(new THREE.BoxGeometry(0.055, railH, 0.055), matSteel);
          post.position.set(rx, 0.12 + railH * 0.5, rz);
          g.add(post);
        }
        const backRail = makeMesh(new THREE.BoxGeometry(2.34, 0.05, 0.05), matSteel);
        backRail.position.set(0, 0.12 + railH, -0.65);
        g.add(backRail);

        for (const sx of [-1.14, 1.14]) {
          const sideRail = makeMesh(new THREE.BoxGeometry(0.05, 0.05, 1.35), matSteel);
          sideRail.position.set(sx, 0.12 + railH, 0);
          g.add(sideRail);
        }

        function createDrum(mat, horizontal = false) {
          const dg = new THREE.Group();
          const body = makeMesh(new THREE.CylinderGeometry(0.29, 0.29, 0.88, drumSegs), mat);
          body.position.y = 0.44;
          dg.add(body);

          const hoopGeo = new THREE.TorusGeometry(0.294, 0.014, t >= 1 ? 6 : 4, drumSegs);
          for (const hy of [0.28, 0.60]) {
            const hoop = makeMesh(hoopGeo.clone(), mat);
            hoop.rotation.x = Math.PI * 0.5;
            hoop.position.y = hy;
            dg.add(hoop);
          }
          hoopGeo.dispose();

          if (t >= 1) {
            const chime = makeMesh(new THREE.TorusGeometry(0.286, 0.016, 6, drumSegs), matSteel);
            chime.rotation.x = Math.PI * 0.5;
            chime.position.y = 0.875;
            dg.add(chime);

            const bung1 = makeMesh(new THREE.CylinderGeometry(0.032, 0.032, 0.035, 8), matSteel);
            bung1.position.set(0.11, 0.895, 0.05);
            dg.add(bung1);

            const bung2 = makeMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), matSteel);
            bung2.position.set(-0.10, 0.89, -0.07);
            dg.add(bung2);

            const stripe = makeMesh(new THREE.CylinderGeometry(0.293, 0.293, 0.11, drumSegs, 1, true), matHazard);
            stripe.position.y = 0.44;
            dg.add(stripe);
          }

          if (horizontal) {
            dg.rotation.z = Math.PI * 0.5;
            dg.position.x += 0.44;
          }
          return dg;
        }

        const d1 = createDrum(matOlive);
        d1.position.set(-0.74, 0.12, -0.24);
        g.add(d1);

        const d2 = createDrum(matRed);
        d2.position.set(-0.68, 0.12, 0.36);
        g.add(d2);

        const d3 = createDrum(matSand);
        d3.position.set(-0.04, 0.12, -0.22);
        g.add(d3);

        for (const cx of [0.38, 0.96]) {
          const legL = makeMesh(new THREE.BoxGeometry(0.055, 0.72, 0.055), matSteel);
          legL.position.set(cx, 0.48, -0.26);
          g.add(legL);
          const legR = makeMesh(new THREE.BoxGeometry(0.055, 0.72, 0.055), matSteel);
          legR.position.set(cx, 0.48, 0.26);
          g.add(legR);
          const bar = makeMesh(new THREE.BoxGeometry(0.06, 0.06, 0.58), matSteel);
          bar.position.set(cx, 0.81, 0);
          g.add(bar);
        }

        const d4 = createDrum(matRed, true);
        d4.position.set(1.11, 1.11, 0);
        g.add(d4);

        if (t >= 2) {
          const pumpPipe = makeMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 8), matSteel);
          pumpPipe.position.set(-0.63, 1.20, 0.41);
          g.add(pumpPipe);

          const pumpSpout = makeMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.24, 6), matSteel);
          pumpSpout.rotation.z = 1.2;
          pumpSpout.position.set(-0.54, 1.34, 0.41);
          g.add(pumpSpout);

          const tap = makeMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 6), matHazard);
          tap.rotation.z = Math.PI * 0.5;
          tap.position.set(0.18, 1.00, 0);
          g.add(tap);

          const dripPan = makeMesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), matSteel);
          dripPan.position.set(0.14, 0.145, 0);
          g.add(dripPan);
        }

        if (t >= 3) {
          // Rotary crank handle + steel jerrycan sitting on the skid
          const crank = makeMesh(new THREE.BoxGeometry(0.16, 0.03, 0.03), matHazard);
          crank.position.set(-0.71, 1.28, 0.41);
          g.add(crank);

          const jerry = makeMesh(new THREE.BoxGeometry(0.18, 0.42, 0.32), matOlive);
          jerry.position.set(-0.08, 0.33, 0.36);
          jerry.rotation.y = 0.22;
          g.add(jerry);
        }

        return g;
      }

      // Map asset ID -> single builder function
      const BUILDERS = {
        mesa_butte: buildMesaButte,
        rock_boulder: buildRockBoulder,
        rock_cluster: buildRockCluster,
        rock_slab: buildRockSlab,
        scrub_bush: buildScrubBush,
        dry_grass: buildDryGrass,
        date_palm: buildDatePalm,
        dead_wood: buildDeadWood,
        mudbrick_wall: buildMudbrickWall,
        sandbag_wall: buildSandbagWall,
        metal_shed: buildMetalShed,
        fuel_depot: buildFuelDepot
      };

      function normalizeTier(tier) {
        return VALID_TIERS.includes(tier) ? tier : 'high';
      }

      // Public API
      return {
        /** Returns all 12 asset IDs */
        getAssetIds() {
          return [...ASSET_IDS];
        },

        /** Returns a THREE.Group with userData.assetId, userData.tier, userData.triangleCount */
        createAsset(id, tier = 'high') {
          if (!BUILDERS[id]) {
            throw new Error(`Unknown DesertAssets id: "${id}"`);
          }
          const safeTier = normalizeTier(tier);
          const group = BUILDERS[id](safeTier);
          group.name = `asset_${id}_${safeTier}`;
          group.userData.assetId = id;
          group.userData.tier = safeTier;
          group.userData.triangleCount = countGroupTriangles(group);
          return group;
        },

        /** Returns [{ geometry, material }, ...] grouped by shared material for THREE.InstancedMesh */
        getInstancedData(id, tier = 'high') {
          const safeTier = normalizeTier(tier);
          const cacheKey = `${id}:${safeTier}`;
          if (instancedCache.has(cacheKey)) {
            return instancedCache.get(cacheKey);
          }

          const tempGroup = this.createAsset(id, safeTier);
          tempGroup.updateMatrixWorld(true);

          const buckets = new Map();
          const sourceGeos = [];

          tempGroup.traverse((obj) => {
            if (!obj.isMesh || !obj.geometry) return;
            sourceGeos.push(obj.geometry);
            const baked = obj.geometry.clone();
            baked.applyMatrix4(obj.matrixWorld);

            if (!buckets.has(obj.material)) buckets.set(obj.material, []);
            buckets.get(obj.material).push(baked);
          });

          const batches = [];
          for (const [material, geoList] of buckets.entries()) {
            const merged = mergeGeometriesNormalized(geoList);
            geoList.forEach((g) => g.dispose());
            batches.push({ geometry: merged, material });
          }

          // Dispose temporary source geometries (materials remain cached)
          sourceGeos.forEach((g) => g.dispose());

          instancedCache.set(cacheKey, batches);
          return batches;
        },

        /** Returns collider & gameplay metadata copy for the given asset ID */
        getColliderMeta(id) {
          if (!COLLIDER_META[id]) {
            throw new Error(`Unknown DesertAssets id: "${id}"`);
          }
          return { ...COLLIDER_META[id] };
        },

        updateWind(dt) {
          materialCache.forEach((m) => {
            if (m && m.userData && m.userData._windUniform) {
              m.userData._windUniform.value += dt;
            }
          });
        },

        /** Disposes all cached shared textures, materials, and instanced geometries */
        dispose() {
          for (const batches of instancedCache.values()) {
            batches.forEach((b) => b.geometry.dispose());
          }
          instancedCache.clear();

          for (const mat of materialCache.values()) {
            mat.dispose();
          }
          materialCache.clear();

          for (const tex of textureCache.values()) {
            tex.dispose();
          }
          textureCache.clear();
        }
      };
    }

    // Export reusable side-effect-free DesertAssets library (zero global leakage)
      const DesertAssets = createDesertAssetsLibrary();

    /* =========================================================================
       MAP 3: ARID DESERT RIDGE & WADI — BATTLE OF ARMOUR LEVEL MODULE
       Zero global leakage. Plugs directly into Map 1 / Map 2 integration API:
         MAP_CONFIG, SPAWNS, build(scene, opts), getTerrainHeight(x, z),
         getTerrainNormal(x, z), getSurfaceType(x, z), isPositionBlocked(x, z, r),
         getDestructibles(), update(dt, camera, opts), dispose()
    ========================================================================= */
      const MAP_CONFIG = {
      Mini:     { id: 'Mini',     playableSize: 600,  vistaSize: 1800, innerSegs: 112, outerRings: 24, propScale: 1.00 },
      Classic:  { id: 'Classic',  playableSize: 1400, vistaSize: 3600, innerSegs: 168, outerRings: 38, propScale: 1.55 },
      Campaign: { id: 'Campaign', playableSize: 2000, vistaSize: 4400, innerSegs: 196, outerRings: 42, propScale: 1.85 }
    };

    // Surface enum & HUD mobility multipliers matching Battle of Armour physics
    const SURFACE_META = {
      compacted_track: { type: 'compacted_track', label: 'Compacted Track', multiplier: 0.88, color: '#9f825b' },
      hardpan_gravel:  { type: 'hardpan_gravel',  label: 'Hardpan Gravel',  multiplier: 0.78, color: '#b99b6b' },
      sand_dune:       { type: 'sand_dune',       label: 'Sand Dune',       multiplier: 0.65, color: '#d8be8f' },
      loose_wadi_silt: { type: 'loose_wadi_silt', label: 'Loose Wadi Silt', multiplier: 0.58, color: '#c4b18e' }
    };

    // 3 Massive Inner-Flank Stone Hills + 9 Sculpted Outer Desert Sandstone Hills & Ridge Massifs
    const STONE_HILLS = [
      {
        name: 'West_Sandstone_Massif',
        nx: -535, nz: 85,
        rx: 195, rz: 255,
        height: 118,
        yaw: 0.24,
        seed: 411,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.62 },
          { ox: -0.20, oz: -0.34, h: 0.82, r: 0.48 },
          { ox: 0.16,  oz: 0.36,  h: 0.74, r: 0.46 }
        ]
      },
      {
        name: 'North_Canyon_Massif',
        nx: -210, nz: -555,
        rx: 270, rz: 180,
        height: 138,
        yaw: -0.16,
        seed: 733,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.60 },
          { ox: -0.35, oz: 0.12,  h: 0.84, r: 0.48 },
          { ox: 0.34,  oz: -0.10, h: 0.78, r: 0.46 }
        ]
      },
      {
        name: 'East_Mesa_Massif',
        nx: 545, nz: -165,
        rx: 200, rz: 260,
        height: 128,
        yaw: -0.28,
        seed: 947,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.62 },
          { ox: 0.18,  oz: -0.35, h: 0.84, r: 0.48 },
          { ox: -0.16, oz: 0.36,  h: 0.76, r: 0.46 }
        ]
      },
      // Outer Basin Sandstone Hills & Stepped Ridges (distributed across all outer quadrants)
      {
        name: 'Outer_NW_Mesa',
        nx: -855, nz: -815,
        rx: 245, rz: 215,
        height: 98,
        yaw: 0.42,
        seed: 1123,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.64 },
          { ox: -0.30, oz: 0.22,  h: 0.78, r: 0.48 },
          { ox: 0.28,  oz: -0.26, h: 0.72, r: 0.45 }
        ]
      },
      {
        name: 'Outer_North_Ridge',
        nx: 445, nz: -860,
        rx: 285, rz: 180,
        height: 90,
        yaw: -0.18,
        seed: 1289,
        outer: true,
        peaks: [
          { ox: -0.15, oz: 0.0,   h: 1.00, r: 0.58 },
          { ox: 0.34,  oz: -0.08, h: 0.85, r: 0.50 },
          { ox: -0.44, oz: 0.14,  h: 0.68, r: 0.42 }
        ]
      },
      {
        name: 'Outer_NE_Crag',
        nx: 910, nz: -755,
        rx: 225, rz: 245,
        height: 112,
        yaw: 0.34,
        seed: 1451,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: -0.05, h: 1.00, r: 0.60 },
          { ox: -0.24, oz: -0.32, h: 0.80, r: 0.46 },
          { ox: 0.20,  oz: 0.34,  h: 0.74, r: 0.48 }
        ]
      },
      {
        name: 'Outer_Far_West_Hills',
        nx: -955, nz: -245,
        rx: 190, rz: 265,
        height: 84,
        yaw: -0.22,
        seed: 1607,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: 0.08,  h: 1.00, r: 0.60 },
          { ox: 0.14,  oz: -0.36, h: 0.82, r: 0.48 },
          { ox: -0.18, oz: 0.38,  h: 0.70, r: 0.44 }
        ]
      },
      {
        name: 'Outer_SW_Butte',
        nx: -840, nz: 760,
        rx: 245, rz: 220,
        height: 106,
        yaw: -0.38,
        seed: 1783,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.62 },
          { ox: -0.32, oz: -0.18, h: 0.80, r: 0.46 },
          { ox: 0.28,  oz: 0.26,  h: 0.75, r: 0.48 }
        ]
      },
      {
        name: 'Outer_South_West_Spur',
        nx: -345, nz: 885,
        rx: 265, rz: 185,
        height: 80,
        yaw: 0.14,
        seed: 1931,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.58 },
          { ox: -0.36, oz: 0.08,  h: 0.78, r: 0.46 },
          { ox: 0.34,  oz: -0.12, h: 0.72, r: 0.44 }
        ]
      },
      {
        name: 'Outer_South_East_Ridge',
        nx: 435, nz: 865,
        rx: 275, rz: 190,
        height: 94,
        yaw: -0.24,
        seed: 2111,
        outer: true,
        peaks: [
          { ox: 0.05,  oz: 0.0,   h: 1.00, r: 0.60 },
          { ox: -0.34, oz: 0.15,  h: 0.82, r: 0.48 },
          { ox: 0.36,  oz: -0.16, h: 0.76, r: 0.45 }
        ]
      },
      {
        name: 'Outer_SE_Massif',
        nx: 905, nz: 675,
        rx: 225, rz: 250,
        height: 114,
        yaw: 0.31,
        seed: 2297,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: 0.0,   h: 1.00, r: 0.62 },
          { ox: -0.22, oz: 0.34,  h: 0.84, r: 0.48 },
          { ox: 0.24,  oz: -0.32, h: 0.76, r: 0.46 }
        ]
      },
      {
        name: 'Outer_Far_East_Hills',
        nx: 945, nz: 195,
        rx: 190, rz: 240,
        height: 78,
        yaw: 0.19,
        seed: 2473,
        outer: true,
        peaks: [
          { ox: 0.0,   oz: -0.06, h: 1.00, r: 0.60 },
          { ox: -0.16, oz: -0.36, h: 0.76, r: 0.45 },
          { ox: 0.18,  oz: 0.34,  h: 0.80, r: 0.48 }
        ]
      }
    ];

    // Outer desert outposts, ruins & staging sites (normalized coords) so outer areas have tactical landmarks
    const OUTER_LANDMARKS = [
      { id: 'outer_radar_north', nx:  110, nz: -820, kind: 'radar_post',   radius: 56 },
      { id: 'outer_pump_nw',     nx: -640, nz: -670, kind: 'pump_station', radius: 58 },
      { id: 'outer_fort_sw',     nx: -660, nz:  515, kind: 'caravan_fort', radius: 56 },
      { id: 'outer_depot_south', nx:   55, nz:  825, kind: 'supply_depot', radius: 58 },
      { id: 'outer_barracks_se', nx:  665, nz:  495, kind: 'outpost_ruin', radius: 58 },
      { id: 'outer_yard_ne',     nx:  705, nz: -520, kind: 'staging_yard', radius: 56 }
    ];

    // Asymmetric winding convoy tracks in normalized [-500..500] coordinates (scaled by playableSize / 1000)
    const ROAD_POLYLINES = [
      // North Base -> Pump Station -> Center Pass Saddle -> South Village -> South Base
      [[26, -395], [22, -310], [56, -245], [38, -148], [-16, -54], [-18, 12], [18, 86], [-18, 175], [-26, 280], [-14, 395]],
      // North Base -> West Wadi North Entrance -> Wadi Bend -> SW Convoy Ruin -> South Base
      [[26, -395], [-115, -365], [-228, -308], [-274, -200], [-294, -70], [-256, 70], [-234, 188], [-208, 258], [-118, 344], [-14, 395]],
      // North Base -> East Outpost North Gate -> East Compound -> SE Bend -> South Base
      [[26, -395], [164, -342], [276, -238], [304, -104], [306, 18], [282, 168], [202, 298], [88, 368], [-14, 395]],
      // Cross connector: West Wadi Overpass Ramp -> Center Pass -> East Outpost Gate
      [[-286, -8], [-164, -24], [-16, 12], [128, 38], [244, 24], [306, 18]]
    ];

    // Smooth Hermite helper
    function smoothstep(edge0, edge1, x) {
      const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    }

    // Distance from point (px, pz) to segment AB
    function distToSegment(px, pz, ax, az, bx, bz) {
      const vx = bx - ax, vz = bz - az;
      const wx = px - ax, wz = pz - az;
      const c1 = vx * wx + vz * wz;
      if (c1 <= 0) return Math.hypot(px - ax, pz - az);
      const c2 = vx * vx + vz * vz;
      if (c2 <= c1) return Math.hypot(px - bx, pz - bz);
      const b = c1 / c2;
      return Math.hypot(px - (ax + b * vx), pz - (az + b * vz));
    }

    function getRoadDistanceNorm(nx, nz) {
      let minD = 9999;
      for (let p = 0; p < ROAD_POLYLINES.length; p++) {
        const poly = ROAD_POLYLINES[p];
        for (let i = 0; i < poly.length - 1; i++) {
          const d = distToSegment(nx, nz, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]);
          if (d < minD) minD = d;
        }
      }
      return minD;
    }

    // Drifting sand patches that softly bury short stretches of convoy road texture
    function getRoadSandDriftMask(nx, nz) {
      const n =
        Math.sin(nx * 0.023 + nz * 0.017 + 0.8) * 0.5 +
        Math.cos(nx * 0.039 - nz * 0.029 - 0.5) * 0.35 +
        Math.sin((nx - nz) * 0.014) * 0.25;
      return smoothstep(0.18, 0.72, n);
    }

    // Winding West Wadi centerline X coordinate as a function of normalized Z
    function getWadiCenterX(nz) {
      return -262 + Math.sin(nz * 0.0086 + 0.4) * 44 + Math.cos(nz * 0.0155 - 0.9) * 18;
    }

    // Normalized elliptical distance into a STONE_HILLS massif
    function getHillNormDist(hill, x, z, s) {
      const dx = x - hill.nx * s;
      const dz = z - hill.nz * s;
      const cosY = Math.cos(hill.yaw);
      const sinY = Math.sin(hill.yaw);
      const lx = dx * cosY - dz * sinY;
      const lz = dx * sinY + dz * cosY;
      return Math.hypot(lx / hill.rx, lz / hill.rz);
    }

    // Foothill skirt elevation & scree mask around all 12 stone hills
    function getStoneHillSkirtInfo(x, z, s) {
      let rise = 0;
      let scree = 0;
      for (let i = 0; i < STONE_HILLS.length; i++) {
        const hill = STONE_HILLS[i];
        const nd = getHillNormDist(hill, x, z, s);
        if (nd < 1.38) {
          const skirt = 1.0 - smoothstep(0.84, 1.38, nd);
          const r = skirt * skirt * (hill.height * 0.24);
          if (r > rise) rise = r;
          const sc = 1.0 - smoothstep(0.86, 1.32, nd);
          if (sc > scree) scree = sc;
        }
      }
      return { rise, scree };
    }

    // Organic craggy wave along the OUTER-OUTER-EDGE stone wall perimeter (seals full 3600m x 3600m terrain)
    function getOuterWallWave(coord, sideIdx) {
      return (
        Math.sin(coord * 0.0048 + sideIdx * 1.9) * 34 +
        Math.cos(coord * 0.0112 - sideIdx * 1.1) * 18 +
        Math.sin(coord * 0.0235 + sideIdx * 2.7) * 8
      );
    }

    // Factory creating the reusable, side-effect-free DesertMap module
    function createDesertMapModule() {
      let activeConfig = MAP_CONFIG.Classic;
      let activeTier = 'high';
      let activeSpawnPreset = 'north_vs_south';
      let mapRoot = null;
      let terrainMesh = null;
      let dustPoints = null;
      let radarDishGroup = null;

      const ownedGeos = [];
      const ownedMats = [];
      const ownedTexs = [];
      const destructibles = [];
      const activeFx = [];
      const lodGroups = [];

      // Spatial hash grid for fast O(1) static obstacle collision queries
      const CELL_SIZE = 32;
      const blockerGrid = new Map();
      const allStaticBlockers = [];
      let spawnZones = [];

      // Telemetry snapshot read by the F3 HUD
      const stats = {
        rockPropCount: 0,
        foliageCount: 0,
        within100m: 0,
        outside100m: 0
      };

      function getScale() {
        return activeConfig.playableSize / 1000;
      }

      function trackGeo(g) { ownedGeos.push(g); return g; }
      function trackMat(m) { ownedMats.push(m); return m; }
      function trackTex(t) { ownedTexs.push(t); return t; }

      // Register a circle or oriented-box static blocker in the spatial hash
      function registerStaticBlocker(b) {
        allStaticBlockers.push(b);
        const r = b.radius ? b.radius : Math.hypot(b.hw, b.hd);
        const minCx = Math.floor((b.x - r) / CELL_SIZE);
        const maxCx = Math.floor((b.x + r) / CELL_SIZE);
        const minCz = Math.floor((b.z - r) / CELL_SIZE);
        const maxCz = Math.floor((b.z + r) / CELL_SIZE);
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const key = `${cx},${cz}`;
            if (!blockerGrid.has(key)) blockerGrid.set(key, []);
            blockerGrid.get(key).push(b);
          }
        }
      }

      // Check if point (x, z) is outside the inner toe of the outer-outer-edge stone wall
      function isOutsideStoneWall(x, z, radius = 0) {
        const halfVista = activeConfig.vistaSize * 0.5;
        const innerBase = halfVista - 118;
        const limitEast  = innerBase + getOuterWallWave(z, 1) - radius;
        const limitWest  = -(innerBase + getOuterWallWave(z, 3) - radius);
        const limitSouth = innerBase + getOuterWallWave(x, 2) - radius;
        const limitNorth = -(innerBase + getOuterWallWave(x, 0) - radius);
        return x > limitEast || x < limitWest || z > limitSouth || z < limitNorth;
      }

      // Check if point lies inside either spawn compound or its galley way corridor
      function isInsideSpawnCompoundOrGalley(x, z, pad = 10) {
        for (let i = 0; i < spawnZones.length; i++) {
          const zc = spawnZones[i];
          const dx = x - zc.cx;
          const dz = zc.cz ? (z - zc.cz) : 0;
          const cosY = Math.cos(zc.yaw);
          const sinY = Math.sin(zc.yaw);
          const lx = dx * cosY - dz * sinY;
          const lz = dx * sinY + dz * cosY;
          if (Math.abs(lx) < zc.hw + pad && lz > -(zc.hd + pad) && lz < (zc.hd + zc.galleyLen + 26 + pad)) {
            return true;
          }
        }
        return false;
      }

      /* -----------------------------------------------------------------------
         EXACT ANALYTICAL TERRAIN HEIGHT & NORMAL
         Used by tanks, 4-point tracks, debris, shells, and InstancedMesh placement
      ----------------------------------------------------------------------- */
      function getTerrainHeight(x, z) {
        const s = getScale();
        const nx = x / s;
        const nz = z / s;

        // 1) Gentle low-relief desert flats (straight open sightlines across the middle — center ridge removed!)
        let h =
          Math.sin(nx * 0.0085 + 0.4) * Math.cos(nz * 0.0072 - 0.5) * 1.15 +
          Math.sin((nx * 0.72 + nz * 0.68) * 0.014 + Math.sin(nz * 0.011) * 1.2) * 0.65 +
          Math.cos(nx * 0.022 - nz * 0.018) * 0.35;

        // 2) Center Lane kept straight & flat (giant central sand dune/ridge spine removed for clean long-range engagements)

        // 3) West Flank: Sunken Dry Wadi (-6m to -8.5m) with 5 smooth vehicle exit ramps
        const wadiCx = getWadiCenterX(nz);
        const wadiDx = Math.abs(nx - wadiCx);
        const wadiSpan = 1.0 - smoothstep(325, 420, Math.abs(nz));
        if (wadiDx < 115 && wadiSpan > 0.001) {
          const wadiWidth = 44 + Math.sin(nz * 0.017) * 8;
          const carve = (1.0 - smoothstep(wadiWidth * 0.45, wadiWidth * 1.48, wadiDx)) * wadiSpan;
          let depth = 7.4 + Math.sin(nz * 0.024 + 1.1) * 1.2;
          // 5 smooth driveable exit ramps out of the sunken dry wadi
          const rampZs = [-305, -165, -8, 175, 305];
          let rampLift = 0;
          for (let r = 0; r < rampZs.length; r++) {
            const rl = Math.exp(-Math.pow((nz - rampZs[r]) / 36, 2));
            if (rl > rampLift) rampLift = rl;
          }
          h -= carve * depth * (1.0 - rampLift * 0.62);
        }

        // 4) East Outpost Flattened Tactical Basin & North Oasis Sunken Damp Pocket
        const dOutpost = Math.hypot(nx - 308, nz - 18);
        if (dOutpost < 110) {
          const blend = 1.0 - smoothstep(48, 108, dOutpost);
          h = THREE.MathUtils.lerp(h, 2.2, blend * 0.92);
        }

        const dOasis = Math.hypot(nx + 158, nz + 286);
        if (dOasis < 68) {
          const ob = 1.0 - smoothstep(14, 65, dOasis);
          h = THREE.MathUtils.lerp(h, -3.4, ob * 0.85);
        }

        // 5) Flatten Pads for Spawn Compounds, Pump Station & South Supply Village
        const pads = [
          { x: 26,  z: -395, r0: 42, r1: 82, y: 2.5 }, // North Spawn
          { x: -14, z:  395, r0: 42, r1: 82, y: 2.5 }, // South Spawn
          { x: -345, z: -345, r0: 42, r1: 82, y: 2.5 }, // Alt NW Spawn
          { x:  345, z:  345, r0: 42, r1: 82, y: 2.5 }, // Alt SE Spawn
          { x: 18,  z: -205, r0: 26, r1: 58, y: 3.2 }, // Pump Station
          { x: -28, z:  212, r0: 28, r1: 60, y: 2.8 }  // South Supply Village
        ];
        for (let i = 0; i < pads.length; i++) {
          const p = pads[i];
          const dp = Math.hypot(nx - p.x, nz - p.z);
          if (dp < p.r1) {
            const pb = 1.0 - smoothstep(p.r0, p.r1, dp);
            h = THREE.MathUtils.lerp(h, p.y, pb * 0.92);
          }
        }

        // 6) Smooth convoy track roadbed grading (keeps main tracks driveable across slopes)
        const roadD = getRoadDistanceNorm(nx, nz);
        if (roadD < 20) {
          const rb = 1.0 - smoothstep(6, 20, roadD);
          h = THREE.MathUtils.lerp(h, h * 0.88 + 0.6, rb * 0.35);
        }

        // 7) Rich Sculpted Outer Desert Hills, Rolling Dune Ridges, Dry Valleys & Foothill Skirts
        const outerDist = Math.max(Math.abs(nx), Math.abs(nz));
        const halfVista = activeConfig.vistaSize * 0.5;
        const edgeDist = Math.max(Math.abs(x), Math.abs(z));
        if (outerDist > 480) {
          const outerMask = smoothstep(480, 680, outerDist) * (1.0 - smoothstep(halfVista - 280, halfVista - 80, edgeDist));
          const broadHills =
            Math.sin(nx * 0.0052 + 0.6) * Math.cos(nz * 0.0049 - 0.8) * 14.5 +
            Math.sin((nx * 0.68 - nz * 0.73) * 0.0078 + 1.4) * 10.5;
          const ridgeCrests =
            Math.pow(Math.abs(Math.sin(nx * 0.0085 + nz * 0.0064 + 0.3)), 1.55) * 15.0 +
            Math.cos(nx * 0.0155 - nz * 0.0138) * 4.8;
          const dryWash = -Math.exp(-Math.pow(Math.sin(nx * 0.0042 + nz * 0.0058), 2) * 18.0) * 6.5;
          h += (Math.max(-4.0, broadHills + ridgeCrests * 0.78 + dryWash) + 5.0) * outerMask;
        }

        // Flatten small tactical pads under the 6 outer desert landmarks so structures sit cleanly
        for (let i = 0; i < OUTER_LANDMARKS.length; i++) {
          const lm = OUTER_LANDMARKS[i];
          const dLm = Math.hypot(nx - lm.nx, nz - lm.nz);
          if (dLm < lm.radius * 1.45) {
            const padBlend = 1.0 - smoothstep(lm.radius * 0.55, lm.radius * 1.4, dLm);
            h = THREE.MathUtils.lerp(h, 6.2, padBlend * 0.88);
          }
        }

        if (edgeDist > halfVista - 280) {
          const edgeRamp = smoothstep(halfVista - 280, halfVista - 40, edgeDist);
          h += edgeRamp * edgeRamp * 22.0;
        }
        const hillSkirt = getStoneHillSkirtInfo(x, z, s);
        h += hillSkirt.rise;

        return h;
      }

      // Finite-difference surface normal for slope tilt, gravity & shading
      function getTerrainNormal(x, z) {
        const eps = 1.1;
        const hL = getTerrainHeight(x - eps, z);
        const hR = getTerrainHeight(x + eps, z);
        const hD = getTerrainHeight(x, z - eps);
        const hU = getTerrainHeight(x, z + eps);
        return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
      }

      /* -----------------------------------------------------------------------
         SURFACE PHYSICS HOOK: getSurfaceType(x, z)
      ----------------------------------------------------------------------- */
      function getSurfaceType(x, z) {
        const s = getScale();
        const nx = x / s;
        const nz = z / s;

        // 1) Compacted convoy tracks (unless softly buried by sand drift)
        const roadD = getRoadDistanceNorm(nx, nz);
        if (roadD < 9.5 && getRoadSandDriftMask(nx, nz) < 0.62) {
          return { ...SURFACE_META.compacted_track };
        }

        // 2) Loose silt on deepest sunken West Wadi floor & North Oasis depression
        const wadiDx = Math.abs(nx - getWadiCenterX(nz));
        if ((wadiDx < 26 && Math.abs(nz) < 350) || Math.hypot(nx + 158, nz + 286) < 28) {
          return { ...SURFACE_META.loose_wadi_silt };
        }

        // 3) Hardpan gravel at East Outpost, Spawn Pads, Center Ridge, Pump Station, Supply Village & Outer Landmarks
        const h = getTerrainHeight(x, z);
        if (
          Math.hypot(nx - 308, nz - 18) < 62 ||
          Math.hypot(nx - 18, nz + 205) < 42 ||
          Math.hypot(nx + 28, nz - 212) < 44 ||
          isInsideSpawnCompoundOrGalley(x, z, 6) ||
          h > 8.5
        ) {
          return { ...SURFACE_META.hardpan_gravel };
        }
        for (let i = 0; i < OUTER_LANDMARKS.length; i++) {
          const lm = OUTER_LANDMARKS[i];
          if (Math.hypot(nx - lm.nx, nz - lm.nz) < lm.radius) {
            return { ...SURFACE_META.hardpan_gravel };
          }
        }

        // 4) Default open desert sand dunes
        return { ...SURFACE_META.sand_dune };
      }

      /* -----------------------------------------------------------------------
         COLLISION HOOK: isPositionBlocked(x, z, radius)
         Updates immediately when mudbrick walls or fuel depots are destroyed!
      ----------------------------------------------------------------------- */
      function isPositionBlocked(x, z, radius = 2.2) {
        const s = getScale();

        // 1) Outer-Outer-Edge Wall of Stones encloses entire 3600m desert so players never fall off
        if (isOutsideStoneWall(x, z, radius)) {
          return true;
        }

        // 1b) Steep rocky cores of all massive inner & outer stone hills
        for (let i = 0; i < STONE_HILLS.length; i++) {
          const limit = STONE_HILLS[i].outer ? 0.84 : 0.88;
          if (getHillNormDist(STONE_HILLS[i], x, z, s) < limit) {
            return true;
          }
        }

        // 2) Spatial-hashed static blockers (boulders, palms, buildings, fenced spawn walls, baffles)
        const minCx = Math.floor((x - radius - 16) / CELL_SIZE);
        const maxCx = Math.floor((x + radius + 16) / CELL_SIZE);
        const minCz = Math.floor((z - radius - 16) / CELL_SIZE);
        const maxCz = Math.floor((z + radius + 16) / CELL_SIZE);

        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const list = blockerGrid.get(`${cx},${cz}`);
            if (!list) continue;
            for (let i = 0; i < list.length; i++) {
              const b = list[i];
              if (b.radius !== undefined) {
                const dx = x - b.x, dz = z - b.z;
                const rr = b.radius + radius;
                if (dx * dx + dz * dz < rr * rr) return true;
              } else {
                const dx = x - b.x, dz = z - b.z;
                const c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
                const lx = dx * c - dz * sn;
                const lz = dx * sn + dz * c;
                if (Math.abs(lx) < b.hw + radius && Math.abs(lz) < b.hd + radius) return true;
              }
            }
          }
        }

        // 3) Live intact destructibles (mudbrick walls & fuel depots stop blocking once destroyed)
        for (let i = 0; i < destructibles.length; i++) {
          const d = destructibles[i];
          if (d.destroyed || !d.blocksMovement) continue;
          const dx = x - d.position.x;
          const dz = z - d.position.z;
          const c = Math.cos(d.yaw), sn = Math.sin(d.yaw);
          const lx = dx * c - dz * sn;
          const lz = dx * sn + dz * c;
          if (Math.abs(lx) < d.hw + radius && Math.abs(lz) < d.hd + radius) return true;
        }

        return false;
      }

      /* -----------------------------------------------------------------------
         SPAWN DEFINITIONS (2 Fenced High-Wall Spawn Compounds with 10 slots each)
      ----------------------------------------------------------------------- */
      function buildSpawnData() {
        const s = getScale();

        function makeTeamSlots(cx, cz, yaw) {
          const slots = [];
          const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
          const colOrder = [0, -1, 1, -2, 2];
          const rowZ = [10, -4];
          for (let i = 0; i < 10; i++) {
            const row = Math.floor(i / 5);
            const col = colOrder[i % 5];
            const lx = col * 8.5;
            const lz = rowZ[row];
            const wx = cx + lx * cosY + lz * sinY;
            const wz = cz - lx * sinY + lz * cosY;
            slots.push({ x: wx, y: getTerrainHeight(wx, wz), z: wz, yaw });
          }
          return slots;
        }

        const nCx = 26 * s,  nCz = -395 * s, nYaw = 0;
        const sCx = -14 * s, sCz =  395 * s, sYaw = Math.PI;

        const nwCx = -345 * s, nwCz = -345 * s, nwYaw = Math.PI * 0.25;
        const seCx =  345 * s, seCz =  345 * s, seYaw = -Math.PI * 0.75;

        return {
          north_vs_south: {
            name: 'North vs South',
            teamA: { label: 'North Compound', center: { x: nCx, z: nCz }, yaw: nYaw, slots: makeTeamSlots(nCx, nCz, nYaw) },
            teamB: { label: 'South Compound', center: { x: sCx, z: sCz }, yaw: sYaw, slots: makeTeamSlots(sCx, sCz, sYaw) }
          },
          ridge_vs_outpost: {
            name: 'NW vs SE',
            teamA: { label: 'NW Compound', center: { x: nwCx, z: nwCz }, yaw: nwYaw, slots: makeTeamSlots(nwCx, nwCz, nwYaw) },
            teamB: { label: 'SE Compound', center: { x: seCx, z: seCz }, yaw: seYaw, slots: makeTeamSlots(seCx, seCz, seYaw) }
          }
        };
      }

      /* -----------------------------------------------------------------------
         TERRAIN MESH & PROCEDURAL DESERT MACRO DETAIL TEXTURE
      ----------------------------------------------------------------------- */
      function createTerrainDetailTexture() {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const rng = createRng(4049);

        ctx.fillStyle = '#dcd4c4';
        ctx.fillRect(0, 0, size, size);

        // Subtle wind-sculpted sand ripples
        for (let y = 0; y < size; y += 4) {
          const wave = Math.sin(y * 0.22) * 10;
          const v = Math.floor(214 + wave);
          ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
          ctx.fillRect(0, y, size, 3);
        }

        // Irregular desert gravel & ochre patches to eliminate tiling
        for (let i = 0; i < 260; i++) {
          const x = rng() * size, y = rng() * size;
          const r = 10 + rng() * 34;
          const g = ctx.createRadialGradient(x, y, 2, x, y, r);
          const dark = rng() > 0.5;
          g.addColorStop(0, dark ? 'rgba(135,105,72,0.12)' : 'rgba(255,246,225,0.12)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }

        // Fine mineral grit
        for (let i = 0; i < 9000; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,248,232,0.14)' : 'rgba(90,68,45,0.14)';
          ctx.fillRect(rng() * size, rng() * size, 2, 2);
        }

        const tex = trackTex(new THREE.CanvasTexture(canvas));
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(36, 36);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      }

      function buildTerrainMesh(tier) {
        const s = getScale();
        const halfPlay = activeConfig.playableSize * 0.5;
        const halfVista = activeConfig.vistaSize * 0.5;
        const innerN = tier === 'low' ? 112 : activeConfig.innerSegs;
        const outerRings = tier === 'low' ? 24 : activeConfig.outerRings;

        // Build non-uniform 1D coordinates: dense across playable arena, richly tessellated across outer hills
        const coords = [];
        for (let i = outerRings; i >= 1; i--) {
          const f = i / outerRings;
          coords.push(-(halfPlay + Math.pow(f, 1.22) * (halfVista - halfPlay)));
        }
        for (let i = 0; i <= innerN; i++) {
          coords.push(-halfPlay + (i / innerN) * activeConfig.playableSize);
        }
        for (let i = 1; i <= outerRings; i++) {
          const f = i / outerRings;
          coords.push(halfPlay + Math.pow(f, 1.22) * (halfVista - halfPlay));
        }

        const sideN = coords.length;
        const vertCount = sideN * sideN;
        const positions = new Float32Array(vertCount * 3);
        const uvs = new Float32Array(vertCount * 2);
        const colors = new Float32Array(vertCount * 3);

        const cDuneSand   = new THREE.Color(0xdcc292);
        const cHardpan    = new THREE.Color(0xc19c6c);
        const cRoadTrack  = new THREE.Color(0x8c6e4b);
        const cWadiSilt   = new THREE.Color(0xc9b99c);
        const cOasisDamp  = new THREE.Color(0x6e694d);
        const cRedRock    = new THREE.Color(0xa66945);
        const cVistaSalt  = new THREE.Color(0xdfd0b4);
        const tmp = new THREE.Color();

        for (let iz = 0; iz < sideN; iz++) {
          const z = coords[iz];
          for (let ix = 0; ix < sideN; ix++) {
            const x = coords[ix];
            const idx = iz * sideN + ix;
            const y = getTerrainHeight(x, z);

            positions[idx * 3] = x;
            positions[idx * 3 + 1] = y;
            positions[idx * 3 + 2] = z;

            uvs[idx * 2] = (x + halfVista) / activeConfig.vistaSize;
            uvs[idx * 2 + 1] = (z + halfVista) / activeConfig.vistaSize;

            const nx = x / s, nz = z / s;
            const normal = getTerrainNormal(x, z);
            const slope = 1.0 - normal.y;
            const macro = Math.sin(nx * 0.011 + 0.5) * Math.cos(nz * 0.010 - 0.7) * 0.5 + 0.5;
            const duneWave = Math.sin((nx * 0.65 + nz * 0.75) * 0.018) * 0.5 + 0.5;

            // Base blend between wind-rippled dune sand and deeper ochre hardpan gravel
            tmp.copy(cHardpan).lerp(cDuneSand, macro * 0.58 + duneWave * 0.42);

            // Sunken West Wadi chalky dry silt
            const wadiDx = Math.abs(nx - getWadiCenterX(nz));
            const wadiMask = (1.0 - smoothstep(22, 48, wadiDx)) * (1.0 - smoothstep(320, 410, Math.abs(nz)));
            tmp.lerp(cWadiSilt, wadiMask * 0.76);

            // North Oasis damp silt depression
            const oasisMask = 1.0 - smoothstep(12, 44, Math.hypot(nx + 158, nz + 286));
            tmp.lerp(cOasisDamp, oasisMask * 0.78);

            // Convoy roads with subtle dual tire ruts & wind-blown sand drift fade
            const roadD = getRoadDistanceNorm(nx, nz);
            if (roadD < 14) {
              const drift = getRoadSandDriftMask(nx, nz);
              const roadMask = (1.0 - smoothstep(4.5, 13.5, roadD)) * (1.0 - drift * 0.62);
              const rut = Math.exp(-Math.pow((roadD - 2.6) / 1.4, 2)) * 0.25;
              tmp.lerp(cRoadTrack, Math.min(0.88, roadMask * 0.72 + rut * roadMask));
            }

            // Reddish sandstone strata on steep ridge slopes, hill foothill scree & outer stone wall base
            const hillSkirt = getStoneHillSkirtInfo(x, z, s);
            const outerWallScree = smoothstep(halfVista - 260, halfVista - 90, Math.max(Math.abs(x), Math.abs(z)));
            const rockBlend = Math.min(1, smoothstep(0.055, 0.22, slope) * 0.85 + hillSkirt.scree * 0.65 + outerWallScree * 0.55);
            tmp.lerp(cRedRock, rockBlend * 0.72);

            // Outer desert basin keeps rich ochre/dune/rock contrast with only subtle pale dust in flat lowlands
            const outerFade = smoothstep(halfPlay * 1.25, halfVista * 0.90, Math.max(Math.abs(x), Math.abs(z))) * (1.0 - outerWallScree * 0.85) * (1.0 - rockBlend * 0.85);
            tmp.lerp(cVistaSalt, outerFade * 0.22);

            colors[idx * 3] = tmp.r;
            colors[idx * 3 + 1] = tmp.g;
            colors[idx * 3 + 2] = tmp.b;
          }
        }

        const indices = new Uint32Array((sideN - 1) * (sideN - 1) * 6);
        let ptr = 0;
        for (let iz = 0; iz < sideN - 1; iz++) {
          for (let ix = 0; ix < sideN - 1; ix++) {
            const a = iz * sideN + ix;
            const b = a + 1;
            const c = a + sideN;
            const d = c + 1;
            indices[ptr++] = a; indices[ptr++] = c; indices[ptr++] = b;
            indices[ptr++] = b; indices[ptr++] = c; indices[ptr++] = d;
          }
        }

        const geo = trackGeo(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.setIndex(new THREE.BufferAttribute(indices, 1));
        geo.computeVertexNormals();

        const normT = ProceduralPBRCache.normTier(tier);
        const pbrSand = ProceduralPBRCache.getSet('terrain_map3_sand', normT);
        const mat = trackMat(normT === 'extra_low'
          ? new THREE.MeshLambertMaterial({ vertexColors: true })
          : new THREE.MeshStandardMaterial({
              vertexColors: true,
              map: pbrSand ? pbrSand.map : null,
              normalMap: pbrSand ? pbrSand.normalMap : null,
              normalScale: new THREE.Vector2(0.95, 0.95),
              roughnessMap: pbrSand ? pbrSand.roughnessMap : null,
              roughness: 0.92,
              metalness: 0.02
            }));

        const mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        return mesh;
      }

      /* -----------------------------------------------------------------------
         SCULPTED INNER & OUTER SANDSTONE STONE HILLS (Multi-Peak Ridged Massifs)
      ----------------------------------------------------------------------- */
      function buildMassiveStoneHills(tier) {
        const grp = new THREE.Group();
        const s = getScale();
        const isLow = tier === 'low';

        const baseBatches = DesertAssets.getInstancedData('rock_boulder', isLow ? 'low' : 'high');
        const hillMat = trackMat(baseBatches[0].material.clone());
        hillMat.vertexColors = true;
        hillMat.color.setHex(0xffffff);
        hillMat.roughness = 0.94;
        hillMat.metalness = 0.0;
        hillMat.side = THREE.FrontSide;
        hillMat.needsUpdate = true;

        const cTerracotta = new THREE.Color(0xa96b47);
        const cSandstone  = new THREE.Color(0xc99c6d);
        const cDustyTan   = new THREE.Color(0xdcc7a1);
        const cShale      = new THREE.Color(0xbcb09a);
        const cCrevice    = new THREE.Color(0x6e4a32);
        const tmp = new THREE.Color();

        for (let hi = 0; hi < STONE_HILLS.length; hi++) {
          const hill = STONE_HILLS[hi];
          const angSegs = hill.outer
            ? (isLow ? 26 : tier === 'medium' ? 28 : 48)
            : (isLow ? 34 : tier === 'medium' ? 38 : 64);
          const radRings = hill.outer
            ? (isLow ? 10 : tier === 'medium' ? 11 : 20)
            : (isLow ? 14 : tier === 'medium' ? 15 : 28);
          const cx = hill.nx * s;
          const cz = hill.nz * s;
          const cosY = Math.cos(hill.yaw);
          const sinY = Math.sin(hill.yaw);

          const verts = [];
          const uvs = [];
          const cols = [];
          const indices = [];

          for (let ri = 0; ri <= radRings; ri++) {
            const rf = ri / radRings; // 0 = summit center, 1 = outer skirt
            const apexFade = smoothstep(0.0, 0.12, rf);

            for (let ai = 0; ai <= angSegs; ai++) {
              const af = ai / angSegs;
              const ang = af * Math.PI * 2;

              // Organic angular crag outline
              const cragR = 1.0 + apexFade * (
                Math.sin(ang * 3 + hill.seed * 0.1) * 0.12 +
                Math.cos(ang * 5 - hill.seed * 0.07) * 0.08 +
                Math.sin(ang * 9 + hill.seed * 0.2) * 0.04
              );

              const ux = Math.cos(ang) * rf * cragR;
              const uz = Math.sin(ang) * rf * cragR;

              const lx = ux * hill.rx * 1.12;
              const lz = uz * hill.rz * 1.12;
              const wx = cx + lx * cosY + lz * sinY;
              const wz = cz - lx * sinY + lz * cosY;

              // Multi-peak sculpted sandstone height profile
              let peakEnv = 0;
              for (let p = 0; p < hill.peaks.length; p++) {
                const pk = hill.peaks[p];
                const pd = Math.hypot(ux - pk.ox, uz - pk.oz) / pk.r;
                const bell = Math.exp(-pd * pd * 1.55) * pk.h;
                if (bell > peakEnv) peakEnv = bell;
              }
              const edgeFade = 1.0 - smoothstep(0.66, 1.0, rf);
              const ridged = ridgedRockNoise(wx * 0.015, rf * 2.5, wz * 0.015, hill.seed) * 0.16 * apexFade;
              const strata = Math.sin(peakEnv * 11.0 + Math.sin(ang * 3) * 0.6) * 0.032 * apexFade;
              const gully = (1.0 - Math.abs(Math.sin(ang * 8 + hill.seed))) * 0.065 * apexFade * smoothstep(0.15, 0.75, rf);

              const groundY = getTerrainHeight(wx, wz);
              const elev = Math.max(0, (peakEnv + ridged + strata - gully) * edgeFade) * hill.height;
              const sink = ri === radRings ? -5.0 : -1.2 * (1.0 - edgeFade);
              const wy = groundY + elev + sink;

              verts.push(wx, wy, wz);
              uvs.push(af * 8, rf * 5);

              // Vertex-colored sedimentary sandstone blending
              const hNorm = Math.min(1, elev / Math.max(1, hill.height));
              const patch = rockNoise(wx * 0.014, wy * 0.02, wz * 0.014, hill.seed + 19) * 0.5 + 0.5;
              tmp.copy(cTerracotta).lerp(cSandstone, patch * 0.62 + hNorm * 0.38);
              tmp.lerp(cShale, smoothstep(0.55, 0.92, Math.sin(wy * 0.14 + patch * 2.4)) * 0.36);
              tmp.lerp(cCrevice, gully * 2.8);
              tmp.lerp(cDustyTan, (1.0 - smoothstep(0.0, 0.24, hNorm)) * 0.68);
              cols.push(tmp.r, tmp.g, tmp.b);
            }
          }

          // Mathematically verified outward/upward (+Y) winding for clockwise XZ polar grid
          const stride = angSegs + 1;
          for (let ri = 0; ri < radRings; ri++) {
            for (let ai = 0; ai < angSegs; ai++) {
              const a = ri * stride + ai;
              const b = a + 1;
              const c = (ri + 1) * stride + ai;
              const d = c + 1;
              indices.push(a, b, c, b, d, c);
            }
          }

          const geo = trackGeo(new THREE.BufferGeometry());
          geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
          geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
          geo.setIndex(indices);
          geo.computeVertexNormals();

          const mesh = new THREE.Mesh(geo, hillMat);
          mesh.name = hill.name;
          mesh.castShadow = !hill.outer;
          mesh.receiveShadow = true;
          grp.add(mesh);
        }

        return grp;
      }

      /* -----------------------------------------------------------------------
         OUTER-OUTER-EDGE CONTINUOUS WALL OF STONES (Seals full 3600m terrain rim)
      ----------------------------------------------------------------------- */
      function buildOuterStoneWall(tier) {
        const halfVista = activeConfig.vistaSize * 0.5;
        const innerBase = halfVista - 118;
        const segsPerSide = tier === 'low' ? 28 : 44;

        // Build clockwise square-hugging perimeter path along all 4 outer edges
        const ringPts = [];
        for (let side = 0; side < 4; side++) {
          for (let i = 0; i < segsPerSide; i++) {
            const u = i / segsPerSide;
            const span = -innerBase + u * (innerBase * 2);
            let x = 0, z = 0, ox = 0, oz = 0;
            if (side === 0) { // North edge (-Z), moving +X
              x = span; z = -(innerBase + getOuterWallWave(span, 0)); ox = 0; oz = -1;
            } else if (side === 1) { // East edge (+X), moving +Z
              x = innerBase + getOuterWallWave(span, 1); z = span; ox = 1; oz = 0;
            } else if (side === 2) { // South edge (+Z), moving -X
              x = -span; z = innerBase + getOuterWallWave(-span, 2); ox = 0; oz = 1;
            } else { // West edge (-X), moving -Z
              x = -(innerBase + getOuterWallWave(-span, 3)); z = -span; ox = -1; oz = 0;
            }
            ringPts.push({ x, z, ox, oz });
          }
        }
        ringPts.push(ringPts[0]);

        // Cross-section profile from inner talus toe -> steep cliff -> broad jagged crest -> outer sealing skirt
        const profile = [
          { off: -36, hMul: 0.00, sink: -4.0 },
          { off:  -8, hMul: 0.34, sink:  0.0 },
          { off:  24, hMul: 0.86, sink:  0.0 },
          { off:  58, hMul: 1.00, sink:  0.0 },
          { off: 112, hMul: 0.82, sink:  0.0 },
          { off: 185, hMul: 0.14, sink: -22.0 }
        ];

        const verts = [];
        const uvs = [];
        const cols = [];
        const indices = [];

        const cTerracotta = new THREE.Color(0xa66946);
        const cSandstone  = new THREE.Color(0xc89b6b);
        const cDustyTan   = new THREE.Color(0xdac49c);
        const cShale      = new THREE.Color(0xb8aa92);
        const tmp = new THREE.Color();

        const pCount = profile.length;
        const rCount = ringPts.length;

        for (let i = 0; i < rCount; i++) {
          const pt = ringPts[i];
          const uAlong = i / (rCount - 1);
          const wallH = 104 +
            Math.sin(uAlong * Math.PI * 16 + 0.4) * 28 +
            Math.cos(uAlong * Math.PI * 30 - 1.1) * 18 +
            Math.sin(uAlong * Math.PI * 52) * 10;

          for (let p = 0; p < pCount; p++) {
            const pf = profile[p];
            const jitter = (p > 0 && p < pCount - 1) ? rockNoise(pt.x * 0.012, p * 1.4, pt.z * 0.012, 55) * 16 : 0;
            const distOut = pf.off + jitter;

            // Smooth corner expansion near +/-halfVista
            const wx = pt.x + pt.ox * distOut;
            const wz = pt.z + pt.oz * distOut;
            const clampedX = THREE.MathUtils.clamp(wx, -halfVista + 2, halfVista - 2);
            const clampedZ = THREE.MathUtils.clamp(wz, -halfVista + 2, halfVista - 2);
            const baseY = getTerrainHeight(clampedX, clampedZ);
            const wy = baseY + wallH * pf.hMul + pf.sink;

            verts.push(wx, wy, wz);
            uvs.push(uAlong * 96, p / (pCount - 1) * 3);

            const patch = rockNoise(wx * 0.008, wy * 0.015, wz * 0.008, 83) * 0.5 + 0.5;
            tmp.copy(cTerracotta).lerp(cSandstone, patch * 0.6 + pf.hMul * 0.4);
            tmp.lerp(cShale, smoothstep(0.6, 0.95, pf.hMul) * 0.35);
            tmp.lerp(cDustyTan, (1.0 - smoothstep(0.0, 0.3, pf.hMul)) * 0.65);
            cols.push(tmp.r, tmp.g, tmp.b);
          }
        }

        // Verified upward/inward winding for clockwise ring `i` and inner-to-outer profile `p`
        for (let i = 0; i < rCount - 1; i++) {
          for (let p = 0; p < pCount - 1; p++) {
            const v00 = i * pCount + p;
            const v10 = (i + 1) * pCount + p;
            const v01 = v00 + 1;
            const v11 = v10 + 1;
            indices.push(v00, v10, v01, v10, v11, v01);
          }
        }

        const geo = trackGeo(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        geo.setIndex(indices);
        geo.computeVertexNormals();

        const baseBatches = DesertAssets.getInstancedData('rock_boulder', tier === 'low' ? 'low' : 'high');
        const wallMat = trackMat(baseBatches[0].material.clone());
        wallMat.vertexColors = true;
        wallMat.color.setHex(0xffffff);
        wallMat.roughness = 0.95;
        wallMat.metalness = 0.0;
        wallMat.needsUpdate = true;

        const mesh = new THREE.Mesh(geo, wallMat);
        mesh.name = 'Outer_Outer_Stone_Wall';
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        return mesh;
      }

      /* -----------------------------------------------------------------------
         DESTRUCTIBLE ASSETS & VFX (Mudbrick Walls, Metal Sheds, Fuel Depots)
      ----------------------------------------------------------------------- */
      function spawnDustBurst(pos, colorHex = 0xd2b38a, count = 18, speed = 7.5, life = 1.45, scale = 1.2) {
        const grp = new THREE.Group();
        const geo = new THREE.IcosahedronGeometry(0.42 * scale, 0);
        const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78, depthWrite: false });
        const parts = [];
        for (let i = 0; i < count; i++) {
          const m = new THREE.Mesh(geo, mat);
          m.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.3 + Math.random() * 1.1, (Math.random() - 0.5) * 1.4));
          const a = Math.random() * Math.PI * 2;
          const sp = speed * (0.35 + Math.random() * 0.75);
          grp.add(m);
          parts.push({ mesh: m, vx: Math.cos(a) * sp, vy: speed * (0.45 + Math.random() * 0.85), vz: Math.sin(a) * sp });
        }
        mapRoot.add(grp);
        activeFx.push({ group: grp, geo, mat, parts, age: 0, life, rise: colorHex === 0x2a2724 });
      }

      function addDestructibleProp(assetId, x, z, yaw, tier) {
        const y = getTerrainHeight(x, z);
        const container = new THREE.Group();
        container.position.set(x, y, z);
        container.rotation.y = yaw;

        const intactMesh = DesertAssets.createAsset(assetId, tier);
        container.add(intactMesh);
        mapRoot.add(container);

        const meta = DesertAssets.getColliderMeta(assetId);
        const rec = {
          id: `${assetId}_${destructibles.length + 1}`,
          assetId,
          position: new THREE.Vector3(x, y, z),
          yaw,
          hw: meta.width * 0.52,
          hd: meta.depth * 0.52,
          hp: assetId === 'fuel_depot' ? 50 : assetId === 'metal_shed' ? 40 : 100,
          maxHp: assetId === 'fuel_depot' ? 50 : assetId === 'metal_shed' ? 40 : 100,
          destructible: true,
          penetrable: Boolean(meta.penetrable),
          flammable: Boolean(meta.flammable),
          blocksMovement: assetId !== 'metal_shed',
          destroyed: false,
          container,
          intactMesh,
          rubbleMesh: null,
          damage(amount = 100, cause = 'shell') {
            if (this.destroyed) return false;
            this.hp -= amount;
            if (this.assetId === 'metal_shed') {
              spawnDustBurst(this.position.clone().add(new THREE.Vector3(0, 1.9, 0)), 0xffcc55, 16, 11.0, 0.75, 0.45);
            }
            if (this.hp <= 0) {
              this.destroy(cause);
              return true;
            }
            return false;
          },
          destroy() {
            if (this.destroyed) return;
            this.destroyed = true;
            this.blocksMovement = false;
            this.intactMesh.visible = false;

            if (!this.rubbleMesh) {
              const rg = new THREE.Group();
              const rng = createRng(Math.abs(Math.floor(x * 13 + z * 7)) + 11);
              if (this.assetId === 'mudbrick_wall') {
                const matR = trackMat(new THREE.MeshStandardMaterial({ color: 0xb68d62, roughness: 0.96 }));
                for (let k = 0; k < 12; k++) {
                  const b = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45 + rng() * 0.55, 0.22 + rng() * 0.25, 0.35 + rng() * 0.45)), matR);
                  b.position.set((rng() - 0.5) * 3.6, 0.14 + rng() * 0.16, (rng() - 0.5) * 1.4);
                  b.rotation.set(rng() * 0.6, rng() * Math.PI, rng() * 0.6);
                  b.receiveShadow = true;
                  rg.add(b);
                }
                spawnDustBurst(this.position, 0xd4b68c, 22, 7.5, 1.5, 1.4);
              } else if (this.assetId === 'metal_shed') {
                const matM = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f6860, roughness: 0.72, metalness: 0.52 }));
                const bent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.0, 0.08, 2.8)), matM);
                bent.position.set(0.3, 0.35, 0.2);
                bent.rotation.set(0.18, 0.15, -0.22);
                rg.add(bent);
                spawnDustBurst(this.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 0xffc64b, 20, 11.5, 0.95, 0.55);
              } else if (this.assetId === 'fuel_depot') {
                const matC = trackMat(new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.92 }));
                const scorch = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.4, 2.6, 0.08, 14)), matC);
                scorch.position.y = 0.04;
                rg.add(scorch);
                spawnDustBurst(this.position.clone().add(new THREE.Vector3(0, 0.8, 0)), 0xff7b1c, 24, 13.5, 1.15, 1.6);
                spawnDustBurst(this.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 0x2a2724, 24, 6.2, 3.2, 2.1);

                // Chain blast nearby fuel depots within 9 meters
                for (let j = 0; j < destructibles.length; j++) {
                  const other = destructibles[j];
                  if (other !== this && !other.destroyed && other.flammable) {
                    if (other.position.distanceTo(this.position) < 9.5) {
                      other.destroy('chain_blast');
                    }
                  }
                }
              }
              this.rubbleMesh = rg;
              this.container.add(rg);
            }
            this.rubbleMesh.visible = true;
          },
          reset() {
            this.hp = this.maxHp;
            this.destroyed = false;
            this.blocksMovement = this.assetId !== 'metal_shed';
            this.intactMesh.visible = true;
            if (this.rubbleMesh) this.rubbleMesh.visible = false;
          }
        };

        destructibles.push(rec);
        return rec;
      }

      /* -----------------------------------------------------------------------
         FENCED HIGH-WALL TANK SPAWN COMPOUNDS WITH GALLEY WAY ENTRANCES
      ----------------------------------------------------------------------- */
      function createChainLinkTexture() {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, size, size);
        ctx.strokeStyle = 'rgba(215, 222, 226, 0.82)';
        ctx.lineWidth = 3;
        const step = 16;
        for (let i = -size; i < size * 2; i += step) {
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + size, size); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(i + size, 0); ctx.lineTo(i, size); ctx.stroke();
        }
        const tex = trackTex(new THREE.CanvasTexture(canvas));
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(8, 2);
        return tex;
      }

      function buildFencedSpawnCompound(cx, cz, yaw, tier) {
        // Open Desert Staging Area — NO enclosing box walls, chain-link fences, or chokepoint galley corridors!
        const grp = new THREE.Group();
        const halfW = 34;
        const halfD = 28;
        spawnZones.push({ cx, cz, yaw, hw: halfW, hd: halfD, galleyLen: 0 });

        const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
        function toWorld(lx, lz) {
          return { x: cx + lx * cosY + lz * sinY, z: cz - lx * sinY + lz * cosY };
        }

        // Keep only one low supply shelter tucked well behind the spawn slots so tanks can deploy freely in every direction
        const sp = toWorld(-26, -24);
        const sy = getTerrainHeight(sp.x, sp.z);
        const shed = DesertAssets.createAsset('metal_shed', tier === 'ultra' ? 'high' : tier);
        shed.position.set(sp.x, sy, sp.z);
        shed.rotation.y = yaw;
        grp.add(shed);

        return grp;
      }

      let spawnDecorGroup = null;
      function rebuildSpawnDecor(presetKey) {
        activeSpawnPreset = presetKey;
        if (spawnDecorGroup) {
          mapRoot.remove(spawnDecorGroup);
          spawnDecorGroup = null;
        }
        const sp = buildSpawnData()[presetKey];
        spawnDecorGroup = new THREE.Group();
        spawnDecorGroup.add(buildFencedSpawnCompound(sp.teamA.center.x, sp.teamA.center.z, sp.teamA.yaw, activeTier));
        spawnDecorGroup.add(buildFencedSpawnCompound(sp.teamB.center.x, sp.teamB.center.z, sp.teamB.yaw, activeTier));
        mapRoot.add(spawnDecorGroup);
      }

      /* -----------------------------------------------------------------------
         EAST OUTPOST (DESTRUCTIBLE COMPOUND + RADAR MAST) & REGIONAL LANDMARKS
      ----------------------------------------------------------------------- */
      function buildEastOutpost(tier) {
        const grp = new THREE.Group();
        const s = getScale();
        const cx = 308 * s, cz = 18 * s;

        // Destructible mudbrick perimeter courtyard walls (10 sections)
        const wallSpecs = [
          [-26, -24, 0], [-14, -24, 0], [10, -24, 0], [24, -24, 0],
          [-28,  -8, Math.PI * 0.5], [-28, 14, Math.PI * 0.5],
          [ 28, -10, Math.PI * 0.5], [ 28, 12, Math.PI * 0.5],
          [-16,  26, 0], [16, 26, 0]
        ];
        for (const [ox, oz, ry] of wallSpecs) {
          addDestructibleProp('mudbrick_wall', cx + ox, cz + oz, ry, tier);
        }

        // Penetrable corrugated metal awnings (4)
        addDestructibleProp('metal_shed', cx - 14, cz - 10, 0.1, tier);
        addDestructibleProp('metal_shed', cx + 14, cz - 8, -0.2, tier);
        addDestructibleProp('metal_shed', cx - 12, cz + 14, Math.PI * 0.5, tier);
        addDestructibleProp('metal_shed', cx + 12, cz + 15, 0.0, tier);

        // Volatile explosive fuel depot racks (6, clustered for chain blasts)
        addDestructibleProp('fuel_depot', cx - 4, cz - 14, 0.2, tier);
        addDestructibleProp('fuel_depot', cx + 1, cz - 13, 0.1, tier);
        addDestructibleProp('fuel_depot', cx + 18, cz + 4, 1.4, tier);
        addDestructibleProp('fuel_depot', cx + 17, cz + 9, 1.6, tier);
        addDestructibleProp('fuel_depot', cx - 18, cz + 2, -0.4, tier);
        addDestructibleProp('fuel_depot', cx - 17, cz + 7, 0.3, tier);

        // Concrete Barracks Block & 24m Rotating Radar Relay Tower Landmark (with detailed PBR concrete, roof parapet, windows & steel collar)
        const matConc  = trackMat(createDesertInfraMat('concrete', 0xa69d8e, 0.90, 0.06));
        const matSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0x56595c, roughness: 0.52, metalness: 0.62 }));
        const matTrim  = trackMat(new THREE.MeshStandardMaterial({ color: 0x6f685c, roughness: 0.88, metalness: 0.12 }));

        const bY = getTerrainHeight(cx + 2, cz - 2);
        const barracks = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 5.4, 11)), matConc);
        barracks.position.set(cx + 2, bY + 2.5, cz - 2);
        barracks.castShadow = true; barracks.receiveShadow = true;
        grp.add(barracks);
        const bRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16.6, 0.55, 11.6)), matTrim);
        bRoof.position.set(cx + 2, bY + 5.35, cz - 2);
        bRoof.castShadow = true; bRoof.receiveShadow = true;
        const bAc = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.1, 2.0)), matSteel);
        bAc.position.set(cx - 2.5, bY + 6.0, cz - 3.2);
        bAc.castShadow = false;
        grp.add(bRoof, bAc);
        registerStaticBlocker({ x: cx + 2, z: cz - 2, hw: 8.2, hd: 5.7, yaw: 0 });

        const rx = cx + 22, rz = cz - 18;
        const ry = getTerrainHeight(rx, rz);
        const mastBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.5, 4.2, 5.5)), matConc);
        mastBase.position.set(rx, ry + 2.0, rz);
        mastBase.castShadow = true; mastBase.receiveShadow = true;
        grp.add(mastBase);
        registerStaticBlocker({ x: rx, z: rz, radius: 3.6 });

        const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.95, 1.85, 22, 10)), matConc);
        mast.position.set(rx, ry + 14.0, rz);
        mast.castShadow = true;
        grp.add(mast);

        radarDishGroup = new THREE.Group();
        radarDishGroup.position.set(rx, ry + 25.2, rz);
        const dish = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 2.2, 0.55)), matSteel);
        dish.castShadow = true;
        radarDishGroup.add(dish);
        grp.add(radarDishGroup);

        // Regional Landmarks: Center Pass Arch, North Oasis Ruined Well, SW Convoy Ruin
        grp.add(buildCenterPassArch(s));
        grp.add(buildNorthOasisRuins(s));
        grp.add(buildSouthWestConvoyRuin(s));

        return grp;
      }

      // Shared procedural PBR textures for Desert Map 3 buildings, industrial tanks & stratified sandstone rock
      function createDesertInfraMat(kind, baseHex, roughness = 0.90, metalness = 0.06) {
        const c = document.createElement('canvas'); c.width = 256; c.height = 256;
        const ctx = c.getContext('2d');
        const rng = createRng(kind === 'sandstone' ? 401 : (kind === 'adobe' ? 402 : (kind === 'tank' ? 403 : 404)));
        ctx.fillStyle = '#' + new THREE.Color(baseHex).getHexString();
        ctx.fillRect(0, 0, 256, 256);
        if (kind === 'sandstone') {
          // Horizontal stratified desert sandstone layers + vertical fissures
          for (let y = 0; y < 256; y += 6) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,222,180,0.16)' : 'rgba(92,52,28,0.22)';
            ctx.fillRect(0, y, 256, 3 + rng() * 5);
          }
          ctx.strokeStyle = 'rgba(54,30,16,0.34)'; ctx.lineWidth = 2;
          for (let i = 0; i < 18; i++) {
            const x = rng() * 256;
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rng() - 0.5) * 28, 256); ctx.stroke();
          }
        } else if (kind === 'tank') {
          // Industrial riveted plate seams, subtle rust streaks & hazard band
          ctx.strokeStyle = 'rgba(42,40,38,0.34)'; ctx.lineWidth = 2;
          for (let y = 32; y < 256; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke(); }
          for (let x = 64; x < 256; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke(); }
          ctx.fillStyle = 'rgba(138,72,34,0.20)';
          for (let i = 0; i < 16; i++) ctx.fillRect(rng() * 256, rng() * 220, 4 + rng() * 8, 18 + rng() * 44);
          ctx.fillStyle = 'rgba(218,158,36,0.55)'; ctx.fillRect(0, 198, 256, 12);
        } else {
          // Weathered concrete / sun-baked adobe masonry with recessed dark desert windows & weathering streaks
          ctx.fillStyle = 'rgba(72,58,42,0.14)';
          for (let y = 0; y < 256; y += 28) ctx.fillRect(0, y, 256, 3);
          for (let i = 0; i < 1200; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,228,0.08)' : 'rgba(50,38,26,0.10)';
            ctx.fillRect(rng() * 256, rng() * 256, 3, 3);
          }
          // Recessed dark windows / ventilation openings
          for (let row = 0; row < 2; row++) {
            for (let col = 0; col < 3; col++) {
              const wx = 26 + col * 82, wy = 46 + row * 92;
              ctx.fillStyle = '#262320'; ctx.fillRect(wx, wy, 36, 44);
              ctx.fillStyle = 'rgba(165,152,132,0.45)'; ctx.fillRect(wx - 4, wy + 44, 44, 5);
              ctx.fillStyle = 'rgba(42,36,30,0.45)'; ctx.fillRect(wx - 4, wy - 5, 44, 5);
            }
          }
        }
        const tex = trackTex(new THREE.CanvasTexture(c));
        tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        return new THREE.MeshStandardMaterial({ map: tex, roughness, metalness });
      }

      // Natural Stratified Sandstone Arch framing the Center Pass saddle (sculpted rock pillars + talus boulders + layered lintel)
      function buildCenterPassArch(s) {
        const grp = new THREE.Group();
        const ax = -16 * s, az = 10 * s;
        const ay = getTerrainHeight(ax, az);
        const matRock = trackMat(createDesertInfraMat('sandstone', 0xb9855a, 0.94, 0.03));

        const makeSculptedPillar = (px, pz, h, leanZ) => {
          const pGeo = trackGeo(new THREE.CylinderGeometry(3.1, 5.8, h, 10, 6));
          const pos = pGeo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
            const strata = 0.88 + 0.18 * Math.sin(vy * 0.72) + 0.12 * Math.cos(vx * 0.55 + vz * 0.45);
            pos.setXYZ(i, vx * strata, vy, vz * strata);
          }
          pGeo.computeVertexNormals();
          const m = new THREE.Mesh(pGeo, matRock);
          m.position.set(px, ay + h * 0.46, pz);
          m.rotation.z = leanZ;
          m.castShadow = true; m.receiveShadow = true;
          grp.add(m);
          // Stepped rocky talus boulders around pillar base
          for (let b = 0; b < 4; b++) {
            const ang = (b / 4) * Math.PI * 2 + 0.4;
            const bGeo = trackGeo(new THREE.DodecahedronGeometry(2.6 + (b % 2) * 1.1, 1));
            const bm = new THREE.Mesh(bGeo, matRock);
            bm.position.set(px + Math.cos(ang) * 4.4, ay + 1.1, pz + Math.sin(ang) * 4.4);
            bm.scale.set(1.25, 0.68, 1.1);
            bm.castShadow = true; bm.receiveShadow = true;
            grp.add(bm);
          }
        };
        makeSculptedPillar(ax - 17, az, 24, -0.14);
        registerStaticBlocker({ x: ax - 17, z: az, radius: 5.2 });
        makeSculptedPillar(ax + 17, az, 25, 0.14);
        registerStaticBlocker({ x: ax + 17, z: az, radius: 5.4 });

        const spanGeo = trackGeo(new THREE.BoxGeometry(39, 6.4, 8.8, 10, 3, 3));
        const spPos = spanGeo.attributes.position;
        for (let i = 0; i < spPos.count; i++) {
          const vx = spPos.getX(i), vy = spPos.getY(i), vz = spPos.getZ(i);
          const archLift = Math.cos((vx / 20) * Math.PI * 0.5) * 1.4;
          const jag = Math.sin(vx * 0.35 + vz * 0.5) * 0.45;
          spPos.setXYZ(i, vx, vy + archLift + jag * 0.5, vz + jag * 0.6);
        }
        spanGeo.computeVertexNormals();
        const span = new THREE.Mesh(spanGeo, matRock);
        span.position.set(ax, ay + 21.5, az);
        span.castShadow = true; span.receiveShadow = true;
        grp.add(span);

        return grp;
      }

      // North Oasis Ruined Stone Well & Low Compound Walls
      function buildNorthOasisRuins(s) {
        const grp = new THREE.Group();
        const ox = -158 * s, oz = -286 * s;
        const oy = getTerrainHeight(ox, oz);
        const matStone = trackMat(new THREE.MeshStandardMaterial({ color: 0xafa18b, roughness: 0.95 }));
        const well = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 2.9, 1.5, 12, 1, true)), matStone);
        well.position.set(ox, oy + 0.7, oz);
        well.castShadow = false;
        grp.add(well);
        registerStaticBlocker({ x: ox, z: oz, radius: 2.8 });
        return grp;
      }

      // South-West Convoy Ruin (burnt-out bare metal hulls, broken culvert, crates)
      function buildSouthWestConvoyRuin(s) {
        const grp = new THREE.Group();
        const rx = -208 * s, rz = 258 * s;
        const matBurnt = trackMat(new THREE.MeshStandardMaterial({ color: 0x453b36, roughness: 0.82, metalness: 0.45 }));
        const matCrate = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b7e54, roughness: 0.92 }));

        const wrecks = [
          [rx - 8, rz - 6, 0.55],
          [rx + 12, rz + 8, -0.85]
        ];
        for (const [wx, wz, yaw] of wrecks) {
          const wy = getTerrainHeight(wx, wz);
          const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.5, 6.8)), matBurnt);
          hull.position.set(wx, wy + 0.72, wz);
          hull.rotation.y = yaw;
          hull.castShadow = true; hull.receiveShadow = true;
          grp.add(hull);
          registerStaticBlocker({ x: wx, z: wz, hw: 1.7, hd: 3.5, yaw });
        }

        for (let i = 0; i < 6; i++) {
          const cx = rx - 2 + (i % 3) * 3.2;
          const cz = rz + 12 + Math.floor(i / 3) * 2.8;
          const cr = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 1.1, 1.4)), matCrate);
          cr.position.set(cx, getTerrainHeight(cx, cz) + 0.55, cz);
          cr.rotation.y = i * 0.6;
          cr.castShadow = false;
          grp.add(cr);
        }
        return grp;
      }

      /* -----------------------------------------------------------------------
         ANTI-SPAWN-SNIPE INFRASTRUCTURE & BATTLEFIELD HIDING COVER
      ----------------------------------------------------------------------- */
      function buildAntiSnipeInfrastructure() {
        const grp = new THREE.Group();
        const s = getScale();
        const matConc  = trackMat(createDesertInfraMat('concrete', 0xa89f90, 0.91, 0.05));
        const matAdobe = trackMat(createDesertInfraMat('adobe',    0xc59f75, 0.94, 0.03));
        const matTank  = trackMat(createDesertInfraMat('tank',     0xc2b9a7, 0.56, 0.42));
        const matSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0x56524c, roughness: 0.58, metalness: 0.58 }));
        const matTrim  = trackMat(new THREE.MeshStandardMaterial({ color: 0x73695b, roughness: 0.88, metalness: 0.12 }));

        function placeBox(nx, nz, w, h, d, yaw, mat) {
          const x = nx * s, z = nz * s;
          const y = getTerrainHeight(x, z);
          const bGrp = new THREE.Group();
          bGrp.position.set(x, y - 0.5, z);
          bGrp.rotation.y = yaw;
          const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
          m.position.y = h * 0.5;
          m.castShadow = true; m.receiveShadow = true;
          bGrp.add(m);
          // Architectural roof parapet + foundation plinth + rooftop mechanical unit
          if (w >= 8 && d >= 6 && h >= 4.5) {
            const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.55, 0.52, d + 0.55)), matTrim);
            roof.position.y = h + 0.22;
            roof.castShadow = true; roof.receiveShadow = true;
            const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.65, 0.75, d + 0.65)), matTrim);
            plinth.position.y = 0.35;
            plinth.receiveShadow = true;
            const ac = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(Math.min(3.2, w * 0.22), 1.05, Math.min(2.4, d * 0.22))), matSteel);
            ac.position.set(w * 0.22, h + 0.88, -d * 0.18);
            ac.castShadow = false;
            bGrp.add(roof, plinth, ac);
          }
          grp.add(bGrp);
          registerStaticBlocker({ x, z, hw: w * 0.5, hd: d * 0.5, yaw });
        }

        function placeCyl(nx, nz, r, h, mat) {
          const x = nx * s, z = nz * s;
          const y = getTerrainHeight(x, z);
          const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r, r, h, 16)), mat);
          m.position.set(x, y + h * 0.5 - 0.4, z);
          m.castShadow = true; m.receiveShadow = true;
          grp.add(m);
          if (r >= 4.0) {
            const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r * 0.96, r * 1.03, 0.75, 16)), matSteel);
            cap.position.set(x, y + h - 0.15, z);
            cap.castShadow = false;
            grp.add(cap);
          }
          registerStaticBlocker({ x, z, radius: r + 0.3 });
        }

        // 1) North-Central Oil Pipeline Pump Station (low-profile industrial landmark)
        placeCyl(44, -214, 6.4, 11.2, matTank);
        placeCyl(58, -206, 6.4, 11.2, matTank);

        // 2) South-Central Supply Village, Water Tower & Center Checkpoint Bastion removed for clean open desert combat

        // 3) West Wadi Overpass Viaduct Piers
        placeBox(-276, -18, 5.0, 12.0, 5.0, 0.1, matConc);
        placeBox(-252, -18, 5.0, 12.0, 5.0, 0.1, matConc);

        return grp;
      }

      function buildBattlefieldHidingCover() {
        const grp = new THREE.Group();
        const s = getScale();
        const rng = createRng(8217);
        const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
        const tarpGeo    = trackGeo(new THREE.PlaneGeometry(8.5, 7.5));
        const matConc  = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93 }));
        const matAdobe = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }));
        const matCamo  = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: THREE.DoubleSide }));
        const matCont  = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, metalness: 0.36 }));
        const contColors = [0x7e4c38, 0x4c5f4c, 0x8e7c58];
        const concItems = [];
        const contItems = [];
        const adobeItems = [];
        const tarpItems = [];

        function isClearForCover(x, z) {
          const nx = x / s, nz = z / s;
          if (isInsideSpawnCompoundOrGalley(x, z, 22)) return false;
          if (getRoadDistanceNorm(nx, nz) < 22) return false;
          if (Math.hypot(nx - 308, nz - 18) < 76) return false;
          if (Math.hypot(nx - 18, nz + 205) < 55) return false;
          if (Math.hypot(nx + 28, nz - 212) < 58) return false;
          for (let i = 0; i < STONE_HILLS.length; i++) {
            if (getHillNormDist(STONE_HILLS[i], x, z, s) < 1.05) return false;
          }
          return true;
        }

        // 1) 6 U-Shaped Concrete Hull-Down Tank Hides (InstancedMesh + exact colliders)
        const hideCoords = [
          [-125, -145, 0.4], [148, -140, -0.5], [-135, 130, 2.7],
          [155, 145, -2.6],  [-210, -24, 1.5],  [195, -24, -1.6]
        ];
        for (const [hnx, hnz, ry] of hideCoords) {
          const x = hnx * s, z = hnz * s;
          const y = getTerrainHeight(x, z);
          const cosY = Math.cos(ry), sinY = Math.sin(ry);
          const parts = [[0, -5.2, 11.2, 2.1, 1.4], [-5.2, 0, 1.4, 2.1, 10.4], [5.2, 0, 1.4, 2.1, 10.4]];
          for (const [lx, lz, w, h, d] of parts) {
            const wx = x + lx * cosY + lz * sinY;
            const wz = z - lx * sinY + lz * cosY;
            concItems.push({ x: wx, y: y + h * 0.5 - 0.25, z: wz, ry, sx: w, sy: h, sz: d, hex: 0xa39b8b });
            registerStaticBlocker({ x: wx, z: wz, hw: w * 0.5, hd: d * 0.5, yaw: ry });
          }
        }

        // 2) 14 Military Shipping Containers (1 shared InstancedMesh + per-instance setColorAt!)
        let placedCont = 0;
        for (let tries = 0; tries < 95 && placedCont < 14; tries++) {
          const x = ((rng() - 0.5) * 840) * s;
          const z = ((rng() - 0.5) * 820) * s;
          if (!isClearForCover(x, z)) continue;
          const ry = rng() * Math.PI * 2;
          const y = getTerrainHeight(x, z);
          contItems.push({ x, y: y + 1.35, z, ry, sx: 2.9, sy: 2.9, sz: 7.2, hex: contColors[placedCont % contColors.length] });
          registerStaticBlocker({ x, z, hw: 1.5, hd: 3.7, yaw: ry });
          placedCont++;
        }

        // 3) 10 Ruined L-Shaped Desert Adobe Compounds with Overhead Camo-Net Tarps
        let placedRuins = 0;
        for (let tries = 0; tries < 95 && placedRuins < 10; tries++) {
          const x = ((rng() - 0.5) * 840) * s;
          const z = ((rng() - 0.5) * 820) * s;
          if (!isClearForCover(x, z)) continue;
          const ry = rng() * Math.PI * 2;
          const y = getTerrainHeight(x, z);
          const cosY = Math.cos(ry), sinY = Math.sin(ry);
          for (const [lx, lz, w, d] of [[0, -4.5, 10.0, 1.1], [-4.5, 0, 1.1, 9.0]]) {
            const wx = x + lx * cosY + lz * sinY;
            const wz = z - lx * sinY + lz * cosY;
            adobeItems.push({ x: wx, y: y + 1.6, z: wz, ry, sx: w, sy: 3.6, sz: d, hex: 0xc29e74 });
            registerStaticBlocker({ x: wx, z: wz, hw: w * 0.5, hd: d * 0.5, yaw: ry });
          }
          tarpItems.push({ x, y: y + 3.55, z, rx: -Math.PI * 0.5 + 0.08, rz: ry, sx: 1, sy: 1, sz: 1, hex: 0x7b7a58 });
          placedRuins++;
        }

        // 4) 8 Concrete T-Wall Barrier Clusters (shared with concrete InstancedMesh!)
        let placedT = 0;
        for (let tries = 0; tries < 70 && placedT < 8; tries++) {
          const x = ((rng() - 0.5) * 860) * s;
          const z = ((rng() - 0.5) * 840) * s;
          if (!isClearForCover(x, z)) continue;
          const ry = rng() * Math.PI * 2;
          const y = getTerrainHeight(x, z);
          concItems.push({ x, y: y + 1.55, z, ry, sx: 11.5, sy: 3.4, sz: 1.1, hex: 0x9b9282 });
          registerStaticBlocker({ x, z, hw: 5.8, hd: 0.7, yaw: ry });
          placedT++;
        }

        const stampCoverBatch = (geo, mat, items, castSh, name) => {
          if (!items.length) return null;
          // Split cover props into 2x2 map quadrants for accurate frustum culling
          const gridN = items.length >= 6 ? 2 : 1;
          const span = Math.max(1, activeConfig.playableSize);
          const half = span * 0.5;
          const buckets = new Map();
          for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const gx = gridN > 1 ? THREE.MathUtils.clamp(Math.floor(((it.x + half) / span) * gridN), 0, gridN - 1) : 0;
            const gz = gridN > 1 ? THREE.MathUtils.clamp(Math.floor(((it.z + half) / span) * gridN), 0, gridN - 1) : 0;
            const key = `${gx}_${gz}`;
            let list = buckets.get(key);
            if (!list) { list = []; buckets.set(key, list); }
            list.push(it);
          }
          const d = new THREE.Object3D();
          const c = new THREE.Color();
          let firstIm = null;
          for (const [key, list] of buckets.entries()) {
            const im = new THREE.InstancedMesh(geo, mat, list.length);
            im.name = `${name}_q${key}`;
            im.castShadow = castSh;
            im.receiveShadow = true;
            im.frustumCulled = true;
            im.userData._skipStaticBatch = true;
            im.userData._isInstancedChunk = true;
            for (let i = 0; i < list.length; i++) {
              const it = list[i];
              d.position.set(it.x, it.y, it.z);
              d.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0);
              d.scale.set(it.sx, it.sy, it.sz);
              d.updateMatrix();
              im.setMatrixAt(i, d.matrix);
              const h = Math.sin(it.x * 12.9898 + it.z * 78.233 + i) * 43758.5453;
              const jit = ((h - Math.floor(h)) - 0.5) * 0.14;
              c.setHex(it.hex).multiplyScalar(1 + jit);
              im.setColorAt(i, c);
            }
            im.instanceMatrix.needsUpdate = true;
            if (im.instanceColor) im.instanceColor.needsUpdate = true;
            if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
            grp.add(im);
            if (!firstIm) firstIm = im;
          }
          return firstIm;
        };

        stampCoverBatch(unitBoxGeo, matConc, concItems, true, 'DesertCover_Concrete_Inst');
        stampCoverBatch(unitBoxGeo, matCont, contItems, true, 'DesertCover_Containers_Inst');
        stampCoverBatch(unitBoxGeo, matAdobe, adobeItems, true, 'DesertCover_Adobe_Inst');
        stampCoverBatch(tarpGeo, matCamo, tarpItems, false, 'DesertCover_Tarps_Inst');

        return grp;
      }

      // Outer Desert Landmarks & Tactical Compounds (populates the wide outer areas with bases, ruins & towers)
      function buildOuterDesertLandmarks() {
        const grp = new THREE.Group();
        const s = getScale();
        const matConc  = trackMat(new THREE.MeshStandardMaterial({ color: 0xa69b89, roughness: 0.93 }));
        const matAdobe = trackMat(new THREE.MeshStandardMaterial({ color: 0xc59f75, roughness: 0.96 }));
        const matDark  = trackMat(new THREE.MeshStandardMaterial({ color: 0x67615a, roughness: 0.86 }));
        const matSteel = trackMat(new THREE.MeshStandardMaterial({ color: 0x625a52, roughness: 0.64, metalness: 0.52 }));
        const matTank  = trackMat(new THREE.MeshStandardMaterial({ color: 0xbcb3a1, roughness: 0.58, metalness: 0.34 }));
        const matCont  = trackMat(new THREE.MeshStandardMaterial({ color: 0x7c503a, roughness: 0.74, metalness: 0.38 }));

        function addBox(x, z, w, h, d, ry, mat) {
          const y = getTerrainHeight(x, z);
          const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
          m.position.set(x, y + h * 0.5 - 0.4, z);
          m.rotation.y = ry;
          m.castShadow = true;
          m.receiveShadow = true;
          grp.add(m);
          registerStaticBlocker({ x, z, hw: w * 0.5, hd: d * 0.5, yaw: ry });
        }

        function addCyl(x, z, rTop, rBot, h, mat, blockR = rBot) {
          const y = getTerrainHeight(x, z);
          const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(rTop, rBot, h, 12)), mat);
          m.position.set(x, y + h * 0.5 - 0.3, z);
          m.castShadow = true;
          m.receiveShadow = true;
          grp.add(m);
          if (blockR > 0) registerStaticBlocker({ x, z, radius: blockR });
        }

        for (let i = 0; i < OUTER_LANDMARKS.length; i++) {
          const lm = OUTER_LANDMARKS[i];
          const cx = lm.nx * s;
          const cz = lm.nz * s;

          if (lm.kind === 'radar_post') {
            addBox(cx - 12, cz - 8, 16, 5.4, 11, 0.2, matConc);
            addBox(cx + 15, cz + 10, 11, 4.2, 10, -0.3, matDark);
            addBox(cx + 2,  cz - 22, 24, 3.2, 1.4, 0.1, matConc);
            addCyl(cx + 14, cz - 14, 1.1, 2.2, 22.0, matSteel, 2.4);
            const yT = getTerrainHeight(cx + 14, cz - 14);
            const dish = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.4, 0.7, 1.2, 12)), matConc);
            dish.position.set(cx + 14, yT + 22.6, cz - 14);
            dish.rotation.x = Math.PI * 0.4;
            dish.castShadow = false;
            grp.add(dish);
          } else if (lm.kind === 'pump_station') {
            addBox(cx - 14, cz + 6, 22, 8.8, 13, -0.25, matConc);
            addCyl(cx + 12, cz - 10, 6.2, 6.2, 11.5, matTank, 6.5);
            addCyl(cx + 26, cz - 4,  6.2, 6.2, 11.5, matTank, 6.5);
            addBox(cx - 4,  cz - 20, 14, 4.4, 9, 0.15, matDark);
            const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.9, 0.9, 44, 8)), matSteel);
            pipe.rotation.z = Math.PI * 0.5;
            pipe.position.set(cx + 4, getTerrainHeight(cx, cz) + 8.0, cz + 14);
            pipe.castShadow = false;
            grp.add(pipe);
          } else if (lm.kind === 'caravan_fort') {
            addBox(cx,      cz - 20, 34, 4.8, 1.8, 0.08, matAdobe);
            addBox(cx - 18, cz + 2,  1.8, 4.4, 32, 0.08, matAdobe);
            addBox(cx + 18, cz + 4,  1.8, 3.8, 24, 0.08, matAdobe);
            addBox(cx - 16, cz - 18, 7.5, 13.5, 7.5, 0.08, matAdobe);
            addBox(cx + 6,  cz + 10, 12, 4.8, 9, -0.2, matAdobe);
          } else if (lm.kind === 'supply_depot') {
            addBox(cx - 16, cz - 10, 18, 6.2, 12, 0.18, matConc);
            addBox(cx + 14, cz - 6,  14, 5.4, 10, -0.15, matConc);
            for (let k = 0; k < 5; k++) {
              addBox(cx - 18 + k * 9.5, cz + 14 + (k % 2) * 5, 3.0, 3.2, 7.2, 0.25 * (k - 2), matCont);
            }
          } else if (lm.kind === 'outpost_ruin') {
            // Keep open desert clear of boxy town ruins & water towers
          } else if (lm.kind === 'staging_yard') {
            addBox(cx - 14, cz - 12, 20, 6.8, 12, 0.35, matDark);
            addBox(cx + 16, cz + 6,  16, 5.6, 10, -0.4, matConc);
            addBox(cx - 2,  cz + 18, 22, 3.2, 1.4, 0.25, matConc);
            addBox(cx + 18, cz - 16, 3.2, 3.2, 7.6, 0.8, matCont);
            addBox(cx + 10, cz - 19, 3.2, 3.2, 7.6, 0.5, matCont);
          }
        }

        return grp;
      }

      /* -----------------------------------------------------------------------
         INSTANCED MESH PLACEMENT + FRUSTUM-CULLED DUAL-LOD SYSTEM
      ----------------------------------------------------------------------- */
      function populateMapInstances(tier) {
        const s = getScale();
        const halfPlay = activeConfig.playableSize * 0.5;
        const halfVista = activeConfig.vistaSize * 0.5;
        const rng = createRng(202603);

        const buckets = new Map();
        const PALETTES = {
          rock:  [0xffffff, 0xf2e2cb, 0xe8ceb2, 0xd9b898, 0xf5ebd8],
          scrub: [0xffffff, 0xdfe4ce, 0xcad0b4, 0xe5e0c5],
          grass: [0xffffff, 0xf2e6c2, 0xe2cf9e],
          palm:  [0xffffff, 0xf1f5e6, 0xe5ecd8]
        };

        const dummyObj = new THREE.Object3D();
        const upVec = new THREE.Vector3(0, 1, 0);
        const slopeQuat = new THREE.Quaternion();
        const yawQuat = new THREE.Quaternion();

        function pickTint(assetId) {
          const arr = assetId === 'scrub_bush' ? PALETTES.scrub
            : assetId === 'dry_grass' ? PALETTES.grass
            : assetId === 'date_palm' ? PALETTES.palm
            : PALETTES.rock;
          return new THREE.Color(arr[Math.floor(rng() * arr.length)]);
        }

        function addInst(assetId, x, z, minSc, maxSc, opts = {}) {
          if (!buckets.has(assetId)) buckets.set(assetId, []);
          const y = getTerrainHeight(x, z) - (opts.sink || 0.08);
          const sc = minSc + rng() * (maxSc - minSc);
          const sx = sc * (opts.sxMul || (0.84 + rng() * 0.34));
          const sy = sc * (opts.syMul || (0.82 + rng() * 0.38));
          const sz = sc * (opts.szMul || (0.84 + rng() * 0.34));

          dummyObj.position.set(x, y, z);
          if (opts.alignSlope) {
            const n = getTerrainNormal(x, z);
            const sf = opts.slopeFactor !== undefined ? opts.slopeFactor : 0.65;
            const blendedN = upVec.clone().lerp(n, sf).normalize();
            slopeQuat.setFromUnitVectors(upVec, blendedN);
            yawQuat.setFromAxisAngle(upVec, opts.yaw !== undefined ? opts.yaw : rng() * Math.PI * 2);
            dummyObj.quaternion.copy(slopeQuat).multiply(yawQuat);
          } else {
            const tilt = opts.tilt || 0.08;
            dummyObj.rotation.set((rng() - 0.5) * tilt, opts.yaw !== undefined ? opts.yaw : rng() * Math.PI * 2, (rng() - 0.5) * tilt);
          }
          dummyObj.scale.set(sx, sy, sz);
          dummyObj.updateMatrix();

          const mat4 = dummyObj.matrix.clone();
          const col = pickTint(assetId);
          buckets.get(assetId).push({ matrix: mat4, x, y, z, color: col });

          if (opts.blocks) {
            const meta = DesertAssets.getColliderMeta(assetId);
            registerStaticBlocker({ x, z, radius: meta.radius * Math.max(sx, sz) * (opts.colMul || 0.72) });
          }
        }

        function isRoadOrPadClear(x, z, minRoadDist = 11.5) {
          if (isInsideSpawnCompoundOrGalley(x, z)) return false;
          const nx = x / s, nz = z / s;
          if (getRoadDistanceNorm(nx, nz) < minRoadDist) return false;
          if (Math.hypot(nx - 308, nz - 18) < 64) return false;         // Expanded East Outpost courtyard
          if (Math.hypot(nx - 18, nz + 205) < 42) return false;         // North-Central Pump Station
          if (Math.hypot(nx + 28, nz - 212) < 44) return false;         // South-Central Supply Village
          if (Math.hypot(nx - 24, nz - 68) < 28) return false;          // Center Pass Checkpoint
          if (Math.hypot(nx + 16, nz - 10) < 24) return false;          // Center Pass Arch roadway
          if (Math.hypot(nx + 208, nz - 258) < 26) return false;        // SW Convoy Ruin bend
          for (let i = 0; i < OUTER_LANDMARKS.length; i++) {
            const lm = OUTER_LANDMARKS[i];
            if (Math.hypot(nx - lm.nx, nz - lm.nz) < lm.radius) return false;
          }
          for (let i = 0; i < STONE_HILLS.length; i++) {
            if (getHillNormDist(STONE_HILLS[i], x, z, s) < 0.90) return false;
          }
          return true;
        }

        function spawnRockClusterApron(cx, cz, heroId, count, spread, blocksHero = true) {
          addInst(heroId, cx, cz, 0.95, 1.85, { sink: 0.28, blocks: blocksHero, tilt: 0.16 });
          for (let i = 0; i < count; i++) {
            const a = rng() * Math.PI * 2;
            const dist = 3.5 + rng() * spread;
            const rx = cx + Math.cos(a) * dist;
            const rz = cz + Math.sin(a) * dist;
            if (!isRoadOrPadClear(rx, rz, 10)) continue;
            const subId = i % 3 === 0 ? 'rock_slab' : i % 2 === 0 ? 'rock_boulder' : 'rock_cluster';
            addInst(subId, rx, rz, 0.55, 1.35, { sink: 0.22, blocks: i === 0, tilt: 0.18 });
          }
        }

        // 0) GIANT OVERLAPPING MESA CRAGS & TALUS BOULDERS LINING THE OUTER-OUTER STONE WALL
        const innerWallEdge = halfVista - 148;
        const wallCragsPerSide = 22;
        for (let side = 0; side < 4; side++) {
          for (let i = 0; i < wallCragsPerSide; i++) {
            const u = (i + 0.5) / wallCragsPerSide;
            const span = -innerWallEdge + u * (innerWallEdge * 2);
            let wx = 0, wz = 0;
            if (side === 0) { wx = span; wz = -(innerWallEdge + getOuterWallWave(span, 0)); }
            else if (side === 1) { wx = innerWallEdge + getOuterWallWave(span, 1); wz = span; }
            else if (side === 2) { wx = -span; wz = innerWallEdge + getOuterWallWave(-span, 2); }
            else { wx = -(innerWallEdge + getOuterWallWave(-span, 3)); wz = -span; }
            addInst('mesa_butte', wx, wz, 3.8, 6.8, { sink: 5.5, syMul: 0.85 + rng() * 0.65, tilt: 0.08 });
            if (i % 1 === 0) {
              const bx = wx * 0.96 + (rng() - 0.5) * 42;
              const bz = wz * 0.96 + (rng() - 0.5) * 42;
              addInst(i % 2 === 0 ? 'rock_boulder' : 'rock_cluster', bx, bz, 2.2, 4.2, { sink: 0.8 });
            }
          }
        }

        // 1) NATURAL ROCKY TALUS APRONS SPILLING FROM THE BASE OF ALL INNER & OUTER STONE HILLS
        for (let hi = 0; hi < STONE_HILLS.length; hi++) {
          const hill = STONE_HILLS[hi];
          const cx = hill.nx * s;
          const cz = hill.nz * s;
          const cosY = Math.cos(hill.yaw);
          const sinY = Math.sin(hill.yaw);
          const apronCount = hill.outer ? 11 : 16;
          for (let k = 0; k < apronCount; k++) {
            const ang = (k / apronCount) * Math.PI * 2 + (rng() - 0.5) * 0.25;
            const rMul = 1.02 + rng() * 0.24;
            const lx = Math.cos(ang) * hill.rx * rMul;
            const lz = Math.sin(ang) * hill.rz * rMul;
            const tx = cx + lx * cosY + lz * sinY;
            const tz = cz - lx * sinY + lz * cosY;
            if (Math.max(Math.abs(tx), Math.abs(tz)) > halfVista - 185) continue;
            if (!isRoadOrPadClear(tx, tz, 14)) continue;
            spawnRockClusterApron(tx, tz, k % 2 === 0 ? 'rock_boulder' : 'rock_cluster', 2 + Math.floor(rng() * 3), 12, true);
          }
        }

        // 2) CENTER RIDGE BOULDERS & BEDROCK LEDGES
        for (let i = 0; i < 36; i++) {
          const x = ((rng() - 0.5) * 420) * s;
          const z = ((rng() - 0.5) * 160) * s;
          if (!isRoadOrPadClear(x, z, 14)) continue;
          const id = i % 3 === 0 ? 'rock_slab' : i % 2 === 0 ? 'rock_boulder' : 'rock_cluster';
          addInst(id, x, z, 0.8, 1.65, { sink: 0.22, blocks: true, tilt: 0.14 });
        }

        // 3) WEST WADI AMBUSH OUTCROPS, DEAD WOOD & SCRUB CONCEALMENT POCKETS
        for (let i = 0; i < 52; i++) {
          const nz = (rng() - 0.5) * 660;
          const side = rng() > 0.5 ? 1 : -1;
          const nx = getWadiCenterX(nz) + side * (22 + rng() * 34);
          const x = nx * s, z = nz * s;
          if (!isRoadOrPadClear(x, z, 11)) continue;
          if (i % 3 === 0) {
            addInst('rock_cluster', x, z, 0.75, 1.45, { sink: 0.2, blocks: true });
          } else if (i % 3 === 1) {
            addInst('scrub_bush', x, z, 0.85, 1.65, { alignSlope: true });
            addInst('scrub_bush', x + (rng() - 0.5) * 5, z + (rng() - 0.5) * 5, 0.7, 1.4, { alignSlope: true });
          } else {
            addInst('dead_wood', x, z, 0.85, 1.5, { alignSlope: true });
          }
        }

        // 4) OPEN BATTLEFIELD ROCK COVER ISLANDS & DENSE SCRUB THICKETS
        for (let i = 0; i < 42; i++) {
          const x = ((rng() - 0.5) * 920) * s;
          const z = ((rng() - 0.5) * 880) * s;
          if (!isRoadOrPadClear(x, z, 15)) continue;
          spawnRockClusterApron(x, z, i % 2 === 0 ? 'rock_boulder' : 'rock_slab', 2 + Math.floor(rng() * 3), 11, true);
          for (let b = 0; b < 3; b++) {
            addInst('scrub_bush', x + (rng() - 0.5) * 14, z + (rng() - 0.5) * 14, 0.8, 1.65, { alignSlope: true });
          }
        }

        // 5) DEFENSIVE SANDBAG FIRING POSITIONS AT EAST OUTPOST & CHECKPOINTS
        const outpostCx = 308 * s, outpostCz = 18 * s;
        const sbSpecs = [
          [outpostCx - 35, outpostCz - 18, 1.3], [outpostCx - 35, outpostCz + 18, 1.8],
          [outpostCx + 36, outpostCz - 16, -1.4], [outpostCx, outpostCz - 34, 0.0],
          [outpostCx, outpostCz + 35, Math.PI], [24 * s, 54 * s, 0.2], [-18 * s, 180 * s, -0.3]
        ];
        for (const [sx, sz, syaw] of sbSpecs) {
          addInst('sandbag_wall', sx, sz, 1.0, 1.15, { yaw: syaw, sink: 0.05 });
        }

        // 6) INNER DATE PALM GROVES (North Oasis, East Outpost Oasis, West Wadi, South Village & Pump Station)
        const innerPalmGroves = [
          { cx: -158 * s, cz: -286 * s, count: 24, rMin: 6,  rMax: 34 },
          { cx:  346 * s, cz:   46 * s, count: 18, rMin: 6,  rMax: 28 },
          { cx: -272 * s, cz:  110 * s, count: 14, rMin: 8,  rMax: 32 },
          { cx: -278 * s, cz: -135 * s, count: 14, rMin: 8,  rMax: 32 },
          { cx:  -62 * s, cz:  215 * s, count: 12, rMin: 6,  rMax: 24 },
          { cx:   68 * s, cz: -215 * s, count: 12, rMin: 6,  rMax: 24 },
          { cx:  245 * s, cz:  260 * s, count: 11, rMin: 6,  rMax: 24 }
        ];
        for (const grv of innerPalmGroves) {
          for (let i = 0; i < grv.count; i++) {
            const a = (i / grv.count) * Math.PI * 2 + rng() * 0.4;
            const dist = grv.rMin + rng() * (grv.rMax - grv.rMin);
            const px = grv.cx + Math.cos(a) * dist;
            const pz = grv.cz + Math.sin(a) * dist;
            if (!isRoadOrPadClear(px, pz, 11)) continue;
            addInst('date_palm', px, pz, 0.82, 1.38, { sink: 0.18, blocks: true, colMul: 0.95, tilt: 0.22 });
            if (i % 2 === 0) {
              addInst('dry_grass', px + (rng() - 0.5) * 6, pz + (rng() - 0.5) * 6, 0.85, 1.55, { alignSlope: true });
            }
          }
        }

        // 7) ORGANIC DRY GRASS & SCRUB CLUSTERS along road verges & drainage washes
        for (let p = 0; p < ROAD_POLYLINES.length; p++) {
          const poly = ROAD_POLYLINES[p];
          for (let i = 0; i < poly.length - 1; i++) {
            const ax = poly[i][0] * s, az = poly[i][1] * s;
            const bx = poly[i + 1][0] * s, bz = poly[i + 1][1] * s;
            const steps = 3;
            for (let k = 0; k < steps; k++) {
              const u = (k + rng()) / steps;
              const side = rng() > 0.5 ? 1 : -1;
              const gx = THREE.MathUtils.lerp(ax, bx, u) + side * (11.5 + rng() * 6.5);
              const gz = THREE.MathUtils.lerp(az, bz, u) + (rng() - 0.5) * 8.0;
              if (!isRoadOrPadClear(gx, gz, 9.5)) continue;
              addInst('dry_grass', gx, gz, 0.75, 1.55, { alignSlope: true, slopeFactor: 0.8 });
              if (rng() > 0.68) {
                addInst('scrub_bush', gx + (rng() - 0.5) * 4, gz + (rng() - 0.5) * 4, 0.65, 1.35, { alignSlope: true });
              }
            }
          }
        }

        // 8) RICH OUTER DESERT BASIN DETAIL (medium buttes, rocky outcrops, outer palm oases, scrub & dead wood)
        const outerMinR = halfPlay + 35;
        const outerMaxR = halfVista - 210;

        // 8a) 30 Medium Sandstone Buttes & Crag Pillars breaking up outer valleys and hills
        let placedOuterButtes = 0;
        for (let tries = 0; tries < 140 && placedOuterButtes < 30; tries++) {
          const x = (rng() - 0.5) * 2.0 * outerMaxR;
          const z = (rng() - 0.5) * 2.0 * outerMaxR;
          if (Math.max(Math.abs(x), Math.abs(z)) < outerMinR) continue;
          if (!isRoadOrPadClear(x, z, 28)) continue;
          addInst('mesa_butte', x, z, 1.35, 3.1, {
            sink: 2.2,
            syMul: 0.75 + rng() * 0.65,
            blocks: true,
            colMul: 0.82,
            tilt: 0.10
          });
          placedOuterButtes++;
        }

        // 8b) 78 Outer Rocky Outcrops & Boulder Fields across outer hills & dunes
        let placedOuterRocks = 0;
        for (let tries = 0; tries < 240 && placedOuterRocks < 78; tries++) {
          const x = (rng() - 0.5) * 2.0 * outerMaxR;
          const z = (rng() - 0.5) * 2.0 * outerMaxR;
          if (Math.max(Math.abs(x), Math.abs(z)) < outerMinR - 40) continue;
          if (!isRoadOrPadClear(x, z, 18)) continue;
          const hero = placedOuterRocks % 3 === 0 ? 'rock_cluster' : placedOuterRocks % 2 === 0 ? 'rock_boulder' : 'rock_slab';
          spawnRockClusterApron(x, z, hero, 2 + Math.floor(rng() * 3), 16, true);
          placedOuterRocks++;
        }

        // 8c) 6 Outer Palm Oases & Shrub Groves tucked into outer basins and near outer ruins
        const outerPalmGroves = [
          { cx: -520 * s, cz: -720 * s, count: 16, rMin: 8,  rMax: 36 },
          { cx:  615 * s, cz: -620 * s, count: 15, rMin: 8,  rMax: 34 },
          { cx: -740 * s, cz:  355 * s, count: 16, rMin: 8,  rMax: 36 },
          { cx: -140 * s, cz:  790 * s, count: 14, rMin: 8,  rMax: 32 },
          { cx:  735 * s, cz:  360 * s, count: 16, rMin: 8,  rMax: 36 },
          { cx:  260 * s, cz: -755 * s, count: 14, rMin: 8,  rMax: 32 }
        ];
        for (const grv of outerPalmGroves) {
          for (let i = 0; i < grv.count; i++) {
            const a = (i / grv.count) * Math.PI * 2 + rng() * 0.4;
            const dist = grv.rMin + rng() * (grv.rMax - grv.rMin);
            const px = grv.cx + Math.cos(a) * dist;
            const pz = grv.cz + Math.sin(a) * dist;
            if (!isRoadOrPadClear(px, pz, 12)) continue;
            addInst('date_palm', px, pz, 0.78, 1.42, { sink: 0.2, blocks: true, colMul: 0.95, tilt: 0.22 });
            addInst('scrub_bush', px + (rng() - 0.5) * 8, pz + (rng() - 0.5) * 8, 0.85, 1.65, { alignSlope: true });
            if (i % 2 === 0) {
              addInst('dry_grass', px + (rng() - 0.5) * 7, pz + (rng() - 0.5) * 7, 0.85, 1.6, { alignSlope: true });
            }
          }
        }

        // 8d) 60 Outer Desert Scrub Thickets, Dead Wood & Cover Boulders across outer hills
        let placedOuterThickets = 0;
        for (let tries = 0; tries < 200 && placedOuterThickets < 60; tries++) {
          const cx = (rng() - 0.5) * 2.0 * outerMaxR;
          const cz = (rng() - 0.5) * 2.0 * outerMaxR;
          if (Math.max(Math.abs(cx), Math.abs(cz)) < outerMinR - 30) continue;
          if (!isRoadOrPadClear(cx, cz, 14)) continue;
          const bushes = 3 + Math.floor(rng() * 4);
          for (let b = 0; b < bushes; b++) {
            const bx = cx + (rng() - 0.5) * 24;
            const bz = cz + (rng() - 0.5) * 24;
            if (!isRoadOrPadClear(bx, bz, 10)) continue;
            addInst('scrub_bush', bx, bz, 0.9, 1.85, { sink: 0.08, alignSlope: true, slopeFactor: 0.65 });
          }
          if (rng() > 0.45) {
            addInst('dead_wood', cx + (rng() - 0.5) * 14, cz + (rng() - 0.5) * 14, 0.9, 1.65, { sink: 0.06, alignSlope: true, slopeFactor: 0.7 });
          }
          placedOuterThickets++;
        }

        // Build Dual-LOD InstancedMesh groups (Ultra rocks use GPU displacementMap < 90m and CPU-baked High rocks >= 90m;
        // Oasis Palms swap cleanly to instanced cross-card billboards beyond 70m/100m/140m!)
        const normT = ProceduralPBRCache.normTier(tier);
        const treeSpec = FractalTreeBuilder.getTierSpec(normT);
        const palmNearDist = treeSpec.billboardDist < 5000 ? treeSpec.billboardDist : 135;
        const farTier = normT === 'ultra' ? 'high' : (normT === 'extra_low' ? 'extra_low' : 'low');
        const LOD_SPECS = {
          mesa_butte:   { boundR: 120, nearDist: 360, cullDist: 5400, castShadow: normT !== 'extra_low', farCastShadow: false, isFoliage: false },
          rock_boulder: { boundR: 8.5, nearDist: 90,  cullDist: 3200, castShadow: normT !== 'extra_low', farCastShadow: false, isFoliage: false },
          rock_cluster: { boundR: 9.5, nearDist: 90,  cullDist: 3200, castShadow: normT !== 'extra_low', farCastShadow: false, isFoliage: false },
          rock_slab:    { boundR: 9.5, nearDist: 90,  cullDist: 2800, castShadow: normT !== 'extra_low', farCastShadow: false, isFoliage: false },
          date_palm:    { boundR: 7.5, nearDist: palmNearDist, cullDist: 2600, castShadow: normT !== 'extra_low', farCastShadow: false, isFoliage: false },
          sandbag_wall: { boundR: 3.2, nearDist: 100, cullDist: 750,  castShadow: false, farCastShadow: false, isFoliage: false },
          scrub_bush:   { boundR: 2.2, nearDist: 95,  cullDist: 420,  castShadow: false, farCastShadow: false, isFoliage: true  },
          dry_grass:    { boundR: 1.5, nearDist: 70,  cullDist: 210,  castShadow: false, farCastShadow: false, isFoliage: true  },
          dead_wood:    { boundR: 2.4, nearDist: 90,  cullDist: 340,  castShadow: false, farCastShadow: false, isFoliage: true  }
        };

        stats.rockPropCount = 0;
        stats.foliageCount = 0;

        for (const [assetId, instances] of buckets.entries()) {
          if (!instances.length) continue;
          const spec = LOD_SPECS[assetId] || LOD_SPECS.rock_boulder;
          if (spec.isFoliage) stats.foliageCount += instances.length;
          else stats.rockPropCount += instances.length;

          const nearBatches = DesertAssets.getInstancedData(assetId, normT);
          let farBatches;
          if (assetId === 'date_palm' && treeSpec.billboardDist < 5000) {
            const pAtlas = ProceduralPBRCache.getSet('foliage_palm_atlas', normT);
            const bbGeo = trackGeo(FractalTreeBuilder.buildPalmBillboardGeo(8.4));
            const bbMat = trackMat(new THREE.MeshStandardMaterial({
              map: pAtlas ? pAtlas.map : null,
              alphaTest: pAtlas ? 0.36 : 0,
              vertexColors: true,
              roughness: 0.86,
              side: THREE.DoubleSide
            }));
            farBatches = [{ geometry: bbGeo, material: bbMat }];
          } else {
            farBatches = normT === farTier ? nearBatches : DesertAssets.getInstancedData(assetId, farTier);
          }

          const isSingleStatic = (farBatches === nearBatches) && assetId !== 'date_palm';

          // Split large Desert instanced groups into 4x4 spatial chunks (2x2 for smaller groups) across the full vista
          const vistaSpan = Math.max(1, activeConfig.vistaSize);
          const vistaHalf = vistaSpan * 0.5;
          const gridN = instances.length >= 48 ? 4 : (instances.length >= 6 ? 2 : 1);
          const chunkBuckets = new Map();
          for (let i = 0; i < instances.length; i++) {
            const it = instances[i];
            const gx = gridN > 1 ? THREE.MathUtils.clamp(Math.floor(((it.x + vistaHalf) / vistaSpan) * gridN), 0, gridN - 1) : 0;
            const gz = gridN > 1 ? THREE.MathUtils.clamp(Math.floor(((it.z + vistaHalf) / vistaSpan) * gridN), 0, gridN - 1) : 0;
            const key = `${gx}_${gz}`;
            let list = chunkBuckets.get(key);
            if (!list) { list = []; chunkBuckets.set(key, list); }
            list.push(it);
          }

          for (const [chunkKey, chunkInsts] of chunkBuckets.entries()) {
            let minX = Infinity, minY = Infinity, minZ = Infinity;
            let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (let i = 0; i < chunkInsts.length; i++) {
              const it = chunkInsts[i];
              if (it.x < minX) minX = it.x; if (it.x > maxX) maxX = it.x;
              if (it.y < minY) minY = it.y; if (it.y > maxY) maxY = it.y;
              if (it.z < minZ) minZ = it.z; if (it.z > maxZ) maxZ = it.z;
            }
            const chunkCx = (minX + maxX) * 0.5;
            const chunkCy = (minY + maxY) * 0.5;
            const chunkCz = (minZ + maxZ) * 0.5;
            const chunkRadius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5 + spec.boundR + 12;

            if (isSingleStatic) {
              // Static chunked InstancedMesh uploaded ONCE on map generation with exact computeBoundingSphere()
              const staticMeshes = nearBatches.map((b) => {
                const im = new THREE.InstancedMesh(b.geometry, b.material, chunkInsts.length);
                im.name = `Desert_${assetId}_q${chunkKey}`;
                im.castShadow = spec.castShadow;
                im.receiveShadow = true;
                im.frustumCulled = true;
                im.userData._isInstancedChunk = true;
                for (let i = 0; i < chunkInsts.length; i++) {
                  const it = chunkInsts[i];
                  im.setMatrixAt(i, it.matrix);
                  im.setColorAt(i, it.color);
                }
                im.instanceMatrix.needsUpdate = true;
                if (im.instanceColor) im.instanceColor.needsUpdate = true;
                if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
                im.visible = true;
                mapRoot.add(im);
                return im;
              });
              lodGroups.push({
                assetId, spec, instances: chunkInsts,
                cx: chunkCx, cy: chunkCy, cz: chunkCz, radius: chunkRadius,
                nearMeshes: staticMeshes, farMeshes: [], isStaticOnce: true
              });
            } else {
              const nearMeshes = nearBatches.map((b) => {
                const im = new THREE.InstancedMesh(b.geometry, b.material, chunkInsts.length);
                im.name = `Desert_${assetId}_near_q${chunkKey}`;
                im.castShadow = spec.castShadow;
                im.receiveShadow = true;
                im.frustumCulled = true;
                im.userData._isInstancedChunk = true;
                im.count = 0;
                im.visible = false;
                mapRoot.add(im);
                return im;
              });

              const farMeshes = farBatches.map((b) => {
                const im = new THREE.InstancedMesh(b.geometry, b.material, chunkInsts.length);
                im.name = `Desert_${assetId}_far_q${chunkKey}`;
                im.castShadow = spec.farCastShadow;
                im.receiveShadow = true;
                im.frustumCulled = true;
                im.userData._isInstancedChunk = true;
                im.count = 0;
                im.visible = false;
                mapRoot.add(im);
                return im;
              });

              lodGroups.push({
                assetId, spec, instances: chunkInsts,
                cx: chunkCx, cy: chunkCy, cz: chunkCz, radius: chunkRadius,
                nearMeshes, farMeshes, isStaticOnce: false
              });
            }
          }
        }
      }

      // Frustum-culled dynamic camera-distance LOD update (throttled when camera is stationary to avoid redundant matrix uploads!)
      const frustum = new THREE.Frustum();
      const projScreenMatrix = new THREE.Matrix4();
      const testSphere = new THREE.Sphere();
      let desertStaticChunks = [];
      let _lastLodCamX = 1e9, _lastLodCamZ = 1e9, _lastLodFwdX = 0, _lastLodFwdZ = 0, _lastLodZoom = false;
      const _dCamFwd = new THREE.Vector3();

      function updateDynamicLod(camera, scopeZoomed = false, force = false) {
        if (!camera || (!lodGroups.length && !desertStaticChunks.length)) return;
        camera.updateMatrixWorld();
        camera.getWorldDirection(_dCamFwd);
        const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
        const movedSq = (cx - _lastLodCamX) * (cx - _lastLodCamX) + (cz - _lastLodCamZ) * (cz - _lastLodCamZ);
        const rotDot = _dCamFwd.x * _lastLodFwdX + _dCamFwd.z * _lastLodFwdZ;
        if (!force && movedSq < 1.25 && rotDot > 0.9988 && _lastLodZoom === scopeZoomed) return;
        _lastLodCamX = cx; _lastLodCamZ = cz; _lastLodFwdX = _dCamFwd.x; _lastLodFwdZ = _dCamFwd.z; _lastLodZoom = scopeZoomed;

        projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projScreenMatrix);

        // Frustum-cull & distance-LOD 120m batched static desert structures/hills/walls/cover
        for (let i = 0; i < desertStaticChunks.length; i++) {
          const sc = desertStaticChunks[i];
          testSphere.center.set(sc.cx, sc.cy, sc.cz);
          testSphere.radius = sc.radius + (scopeZoomed ? 18.0 : 10.0);
          if (sc.isDecor && Math.hypot(cx - sc.cx, cz - sc.cz) - sc.radius > (scopeZoomed ? 240 : 125)) {
            sc.mesh.visible = false;
          } else {
            sc.mesh.visible = frustum.intersectsSphere(testSphere);
          }
        }
        const zScale = (typeof scopeZoomed === 'number' && scopeZoomed > 6.0) ? Math.min(3.5, scopeZoomed / 3.8) : (scopeZoomed ? 2.15 : 1.0);
        const zoomMult = zScale;

        let within100 = 0;
        let outside100 = 0;

        for (let g = 0; g < lodGroups.length; g++) {
          const grp = lodGroups[g];
          // Static single-LOD InstancedMeshes are uploaded ONCE on map generation — skip per-frame matrix/color writes!
          if (grp.isStaticOnce) {
            within100 += grp.instances.length;
            continue;
          }
          const nearR = grp.spec.nearDist * zoomMult;
          const nearR2 = nearR * nearR;
          const cullR = grp.spec.cullDist * (scopeZoomed ? Math.max(1.35, zScale * 0.72) : 1.0);
          const cullR2 = cullR * cullR;
          const boundR = grp.spec.boundR;
          const padR = grp.assetId === 'mesa_butte' ? 18.0 : 8.0;

          // Whole-chunk frustum & distance pre-cull before iterating instances
          let chunkVisible = true;
          if (grp.radius !== undefined) {
            const cdx = grp.cx - cx, cdy = grp.cy - cy, cdz = grp.cz - cz;
            const cEdgeDist = Math.hypot(cdx, cdy, cdz) - grp.radius;
            if (cEdgeDist > cullR) {
              chunkVisible = false;
            } else {
              testSphere.center.set(grp.cx, grp.cy, grp.cz);
              testSphere.radius = grp.radius + padR;
              if (!frustum.intersectsSphere(testSphere)) chunkVisible = false;
            }
          }

          let nCount = 0;
          let fCount = 0;

          if (chunkVisible) {
            const insts = grp.instances;
            for (let i = 0; i < insts.length; i++) {
              const it = insts[i];
              const dx = it.x - cx, dy = it.y - cy, dz = it.z - cz;
              const d2 = dx * dx + dy * dy + dz * dz;
              if (d2 > cullR2) continue;

              testSphere.center.set(it.x, it.y + boundR * 0.35, it.z);
              testSphere.radius = boundR + padR;
              if (!frustum.intersectsSphere(testSphere)) continue;

              if (d2 <= nearR2) {
                for (let m = 0; m < grp.nearMeshes.length; m++) {
                  grp.nearMeshes[m].setMatrixAt(nCount, it.matrix);
                  grp.nearMeshes[m].setColorAt(nCount, it.color);
                }
                nCount++;
                within100++;
              } else {
                for (let m = 0; m < grp.farMeshes.length; m++) {
                  grp.farMeshes[m].setMatrixAt(fCount, it.matrix);
                  grp.farMeshes[m].setColorAt(fCount, it.color);
                }
                fCount++;
                outside100++;
              }
            }
          }

          for (let m = 0; m < grp.nearMeshes.length; m++) {
            const im = grp.nearMeshes[m];
            im.count = nCount;
            im.visible = nCount > 0;
            if (nCount > 0) {
              im.instanceMatrix.needsUpdate = true;
              if (im.instanceColor) im.instanceColor.needsUpdate = true;
              if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
            }
          }
          for (let m = 0; m < grp.farMeshes.length; m++) {
            const im = grp.farMeshes[m];
            im.count = fCount;
            im.visible = fCount > 0;
            if (fCount > 0) {
              im.instanceMatrix.needsUpdate = true;
              if (im.instanceColor) im.instanceColor.needsUpdate = true;
              if (typeof im.computeBoundingSphere === 'function') im.computeBoundingSphere();
            }
          }
        }

        stats.within100m = within100;
        stats.outside100m = outside100;
      }

      // GPU-Animated Warm Desert Dust Points Buffer (ZERO per-frame CPU loop or vertex buffer uploads!)
      let dustUniforms = null;
      function buildAmbientDust() {
        const count = 600;
        const pos = new Float32Array(count * 3);
        const rng = createRng(9911);
        const span = activeConfig.vistaSize * 0.78;
        const halfSpan = span * 0.5;
        for (let i = 0; i < count; i++) {
          const x = (rng() - 0.5) * span;
          const z = (rng() - 0.5) * span;
          pos[i * 3] = x;
          pos[i * 3 + 1] = getTerrainHeight(x, z) + 1.5 + rng() * 26;
          pos[i * 3 + 2] = z;
        }
        const geo = trackGeo(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        dustUniforms = {
          uTime: { value: 0 },
          uHalfSpan: { value: halfSpan },
          uSpan: { value: span },
          uColor: { value: new THREE.Color(0xeed8b4) }
        };
        const mat = trackMat(new THREE.ShaderMaterial({
          uniforms: dustUniforms,
          transparent: true,
          depthWrite: false,
          vertexShader: `
            uniform float uTime;
            uniform float uHalfSpan;
            uniform float uSpan;
            void main() {
              vec3 p = position;
              p.x = mod(p.x + uTime * 2.8 + uHalfSpan, uSpan) - uHalfSpan;
              p.z = mod(p.z + uTime * 1.1 + uHalfSpan, uSpan) - uHalfSpan;
              vec4 mv = modelViewMatrix * vec4(p, 1.0);
              gl_PointSize = clamp(240.0 / max(10.0, -mv.z), 1.5, 4.5);
              gl_Position = projectionMatrix * mv;
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            void main() {
              vec2 c = gl_PointCoord - 0.5;
              float r2 = dot(c, c);
              if (r2 > 0.25) discard;
              float alpha = (1.0 - r2 * 4.0) * 0.34;
              gl_FragColor = vec4(uColor, alpha);
            }
          `
        }));
        const pts = new THREE.Points(geo, mat);
        pts.frustumCulled = false;
        return pts;
      }

      /* -----------------------------------------------------------------------
         PUBLIC LIFECYCLE: build(), update(), dispose()
      ----------------------------------------------------------------------- */
      function dispose() {
        if (mapRoot && mapRoot.parent) {
          mapRoot.parent.remove(mapRoot);
        }
        for (const fx of activeFx) {
          fx.geo.dispose();
          fx.mat.dispose();
        }
        activeFx.length = 0;
        lodGroups.length = 0;
        for (let i = 0; i < desertStaticChunks.length; i++) {
          const g = desertStaticChunks[i]?.mesh?.geometry;
          if (g && g.dispose) g.dispose();
        }
        desertStaticChunks = [];
        dustUniforms = null;
        _lastLodCamX = 1e9;
        destructibles.length = 0;
        blockerGrid.clear();
        allStaticBlockers.length = 0;
        spawnZones = [];

        ownedGeos.forEach((g) => g.dispose());
        ownedMats.forEach((m) => m.dispose());
        ownedTexs.forEach((t) => { if (t && !t.userData?._sharedCached && !t.userData?._sharedAsset) t.dispose(); });
        ownedGeos.length = 0;
        ownedMats.length = 0;
        ownedTexs.length = 0;

        mapRoot = null;
        terrainMesh = null;
        dustPoints = null;
        radarDishGroup = null;
        spawnDecorGroup = null;
      }

      function build(scene, options = {}) {
        dispose();
        activeConfig = MAP_CONFIG[options.sizePreset] || MAP_CONFIG.Classic;
        activeTier = options.tier || 'high';
        activeSpawnPreset = options.spawnPreset || 'north_vs_south';

        mapRoot = new THREE.Group();
        mapRoot.name = 'DesertMap3_Root';
        scene.add(mapRoot);

        // 1) Continuous Non-Uniform Desert Terrain Mesh
        terrainMesh = buildTerrainMesh(activeTier);
        mapRoot.add(terrainMesh);

        // 2) 3 Massive Inner-Flank Stone Hills + 9 Outer Sandstone Massifs
        mapRoot.add(buildMassiveStoneHills(activeTier));

        // 3) Outer-Outer-Edge Continuous Stone Wall enclosing full 3600m map
        mapRoot.add(buildOuterStoneWall(activeTier));

        // 4) Fenced High-Wall Spawn Compounds (with Galley Way Entrances) + Anti-Snipe Infrastructure, Hiding Cover & Outer Landmarks
        rebuildSpawnDecor(activeSpawnPreset);
        mapRoot.add(buildAntiSnipeInfrastructure());
        mapRoot.add(buildBattlefieldHidingCover());
        mapRoot.add(buildOuterDesertLandmarks());

        // 5) East Outpost town & South village intentionally omitted for open straight desert combat

        // 5B) Spatial-Chunk Batching (120m cells) of all static non-destructible desert structures, hills, walls & cover!
        const dSkip = new Set([terrainMesh, radarDishGroup, spawnDecorGroup]);
        for (let i = 0; i < destructibles.length; i++) {
          if (destructibles[i] && destructibles[i].group) dSkip.add(destructibles[i].group);
        }
        const dBatch = TankGeoOpt.batchStaticSceneBySpatialChunks(mapRoot, 120, {
          skipObjects: dSkip,
          maxMeshRadius: 92,
          ownedGeos,
          groupName: 'Map3_StaticChunks120m'
        });
        desertStaticChunks = dBatch.chunks || [];

        // 6) Seeded Frustum-Culled Dual-LOD InstancedMesh Props, Cliffs, Palms & Scrub
        populateMapInstances(activeTier);

        // 7) Subtle Drifting Warm Desert Dust
        dustPoints = buildAmbientDust();
        mapRoot.add(dustPoints);

        return mapRoot;
      }

      function update(dt, camera, opts = {}) {
        if (!mapRoot) return;
        updateDynamicLod(camera, Boolean(opts.scopeZoomed));

        if (radarDishGroup) {
          radarDishGroup.rotation.y += dt * 0.72;
        }

        if (dustUniforms) {
          dustUniforms.uTime.value += dt;
        }
        if (DesertAssets.updateWind) {
          DesertAssets.updateWind(dt);
        }

        for (let i = activeFx.length - 1; i >= 0; i--) {
          const fx = activeFx[i];
          fx.age += dt;
          const u = fx.age / fx.life;
          if (u >= 1) {
            if (fx.group.parent) fx.group.parent.remove(fx.group);
            fx.geo.dispose();
            fx.mat.dispose();
            activeFx.splice(i, 1);
            continue;
          }
          fx.mat.opacity = (1 - u) * 0.78;
          for (let p = 0; p < fx.parts.length; p++) {
            const pt = fx.parts[p];
            pt.mesh.position.x += pt.vx * dt;
            pt.mesh.position.y += pt.vy * dt;
            pt.mesh.position.z += pt.vz * dt;
            pt.vy += (fx.rise ? 2.4 : -9.8) * dt;
            const sc = 1 + u * (fx.rise ? 2.6 : 1.3);
            pt.mesh.scale.setScalar(sc);
          }
        }
      }

      return {
        MAP_CONFIG,
        get SPAWNS() { return buildSpawnData(); },
        build,
        update,
        dispose,
        getTerrainHeight,
        getTerrainNormal,
        getSurfaceType,
        isPositionBlocked,
        getDestructibles: () => destructibles,
        getStats: () => ({ ...stats }),
        getConfig: () => activeConfig,
        getLayoutMeta: () => ({ STONE_HILLS, ROAD_POLYLINES, OUTER_LANDMARKS, getWadiCenterX }),
        setSpawnPreset(presetKey) {
          if (mapRoot) rebuildSpawnDecor(presetKey);
        },
        resetDestructibles() {
          for (let i = 0; i < destructibles.length; i++) destructibles[i].reset();
        },
        spawnImpactDust(pos) {
          if (mapRoot) spawnDustBurst(pos, 0xd8bd92, 12, 6.0, 0.95, 0.9);
        }
      };
    }

    // Export clean zero-leakage DesertMap integration module
      const DesertMap = createDesertMapModule();
      _lazyDesertRuntime = { DesertAssets, DesertMap, MAP_CONFIG };
      return _lazyDesertRuntime;
    }

    function createDesertMap3(renderer, camera, initialSpawnPreset = 'north_vs_south') {
      const rt = getDesertRuntime();
      const { DesertAssets, DesertMap, MAP_CONFIG } = rt;

      const scene = new THREE.Scene();
      const drySky = createDrySkyDome(THREE, 3400);
      const skyDome = drySky.mesh;
      scene.add(skyDome);

      const dirLight = new THREE.DirectionalLight(0xfff1d6, 2.55);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.width = 2048;
      dirLight.shadow.mapSize.height = 2048;
      dirLight.shadow.camera.near = 40;
      dirLight.shadow.camera.far = 640;
      dirLight.shadow.camera.left = -95;
      dirLight.shadow.camera.right = 95;
      dirLight.shadow.camera.top = 95;
      dirLight.shadow.camera.bottom = -95;
      dirLight.shadow.bias = -0.00045;
      dirLight.shadow.normalBias = 0.035;
      scene.add(dirLight);
      scene.add(dirLight.target);

      const hemiLight = new THREE.HemisphereLight(0xdbeeff, 0xb99162, 0.78);
      scene.add(hemiLight);

      // 5 Strictly Dry Desert Lighting Presets (bright daylight + moonlit night)
      const DESERT_LIGHTING_PRESETS = {
        clearDay: {
          sunColor: 0xfff4de, sunIntensity: 3.0, sunPos: [300, 480, 260],
          hemiSky: 0xcfe6ff, hemiGround: 0x9a8d72, hemiIntensity: 1.52,
          fogColor: 0xc8dcf0, fogDensity: 0.00018, exposure: 1.32
        },
        morning: {
          sunColor: 0xfff4df, sunIntensity: 3.45, sunPos: [420, 320, 260],
          hemiSky: 0xe3f2ff, hemiGround: 0xc9a374, hemiIntensity: 1.25,
          fogColor: 0xe9d8ba, fogDensity: 0.00024, exposure: 1.05
        },
        overcast: {
          sunColor: 0xf2ece1, sunIntensity: 2.05, sunPos: [180, 440, 140],
          hemiSky: 0xdedad2, hemiGround: 0xa89476, hemiIntensity: 1.28,
          fogColor: 0xdbd1be, fogDensity: 0.00032, exposure: 1.02
        },
        goldenHour: {
          sunColor: 0xffbf75, sunIntensity: 3.15, sunPos: [-560, 155, 290],
          hemiSky: 0xffd7ab, hemiGround: 0x996540, hemiIntensity: 0.88,
          fogColor: 0xe3ba8a, fogDensity: 0.00030, exposure: 1.03
        },
        night: {
          sunColor: 0x9ab8e8, sunIntensity: 0.58, sunPos: [-380, 420, -320],
          hemiSky: 0x2c4066, hemiGround: 0x1a1714, hemiIntensity: 0.42,
          fogColor: 0x121c30, fogDensity: 0.00048, exposure: 0.96
        }
      };

      const DESERT_QUALITY_MAP = {
        extra_low: { tier: 'extra_low', shadowRes: 0,    far: 3400, fogMult: 1.32, label: 'Ex Low' },
        low:       { tier: 'low',       shadowRes: 1024, far: 3800, fogMult: 1.20, label: 'Low' },
        medium:    { tier: 'medium',    shadowRes: 2048, far: 4200, fogMult: 1.10, label: 'Med' },
        high:      { tier: 'high',      shadowRes: 2048, far: 4600, fogMult: 1.00, label: 'High' },
        ultra:     { tier: 'ultra',     shadowRes: 2048, far: 5400, fogMult: 0.90, label: 'Ultra' }
      };

      let currentLighting = 'morning';
      let currentQuality = 'high';
      let activeSpawnLayout = (initialSpawnPreset === 'ridge_vs_outpost') ? 'ridge_vs_outpost' : 'north_vs_south';

      let mapRoot = DesertMap.build(scene, {
        sizePreset: 'Classic',
        tier: 'high',
        spawnPreset: activeSpawnLayout
      });

      const cfg = DesertMap.getConfig();
      const PLAYABLE_SIZE = cfg.playableSize;
      const PLAYABLE_HALF = PLAYABLE_SIZE * 0.5;

      function normalizeTier(q) {
        const k = String(q || 'high').toLowerCase();
        if (k === 'extra_low' || k === 'ex_low' || k === 'exlow') return 'extra_low';
        if (k === 'med') return 'medium';
        return DESERT_QUALITY_MAP[k] ? k : 'high';
      }

      function computeNormalizedSpawns() {
        const raw = DesertMap.SPAWNS[activeSpawnLayout] || DesertMap.SPAWNS.north_vs_south;
        // teamB = South/SE (Player Allies), teamA = North/NW (Enemies)
        const sTeam = raw.teamB;
        const nTeam = raw.teamA;
        return {
          south: {
            x: sTeam.slots[2].x, y: sTeam.slots[2].y, z: sTeam.slots[2].z,
            heading: sTeam.yaw,
            label: sTeam.label,
            slots: sTeam.slots.map((sl) => ({ x: sl.x, y: sl.y, z: sl.z, heading: sl.yaw }))
          },
          north: {
            x: nTeam.slots[2].x, y: nTeam.slots[2].y, z: nTeam.slots[2].z,
            heading: nTeam.yaw,
            label: nTeam.label,
            slots: nTeam.slots.map((sl) => ({ x: sl.x, y: sl.y, z: sl.z, heading: sl.yaw }))
          }
        };
      }

      let normalizedSpawns = computeNormalizedSpawns();

      function applyLighting(mode) {
        const key = normalizeSkyPreset(mode);
        currentLighting = key;
        const p = DESERT_LIGHTING_PRESETS[key] || DESERT_LIGHTING_PRESETS.morning;
        const qp = DESERT_QUALITY_MAP[currentQuality] || DESERT_QUALITY_MAP.high;
        const effFog = p.fogDensity * qp.fogMult;

        scene.background = new THREE.Color(p.fogColor);
        scene.fog = new THREE.FogExp2(p.fogColor, effFog);
        drySky.applyPreset(key);
        // Tint sky horizon toward warm desert sand so terrain & horizon blend seamlessly
        if (drySky.uniforms && drySky.uniforms.uHorizonColor) {
          drySky.uniforms.uHorizonColor.value.setHex(p.fogColor);
        }

        dirLight.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);
        dirLight.color.setHex(p.sunColor);
        dirLight.intensity = p.sunIntensity;
        hemiLight.color.setHex(p.hemiSky);
        hemiLight.groundColor.setHex(p.hemiGround);
        hemiLight.intensity = p.hemiIntensity;
        renderer.toneMappingExposure = p.exposure;
      if (key === 'clearDay') scene.environmentIntensity = 0.95;
      }

      function applyQuality(qualityKey) {
        const qk = normalizeTier(qualityKey);
        const qp = DESERT_QUALITY_MAP[qk] || DESERT_QUALITY_MAP.high;
        const tierChanged = qk !== currentQuality;
        currentQuality = qk;

        camera.far = Math.max(camera.far || 2400, qp.far);
        camera.updateProjectionMatrix();

        const shadowsOn = qp.shadowRes > 0;
        renderer.shadowMap.enabled = shadowsOn;
        dirLight.castShadow = shadowsOn;
        if (shadowsOn && dirLight.shadow.mapSize.width !== qp.shadowRes) {
          dirLight.shadow.mapSize.width = qp.shadowRes;
          dirLight.shadow.mapSize.height = qp.shadowRes;
          if (dirLight.shadow.map) {
            dirLight.shadow.map.dispose();
            dirLight.shadow.map = null;
          }
        }
        if (tierChanged) {
          mapRoot = DesertMap.build(scene, {
            sizePreset: 'Classic',
            tier: qp.tier,
            spawnPreset: activeSpawnLayout
          });
        }
        applyLighting(currentLighting);
      }

      function setSpawnLayout(layoutKey) {
        const nextKey = (layoutKey === 'ridge_vs_outpost') ? 'ridge_vs_outpost' : 'north_vs_south';
        activeSpawnLayout = nextKey;
        DesertMap.setSpawnPreset(nextKey);
        normalizedSpawns = computeNormalizedSpawns();
        api.SPAWNS = normalizedSpawns;
        return normalizedSpawns;
      }

      // Smooth wall-sliding tank movement resolver for DesertMap blockers
      function resolveTankMovement(prevX, prevZ, nextX, nextZ, radius = 2.05) {
        const limit = PLAYABLE_HALF - radius - 4;
        let rx = THREE.MathUtils.clamp(nextX, -limit, limit);
        let rz = THREE.MathUtils.clamp(nextZ, -limit, limit);
        if (!DesertMap.isPositionBlocked(rx, rz, radius)) {
          return { x: rx, z: rz, collided: false, breachedWall: false };
        }
        // Try axis sliding along X or Z
        if (!DesertMap.isPositionBlocked(rx, prevZ, radius)) {
          return { x: rx, z: prevZ, collided: true, breachedWall: false };
        }
        if (!DesertMap.isPositionBlocked(prevX, rz, radius)) {
          return { x: prevX, z: rz, collided: true, breachedWall: false };
        }
        // Try angled slide offsets
        const dx = rx - prevX, dz = rz - prevZ;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          const ux = dx / len, uz = dz / len;
          const tryAngles = [0.65, -0.65, 1.15, -1.15];
          for (let i = 0; i < tryAngles.length; i++) {
            const c = Math.cos(tryAngles[i]), s = Math.sin(tryAngles[i]);
            const tx = THREE.MathUtils.clamp(prevX + (ux * c - uz * s) * len * 0.72, -limit, limit);
            const tz = THREE.MathUtils.clamp(prevZ + (ux * s + uz * c) * len * 0.72, -limit, limit);
            if (!DesertMap.isPositionBlocked(tx, tz, radius)) {
              return { x: tx, z: tz, collided: true, breachedWall: false };
            }
          }
        }
        return { x: prevX, z: prevZ, collided: true, breachedWall: false };
      }

      // 3D solid raycast checking intact destructibles (mudbrick_wall, metal_shed, fuel_depot) & terrain/stone hills
      function raycastSolid(ox, oy, oz, dx, dy, dz, maxDist, padRadius = 0.08) {
        const dList = DesertMap.getDestructibles();
        let bestT = maxDist + 1;
        let bestType = null;
        let bestDestructible = null;

        // 1. Check intact DesertMap destructibles (oriented bounding boxes)
        for (let i = 0; i < dList.length; i++) {
          const d = dList[i];
          if (d.destroyed) continue;
          const hMax = d.assetId === 'metal_shed' ? 3.0 : (d.assetId === 'mudbrick_wall' ? 2.3 : 1.6);
          const rx = ox - d.position.x;
          const rz = oz - d.position.z;
          const c = Math.cos(d.yaw), sn = Math.sin(d.yaw);
          const lox = rx * c - rz * sn;
          const loz = rx * sn + rz * c;
          const ldx = dx * c - dz * sn;
          const ldz = dx * sn + dz * c;
          const hw = d.hw + padRadius;
          const hd = d.hd + padRadius;

          const invX = Math.abs(ldx) > 1e-8 ? 1 / ldx : (ldx >= 0 ? 1e8 : -1e8);
          const invY = Math.abs(dy) > 1e-8 ? 1 / dy : (dy >= 0 ? 1e8 : -1e8);
          const invZ = Math.abs(ldz) > 1e-8 ? 1 / ldz : (ldz >= 0 ? 1e8 : -1e8);

          let t1 = (-hw - lox) * invX, t2 = (hw - lox) * invX;
          let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
          t1 = (d.position.y - 0.3 - oy) * invY; t2 = (d.position.y + hMax + padRadius - oy) * invY;
          tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
          t1 = (-hd - loz) * invZ; t2 = (hd - loz) * invZ;
          tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
          if (tmax >= 0 && tmin <= tmax && tmin < bestT) {
            const th = tmin >= 0 ? tmin : 0;
            if (th < bestT) {
              bestT = th;
              bestType = d.assetId;
              bestDestructible = d;
            }
          }
        }

        // 2. Step-march static rock/hill/compound blockers along ray (above ground clearance)
        const marchSteps = Math.max(2, Math.min(36, Math.ceil(Math.min(maxDist, bestT) / 6.0)));
        const marchLimit = Math.min(maxDist, bestT);
        for (let s = 1; s <= marchSteps; s++) {
          const t = (s / marchSteps) * marchLimit;
          const sx = ox + dx * t;
          const sy = oy + dy * t;
          const sz = oz + dz * t;
          const gy = DesertMap.getTerrainHeight(sx, sz);
          if (sy <= gy) {
            bestT = t;
            bestType = 'terrain';
            bestDestructible = null;
            break;
          }
          if (sy < gy + 4.8 && DesertMap.isPositionBlocked(sx, sz, 0.35)) {
            bestT = t;
            bestType = 'rock_blocker';
            bestDestructible = null;
            break;
          }
        }

        if (bestT <= maxDist) {
          return {
            t: bestT,
            x: ox + dx * bestT,
            y: oy + dy * bestT,
            z: oz + dz * bestT,
            type: bestType,
            destructible: bestDestructible
          };
        }
        return null;
      }

      // Wire DesertMap destructibles (mudbrick_wall, metal_shed, fuel_depot chain blasts)
      function damageDestructibleAt(x, y, z, radius = 4.5, damage = 110, opts = {}) {
        const dList = DesertMap.getDestructibles();
        const isMg = !!opts.isMg;
        const caliberMm = opts.caliberMm || (isMg ? 12.7 : 120);
        const shellCode = String(opts.shellCode || (isMg ? 'MG' : 'HE')).toUpperCase();
        const isAutocannon = isMg && caliberMm >= 20;
        const isExplosive = shellCode === 'HE' || shellCode === 'HESH' || shellCode === 'HEAT';

        const fuelBlasts = [];
        let hitCount = 0;
        let destroyedCount = 0;

        for (let i = 0; i < dList.length; i++) {
          const d = dList[i];
          if (d.destroyed) continue;
          const dist = Math.hypot(x - d.position.x, z - d.position.z);
          if (dist > radius + Math.max(d.hw, d.hd)) continue;

          // Caliber rules:
          // - mudbrick_wall: main gun / HE breaches into passable rubble; light MG bounces off
          // - metal_shed: 20mm/30mm autocannons & main shells penetrate/shred with sparks
          // - fuel_depot: main shells & autocannons/heavy MG ignite chain explosion!
          let dmgAmt = damage;
          if (d.assetId === 'mudbrick_wall') {
            if (isMg && !isAutocannon) continue;
            dmgAmt = isAutocannon ? 14 : (isExplosive ? 135 : 95);
          } else if (d.assetId === 'metal_shed') {
            dmgAmt = isMg ? (isAutocannon ? 22 : 6) : 90;
          } else if (d.assetId === 'fuel_depot') {
            dmgAmt = isMg ? (isAutocannon ? 30 : 18) : (isExplosive ? 135 : 110);
          }

          const wasIntact = !d.destroyed;
          // Track any nearby flammable fuel depots before chain blast triggers
          const preFlammableIntact = d.flammable ? dList.filter((o) => o.flammable && !o.destroyed) : [];
          const killed = d.damage(dmgAmt, isMg ? 'autocannon' : shellCode);
          hitCount++;
          if (killed && wasIntact) {
            destroyedCount++;
            if (d.flammable) {
              fuelBlasts.push({ x: d.position.x, y: d.position.y + 0.9, z: d.position.z, radius: 13.5, damage: 340 });
              // Capture chain-detonated neighboring fuel depots for splash damage!
              for (let j = 0; j < preFlammableIntact.length; j++) {
                const other = preFlammableIntact[j];
                if (other !== d && other.destroyed) {
                  fuelBlasts.push({ x: other.position.x, y: other.position.y + 0.9, z: other.position.z, radius: 13.5, damage: 320 });
                }
              }
            }
          }
        }
        return { hitCount, destroyedCount, fuelBlasts };
      }

      // Pre-bake authentic Arid Desert Ridge & Wadi top-down tactical minimap
      const minimapCache = document.createElement('canvas');
      minimapCache.width = 172;
      minimapCache.height = 172;
      (function bakeDesertMinimap() {
        const w = 172, h = 172, ctx = minimapCache.getContext('2d');
        const img = ctx.createImageData(w, h);
        const data = img.data;
        const stepS = PLAYABLE_SIZE / w;
        for (let py = 0; py < h; py++) {
          const wz = -PLAYABLE_HALF + (py + 0.5) * stepS;
          for (let px = 0; px < w; px++) {
            const wx = -PLAYABLE_HALF + (px + 0.5) * stepS;
            const elev = DesertMap.getTerrainHeight(wx, wz);
            const surf = DesertMap.getSurfaceType(wx, wz);
            let r = 188, g = 158, b = 112;
            if (surf.type === 'compacted_track') { r = 128; g = 104; b = 74; }
            else if (surf.type === 'loose_wadi_silt') { r = 148; g = 132; b = 106; }
            else if (surf.type === 'hardpan_gravel') { r = 166; g = 136; b = 96; }
            // Elevation shading: darker sunken wadi, brighter sandstone ridge & rocky flank massifs
            const shade = THREE.MathUtils.clamp(0.84 + elev * 0.014, 0.52, 1.32);
            if (elev > 22) { r = 132; g = 88; b = 62; }
            const idx = (py * w + px) * 4;
            data[idx]     = Math.min(255, Math.max(0, Math.round(r * shade)));
            data[idx + 1] = Math.min(255, Math.max(0, Math.round(g * shade)));
            data[idx + 2] = Math.min(255, Math.max(0, Math.round(b * shade)));
            data[idx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);

        const toPx = (wx, wz) => [((wx + PLAYABLE_HALF) / PLAYABLE_SIZE) * w, ((wz + PLAYABLE_HALF) / PLAYABLE_SIZE) * h];
        const s = PLAYABLE_SIZE / 1000;
        // Mark East Outpost compound
        const [ox, oz] = toPx(308 * s, 18 * s);
        ctx.fillStyle = 'rgba(218, 200, 170, 0.85)';
        ctx.fillRect(ox - 5, oz - 5, 10, 10);
        // Mark North Oasis green pocket
        const [ax, az] = toPx(-158 * s, -286 * s);
        ctx.fillStyle = '#4e7c44';
        ctx.beginPath(); ctx.arc(ax, az, 4.5, 0, Math.PI * 2); ctx.fill();
      })();

      const debugStats = {
        activeMap: 'map3',
        qualityTier: 'High',
        within100mCount: 0,
        outside100mLodCount: 0,
        treeInstanceCount: 0,
        bushGrassInstanceCount: 0,
        playerSideSpawn: '(-20, 553)',
        enemySideSpawn: '(36, -553)'
      };

      function syncDebugStats() {
        const st = DesertMap.getStats();
        const qp = DESERT_QUALITY_MAP[currentQuality] || DESERT_QUALITY_MAP.high;
        debugStats.activeMap = 'map3';
        debugStats.qualityTier = qp.label;
        debugStats.treeInstanceCount = st.rockPropCount || 0;
        debugStats.bushGrassInstanceCount = st.foliageCount || 0;
        debugStats.within100mCount = st.within100m || 0;
        debugStats.outside100mLodCount = st.outside100m || 0;
        debugStats.playerSideSpawn = '(' + Math.round(normalizedSpawns.south.x) + ', ' + Math.round(normalizedSpawns.south.z) + ')';
        debugStats.enemySideSpawn = '(' + Math.round(normalizedSpawns.north.x) + ', ' + Math.round(normalizedSpawns.north.z) + ')';
        return debugStats;
      }

      applyLighting('morning');

      function update(dt, elapsed, camPos, focusTarget, frustum = null, cullEnabled = false, padRadius = 2.0, scopeZoomed = false) {
        drySky.uniforms.uTime.value = elapsed || (drySky.uniforms.uTime.value + dt);
        if (camPos) skyDome.position.copy(camPos);
        // Texel-snapped shadow camera tracking around player (eliminates shimmering & concentrates shadow res!)
        if (focusTarget && dirLight.castShadow) {
          const p = DESERT_LIGHTING_PRESETS[currentLighting] || DESERT_LIGHTING_PRESETS.morning;
          const mapSz = Math.max(512, dirLight.shadow.mapSize.width || 1024);
          const frustSpan = (dirLight.shadow.camera.right - dirLight.shadow.camera.left) || 330;
          const texelWorld = frustSpan / mapSz;
          const sx = Math.round(focusTarget.x / texelWorld) * texelWorld;
          const sy = Math.round(focusTarget.y / texelWorld) * texelWorld;
          const sz = Math.round(focusTarget.z / texelWorld) * texelWorld;
          const spLen = Math.hypot(p.sunPos[0], p.sunPos[1], p.sunPos[2]) || 1;
          const sunDist = 360;
          dirLight.target.position.set(sx, sy, sz);
          dirLight.position.set(sx + (p.sunPos[0] / spLen) * sunDist, sy + (p.sunPos[1] / spLen) * sunDist, sz + (p.sunPos[2] / spLen) * sunDist);
        }
        DesertMap.update(dt, camera, { scopeZoomed });
        syncDebugStats();
      }

      function updateDistanceLOD(camPos, qualityKey, frustum = null, cullEnabled = false, padRadius = 2.0, scopeZoomed = false) {
        DesertMap.update(0, camera, { scopeZoomed });
        return syncDebugStats();
      }

      function getCameraPreset(key) {
        const s = PLAYABLE_SIZE / 1000;
        if (key === 'northCorner') return { target: new THREE.Vector3(normalizedSpawns.north.x, 12, normalizedSpawns.north.z), yaw: 0.25, pitch: 0.48, dist: 120 };
        if (key === 'southCorner') return { target: new THREE.Vector3(normalizedSpawns.south.x, 12, normalizedSpawns.south.z), yaw: 3.35, pitch: 0.48, dist: 120 };
        if (key === 'centerTracks') return { target: new THREE.Vector3(-16 * s, 16, 10 * s), yaw: 0.55, pitch: 0.45, dist: 145 };
        if (key === 'steelBridge' || key === 'woodenBridges') return { target: new THREE.Vector3(-278 * s, 4, -8 * s), yaw: 0.88, pitch: 0.44, dist: 145 };
        if (key === 'trenches') return { target: new THREE.Vector3(308 * s, 10, 18 * s), yaw: -0.75, pitch: 0.46, dist: 145 };
        return { target: new THREE.Vector3(0, 18, 0), yaw: 0.62, pitch: 0.58, dist: 540 };
      }

      function dispose() {
        // Remove mapRoot from scene FIRST, then call DesertMap.dispose()
        if (mapRoot && mapRoot.parent) mapRoot.parent.remove(mapRoot);
        DesertMap.dispose();
        if (skyDome && skyDome.parent) skyDome.parent.remove(skyDome);
        if (dirLight && dirLight.parent) dirLight.parent.remove(dirLight);
        if (hemiLight && hemiLight.parent) hemiLight.parent.remove(hemiLight);
        if (dirLight.shadow && dirLight.shadow.map) { dirLight.shadow.map.dispose(); dirLight.shadow.map = null; }
        if (skyDome.geometry) skyDome.geometry.dispose();
        if (skyDome.material) skyDome.material.dispose();
        mapRoot = null;
      }

      const api = {
        id: 'map3',
        name: 'Map 3 · Arid Desert Ridge & Wadi',
        size: PLAYABLE_SIZE,
        half: PLAYABLE_HALF,
        waterLevel: -999,
        scene,
        get mapRoot() { return mapRoot; },
        drySky,
        DesertAssets,
        DesertMap,
        MAP_CONFIG,
        SPAWNS: normalizedSpawns,
        setSpawnLayout,
        getSpawnLayout: () => activeSpawnLayout,
        getTerrainHeight: (x, z) => DesertMap.getTerrainHeight(x, z),
        getDriveSurfaceHeight: (x, z) => DesertMap.getTerrainHeight(x, z),
        getTerrainNormal: (x, z) => DesertMap.getTerrainNormal(x, z),
        getSurfaceType: (x, z) => {
          const st = DesertMap.getSurfaceType(x, z);
          return (st && st.type) ? st.type : 'sand_dune';
        },
        isPositionBlocked: (x, z, r = 2.05) => {
          if (Math.abs(x) > PLAYABLE_HALF - r || Math.abs(z) > PLAYABLE_HALF - r) return true;
          return DesertMap.isPositionBlocked(x, z, r);
        },
        resolveTankMovement,
        raycastSolid,
        getDestructibles: () => DesertMap.getDestructibles(),
        damageDestructibleAt,
        damageWallAt: (x, y, z, r, f) => {
          const res = damageDestructibleAt(x, y, z, r || 4.5, 110, { shellCode: 'HE' });
          return res.destroyedCount;
        },
        resetWalls: () => DesertMap.resetDestructibles(),
        resetDestructibles: () => DesertMap.resetDestructibles(),
        getBridgeStatus: () => [],
        getZoneLabel: (x, z) => {
          const s = PLAYABLE_SIZE / 1000;
          const nx = x / s, nz = z / s;
          if (Math.hypot(nx - 308, nz - 18) < 95) return 'EAST OUTPOST & RADAR';
          if (Math.hypot(nx + 158, nz + 286) < 75) return 'NORTH OASIS POCKET';
          if (Math.abs(nx + 262) < 90 && Math.abs(nz) < 340) return 'SUNKEN WEST WADI';
          if (Math.abs(nx) < 165 && Math.abs(nz) < 90) return 'CENTER RIDGE PASS';
          if (nz < -310) return 'NORTH STAGING COMPOUND';
          if (nz > 310) return 'SOUTH STAGING COMPOUND';
          return 'ARID DESERT BASIN';
        },
        setLighting: applyLighting,
        setSkyPreset: applyLighting,
        setQuality: applyQuality,
        update,
        updateDistanceLOD,
        getCameraPreset,
        getDebugStats: syncDebugStats,
        getRestockAnchors: () => {
          const sSp = normalizedSpawns.south;
          const nSp = normalizedSpawns.north;
          const pickClear = (sp, forwardDist, sideDist) => {
            const fSin = Math.sin(sp.heading || 0), fCos = Math.cos(sp.heading || 0);
            const rX = fCos, rZ = -fSin;
            let x = sp.x + fSin * forwardDist + rX * sideDist;
            let z = sp.z + fCos * forwardDist + rZ * sideDist;
            for (let t = 0; t < 16 && DesertMap.isPositionBlocked(x, z, 4.2); t++) {
              const a = t * 0.65;
              x = sp.x + fSin * (forwardDist + 6) + Math.cos(a) * (6 + t * 2.6);
              z = sp.z + fCos * (forwardDist + 6) + Math.sin(a) * (6 + t * 2.6);
            }
            return { x, y: DesertMap.getTerrainHeight(x, z), z };
          };
          return [
            { id: 'restock_ally',  team: 'ally',  label: 'ALLY COMPOUND RESTOCK',  ...pickClear(sSp, 32, 22), radius: 9.0 },
            { id: 'restock_enemy', team: 'enemy', label: 'ENEMY COMPOUND RESTOCK', ...pickClear(nSp, 32, -22), radius: 9.0 }
          ];
        },
        drawMinimapBase: (ctx, w, h) => ctx.drawImage(minimapCache, 0, 0, w, h),
        getAiWaypoints: (team, role, lane) => {
          const s = PLAYABLE_SIZE / 1000;
          const isAlly = team === 'ally';
          if (role === 'SNIPER') {
            // Hull-down Center Ridge saddles & South/North overwatch dunes
            return isAlly
              ? (lane === 'west' ? { x: -110 * s, z: 72 * s } : { x: 108 * s, z: 66 * s })
              : (lane === 'west' ? { x: -108 * s, z: -74 * s } : { x: 102 * s, z: -68 * s });
          }
          if (role === 'FLANKER') {
            // West Wadi sunken flank & East Outpost / North Oasis corridor
            return isAlly
              ? (lane === 'west' ? { x: -272 * s, z: -48 * s } : { x: 304 * s, z: 18 * s })
              : (lane === 'west' ? { x: -268 * s, z: 58 * s } : { x: 298 * s, z: 32 * s });
          }
          // Brawlers contest Center Pass Saddle or East Outpost
          return isAlly
            ? { x: lane === 'west' ? -18 * s : 128 * s, z: 12 * s }
            : { x: lane === 'west' ? -16 * s : 126 * s, z: -14 * s };
        },
        dispose
      };
      return api;
    }


  return {
    ForestTerrain,
    DRY_SKY_PRESETS,
    normalizeSkyPreset,
    createDrySkyDome,
    createOriginalMap1,
    createOriginalMap2,
    createDesertMap3
  };
}
