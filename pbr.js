import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ==========================================================================
   Battle of Armour — Procedural PBR Cache, Trees, Rocks & Volumetric Pipeline
   ========================================================================== */
let _pbrHostRenderer = null;
export function setPbrHostRenderer(r) {
  _pbrHostRenderer = r || null;
}

function buildWarmHangarEnvScene() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x23201c);
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ color: 0x3b352d })
  );
  floorBounce.rotation.x = -Math.PI / 2;
  floorBounce.position.set(0, -6, 0);
  envScene.add(floorBounce);
  const warmSkylight = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 12),
    new THREE.MeshBasicMaterial({ color: 0xffd292 })
  );
  warmSkylight.position.set(16, 10, 2);
  warmSkylight.lookAt(0, 0, 0);
  envScene.add(warmSkylight);
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffe4bd });
  for (const sz of [-6, 4]) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(14, 1.8), stripMat);
    strip.position.set(0, 12, sz);
    strip.rotation.x = Math.PI / 2;
    envScene.add(strip);
  }
  const coolDoorSky = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 12),
    new THREE.MeshBasicMaterial({ color: 0x8dbce6 })
  );
  coolDoorSky.position.set(0, 4, -18);
  envScene.add(coolDoorSky);
  const leftFill = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 8),
    new THREE.MeshBasicMaterial({ color: 0x4b5c6e })
  );
  leftFill.position.set(-16, 4, 2);
  leftFill.lookAt(0, 0, 0);
  envScene.add(leftFill);
  return envScene;
}

export const SharedPreviewGL = (() => {
      let glRenderer = null;
      let sharedEnvTex = null;
      let curW = 0;
      let curH = 0;
      let curDpr = 1;
      const _protectedTex = new WeakSet();
      const _protectedMat = new WeakSet();
      const _protectedGeo = new WeakSet();

      function ensureGL() {
        if (glRenderer) return glRenderer;
        const offCanvas = document.createElement('canvas');
        glRenderer = new THREE.WebGLRenderer({
          canvas: offCanvas,
          antialias: true,
          alpha: true,
          powerPreference: 'default',
          preserveDrawingBuffer: false
        });
        glRenderer.toneMapping = THREE.ACESFilmicToneMapping;
        glRenderer.toneMappingExposure = 1.24;
        glRenderer.outputColorSpace = THREE.SRGBColorSpace;
        window.__BOA_WEBGL_CTX_COUNT = 2;
        return glRenderer;
      }

      function getEnvTexture() {
        if (sharedEnvTex) return sharedEnvTex;
        const gl = ensureGL();
        const pm = new THREE.PMREMGenerator(gl);
        sharedEnvTex = pm.fromScene(buildWarmHangarEnvScene(), 0.04).texture;
        pm.dispose();
        _protectedTex.add(sharedEnvTex);
        return sharedEnvTex;
      }

      function registerProtected(obj) {
        if (!obj) return;
        if (obj.isTexture) _protectedTex.add(obj);
        else if (obj.isMaterial) _protectedMat.add(obj);
        else if (obj.isBufferGeometry) _protectedGeo.add(obj);
      }

      function disposeSubtree(root) {
        if (!root) return;
        const geos = new Set();
        const mats = new Set();
        root.traverse((n) => {
          if (n.geometry && !n.geometry.userData?._sharedCached && !n.geometry.userData?._sharedAsset && !_protectedGeo.has(n.geometry)) {
            geos.add(n.geometry);
          }
          if (n.material) {
            const list = Array.isArray(n.material) ? n.material : [n.material];
            for (let i = 0; i < list.length; i++) {
              const m = list[i];
              if (m && !m.userData?._sharedCached && !m.userData?._sharedAsset && !_protectedMat.has(m)) mats.add(m);
            }
          }
        });
        geos.forEach((g) => { try { g.dispose(); } catch (e) {} });
        mats.forEach((m) => {
          try {
            const texKeys = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap'];
            for (let i = 0; i < texKeys.length; i++) {
              const t = m[texKeys[i]];
              if (t && t.isTexture && !t.userData?._sharedCached && !t.userData?._sharedAsset && !_protectedTex.has(t)) {
                t.dispose();
              }
            }
            m.dispose();
          } catch (e) {}
        });
      }

      function createCanvasProxy(targetCanvas, opts = {}) {
        const ctx2d = targetCanvas ? targetCanvas.getContext('2d') : null;
        const stateObj = {
          width: 300,
          height: 200,
          dpr: Math.min(window.devicePixelRatio || 1, opts.maxDpr || 1.5),
          clearHex: opts.clearColor !== undefined ? opts.clearColor : 0x000000,
          clearAlpha: opts.alpha === false ? 1 : 0,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: opts.exposure || 1.24,
          outputColorSpace: THREE.SRGBColorSpace
        };

        return {
          isSharedPreviewProxy: true,
          domElement: targetCanvas,
          get toneMapping() { return stateObj.toneMapping; },
          set toneMapping(v) { stateObj.toneMapping = v; },
          get toneMappingExposure() { return stateObj.toneMappingExposure; },
          set toneMappingExposure(v) { stateObj.toneMappingExposure = v; },
          get outputColorSpace() { return stateObj.outputColorSpace; },
          set outputColorSpace(v) { stateObj.outputColorSpace = v; },
          setPixelRatio(r) {
            stateObj.dpr = Math.min(r || 1, opts.maxDpr || 1.5);
          },
          setClearColor(col, alpha = 1) {
            stateObj.clearHex = col;
            stateObj.clearAlpha = alpha;
          },
          setSize(w, h, updateStyle = true) {
            stateObj.width = Math.max(16, Math.round(w));
            stateObj.height = Math.max(16, Math.round(h));
            if (targetCanvas) {
              const pw = Math.max(16, Math.round(stateObj.width * stateObj.dpr));
              const ph = Math.max(16, Math.round(stateObj.height * stateObj.dpr));
              if (targetCanvas.width !== pw) targetCanvas.width = pw;
              if (targetCanvas.height !== ph) targetCanvas.height = ph;
              if (updateStyle) {
                targetCanvas.style.width = stateObj.width + 'px';
                targetCanvas.style.height = stateObj.height + 'px';
              }
            }
          },
          render(sc, cam) {
            if (!targetCanvas || !ctx2d || !sc || !cam) return;
            const gl = ensureGL();
            const pw = targetCanvas.width || Math.max(16, Math.round(stateObj.width * stateObj.dpr));
            const ph = targetCanvas.height || Math.max(16, Math.round(stateObj.height * stateObj.dpr));
            if (curW !== stateObj.width || curH !== stateObj.height || curDpr !== stateObj.dpr) {
              curW = stateObj.width;
              curH = stateObj.height;
              curDpr = stateObj.dpr;
              gl.setPixelRatio(curDpr);
              gl.setSize(curW, curH, false);
            }
            gl.toneMapping = stateObj.toneMapping;
            gl.toneMappingExposure = stateObj.toneMappingExposure;
            gl.setClearColor(stateObj.clearHex, stateObj.clearAlpha);
            gl.clear();
            gl.render(sc, cam);
            ctx2d.clearRect(0, 0, pw, ph);
            ctx2d.drawImage(gl.domElement, 0, 0, pw, ph);
          }
        };
      }

      return {
        ensureGL,
        getEnvTexture,
        createCanvasProxy,
        disposeSubtree,
        registerProtected,
        getContextCount: () => window.__BOA_WEBGL_CTX_COUNT || 1
      };
    })();
    window.SharedPreviewGL = SharedPreviewGL;
    const _globalTankTexCache = new Map();
    export function getCachedTankTex(key, factory) {
      let val = _globalTankTexCache.get(key);
      if (!val) {
        val = factory();
        _globalTankTexCache.set(key, val);
        if (val) {
          if (val.isTexture) { val.userData = val.userData || {}; val.userData._sharedCached = true; SharedPreviewGL.registerProtected(val); }
          else if (typeof val === 'object') {
            for (const k of Object.keys(val)) {
              const t = val[k];
              if (t && t.isTexture) { t.userData = t.userData || {}; t.userData._sharedCached = true; SharedPreviewGL.registerProtected(t); }
            }
          }
        }
      }
      return val;
    }

    /* ==========================================================================
       GLOBAL PROCEDURAL PBR TEXTURE CACHE, FRACTAL TREES & ROCK DISPLACEMENT
       Wired directly to 5-tier Tanks & Scenery settings (extra_low .. ultra)
       ========================================================================== */
export const ProceduralPBRCache = (() => {
      const cache = new Map(); // key: `${matKey}@${res}@${mode}` -> { map, normalMap, roughnessMap, metalnessMap, heightMap, alphaMap, res, prefix }

      function normTier(tier) {
        const k = String(tier || 'high').trim().toLowerCase();
        if (k === 'extra_low' || k === 'ex_low' || k === 'exlow') return 'extra_low';
        if (k === 'low') return 'low';
        if (k === 'med' || k === 'medium') return 'medium';
        if (k === 'ultra') return 'ultra';
        return 'high';
      }

      function getTierSpec(tier) {
        const t = normTier(tier);
        if (t === 'extra_low') return { tier: t, res: 0,    useAlbedo: false, useNormal: false, useRough: false, useMetal: false, useHeight: false, aniso: 1 };
        if (t === 'low')       return { tier: t, res: 256,  useAlbedo: true,  useNormal: false, useRough: false, useMetal: false, useHeight: false, aniso: 2 };
        if (t === 'medium')    return { tier: t, res: 512,  useAlbedo: true,  useNormal: true,  useRough: true,  useMetal: false, useHeight: false, aniso: 4 };
        if (t === 'ultra')     return { tier: t, res: 1024, useAlbedo: true,  useNormal: true,  useRough: true,  useMetal: true,  useHeight: true,  aniso: 8 };
        return                        { tier: t, res: 512,  useAlbedo: true,  useNormal: true,  useRough: true,  useMetal: true,  useHeight: false, aniso: 4 };
      }

      // Fast seamless wrap hash & multi-octave value noise for zero-seam tiling
      function hash2(ix, iy, seed) {
        let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1597334677);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
      }

      function tileNoise(u, v, period, seed) {
        const x = u * period;
        const y = v * period;
        const ix = Math.floor(x), iy = Math.floor(y);
        const fx = x - ix, fy = y - iy;
        const sx = fx * fx * (3 - 2 * fx);
        const sy = fy * fy * (3 - 2 * fy);
        const x0 = ((ix % period) + period) % period;
        const y0 = ((iy % period) + period) % period;
        const x1 = (x0 + 1) % period;
        const y1 = (y0 + 1) % period;
        const n00 = hash2(x0, y0, seed);
        const n10 = hash2(x1, y0, seed);
        const n01 = hash2(x0, y1, seed);
        const n11 = hash2(x1, y1, seed);
        return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy;
      }

      function makeMulberry(seed) {
        let a = seed >>> 0;
        return () => {
          a |= 0; a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      // True 3x3 Sobel filter converting height canvas/Float32Array -> tangent-space RGB normal canvas
      function heightToNormalCanvas(heightData, size, strength = 2.6) {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(size, size);
        const out = img.data;
        const mask = size - 1;
        const isPow2 = (size & mask) === 0;
        const at = isPow2
          ? (x, y) => heightData[((y & mask) * size) + (x & mask)]
          : (x, y) => heightData[(((y % size) + size) % size) * size + (((x % size) + size) % size)];

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
            const l  = at(x - 1, y),                        r  = at(x + 1, y);
            const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);
            const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
            const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
            const dz = 1.0;
            const invLen = 1.0 / Math.hypot(dx, dy, dz);
            const idx = (y * size + x) * 4;
            out[idx]     = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
            out[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
            out[idx + 2] = Math.round((( dz * invLen) * 0.5 + 0.5) * 255);
            out[idx + 3] = 255;
          }
        }
        ctx.putImageData(img, 0, 0);
        return c;
      }

      function floatToGrayCanvas(arr, size) {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(size, size);
        const d = img.data;
        for (let i = 0, p = 0; i < arr.length; i++, p += 4) {
          const v = Math.max(0, Math.min(255, Math.round(arr[i] * 255)));
          d[p] = v; d[p + 1] = v; d[p + 2] = v; d[p + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        return c;
      }

      function wrapCanvasTex(canvas, isColor, repeatX = 1, repeatY = 1, aniso = 4) {
        const tex = new THREE.CanvasTexture(canvas);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.anisotropy = Math.min(aniso, (_pbrHostRenderer && _pbrHostRenderer.capabilities && _pbrHostRenderer.capabilities.getMaxAnisotropy) ? _pbrHostRenderer.capabilities.getMaxAnisotropy() : 4);
        if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
        tex.userData = tex.userData || {};
        tex.userData._sharedCached = true;
        tex.needsUpdate = true;
        if (typeof SharedPreviewGL !== 'undefined') SharedPreviewGL.registerProtected(tex);
        return tex;
      }

      // Generators: return { albedoCanvas, heightArr, roughArr, metalArr, normalStrength, repeat }
      function generateTankArmorData(tankKey, size, spec) {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const needFields = spec.useNormal || spec.useRough || spec.useMetal || spec.useHeight;
        const hArr = needFields ? new Float32Array(size * size) : null;
        const rArr = spec.useRough ? new Float32Array(size * size) : null;
        const mArr = spec.useMetal ? new Float32Array(size * size) : null;

        const palettes = {
          tank_m1a2:        { base: '#c7b18c', dark: '#a6906d', accent: '#d8c5a1', grit: 1.0, seed: 101, digital: false, metalBase: 0.24, roughBase: 0.72 },
          tank_t90a:        { base: '#55614a', dark: '#3d4735', accent: '#68755a', grit: 1.25, seed: 202, digital: false, metalBase: 0.34, roughBase: 0.68 },
          tank_leopard2a7:  { base: '#5d6652', dark: '#42493b', accent: '#717a65', grit: 0.78, seed: 303, digital: false, metalBase: 0.28, roughBase: 0.64 },
          tank_challenger2: { base: '#c4ab82', dark: '#9e8762', accent: '#d6be96', grit: 0.95, seed: 404, digital: false, metalBase: 0.26, roughBase: 0.70 },
          tank_type99a:     { base: '#5c694c', dark: '#3c4534', accent: '#8e8a6c', grit: 0.85, seed: 505, digital: true,  metalBase: 0.30, roughBase: 0.66 }
        };
        const pal = palettes[tankKey] || palettes.tank_m1a2;
        const rng = makeMulberry(pal.seed + size);

        // 1. Base painted RHA coat / PLA digital pixel camo
        ctx.fillStyle = pal.base;
        ctx.fillRect(0, 0, size, size);
        if (pal.digital) {
          const cell = Math.max(8, size / 16);
          const cols = [pal.base, pal.dark, pal.accent, '#48543d'];
          for (let py = 0; py < size; py += cell) {
            for (let px = 0; px < size; px += cell) {
              const v = rng();
              if (v > 0.38) {
                ctx.fillStyle = cols[Math.floor(rng() * cols.length)];
                ctx.fillRect(px, py, cell * (rng() > 0.65 ? 2 : 1), cell);
              }
            }
          }
        } else {
          // Subtle rolled steel tonal mottling & CARC anti-slip grit
          for (let i = 0; i < 140; i++) {
            const x = rng() * size, y = rng() * size, rad = (0.04 + rng() * 0.14) * size;
            const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
            g.addColorStop(0, rng() > 0.5 ? 'rgba(255,248,232,0.055)' : 'rgba(20,18,14,0.065)');
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
          }
        }

        // 2. Welded armor plate seam grid + recessed hex bolts
        const step = size / 4;
        ctx.strokeStyle = 'rgba(18, 20, 22, 0.36)';
        ctx.lineWidth = Math.max(1, size / 256);
        for (let k = 0; k <= 4; k++) {
          const p = Math.round(k * step);
          ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
        }
        // Subtle metallic edge wear scratches along seams
        ctx.strokeStyle = 'rgba(210, 216, 222, 0.14)';
        ctx.lineWidth = Math.max(1, size / 384);
        for (let i = 0; i < 34; i++) {
          const sx = rng() * size, sy = rng() * size;
          ctx.beginPath(); ctx.moveTo(sx, sy);
          ctx.lineTo(sx + (rng() - 0.5) * size * 0.12, sy + (rng() - 0.5) * size * 0.05);
          ctx.stroke();
        }

        // 3. Pixel-level height (weld grooves, grit, bolts), roughness, metalness
        if (needFields) {
          const inv = 1 / size;
          const seamHalf = Math.max(1.5, size * 0.0045);
          for (let y = 0; y < size; y++) {
            const v = y * inv;
            const dySeam = Math.min(y % step, step - (y % step));
            for (let x = 0; x < size; x++) {
              const u = x * inv;
              const dxSeam = Math.min(x % step, step - (x % step));
              const idx = y * size + x;
              const n1 = tileNoise(u, v, 16, pal.seed);
              const n2 = tileNoise(u, v, 48, pal.seed + 17);
              const grit = (n1 * 0.55 + n2 * 0.45 - 0.5) * 0.24 * pal.grit;
              const onSeam = (dxSeam < seamHalf || dySeam < seamHalf);
              const onWeldLip = !onSeam && (dxSeam < seamHalf * 2.4 || dySeam < seamHalf * 2.4);
              let h = 0.52 + grit;
              if (onSeam) h -= 0.26;
              else if (onWeldLip) h += 0.10;
              hArr[idx] = Math.max(0, Math.min(1, h));
              if (rArr) {
                let r = pal.roughBase + (n2 - 0.5) * 0.22;
                if (onSeam) r += 0.16;
                else if (onWeldLip) r -= 0.14;
                rArr[idx] = Math.max(0.18, Math.min(0.96, r));
              }
              if (mArr) {
                let m = pal.metalBase + (n1 - 0.5) * 0.14;
                if (onWeldLip) m += 0.30; // polished bare-steel edge wear
                else if (onSeam) m -= 0.12;
                mArr[idx] = Math.max(0.05, Math.min(0.92, m));
              }
            }
          }
        }
        return { albedoCanvas: c, heightArr: hArr, roughArr: rArr, metalArr: mArr, normalStrength: 2.2, repeat: [2, 2] };
      }

      function generateTerrainOrRockData(matKey, size, spec) {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const img = ctx.createImageData(size, size);
        const out = img.data;
        const needFields = spec.useNormal || spec.useRough || spec.useMetal || spec.useHeight;
        const hArr = needFields ? new Float32Array(size * size) : null;
        const rArr = spec.useRough ? new Float32Array(size * size) : null;
        const inv = 1 / size;

        const seedMap = {
          terrain_map1: 711,
          terrain_map2_asphalt: 722,
          terrain_map2_brick: 733,
          terrain_map2_concrete: 744,
          terrain_map3_sand: 755,
          rock_granite: 766,
          rock_sandstone: 777,
          bark_european: 788,
          bark_palm: 799
        };
        const seed = seedMap[matKey] || 701;

        for (let y = 0; y < size; y++) {
          const v = y * inv;
          for (let x = 0; x < size; x++) {
            const u = x * inv;
            const idx = y * size + x;
            const p = idx * 4;
            const nLow = tileNoise(u, v, 8, seed);
            const nMid = tileNoise(u, v, 24, seed + 13);
            const nHi  = tileNoise(u, v, 64, seed + 29);
            let r = 140, g = 140, b = 140, h = 0.5, rough = 0.85;

            if (matKey === 'terrain_map1') {
              // European Forest grass / loam / damp mud patches (neutral-bright so vertexColors tint cleanly!)
              const f = nLow * 0.52 + nMid * 0.33 + nHi * 0.15;
              const mud = f < 0.40 ? (0.40 - f) * 2.1 : 0;
              r = 196 + (f - 0.5) * 52 - mud * 26;
              g = 204 + (f - 0.5) * 58 - mud * 34;
              b = 186 + (f - 0.5) * 44 - mud * 30;
              h = f;
              rough = 0.88 - mud * 0.28 + (nHi - 0.5) * 0.12;
            } else if (matKey === 'terrain_map2_asphalt') {
              const agg = nMid * 0.45 + nHi * 0.55;
              const tarCrack = Math.abs(nLow - 0.5) < 0.018 ? 1.0 : 0.0;
              const vCol = 76 + (agg - 0.5) * 34 - tarCrack * 26;
              r = vCol; g = vCol + 2; b = vCol + 5;
              h = agg * 0.72 - tarCrack * 0.28;
              rough = 0.82 - tarCrack * 0.22 + (nHi - 0.5) * 0.14;
            } else if (matKey === 'terrain_map2_brick') {
              const rows = 16, cols = 8;
              const ry = v * rows;
              const rowI = Math.floor(ry);
              const fy = ry - rowI;
              const rx = (u * cols + (rowI % 2) * 0.5);
              const fx = rx - Math.floor(rx);
              const mortar = (fy < 0.10 || fx < 0.06);
              if (mortar) {
                r = 162 + nHi * 22; g = 156 + nHi * 20; b = 145 + nHi * 18;
                h = 0.22 + nHi * 0.08;
                rough = 0.94;
              } else {
                const bv = hash2(Math.floor(rx) % cols, rowI % rows, seed + 5);
                r = 138 + bv * 36 + (nHi - 0.5) * 18;
                g = 78 + bv * 22 + (nHi - 0.5) * 14;
                b = 62 + bv * 18 + (nHi - 0.5) * 12;
                h = 0.68 + nMid * 0.20 + nHi * 0.10;
                rough = 0.84 + (nMid - 0.5) * 0.12;
              }
            } else if (matKey === 'terrain_map2_concrete') {
              const panelSeam = ((x % (size >> 2)) < 2 || (y % (size >> 2)) < 2) ? 1 : 0;
              const f = nLow * 0.45 + nMid * 0.35 + nHi * 0.20;
              const vCol = 168 + (f - 0.5) * 34 - panelSeam * 28;
              r = vCol; g = vCol - 2; b = vCol - 5;
              h = f * 0.78 - panelSeam * 0.28;
              rough = 0.86 + (nHi - 0.5) * 0.12;
            } else if (matKey === 'terrain_map3_sand') {
              // Seamless tileable procedural PBR desert sand: dual-harmonic asymmetric wind ripples + fine quartz/mica grain
              const phase1 = (u * 16 + v * 5 + (nLow - 0.5) * 1.45 + (nMid - 0.5) * 0.28) * Math.PI * 2;
              const rawWave = Math.sin(phase1);
              // Real wind-blown sand ripples have steeper lee faces and gentler windward slopes
              const asymRipple = (rawWave + 0.28 * Math.sin(phase1 * 2.0 - 0.6)) * 0.42 + 0.5;
              const crossDrift = Math.sin((u * 4 - v * 9 + (nLow - 0.5) * 1.1) * Math.PI * 2) * 0.5 + 0.5;
              const fineGrain = (nHi - 0.5) * 2.0;
              const micaGlint = nHi > 0.84 ? 1.0 : 0.0;
              const f = asymRipple * 0.52 + crossDrift * 0.14 + nMid * 0.18 + nHi * 0.16;
              // Neutral-warm sunlit sand albedo (multiplies cleanly with terrain vertexColors)
              r = 232 + (f - 0.5) * 44 + fineGrain * 9 + micaGlint * 10;
              g = 216 + (f - 0.5) * 42 + fineGrain * 8 + micaGlint * 9;
              b = 188 + (f - 0.5) * 38 + fineGrain * 7 + micaGlint * 7;
              h = Math.max(0, Math.min(1, asymRipple * 0.66 + crossDrift * 0.12 + nMid * 0.12 + nHi * 0.10));
              // Subtle roughness contrast: slightly smoother sunlit quartz crests vs matte fine troughs
              rough = 0.89 - (asymRipple - 0.5) * 0.11 + (nHi - 0.5) * 0.08 - micaGlint * 0.09;
            } else if (matKey === 'rock_sandstone') {
              // Layered sedimentary desert sandstone strata + wind fractures
              const warp = (nLow - 0.5) * 0.22 + (nMid - 0.5) * 0.08;
              const strata = Math.sin((v * 9.0 + warp * 5.0) * Math.PI * 2) * 0.5 + 0.5;
              const ledge = Math.pow(strata, 1.35);
              const crack = Math.abs(nMid - 0.48) < 0.025 ? 0.32 : 0.0;
              const f = ledge * 0.54 + nMid * 0.28 + nHi * 0.18 - crack;
              r = 210 + (f - 0.5) * 62;
              g = 176 + (f - 0.5) * 56;
              b = 140 + (f - 0.5) * 48;
              h = Math.max(0, Math.min(1, f));
              rough = 0.90 + crack * 0.08 + (nHi - 0.5) * 0.08;
            } else if (matKey === 'rock_granite') {
              // Multi-octave angular European granite + dark crevice seams
              const ridge = 1.0 - Math.abs(nLow * 2 - 1);
              const f = ridge * 0.48 + nMid * 0.32 + nHi * 0.20;
              const speck = nHi > 0.72 ? 22 : (nHi < 0.22 ? -24 : 0);
              const base = 175 + (f - 0.5) * 58 + speck;
              r = base; g = base + 2; b = base + 3;
              h = Math.max(0, Math.min(1, f));
              rough = 0.86 + (nHi - 0.5) * 0.16;
            } else if (matKey === 'bark_european') {
              const furrow = Math.sin((u * 14 + nLow * 1.8) * Math.PI * 2) * 0.5 + 0.5;
              const f = furrow * 0.58 + nMid * 0.27 + nHi * 0.15;
              r = 104 + (f - 0.5) * 54;
              g = 84  + (f - 0.5) * 44;
              b = 64  + (f - 0.5) * 34;
              h = f;
              rough = 0.93;
            } else if (matKey === 'bark_palm') {
              const ring = Math.sin((v * 20 + (nLow - 0.5) * 0.7) * Math.PI * 2) * 0.5 + 0.5;
              const f = ring * 0.62 + nMid * 0.24 + nHi * 0.14;
              r = 138 + (f - 0.5) * 56;
              g = 112 + (f - 0.5) * 46;
              b = 84  + (f - 0.5) * 36;
              h = f;
              rough = 0.94;
            }

            out[p]     = Math.max(0, Math.min(255, Math.round(r)));
            out[p + 1] = Math.max(0, Math.min(255, Math.round(g)));
            out[p + 2] = Math.max(0, Math.min(255, Math.round(b)));
            out[p + 3] = 255;
            if (hArr) hArr[idx] = Math.max(0, Math.min(1, h));
            if (rArr) rArr[idx] = Math.max(0.15, Math.min(0.98, rough));
          }
        }
        ctx.putImageData(img, 0, 0);
        const normalStrength = (matKey === 'rock_sandstone' || matKey === 'rock_granite') ? 3.8 : (matKey === 'terrain_map3_sand' ? 3.4 : (matKey.startsWith('bark_') ? 3.2 : 2.4));
        const rep = matKey === 'terrain_map3_sand' ? [160, 160] : (matKey === 'terrain_map1' ? [32, 32] : [2, 2]);
        return { albedoCanvas: c, heightArr: hArr, roughArr: rArr, metalArr: null, normalStrength, repeat: rep };
      }

      // Botanical Foliage Leaf-Cluster Alpha Atlas (crisp serrated foliage sprigs + palm frond cluster)
      function generateFoliageAtlasData(matKey, size) {
        const c = document.createElement('canvas');
        c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, size, size);
        const isPalm = matKey === 'foliage_palm_atlas';
        const rng = makeMulberry(isPalm ? 9123 : 8123);

        if (isPalm) {
          // Fan of arching pinnate palm fronds for instanced billboard / crown clusters
          const cx = size * 0.5, cy = size * 0.62;
          ctx.strokeStyle = '#6f5b3a';
          ctx.lineWidth = Math.max(2, size * 0.014);
          const fronds = 9;
          for (let f = 0; f < fronds; f++) {
            const ang = -Math.PI * 0.92 + (f / (fronds - 1)) * Math.PI * 0.84;
            const len = size * (0.36 + rng() * 0.12);
            const ex = cx + Math.cos(ang) * len;
            const ey = cy + Math.sin(ang) * len + size * 0.05;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.quadraticCurveTo(cx + Math.cos(ang) * len * 0.55, cy + Math.sin(ang) * len * 0.42 - size * 0.08, ex, ey);
            ctx.stroke();
            const segs = 16;
            for (let s = 2; s < segs; s++) {
              const t = s / segs;
              const px = (1 - t) * (1 - t) * cx + 2 * (1 - t) * t * (cx + Math.cos(ang) * len * 0.55) + t * t * ex;
              const py = (1 - t) * (1 - t) * cy + 2 * (1 - t) * t * (cy + Math.sin(ang) * len * 0.42 - size * 0.08) + t * t * ey;
              const lLen = Math.sin(t * Math.PI) * size * 0.11;
              for (const side of [-1, 1]) {
                const la = ang + side * 1.05;
                ctx.strokeStyle = s % 3 === 0 ? '#698a47' : '#4e6f35';
                ctx.lineWidth = Math.max(1.5, size * 0.008);
                ctx.beginPath();
                ctx.moveTo(px, py);
                ctx.lineTo(px + Math.cos(la) * lLen, py + Math.sin(la) * lLen + size * 0.02);
                ctx.stroke();
              }
            }
          }
          // Subtle trunk stem at bottom center for billboard view
          ctx.fillStyle = '#735a40';
          ctx.fillRect(cx - size * 0.025, cy, size * 0.05, size * 0.36);
        } else {
          // Layered deciduous/pine leaf cluster sprig with organic alpha gaps & vein highlights
          const cx = size * 0.5, cy = size * 0.5;
          ctx.strokeStyle = '#4e3f2d';
          ctx.lineWidth = Math.max(1.5, size * 0.011);
          ctx.beginPath();
          ctx.moveTo(cx, size * 0.92);
          ctx.quadraticCurveTo(cx + size * 0.03, cy, cx, size * 0.12);
          ctx.stroke();

          const leafCount = 96;
          for (let i = 0; i < leafCount; i++) {
            const rad = Math.sqrt(rng()) * size * 0.42;
            const ang = rng() * Math.PI * 2;
            const lx = cx + Math.cos(ang) * rad;
            const ly = cy + Math.sin(ang) * rad * 0.94;
            const lw = size * (0.045 + rng() * 0.055);
            const lh = lw * (0.52 + rng() * 0.32);
            const shade = 0.72 + rng() * 0.44;
            const r = Math.min(255, Math.round(92 * shade));
            const g = Math.min(255, Math.round(136 * shade));
            const b = Math.min(255, Math.round(62 * shade));
            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(ang + (rng() - 0.5) * 1.1);
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = `rgba(185,212,128,0.28)`;
            ctx.lineWidth = Math.max(0.8, size * 0.0025);
            ctx.beginPath(); ctx.moveTo(-lw * 0.7, 0); ctx.lineTo(lw * 0.7, 0); ctx.stroke();
            ctx.restore();
          }
        }
        return { albedoCanvas: c, heightArr: null, roughArr: null, metalArr: null, normalStrength: 0, repeat: [1, 1], isAlphaAtlas: true };
      }

      function getSet(matKey, tier = 'high', repeatOverride = null) {
        const spec = getTierSpec(tier);
        if (spec.res === 0) return null; // extra_low bypasses procedural textures cleanly
        const cacheKey = `${matKey}@${spec.res}@${spec.useNormal ? 1 : 0}${spec.useRough ? 1 : 0}${spec.useMetal ? 1 : 0}${spec.useHeight ? 1 : 0}`;
        const existing = cache.get(cacheKey);
        if (existing) return existing;

        const data = matKey.startsWith('tank_')
          ? generateTankArmorData(matKey, spec.res, spec)
          : (matKey.startsWith('foliage_')
            ? generateFoliageAtlasData(matKey, Math.min(spec.res, 512))
            : generateTerrainOrRockData(matKey, spec.res, spec));

        const rep = repeatOverride || data.repeat || [1, 1];
        const entry = {
          key: matKey,
          res: spec.res,
          tier: spec.tier,
          map: spec.useAlbedo && data.albedoCanvas ? wrapCanvasTex(data.albedoCanvas, true, rep[0], rep[1], spec.aniso) : null,
          normalMap: (spec.useNormal && data.heightArr) ? wrapCanvasTex(heightToNormalCanvas(data.heightArr, spec.res, data.normalStrength), false, rep[0], rep[1], spec.aniso) : null,
          roughnessMap: (spec.useRough && data.roughArr) ? wrapCanvasTex(floatToGrayCanvas(data.roughArr, spec.res), false, rep[0], rep[1], spec.aniso) : null,
          metalnessMap: (spec.useMetal && data.metalArr) ? wrapCanvasTex(floatToGrayCanvas(data.metalArr, spec.res), false, rep[0], rep[1], spec.aniso) : null,
          heightMap: (spec.useHeight && data.heightArr) ? wrapCanvasTex(floatToGrayCanvas(data.heightArr, spec.res), false, rep[0], rep[1], spec.aniso) : null
        };
        if (data.isAlphaAtlas && entry.map) {
          entry.map.wrapS = THREE.ClampToEdgeWrapping;
          entry.map.wrapT = THREE.ClampToEdgeWrapping;
        }
        cache.set(cacheKey, entry);
        return entry;
      }

      // Dispose obsolete cached resolutions when the user changes tier (prevents VRAM bloat across tier switches!)
      function pruneOtherResolutions(prefix, activeTier) {
        const keepRes = getTierSpec(activeTier).res;
        const toDelete = [];
        cache.forEach((entry, k) => {
          if (entry.key.startsWith(prefix) && entry.res !== keepRes) {
            toDelete.push([k, entry]);
          }
        });
        for (let i = 0; i < toDelete.length; i++) {
          const [k, entry] = toDelete[i];
          ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'heightMap'].forEach((tk) => {
            if (entry[tk] && entry[tk].dispose) {
              try { entry[tk].dispose(); } catch (e) {}
            }
          });
          cache.delete(k);
        }
        return toDelete.length;
      }

      function getStats() {
        let texCount = 0;
        cache.forEach((e) => {
          ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'heightMap'].forEach((tk) => { if (e[tk]) texCount++; });
        });
        return { sets: cache.size, textures: texCount };
      }

      return { getSet, getTierSpec, pruneOtherResolutions, getStats, normTier };
    })();
    window.ProceduralPBRCache = ProceduralPBRCache;

    /* ==========================================================================
       SHARED MULTI-OCTAVE ROCK DISPLACEMENT & INSTANCED FRACTAL TREE BUILDER
       ========================================================================== */
export const LayeredRockDisplacement = (() => {
      function hash3(x, y, z, seed) {
        let h = Math.imul(Math.floor(x * 13.7), 374761393)
          ^ Math.imul(Math.floor(y * 17.3), 668265263)
          ^ Math.imul(Math.floor(z * 11.9), 2147483647)
          ^ Math.imul(seed, 1597334677);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      }

      function noise3(x, y, z, seed) {
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        const fx = x - ix, fy = y - iy, fz = z - iz;
        const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
        const l = (a, b, t) => a + (b - a) * t;
        return l(
          l(l(hash3(ix, iy, iz, seed), hash3(ix + 1, iy, iz, seed), ux), l(hash3(ix, iy + 1, iz, seed), hash3(ix + 1, iy + 1, iz, seed), ux), uy),
          l(l(hash3(ix, iy, iz + 1, seed), hash3(ix + 1, iy, iz + 1, seed), ux), l(hash3(ix, iy + 1, iz + 1, seed), hash3(ix + 1, iy + 1, iz + 1, seed), ux), uy),
          uz
        );
      }

      function sampleLayeredHeight(x, y, z, seed, style = 'granite', octaves = 3) {
        let sum = 0, amp = 0.52, freq = 1.15, norm = 0;
        for (let i = 0; i < octaves; i++) {
          const n = noise3(x * freq, y * freq, z * freq, seed + i * 79) * 2 - 1;
          const v = style === 'sandstone' ? (1.0 - Math.abs(n)) * 2 - 1 : n;
          sum += v * amp;
          norm += amp;
          amp *= 0.5;
          freq *= 2.08;
        }
        let h = sum / Math.max(0.001, norm);
        if (style === 'sandstone') {
          h += Math.sin(y * 5.8 + h * 1.9 + seed) * 0.16;
        } else {
          h = Math.round(h * 4.5) / 4.5 * 0.35 + h * 0.65;
        }
        return h;
      }

      function getTierRockConfig(tier) {
        const t = ProceduralPBRCache.normTier(tier);
        if (t === 'extra_low') return { tier: t, detail: 0, cpuDisp: false, gpuDisp: false, octaves: 1, useNormal: false, useRough: false };
        if (t === 'low')       return { tier: t, detail: 1, cpuDisp: true,  gpuDisp: false, octaves: 2, useNormal: false, useRough: false };
        if (t === 'medium')    return { tier: t, detail: 1, cpuDisp: true,  gpuDisp: false, octaves: 2, useNormal: true,  useRough: false };
        if (t === 'ultra')     return { tier: t, detail: 3, cpuDisp: true,  gpuDisp: true,  octaves: 4, useNormal: true,  useRough: true  };
        return                        { tier: t, detail: 2, cpuDisp: true,  gpuDisp: false, octaves: 3, useNormal: true,  useRough: true  };
      }

      return { sampleLayeredHeight, getTierRockConfig };
    })();

export const FractalTreeBuilder = (() => {
      const TIER_SPEC = Object.freeze({
        extra_low: { depth: 0, variants: 1, billboardDist: 9999, windSway: false, leafClustersPerTip: 0 },
        low:       { depth: 1, variants: 2, billboardDist: 9999, windSway: false, leafClustersPerTip: 1 },
        medium:    { depth: 1, variants: 2, billboardDist: 52,   windSway: false, leafClustersPerTip: 2 },
        high:      { depth: 2, variants: 3, billboardDist: 85,   windSway: false, leafClustersPerTip: 2 },
        ultra:     { depth: 3, variants: 6, billboardDist: 140,  windSway: true,  leafClustersPerTip: 3 }
      });

      function getTierSpec(tier) {
        const t = ProceduralPBRCache.normTier(tier);
        return TIER_SPEC[t] || TIER_SPEC.high;
      }

      function makeRng(seed) {
        let a = seed >>> 0;
        return () => {
          a |= 0; a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }

      function normGeo(g) {
        const out = g.index ? g.toNonIndexed() : g.clone();
        if (!out.attributes.normal) out.computeVertexNormals();
        if (!out.attributes.uv) {
          const cnt = out.attributes.position.count;
          out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cnt * 2), 2));
        }
        if (!out.attributes.color) {
          const cnt = out.attributes.position.count;
          out.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cnt * 3).fill(1), 3));
        }
        for (const k of Object.keys(out.attributes)) {
          if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') out.deleteAttribute(k);
        }
        return out;
      }

      function mergeNorm(arr) {
        if (!arr.length) return null;
        const normed = arr.map(normGeo);
        const merged = mergeGeometries(normed, false);
        for (let i = 0; i < normed.length; i++) normed[i].dispose();
        if (merged) merged.computeBoundingSphere();
        return merged;
      }

      function addBranchCylinder(list, start, end, rBot, rTop, segs, colorHex) {
        const dir = new THREE.Vector3().subVectors(end, start);
        const len = dir.length();
        if (len < 0.05) return;
        const g = new THREE.CylinderGeometry(Math.max(0.025, rTop), Math.max(0.035, rBot), len, segs, 1);
        g.translate(0, len * 0.5, 0);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        const m = new THREE.Matrix4().compose(start, q, new THREE.Vector3(1, 1, 1));
        g.applyMatrix4(m);
        const ng = normGeo(g);
        g.dispose();
        const c = new THREE.Color(colorHex);
        const col = ng.attributes.color;
        for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b);
        list.push(ng);
      }

      function addLeafCardCluster(list, pos, radius, count, rng, tintHex) {
        const c = new THREE.Color(tintHex);
        for (let i = 0; i < count; i++) {
          const w = radius * (1.25 + rng() * 0.55);
          const h = w * (0.86 + rng() * 0.28);
          const card = new THREE.PlaneGeometry(w, h);
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (rng() - 0.5) * 1.25,
            rng() * Math.PI * 2,
            (rng() - 0.5) * 0.85
          ));
          const off = new THREE.Vector3((rng() - 0.5) * radius * 0.7, (rng() - 0.5) * radius * 0.5, (rng() - 0.5) * radius * 0.7).add(pos);
          card.applyMatrix4(new THREE.Matrix4().compose(off, q, new THREE.Vector3(1, 1, 1)));
          const ng = normGeo(card);
          card.dispose();
          const shade = 0.82 + rng() * 0.34;
          const col = ng.attributes.color;
          for (let v = 0; v < col.count; v++) col.setXYZ(v, c.r * shade, c.g * shade, c.b * shade);
          list.push(ng);
        }
      }

      // Cross-card instanced billboard (2 intersecting vertical quads = 4 triangles total!)
      function buildCrossBillboardGeo(width, height, tintHex) {
        const c = new THREE.Color(tintHex);
        const q1 = new THREE.PlaneGeometry(width, height);
        q1.translate(0, height * 0.5, 0);
        const q2 = new THREE.PlaneGeometry(width, height);
        q2.rotateY(Math.PI * 0.5);
        q2.translate(0, height * 0.5, 0);
        const merged = mergeNorm([q1, q2]);
        q1.dispose(); q2.dispose();
        const col = merged.attributes.color;
        for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b);
        return merged;
      }

      /**
       * Builds one deterministic recursive fractal tree variant (trunk + branches + foliage clusters + billboard).
       * species: 'oak' | 'birch' | 'pine'
       */
      function buildTreeVariant(species, seed, tier) {
        const spec = getTierSpec(tier);
        const rng = makeRng(seed);
        const barkParts = [];
        const leafParts = [];

        const isPine = species === 'pine';
        const isBirch = species === 'birch';
        const barkHex = isBirch ? 0xd9d4c7 : (isPine ? 0x73563f : 0x6b5541);
        const leafHex = isPine ? 0x5c7c48 : (isBirch ? 0x8fb054 : 0x6c8e45);
        const baseH = isPine ? (11.5 + rng() * 3.0) : (isBirch ? (9.5 + rng() * 2.5) : (8.8 + rng() * 2.4));
        const baseR = isPine ? 0.34 : (isBirch ? 0.25 : 0.44);

        if (spec.depth === 0) {
          // extra_low: 0-recursion simple low-poly geometric tree
          addBranchCylinder(barkParts, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, baseH * 0.65, 0), baseR, baseR * 0.35, 5, barkHex);
          const crown = isPine
            ? new THREE.ConeGeometry(2.6, baseH * 0.72, 6)
            : new THREE.IcosahedronGeometry(2.8, 0);
          crown.translate(0, isPine ? baseH * 0.62 : baseH * 0.72, 0);
          const nc = normGeo(crown); crown.dispose();
          const c = new THREE.Color(leafHex);
          const col = nc.attributes.color;
          for (let i = 0; i < col.count; i++) col.setXYZ(i, c.r, c.g, c.b);
          leafParts.push(nc);
        } else {
          // Deterministic recursive fractal branching (1..3 levels)
          const trunkTop = new THREE.Vector3((rng() - 0.5) * 0.35, baseH * (isPine ? 0.88 : 0.42), (rng() - 0.5) * 0.35);
          const trunkMid = new THREE.Vector3(trunkTop.x * 0.4, trunkTop.y * 0.52, trunkTop.z * 0.4);
          const segs = spec.depth >= 3 ? 7 : 6;
          addBranchCylinder(barkParts, new THREE.Vector3(0, 0, 0), trunkMid, baseR, baseR * 0.78, segs, barkHex);
          addBranchCylinder(barkParts, trunkMid, trunkTop, baseR * 0.78, baseR * (isPine ? 0.14 : 0.54), segs, barkHex);

          function recurse(origin, dir, len, rad, level) {
            const tip = origin.clone().addScaledVector(dir, len);
            addBranchCylinder(barkParts, origin, tip, rad, rad * 0.62, Math.max(4, segs - level), barkHex);
            if (level >= spec.depth) {
              const cardRadiusScale = spec.depth === 1 ? 1.24 : 1.0;
              addLeafCardCluster(leafParts, tip, Math.max(1.25, len * 0.85) * cardRadiusScale, Math.max(2, spec.leafClustersPerTip), rng, leafHex);
              return;
            }
            const childCount = isPine ? (level === 1 ? (spec.depth >= 3 ? 4 : 3) : 2) : (level === 1 ? 3 : 2);
            for (let c = 0; c < childCount; c++) {
              const az = (c / childCount) * Math.PI * 2 + rng() * 0.75 + level * 1.1;
              const spread = isPine ? (0.95 + rng() * 0.25) : (0.48 + rng() * 0.38);
              const nextDir = dir.clone();
              nextDir.x += Math.cos(az) * spread;
              nextDir.z += Math.sin(az) * spread;
              nextDir.y = Math.max(isPine ? -0.15 : 0.28, nextDir.y + (isPine ? -0.18 : 0.22));
              nextDir.normalize();
              const startPt = origin.clone().lerp(tip, isPine ? (0.35 + (c / childCount) * 0.55) : (0.68 + rng() * 0.32));
              recurse(startPt, nextDir, len * (0.66 + rng() * 0.12), rad * 0.62, level + 1);
            }
            if (level === spec.depth - 1) {
              addLeafCardCluster(leafParts, tip, Math.max(1.1, len * 0.65), 1, rng, leafHex);
            }
          }

          if (isPine) {
            const whorls = spec.depth === 1 ? 3 : (spec.depth === 2 ? 3 : 5);
            for (let w = 0; w < whorls; w++) {
              const frac = 0.28 + (w / whorls) * 0.64;
              const start = new THREE.Vector3(trunkTop.x * frac, baseH * frac, trunkTop.z * frac);
              const bLen = (3.4 - frac * 2.2) * (0.85 + rng() * 0.3);
              const bCount = spec.depth === 1 ? 4 : (spec.depth === 2 ? 4 : 5);
              for (let b = 0; b < bCount; b++) {
                const ang = (b / bCount) * Math.PI * 2 + w * 0.65 + rng() * 0.35;
                const d = new THREE.Vector3(Math.cos(ang), -0.18 + frac * 0.28, Math.sin(ang)).normalize();
                recurse(start, d, bLen, baseR * 0.28 * (1 - frac * 0.5), 1);
              }
            }
            addLeafCardCluster(leafParts, new THREE.Vector3(trunkTop.x, baseH * 0.96, trunkTop.z), 1.4, 2, rng, leafHex);
          } else {
            const mainLimbs = spec.depth === 1 ? 3 : (spec.depth === 2 ? 4 : 5);
            for (let b = 0; b < mainLimbs; b++) {
              const ang = (b / mainLimbs) * Math.PI * 2 + rng() * 0.55;
              const d = new THREE.Vector3(Math.cos(ang) * 0.62, 0.78 + rng() * 0.25, Math.sin(ang) * 0.62).normalize();
              recurse(trunkTop, d, baseH * (0.34 + rng() * 0.10), baseR * 0.50, 1);
            }
          }
        }

        const trunkGeo = mergeNorm(barkParts);
        const foliageGeo = mergeNorm(leafParts);
        const bbGeo = buildCrossBillboardGeo(isPine ? 6.2 : 7.6, baseH * 1.04, leafHex);
        return { trunkGeo, foliageGeo, billboardGeo: bbGeo, height: baseH };
      }

      // Build instanced cross-card billboard for Map 3 Oasis Date Palms (beyond 70/100/140m)
      function buildPalmBillboardGeo(height = 8.4) {
        return buildCrossBillboardGeo(6.4, height, 0xd8e2c4);
      }

      return { getTierSpec, buildTreeVariant, buildPalmBillboardGeo };
    })();
    window.FractalTreeBuilder = FractalTreeBuilder;

    /* ==========================================================================
       PRECOMPUTED 3D PERLIN-WORLEY NOISE (Data3DTexture) & 64x64 BLUE NOISE
       Generated once lazily on demand; zero texture allocations during gameplay
       ========================================================================== */
export const VolumetricNoiseBank = (() => {
      let blueNoiseTex = null;
      const noise3dCache = new Map(); // size (64 | 96) -> THREE.Data3DTexture

      function hash3i(x, y, z, period, seed) {
        const px = ((x % period) + period) % period;
        const py = ((y % period) + period) % period;
        const pz = ((z % period) + period) % period;
        let h = Math.imul(px, 374761393) ^ Math.imul(py, 668265263) ^ Math.imul(pz, 2147483647) ^ Math.imul(seed, 1597334677);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
      }

      // 64x64 tileable blue-noise-like quasirandom jitter texture (Interleaved Gradient + R2 stratified)
      function getBlueNoiseTexture() {
        if (blueNoiseTex) return blueNoiseTex;
        const S = 64;
        const data = new Uint8Array(S * S * 4);
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const ign = ((52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1)) % 1 + 1) % 1;
            const r2a = ((0.754877666 * x + 0.56984029 * y) % 1 + 1) % 1;
            const r2b = ((0.618033988 * x + 0.32471795 * y) % 1 + 1) % 1;
            const idx = (y * S + x) * 4;
            data[idx]     = Math.floor(ign * 255);
            data[idx + 1] = Math.floor(r2a * 255);
            data[idx + 2] = Math.floor(r2b * 255);
            data[idx + 3] = 255;
          }
        }
        const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.minFilter = THREE.NearestFilter;
        tex.magFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.userData = { _sharedCached: true };
        tex.needsUpdate = true;
        if (typeof SharedPreviewGL !== 'undefined') SharedPreviewGL.registerProtected(tex);
        blueNoiseTex = tex;
        return tex;
      }

      // Periodic 3D value noise for base Perlin-style fBM
      function perlin3Periodic(u, v, w, period, seed) {
        const fx = u * period, fy = v * period, fz = w * period;
        const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
        const tx = fx - ix, ty = fy - iy, tz = fz - iz;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), sz = tz * tz * (3 - 2 * tz);
        const l = (a, b, t) => a + (b - a) * t;
        const c000 = hash3i(ix, iy, iz, period, seed);
        const c100 = hash3i(ix + 1, iy, iz, period, seed);
        const c010 = hash3i(ix, iy + 1, iz, period, seed);
        const c110 = hash3i(ix + 1, iy + 1, iz, period, seed);
        const c001 = hash3i(ix, iy, iz + 1, period, seed);
        const c101 = hash3i(ix + 1, iy, iz + 1, period, seed);
        const c011 = hash3i(ix, iy + 1, iz + 1, period, seed);
        const c111 = hash3i(ix + 1, iy + 1, iz + 1, period, seed);
        return l(
          l(l(c000, c100, sx), l(c010, c110, sx), sy),
          l(l(c001, c101, sx), l(c011, c111, sx), sy),
          sz
        );
      }

      // Fast periodic 3D Worley cellular noise (inverted billowy clouds!)
      function worley3Periodic(u, v, w, cells, seed) {
        const fx = u * cells, fy = v * cells, fz = w * cells;
        const cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz);
        let minD2 = 9.0;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = cz + dz;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = cy + dy;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              const px = nx + hash3i(nx, ny, nz, cells, seed);
              const py = ny + hash3i(nx, ny, nz, cells, seed + 19);
              const pz = nz + hash3i(nx, ny, nz, cells, seed + 47);
              const ddx = px - fx, ddy = py - fy, ddz = pz - fz;
              const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
              if (d2 < minD2) minD2 = d2;
            }
          }
        }
        return Math.max(0, Math.min(1, 1.0 - Math.sqrt(minD2)));
      }

      // Tileable 3D Perlin-Worley Cloud Volume Texture (64^3 on High, 96^3 on Ultra)
      // Packed RGBA: R = Perlin-Worley base shape, G = Worley detail octave 1, B = Worley detail octave 2, A = Perlin wisp
      function getCloudNoise3D(size = 64) {
        const s = size >= 96 ? 96 : 64;
        const existing = noise3dCache.get(s);
        if (existing) return existing;

        const data = new Uint8Array(s * s * s * 4);
        const inv = 1.0 / s;
        let ptr = 0;
        for (let z = 0; z < s; z++) {
          const w = z * inv;
          for (let y = 0; y < s; y++) {
            const v = y * inv;
            for (let x = 0; x < s; x++) {
              const u = x * inv;
              const p1 = perlin3Periodic(u, v, w, 4, 101);
              const p2 = perlin3Periodic(u, v, w, 8, 211);
              const pFbm = p1 * 0.65 + p2 * 0.35;
              const w1 = worley3Periodic(u, v, w, 4, 307);
              const w2 = worley3Periodic(u, v, w, 8, 419);
              const baseShape = Math.max(0, Math.min(1, pFbm * 0.52 + w1 * 0.48));
              data[ptr++] = Math.round(baseShape * 255);
              data[ptr++] = Math.round(w1 * 255);
              data[ptr++] = Math.round(w2 * 255);
              data[ptr++] = Math.round(pFbm * 255);
            }
          }
        }

        const tex = new THREE.Data3DTexture(data, s, s, s);
        tex.format = THREE.RGBAFormat;
        tex.type = THREE.UnsignedByteType;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.wrapR = THREE.RepeatWrapping;
        tex.unpackAlignment = 1;
        tex.userData = { _sharedCached: true };
        tex.needsUpdate = true;
        if (typeof SharedPreviewGL !== 'undefined') SharedPreviewGL.registerProtected(tex);
        noise3dCache.set(s, tex);
        return tex;
      }

      return { getBlueNoiseTexture, getCloudNoise3D };
    })();
    window.VolumetricNoiseBank = VolumetricNoiseBank;

    // Shared cheap ground blob/contact shadow quad under tanks (used on Extra Low when shadowMap is off & crisp Hangar floor contact on Ultra)
export const TankBlobShadow = (() => {
      let blobGeo = null;
      let blobMat = null;
      function getResources() {
        if (blobGeo && blobMat) return { blobGeo, blobMat };
        const c = document.createElement('canvas');
        c.width = 128; c.height = 128;
        const ctx = c.getContext('2d');
        const g = ctx.createRadialGradient(64, 64, 12, 64, 64, 62);
        g.addColorStop(0.0, 'rgba(6, 8, 10, 0.72)');
        g.addColorStop(0.55, 'rgba(8, 10, 12, 0.46)');
        g.addColorStop(0.84, 'rgba(8, 10, 12, 0.14)');
        g.addColorStop(1.0, 'rgba(8, 10, 12, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
        const tex = new THREE.CanvasTexture(c);
        tex.userData = { _sharedCached: true };
        blobGeo = new THREE.PlaneGeometry(4.8, 8.6);
        blobGeo.rotateX(-Math.PI / 2);
        blobGeo.userData = { _sharedCached: true };
        blobMat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1
        });
        blobMat.userData = { _sharedCached: true };
        if (typeof SharedPreviewGL !== 'undefined') {
          SharedPreviewGL.registerProtected(tex);
          SharedPreviewGL.registerProtected(blobGeo);
          SharedPreviewGL.registerProtected(blobMat);
        }
        return { blobGeo, blobMat };
      }

      function attachToRoot(root, visible = false, opacity = 0.72) {
        if (!root) return null;
        let existing = root.getObjectByName('TankGroundBlobShadow');
        if (!existing) {
          const { blobGeo: g, blobMat: m } = getResources();
          existing = new THREE.Mesh(g, m);
          existing.name = 'TankGroundBlobShadow';
          existing.position.set(0, 0.05, 0);
          existing.castShadow = false;
          existing.receiveShadow = false;
          existing.renderOrder = 1;
          existing.userData._noMerge = true;
          root.add(existing);
        }
        existing.visible = !!visible;
        if (blobMat) blobMat.opacity = opacity;
        return existing;
      }

      return { attachToRoot };
    })();

    /* ==========================================================================
       BATTLE VOLUMETRIC PIPELINE:
       - Offscreen Raymarched Volumetric Clouds (High: 0.35x 16-step, Ultra: 0.50x 32-step + HG Mie + Temporal)
       - Screen-Space Depth-Occluded Volumetric God Rays (Med: 0.30x, High: 0.50x, Ultra: 0.75x + Temporal + Dust Shimmer)
       - Aerial Perspective Haze & Selective Battle Bloom (Bypassed cleanly on Extra Low & Low!)
       ========================================================================== */
export const BattleVolumetricPipeline = (() => {
      const fsScene = new THREE.Scene();
      const fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const fsQuadGeo = new THREE.PlaneGeometry(2, 2);
      const fsMesh = new THREE.Mesh(fsQuadGeo, null);
      fsMesh.frustumCulled = false;
      fsScene.add(fsMesh);

      let mainRT = null;
      let cloudRTs = [null, null];
      let godRayRTs = [null, null];
      let bloomBrightRT = null;
      let bloomBlurRT = null;
      let rtW = 0, rtH = 0;
      let curCloudScale = 0, curGodScale = 0, curBloomScale = 0;
      let cloudPing = 0, godPing = 0;
      let frameIndex = 0;
      let hasCloudHistory = false;
      let hasGodHistory = false;

      const _camFwd = new THREE.Vector3();
      const _prevCamFwd = new THREE.Vector3(0, 0, 1);
      const _sunWorldPos = new THREE.Vector3();
      const _sunNdc = new THREE.Vector3();
      const _invProj = new THREE.Matrix4();
      const _camBasis = new THREE.Matrix4();

      // 1. TRUE 3D RAYMARCHED VOLUMETRIC CLOUDS SHADER (GLSL3 sampler3D + 64x64 Blue Noise + Beer-Lambert + Henyey-Greenstein)
      const cloudMat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uNoise3D: { value: null },
          uBlueNoise: { value: null },
          uPrevCloud: { value: null },
          uInvProj: { value: new THREE.Matrix4() },
          uCamWorld: { value: new THREE.Matrix4() },
          uCamPos: { value: new THREE.Vector3() },
          uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.5).normalize() },
          uSunColor: { value: new THREE.Color(0xfff1d6) },
          uCloudLitColor: { value: new THREE.Color(0xf7efe4) },
          uCloudShadowColor: { value: new THREE.Color(0x6d7d90) },
          uCloudRimTint: { value: new THREE.Color(0xffd2a6) },
          uHorizonColor: { value: new THREE.Color(0xc8d8e6) },
          uCoverage: { value: 0.45 },
          uTime: { value: 0 },
          uFrame: { value: 0 },
          uSteps: { value: 16.0 },
          uIsUltra: { value: 0.0 },
          uTemporalBlend: { value: 0.0 },
          uResolution: { value: new THREE.Vector2(320, 180) }
        },
        vertexShader: `
          out vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: `
          precision highp float;
          precision highp sampler3D;

          uniform sampler3D uNoise3D;
          uniform sampler2D uBlueNoise;
          uniform sampler2D uPrevCloud;
          uniform mat4 uInvProj;
          uniform mat4 uCamWorld;
          uniform vec3 uCamPos;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uCloudLitColor;
          uniform vec3 uCloudShadowColor;
          uniform vec3 uCloudRimTint;
          uniform vec3 uHorizonColor;
          uniform float uCoverage;
          uniform float uTime;
          uniform float uFrame;
          uniform float uSteps;
          uniform float uIsUltra;
          uniform float uTemporalBlend;
          uniform vec2 uResolution;

          in vec2 vUv;
          out vec4 fragColor;

          float hgPhase(float cosTheta, float g) {
            float g2 = g * g;
            return (1.0 - g2) / max(0.001, 4.0 * 3.1415926 * pow(1.0 + g2 - 2.0 * g * cosTheta, 1.5));
          }

          float sampleCloudDensity(vec3 p, float hFrac) {
            // Wind-drifting 3D sample coordinates in volumetric cloud slab
            vec3 wind = vec3(uTime * 11.5, 0.0, uTime * 4.8);
            vec3 uvw = (p + wind) * vec3(0.00024, 0.00052, 0.00024);
            vec4 n = texture(uNoise3D, uvw);
            float baseShape = n.r;
            // Vertical dome height gradient (flat base, billowy rounded crown)
            float hGrad = smoothstep(0.0, 0.18, hFrac) * smoothstep(1.0, 0.34, hFrac);
            float cov = mix(0.66, 0.24, clamp(uCoverage, 0.0, 1.0));
            float d = smoothstep(cov, cov + 0.32, baseShape * hGrad * 1.38);
            if (d > 0.002 && uIsUltra > 0.5) {
              // Secondary high-frequency Worley erosion on Ultra for crisp cauliflower edges
              vec3 uvwDetail = (p + wind * 1.45) * 0.00088;
              float detail = texture(uNoise3D, uvwDetail).g;
              d = clamp(d - (1.0 - detail) * 0.28 * (1.0 - d * 0.5), 0.0, 1.0);
            }
            return d;
          }

          void main() {
            // Reconstruct exact world-space view ray from UV
            vec4 ndc = vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
            vec4 viewPos = uInvProj * ndc;
            vec3 viewDir = normalize(viewPos.xyz / max(0.0001, viewPos.w));
            vec3 rayDir = normalize((uCamWorld * vec4(viewDir, 0.0)).xyz);

            if (rayDir.y <= 0.014) {
              fragColor = vec4(0.0, 0.0, 0.0, 0.0);
              return;
            }

            // Cloud altitude layer (1150m to 2050m above terrain)
            float cloudBottom = 1150.0;
            float cloudTop = 2050.0;
            float tMin = max(0.0, (cloudBottom - uCamPos.y) / max(0.02, rayDir.y));
            float tMax = min(22000.0, (cloudTop - uCamPos.y) / max(0.02, rayDir.y));
            if (tMax <= tMin) {
              fragColor = vec4(0.0, 0.0, 0.0, 0.0);
              return;
            }

            int steps = int(uSteps);
            float stepLen = (tMax - tMin) / max(1.0, uSteps);
            // Blue-noise jitter start offset (eliminates volumetric slicing bands!)
            vec2 bnUv = (vUv * uResolution) / 64.0 + vec2(fract(uFrame * 0.6180339), fract(uFrame * 0.381966));
            float jitter = texture(uBlueNoise, bnUv).r;
            float t = tMin + jitter * stepLen;

            vec3 sunDir = normalize(uSunDir);
            float cosTheta = dot(rayDir, sunDir);
            // Dual-lobe Henyey-Greenstein silver-lining scattering (enhanced on Ultra)
            float phase = uIsUltra > 0.5
              ? mix(hgPhase(cosTheta, -0.25), hgPhase(cosTheta, 0.72), 0.68) * 1.45 + 0.32
              : (0.48 + 0.52 * pow(max(cosTheta, 0.0), 6.0));
            phase = clamp(phase, 0.25, 2.35);

            float transmittance = 1.0;
            vec3 accumLight = vec3(0.0);
            float sigmaExt = 0.00145;

            for (int i = 0; i < 32; i++) {
              if (i >= steps || transmittance < 0.025) break;
              vec3 pos = uCamPos + rayDir * t;
              float hFrac = clamp((pos.y - cloudBottom) / (cloudTop - cloudBottom), 0.0, 1.0);
              float dens = sampleCloudDensity(pos, hFrac);

              if (dens > 0.004) {
                // 2-tap sun-direction light march for Beer-Lambert self-shadowing & warm silver-lining
                vec3 pSun1 = pos + sunDir * 145.0;
                vec3 pSun2 = pos + sunDir * 340.0;
                float dSun = sampleCloudDensity(pSun1, clamp((pSun1.y - cloudBottom) / (cloudTop - cloudBottom), 0.0, 1.0)) * 0.65
                           + sampleCloudDensity(pSun2, clamp((pSun2.y - cloudBottom) / (cloudTop - cloudBottom), 0.0, 1.0)) * 0.35;
                float beerSun = exp(-dSun * 2.15);
                float powder = 1.0 - exp(-dens * 2.6);
                float directLit = clamp(beerSun * (0.42 + 0.58 * powder) * phase, 0.0, 1.65);

                vec3 litCol = mix(uCloudShadowColor, uCloudLitColor, clamp(0.28 + hFrac * 0.52 + directLit * 0.52, 0.0, 1.0));
                litCol += uCloudRimTint * pow(max(cosTheta, 0.0), 8.0) * beerSun * (uIsUltra > 0.5 ? 0.55 : 0.28);

                float stepAlpha = 1.0 - exp(-dens * stepLen * sigmaExt);
                accumLight += transmittance * litCol * stepAlpha;
                transmittance *= (1.0 - stepAlpha);
              }
              t += stepLen;
            }

            float cloudAlpha = clamp(1.0 - transmittance, 0.0, 1.0);
            // Smooth aerial horizon fade so distant clouds dissolve naturally into horizon mist
            float horizonFade = smoothstep(0.015, 0.24, rayDir.y);
            cloudAlpha *= horizonFade;
            vec3 finalCloud = mix(uHorizonColor * cloudAlpha, accumLight * horizonFade, horizonFade);

            vec4 cur = vec4(finalCloud, cloudAlpha);
            if (uTemporalBlend > 0.01) {
              vec4 prev = texture(uPrevCloud, vUv);
              cur = mix(cur, prev, uTemporalBlend);
            }
            fragColor = cur;
          }
        `
      });

      // 2. SCREEN-SPACE DEPTH-OCCLUDED VOLUMETRIC GOD RAYS SHADER (Med 0.30x / High 0.50x / Ultra 0.75x + Dust Shimmer + Temporal)
      const godRayMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tDepth: { value: null },
          tScene: { value: null },
          tBlueNoise: { value: null },
          tPrevGod: { value: null },
          uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
          uSunColor: { value: new THREE.Color(0xffdfa8) },
          uIntensity: { value: 0.0 },
          uSamples: { value: 36.0 },
          uDustShimmer: { value: 0.0 },
          uTemporalBlend: { value: 0.0 },
          uTime: { value: 0 },
          uFrame: { value: 0 },
          uResolution: { value: new THREE.Vector2(480, 270) }
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDepth;
          uniform sampler2D tScene;
          uniform sampler2D tBlueNoise;
          uniform sampler2D tPrevGod;
          uniform vec2 uSunScreen;
          uniform vec3 uSunColor;
          uniform float uIntensity;
          uniform float uSamples;
          uniform float uDustShimmer;
          uniform float uTemporalBlend;
          uniform float uTime;
          uniform float uFrame;
          uniform vec2 uResolution;
          varying vec2 vUv;

          void main() {
            if (uIntensity <= 0.002) {
              gl_FragColor = vec4(0.0);
              return;
            }
            vec2 delta = (vUv - uSunScreen);
            float distToSun = length(delta);
            vec2 stepUv = delta * (0.86 / max(1.0, uSamples));

            vec2 bnUv = (vUv * uResolution) / 64.0 + vec2(fract(uFrame * 0.618), fract(uFrame * 0.382));
            float jitter = texture2D(tBlueNoise, bnUv).r;
            vec2 coord = vUv - stepUv * jitter;

            float illumDecay = 1.0;
            float decay = 0.948;
            float accum = 0.0;
            int nSamp = int(uSamples);

            for (int i = 0; i < 56; i++) {
              if (i >= nSamp) break;
              coord -= stepUv;
              if (coord.x < 0.0 || coord.x > 1.0 || coord.y < 0.0 || coord.y > 1.0) break;
              float d = texture2D(tDepth, coord).r;
              // Sky pixels have depth ~ 1.0; trees, buildings, hills & tanks occlude sun shafts cleanly!
              float isSky = smoothstep(0.9965, 0.9996, d);
              vec3 sc = texture2D(tScene, coord).rgb;
              float lum = dot(sc, vec3(0.299, 0.587, 0.114));
              accum += isSky * smoothstep(0.28, 1.05, lum) * illumDecay;
              illumDecay *= decay;
            }

            float shaft = (accum / max(1.0, uSamples)) * 2.25;
            // Radial attenuation away from sun + subtle animated dust shimmer on Ultra
            float radial = exp(-distToSun * 1.45);
            float shimmer = 1.0;
            if (uDustShimmer > 0.01) {
              float nDust = sin(vUv.x * 26.0 + uTime * 0.7) * cos(vUv.y * 19.0 - uTime * 0.5) * 0.5 + 0.5;
              shimmer = 0.86 + 0.28 * nDust;
            }
            vec3 col = uSunColor * shaft * radial * uIntensity * shimmer;
            vec4 cur = vec4(min(col, vec3(0.75)), 1.0);
            if (uTemporalBlend > 0.01) {
              vec4 prev = texture2D(tPrevGod, vUv);
              cur = mix(cur, prev, uTemporalBlend);
            }
            gl_FragColor = cur;
          }
        `
      });

      // 3. SELECTIVE BATTLE BLOOM EXTRACT + SEPARABLE BLUR (Half-Res Med/High, Full Ultra, Bypassed ExLow/Low)
      const bloomExtractMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tScene: { value: null },
          uThreshold: { value: 0.88 }
        },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
          uniform sampler2D tScene;
          uniform float uThreshold;
          varying vec2 vUv;
          void main() {
            vec3 c = texture2D(tScene, vUv).rgb;
            float b = max(c.r, max(c.g, c.b));
            float soft = smoothstep(uThreshold, uThreshold + 0.25, b);
            gl_FragColor = vec4(c * soft, 1.0);
          }
        `
      });

      const bloomBlurMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tInput: { value: null },
          uTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) }
        },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
          uniform sampler2D tInput;
          uniform vec2 uTexel;
          varying vec2 vUv;
          void main() {
            vec3 sum = texture2D(tInput, vUv).rgb * 0.26;
            sum += texture2D(tInput, vUv + vec2( uTexel.x * 2.0, 0.0)).rgb * 0.14;
            sum += texture2D(tInput, vUv + vec2(-uTexel.x * 2.0, 0.0)).rgb * 0.14;
            sum += texture2D(tInput, vUv + vec2(0.0,  uTexel.y * 2.0)).rgb * 0.14;
            sum += texture2D(tInput, vUv + vec2(0.0, -uTexel.y * 2.0)).rgb * 0.14;
            sum += texture2D(tInput, vUv + vec2( uTexel.x * 3.5,  uTexel.y * 3.5)).rgb * 0.045;
            sum += texture2D(tInput, vUv + vec2(-uTexel.x * 3.5,  uTexel.y * 3.5)).rgb * 0.045;
            sum += texture2D(tInput, vUv + vec2( uTexel.x * 3.5, -uTexel.y * 3.5)).rgb * 0.045;
            sum += texture2D(tInput, vUv + vec2(-uTexel.x * 3.5, -uTexel.y * 3.5)).rgb * 0.045;
            gl_FragColor = vec4(sum, 1.0);
          }
        `
      });

      // 4. FINAL COMPOSITE SHADER (Scene + Depth-Gated Volumetric Clouds + Aerial Perspective Haze + God Rays + Selective Bloom)
      const compositeMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          tScene: { value: null },
          tDepth: { value: null },
          tClouds: { value: null },
          tGodRays: { value: null },
          tBloom: { value: null },
          uUseClouds: { value: 0.0 },
          uUseGodRays: { value: 0.0 },
          uBloomStrength: { value: 0.0 },
          uAerialStrength: { value: 0.0 },
          uHorizonColor: { value: new THREE.Color(0xc8d8e6) },
          uSunColor: { value: new THREE.Color(0xfff1d6) },
          uCameraNear: { value: 0.3 },
          uCameraFar: { value: 2400.0 },
          uScreenMode: { value: 0.0 },
          uOpticDamage: { value: 0.0 },
          uScreenTime: { value: 0.0 }
        },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
        fragmentShader: `
          uniform sampler2D tScene;
          uniform sampler2D tDepth;
          uniform sampler2D tClouds;
          uniform sampler2D tGodRays;
          uniform sampler2D tBloom;
          uniform float uUseClouds;
          uniform float uUseGodRays;
          uniform float uBloomStrength;
          uniform float uAerialStrength;
          uniform vec3 uHorizonColor;
          uniform vec3 uSunColor;
          uniform float uCameraNear;
          uniform float uCameraFar;
          uniform float uScreenMode;
          uniform float uOpticDamage;
          uniform float uScreenTime;
          varying vec2 vUv;

          float linearizeDepth(float d) {
            float z = d * 2.0 - 1.0;
            return (2.0 * uCameraNear * uCameraFar) / max(0.001, (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)));
          }

          void main() {
            vec3 col = texture2D(tScene, vUv).rgb;
            float rawDepth = texture2D(tDepth, vUv).r;
            float isSky = smoothstep(0.9980, 0.9997, rawDepth);

            // Composite offscreen raymarched volumetric clouds strictly over sky pixels behind terrain/trees/buildings!
            if (uUseClouds > 0.5 && isSky > 0.01) {
              vec4 cl = texture2D(tClouds, vUv);
              vec3 skyWithClouds = col * (1.0 - cl.a) + cl.rgb;
              col = mix(col, skyWithClouds, isSky);
            }

            // Distance-based Aerial Perspective Haze blending smoothly across distant hills, ridges & city skylines
            if (uAerialStrength > 0.01 && isSky < 0.99) {
              float dist = linearizeDepth(rawDepth);
              float haze = (1.0 - exp(-dist * 0.00058 * uAerialStrength)) * (1.0 - isSky);
              vec3 aerialCol = mix(uHorizonColor, mix(uHorizonColor, uSunColor, 0.14), clamp(haze * 0.65, 0.0, 1.0));
              col = mix(col, aerialCol, clamp(haze * 0.52, 0.0, 0.68));
            }

            // Additive screen-space volumetric god rays
            if (uUseGodRays > 0.5) {
              col += texture2D(tGodRays, vUv).rgb;
            }

            // Selective VFX bloom (muzzle flashes, tracers, explosions, fire)
            if (uBloomStrength > 0.005) {
              col += texture2D(tBloom, vUv).rgb * uBloomStrength;
            }

            // Zero-overhead GPU Gunner SCREEN Mode Grading (DAY / NIGHT VIEW / THERMAL / B&W + LCD Scanlines + Damage Static)
            if (uScreenMode > 0.5) {
              float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
              float grain = fract(sin(dot(gl_FragCoord.xy + vec2(uScreenTime * 61.7, uScreenTime * 29.3), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
              if (uScreenMode < 1.5) {
                // DAY: Crisp natural color with subtle LCD contrast
                col = clamp((col - 0.5) * 1.07 + 0.5, 0.0, 1.0);
              } else if (uScreenMode < 2.5) {
                // NIGHT VIEW: Strict Black, White & Phosphor Green palette only (no brown/sepia)
                float nv = clamp(pow(max(luma * 1.34, 0.0), 0.85) + grain * 0.048, 0.0, 1.0);
                vec3 darkPhos = vec3(0.008, 0.14, 0.035);
                vec3 midPhos  = vec3(0.06, 0.80, 0.24);
                vec3 hiPhos   = vec3(0.96, 1.00, 0.97);
                vec3 c1 = mix(vec3(0.0), darkPhos, smoothstep(0.02, 0.16, nv));
                vec3 c2 = mix(c1, midPhos, smoothstep(0.14, 0.68, nv));
                col = mix(c2, hiPhos, smoothstep(0.68, 0.96, nv));
              } else if (uScreenMode < 3.5) {
                // THERMAL (FLIR White-Hot): Hot vehicles/engines/fires pop bright white against cool dark terrain & sky
                float th = mix(luma, luma * 0.30, isSky);
                th = clamp((th - 0.30) * 1.82 + 0.44, 0.0, 1.0);
                th = clamp(smoothstep(0.05, 0.95, th) + grain * 0.018, 0.0, 1.0);
                col = vec3(th * 0.94, th * 0.98, th);
              } else {
                // B&W: Sharp, high-contrast pure Black & White monochrome optical feed
                float bw = clamp((luma - 0.48) * 1.34 + 0.50 + grain * 0.014, 0.0, 1.0);
                col = vec3(bw);
              }
              // Baked subtle LCD scanlines & soft recessed screen vignette (replaces heavy CSS overlays)
              float scan = 1.0 - 0.055 * step(0.5, fract(gl_FragCoord.y * 0.3333));
              vec2 vc = vUv * 2.0 - 1.0;
              float vig = clamp(1.0 - dot(vc * vec2(0.86, 0.92), vc * vec2(0.86, 0.92)) * 0.22, 0.64, 1.0);
              col *= scan * vig;
              // Optional GPU optic damage static / horizontal interference when sensors are hit
              if (uOpticDamage > 0.05) {
                float tearBand = step(0.965 - uOpticDamage * 0.04, fract(vUv.y * 1.4 - uScreenTime * 0.72));
                float snow = (grain + 0.5) * uOpticDamage * 0.32;
                col = mix(col, vec3(snow + tearBand * 0.35), clamp(uOpticDamage * 0.30 + tearBand * 0.25, 0.0, 0.55));
                col *= (1.0 - uOpticDamage * 0.22);
              }
            }

            gl_FragColor = vec4(col, 1.0);
          }
        `
      });

      function makeRT(w, h, withDepth = false) {
        const rt = new THREE.WebGLRenderTarget(Math.max(16, Math.floor(w)), Math.max(16, Math.floor(h)), {
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          format: THREE.RGBAFormat,
          type: THREE.UnsignedByteType,
          depthBuffer: withDepth,
          stencilBuffer: false
        });
        if (withDepth) {
          rt.depthTexture = new THREE.DepthTexture(Math.max(16, Math.floor(w)), Math.max(16, Math.floor(h)));
          rt.depthTexture.format = THREE.DepthFormat;
          rt.depthTexture.type = THREE.UnsignedIntType;
        }
        return rt;
      }

      function ensureTargets(w, h, cloudScale, godScale, bloomScale) {
        if (!mainRT || rtW !== w || rtH !== h) {
          if (mainRT) {
            if (mainRT.depthTexture) mainRT.depthTexture.dispose();
            mainRT.dispose();
          }
          mainRT = makeRT(w, h, true);
          rtW = w; rtH = h;
          hasCloudHistory = false;
          hasGodHistory = false;
        }
        if (cloudScale > 0 && (!cloudRTs[0] || curCloudScale !== cloudScale || cloudRTs[0].width !== Math.max(16, Math.floor(w * cloudScale)))) {
          cloudRTs.forEach((r) => { if (r) r.dispose(); });
          cloudRTs = [makeRT(w * cloudScale, h * cloudScale, false), makeRT(w * cloudScale, h * cloudScale, false)];
          curCloudScale = cloudScale;
          hasCloudHistory = false;
        }
        if (godScale > 0 && (!godRayRTs[0] || curGodScale !== godScale || godRayRTs[0].width !== Math.max(16, Math.floor(w * godScale)))) {
          godRayRTs.forEach((r) => { if (r) r.dispose(); });
          godRayRTs = [makeRT(w * godScale, h * godScale, false), makeRT(w * godScale, h * godScale, false)];
          curGodScale = godScale;
          hasGodHistory = false;
        }
        if (bloomScale > 0 && (!bloomBrightRT || curBloomScale !== bloomScale || bloomBrightRT.width !== Math.max(16, Math.floor(w * bloomScale)))) {
          if (bloomBrightRT) bloomBrightRT.dispose();
          if (bloomBlurRT) bloomBlurRT.dispose();
          bloomBrightRT = makeRT(w * bloomScale, h * bloomScale, false);
          bloomBlurRT = makeRT(w * bloomScale, h * bloomScale, false);
          curBloomScale = bloomScale;
        }
      }

      const _rtSize = new THREE.Vector2();
      let lastSceneCalls = 0;
      let lastSceneTriangles = 0;
      function render(rendererRef, bScene, bCam, opts = {}) {
        const atmoTier = opts.atmoTier || 'high';
        const lightTier = opts.lightTier || 'high';
        const vfxTier = opts.vfxTier || 'high';
        const drySky = opts.drySky || null;
        const elapsed = opts.elapsed || 0;

        const useClouds = (atmoTier === 'high' || atmoTier === 'ultra') && !!drySky;
        const useAerial = (atmoTier === 'medium' || atmoTier === 'high' || atmoTier === 'ultra');
        const wantGodRays = (lightTier === 'high' || lightTier === 'ultra') && !!drySky;
        const useBloom = (vfxTier === 'medium' || vfxTier === 'high' || vfxTier === 'ultra');
        const screenMode = opts.screenMode || 0;
        const opticDamage = opts.opticDamage || 0;
        const isScreenMode = screenMode > 0.5;

        // Tell drySky whether offscreen raymarched volumetric clouds are active
        if (drySky && drySky.uniforms && drySky.uniforms.uExternalClouds) {
          drySky.uniforms.uExternalClouds.value = useClouds ? 1.0 : 0.0;
        }

        // Complete EffectComposer / FBO bypass on Extra Low & Low when no volumetric/bloom/screen-grading passes are needed!
        if (!useClouds && !wantGodRays && !useBloom && !useAerial && !isScreenMode) {
          rendererRef.setRenderTarget(null);
          rendererRef.render(bScene, bCam);
          lastSceneCalls = rendererRef.info.render.calls;
          lastSceneTriangles = rendererRef.info.render.triangles;
          return lastSceneCalls;
        }

        rendererRef.getDrawingBufferSize(_rtSize);
        const w = Math.max(64, _rtSize.x);
        const h = Math.max(64, _rtSize.y);

        const cloudScale = useClouds ? (atmoTier === 'ultra' ? 0.50 : 0.35) : 0;
        const godScale = wantGodRays ? (lightTier === 'ultra' ? 0.75 : 0.50) : 0;
        const bloomScale = useBloom ? (vfxTier === 'ultra' ? 0.75 : (vfxTier === 'high' ? 0.50 : 0.35)) : 0;
        ensureTargets(w, h, cloudScale, godScale, bloomScale);

        // 1. Render main battle scene + hardware depth into mainRT
        rendererRef.setRenderTarget(mainRT);
        rendererRef.clear();
        rendererRef.render(bScene, bCam);
        let totalCalls = rendererRef.info.render.calls;
        lastSceneCalls = totalCalls;
        lastSceneTriangles = rendererRef.info.render.triangles;

        bCam.updateMatrixWorld();
        bCam.getWorldDirection(_camFwd);
        const turnDelta = 1.0 - Math.max(-1, Math.min(1, _camFwd.dot(_prevCamFwd)));
        const motionReject = Math.min(0.88, turnDelta * 26.0);
        frameIndex = (frameIndex + 1) & 4095;

        const skyU = drySky?.uniforms;
        const sunDir = skyU?.uSunDir?.value || _sunWorldPos.set(0.5, 0.5, 0.5).normalize();
        const blueNoise = VolumetricNoiseBank.getBlueNoiseTexture();

        // 2. Offscreen Raymarched Volumetric Clouds (High: 0.35x 16-step, Ultra: 0.50x 32-step + Temporal)
        let activeCloudTex = null;
        if (useClouds && cloudRTs[0]) {
          const isUltra = atmoTier === 'ultra';
          const noise3D = VolumetricNoiseBank.getCloudNoise3D(isUltra ? 96 : 64);
          const readIdx = cloudPing;
          const writeIdx = 1 - cloudPing;
          cloudMat.uniforms.uNoise3D.value = noise3D;
          cloudMat.uniforms.uBlueNoise.value = blueNoise;
          cloudMat.uniforms.uPrevCloud.value = cloudRTs[readIdx].texture;
          _invProj.copy(bCam.projectionMatrix).invert();
          cloudMat.uniforms.uInvProj.value.copy(_invProj);
          _camBasis.extractRotation(bCam.matrixWorld);
          cloudMat.uniforms.uCamWorld.value.copy(_camBasis);
          cloudMat.uniforms.uCamPos.value.copy(bCam.position);
          cloudMat.uniforms.uSunDir.value.copy(sunDir);
          if (skyU?.uSunColor) cloudMat.uniforms.uSunColor.value.copy(skyU.uSunColor.value);
          if (skyU?.uCloudLitColor) cloudMat.uniforms.uCloudLitColor.value.copy(skyU.uCloudLitColor.value);
          if (skyU?.uCloudShadowColor) cloudMat.uniforms.uCloudShadowColor.value.copy(skyU.uCloudShadowColor.value);
          if (skyU?.uCloudRimTint) cloudMat.uniforms.uCloudRimTint.value.copy(skyU.uCloudRimTint.value);
          if (skyU?.uHorizonColor) cloudMat.uniforms.uHorizonColor.value.copy(skyU.uHorizonColor.value);
          cloudMat.uniforms.uCoverage.value = skyU?.uCloudCoverage ? skyU.uCloudCoverage.value : 0.48;
          cloudMat.uniforms.uTime.value = elapsed;
          cloudMat.uniforms.uFrame.value = frameIndex;
          cloudMat.uniforms.uSteps.value = isUltra ? 32.0 : 16.0;
          cloudMat.uniforms.uIsUltra.value = isUltra ? 1.0 : 0.0;
          cloudMat.uniforms.uTemporalBlend.value = (isUltra && hasCloudHistory) ? Math.max(0.0, 0.72 * (1.0 - motionReject)) : 0.0;
          cloudMat.uniforms.uResolution.value.set(cloudRTs[writeIdx].width, cloudRTs[writeIdx].height);

          fsMesh.material = cloudMat;
          rendererRef.setRenderTarget(cloudRTs[writeIdx]);
          rendererRef.render(fsScene, fsCam);
          activeCloudTex = cloudRTs[writeIdx].texture;
          cloudPing = writeIdx;
          hasCloudHistory = true;
        }

        // 3. Screen-Space Depth-Occluded Volumetric God Rays (only active within 80 deg of sun!)
        let activeGodTex = null;
        if (wantGodRays && godRayRTs[0]) {
          const sunAlign = _camFwd.dot(sunDir);
          // cos(80 deg) ~= 0.1736; smooth fade from 80 deg -> 40 deg!
          const angleAtten = THREE.MathUtils.smoothstep(sunAlign, 0.1736, 0.76);
          const sunDisc = skyU?.uSunDiscIntensity ? skyU.uSunDiscIntensity.value : 0.85;
          const baseInt = lightTier === 'ultra' ? 0.42 : (lightTier === 'high' ? 0.34 : 0.24);
          const godInt = angleAtten * baseInt * Math.max(0.12, sunDisc);

          if (godInt > 0.004) {
            _sunWorldPos.copy(bCam.position).addScaledVector(sunDir, 1000);
            _sunNdc.copy(_sunWorldPos).project(bCam);
            const sx = _sunNdc.x * 0.5 + 0.5;
            const sy = _sunNdc.y * 0.5 + 0.5;
            const isUltra = lightTier === 'ultra';
            const readIdx = godPing;
            const writeIdx = 1 - godPing;

            godRayMat.uniforms.tDepth.value = mainRT.depthTexture;
            godRayMat.uniforms.tScene.value = mainRT.texture;
            godRayMat.uniforms.tBlueNoise.value = blueNoise;
            godRayMat.uniforms.tPrevGod.value = godRayRTs[readIdx].texture;
            godRayMat.uniforms.uSunScreen.value.set(sx, sy);
            if (skyU?.uSunColor) godRayMat.uniforms.uSunColor.value.copy(skyU.uSunColor.value);
            godRayMat.uniforms.uIntensity.value = godInt;
            godRayMat.uniforms.uSamples.value = isUltra ? 56.0 : (lightTier === 'high' ? 42.0 : 28.0);
            godRayMat.uniforms.uDustShimmer.value = isUltra ? 1.0 : 0.0;
            godRayMat.uniforms.uTemporalBlend.value = (isUltra && hasGodHistory) ? Math.max(0.0, 0.65 * (1.0 - motionReject)) : 0.0;
            godRayMat.uniforms.uTime.value = elapsed;
            godRayMat.uniforms.uFrame.value = frameIndex;
            godRayMat.uniforms.uResolution.value.set(godRayRTs[writeIdx].width, godRayRTs[writeIdx].height);

            fsMesh.material = godRayMat;
            rendererRef.setRenderTarget(godRayRTs[writeIdx]);
            rendererRef.render(fsScene, fsCam);
            activeGodTex = godRayRTs[writeIdx].texture;
            godPing = writeIdx;
            hasGodHistory = true;
          } else {
            hasGodHistory = false;
          }
        }

        // 4. Selective Battle Bloom (Med/High half-res, Ultra 0.75x full strength; bypassed on ExLow/Low)
        let activeBloomTex = null;
        if (useBloom && bloomBrightRT && bloomBlurRT) {
          bloomExtractMat.uniforms.tScene.value = mainRT.texture;
          bloomExtractMat.uniforms.uThreshold.value = vfxTier === 'ultra' ? 0.84 : 0.90;
          fsMesh.material = bloomExtractMat;
          rendererRef.setRenderTarget(bloomBrightRT);
          rendererRef.render(fsScene, fsCam);

          bloomBlurMat.uniforms.tInput.value = bloomBrightRT.texture;
          bloomBlurMat.uniforms.uTexel.value.set(1 / bloomBrightRT.width, 1 / bloomBrightRT.height);
          fsMesh.material = bloomBlurMat;
          rendererRef.setRenderTarget(bloomBlurRT);
          rendererRef.render(fsScene, fsCam);
          activeBloomTex = bloomBlurRT.texture;
        }

        // 5. Final Fullscreen Composite to Screen
        compositeMat.uniforms.tScene.value = mainRT.texture;
        compositeMat.uniforms.tDepth.value = mainRT.depthTexture;
        compositeMat.uniforms.tClouds.value = activeCloudTex;
        compositeMat.uniforms.tGodRays.value = activeGodTex;
        compositeMat.uniforms.tBloom.value = activeBloomTex;
        compositeMat.uniforms.uUseClouds.value = activeCloudTex ? 1.0 : 0.0;
        compositeMat.uniforms.uUseGodRays.value = activeGodTex ? 1.0 : 0.0;
        compositeMat.uniforms.uBloomStrength.value = activeBloomTex ? (vfxTier === 'ultra' ? 0.34 : (vfxTier === 'high' ? 0.22 : 0.12)) : 0.0;
        compositeMat.uniforms.uAerialStrength.value = useAerial ? (atmoTier === 'ultra' ? 1.15 : (atmoTier === 'high' ? 0.95 : 0.70)) : 0.0;
        if (skyU?.uHorizonColor) compositeMat.uniforms.uHorizonColor.value.copy(skyU.uHorizonColor.value);
        if (skyU?.uSunColor) compositeMat.uniforms.uSunColor.value.copy(skyU.uSunColor.value);
        compositeMat.uniforms.uCameraNear.value = bCam.near;
        compositeMat.uniforms.uCameraFar.value = bCam.far;
        compositeMat.uniforms.uScreenMode.value = screenMode;
        compositeMat.uniforms.uOpticDamage.value = opticDamage;
        compositeMat.uniforms.uScreenTime.value = elapsed;

        fsMesh.material = compositeMat;
        rendererRef.setRenderTarget(null);
        rendererRef.render(fsScene, fsCam);
        totalCalls += (activeCloudTex ? 1 : 0) + (activeGodTex ? 1 : 0) + (activeBloomTex ? 2 : 0) + 1;

        _prevCamFwd.copy(_camFwd);
        return totalCalls;
      }

      function resetHistory() {
        hasCloudHistory = false;
        hasGodHistory = false;
      }

      function getLastSceneStats() {
        return { calls: lastSceneCalls, triangles: lastSceneTriangles };
      }

      return { render, resetHistory, getLastSceneStats };
    })();
    window.BattleVolumetricPipeline = BattleVolumetricPipeline;

