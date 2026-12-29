// Battle of Armour — Unified 2D/3D Coins (Star Motif), 16 Military Rank Slides & 36 Combat Medals
// Uses ONE shared lazy WebGLRenderer so GPU/VRAM usage stays minimal and zero context leaks occur.
import * as THREE from 'three';

/* ============================================================================
 * 0. SHARED LAZY WEBGL RENDERER & STUDIO ENVIRONMENT
 * ============================================================================ */
let _sharedRenderer = null;
let _sharedEnvTex = null;
const _cachedTextures = new Set();

function registerTex(tex) {
  if (tex) _cachedTextures.add(tex);
  return tex;
}

function getSharedAwardsRenderer() {
  if (!_sharedRenderer) {
    _sharedRenderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    _sharedRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    _sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
    _sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    _sharedRenderer.toneMappingExposure = 1.18;
  }
  return _sharedRenderer;
}

function getStudioEnv(renderer) {
  if (_sharedEnvTex) return _sharedEnvTex;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x182127);

    // Exact Procedural Studio RoomEnvironment from SILVER AND GOLD COINS.html
    const panelMatWarm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.25, 1.95) });
    const panelMatCool = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.45, 1.75, 2.15) });
    const panelMatSoft = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.65, 1.75) });
    const panelMatRim  = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.8, 2.55, 2.1) });

    const topPanel = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), panelMatWarm);
    topPanel.position.set(0, 7, 1.5);
    topPanel.rotation.x = Math.PI / 2;
    envScene.add(topPanel);

    const keyStrip = new THREE.Mesh(new THREE.PlaneGeometry(6, 11), panelMatRim);
    keyStrip.position.set(7.5, 2.5, 6.5);
    keyStrip.lookAt(0, 0, 0);
    envScene.add(keyStrip);

    const coolStrip = new THREE.Mesh(new THREE.PlaneGeometry(7, 10), panelMatCool);
    coolStrip.position.set(-8.5, 1.5, 4.0);
    coolStrip.lookAt(0, 0, 0);
    envScene.add(coolStrip);

    const backStrip = new THREE.Mesh(new THREE.PlaneGeometry(12, 5), panelMatSoft);
    backStrip.position.set(0, 3.5, -8.5);
    backStrip.lookAt(0, 0, 0);
    envScene.add(backStrip);

    const floorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.27, 0.31) });
    const floorPanel = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), floorMat);
    floorPanel.position.set(0, -6.5, 0);
    floorPanel.rotation.x = -Math.PI / 2;
    envScene.add(floorPanel);

    const bounceStrip = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.2), panelMatWarm);
    bounceStrip.position.set(0, -4.5, 6.5);
    bounceStrip.lookAt(0, 0, 0);
    envScene.add(bounceStrip);

    const rt = pmrem.fromScene(envScene, 0.035);
    pmrem.dispose();
    _sharedEnvTex = rt.texture;
    return _sharedEnvTex;
  } catch (e) {
    return null;
  }
}

function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.isMesh) {
      if (obj.geometry) obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture && !_cachedTextures.has(v)) {
            v.dispose();
          }
        }
        m.dispose();
      });
    }
  });
}

/* ============================================================================
 * 1. GOLD & SILVER COINS (STAR MOTIF — 256px HUD PNG + LIVE 3D SHOP STAGE)
 * ============================================================================ */
export function buildMicroCoinSvg(alloy = 'gold', size = 20) {
  const isGold = alloy === 'gold';
  const uid = `mc_${alloy}_${Math.random().toString(36).slice(2, 7)}`;
  const g1 = isGold ? '#fff2b2' : '#ffffff';
  const g2 = isGold ? '#f5b832' : '#d2dde9';
  const g3 = isGold ? '#8f5d14' : '#65758a';
  const stroke = isGold ? '#ffdf85' : '#eef5fc';
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <radialGradient id="${uid}" cx="32%" cy="28%" r="72%">
        <stop offset="0%" stop-color="${g1}"/>
        <stop offset="52%" stop-color="${g2}"/>
        <stop offset="100%" stop-color="${g3}"/>
      </radialGradient>
    </defs>
    <circle cx="32" cy="32" r="29" fill="url(#${uid})" stroke="${stroke}" stroke-width="2.6"/>
    <circle cx="32" cy="32" r="22" fill="none" stroke="rgba(10,14,20,0.42)" stroke-width="1.6"/>
    <polygon points="32,12 37.5,24.8 51.2,25.8 40.6,34.8 43.8,48.2 32,41 20.2,48.2 23.4,34.8 12.8,25.8 26.5,24.8"
      fill="${g1}" stroke="rgba(25,18,8,0.55)" stroke-width="1.5" stroke-linejoin="round"/>
  </svg>`;
}

const _coinFaceCache = {};
let _coinEdgeCache = null;

function createCoinTextureSet(variant = 'gold', motif = 'star') {
  const key = `${variant}_${motif}`;
  if (_coinFaceCache[key]) return _coinFaceCache[key];

  // Exact procedural coin relief generator from SILVER AND GOLD COINS.html (star motif)
  const SIZE = 1024;
  const CX = SIZE / 2;
  const CY = SIZE / 2;
  const R = SIZE * 0.495;
  const isGold = variant === 'gold';

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = SIZE;
  rawCanvas.height = SIZE;
  const rCtx = rawCanvas.getContext('2d');

  // Base recessed satin field height
  rCtx.fillStyle = 'rgb(72, 72, 72)';
  rCtx.fillRect(0, 0, SIZE, SIZE);

  // Subtle stepped floor ring inside inner bezel
  rCtx.beginPath();
  rCtx.arc(CX, CY, R * 0.72, 0, Math.PI * 2);
  rCtx.fillStyle = 'rgb(64, 64, 64)';
  rCtx.fill();

  // A. OUTER RAISED RIM & 24-TOOTH DRIVE-SPROCKET RING
  rCtx.beginPath();
  rCtx.arc(CX, CY, R * 0.995, 0, Math.PI * 2);
  rCtx.arc(CX, CY, R * 0.855, 0, Math.PI * 2, true);
  rCtx.fillStyle = 'rgb(245, 245, 245)';
  rCtx.fill();

  const TEETH = 24;
  const sprocketOuter = R * 0.86;
  const sprocketInner = R * 0.77;
  rCtx.fillStyle = 'rgb(218, 218, 218)';
  for (let i = 0; i < TEETH; i++) {
    const a0 = (i / TEETH) * Math.PI * 2;
    const step = (Math.PI * 2) / TEETH;
    const halfToothOuter = step * 0.24;
    const halfToothInner = step * 0.30;
    rCtx.beginPath();
    rCtx.moveTo(CX + Math.cos(a0 - halfToothInner) * sprocketInner, CY + Math.sin(a0 - halfToothInner) * sprocketInner);
    rCtx.lineTo(CX + Math.cos(a0 - halfToothOuter) * sprocketOuter, CY + Math.sin(a0 - halfToothOuter) * sprocketOuter);
    rCtx.lineTo(CX + Math.cos(a0 + halfToothOuter) * sprocketOuter, CY + Math.sin(a0 + halfToothOuter) * sprocketOuter);
    rCtx.lineTo(CX + Math.cos(a0 + halfToothInner) * sprocketInner, CY + Math.sin(a0 + halfToothInner) * sprocketInner);
    rCtx.closePath();
    rCtx.fill();
  }

  // Recessed channel between sprocket ring and inner bezel
  rCtx.beginPath();
  rCtx.arc(CX, CY, R * 0.768, 0, Math.PI * 2);
  rCtx.arc(CX, CY, R * 0.728, 0, Math.PI * 2, true);
  rCtx.fillStyle = 'rgb(44, 44, 44)';
  rCtx.fill();

  // B. THIN CRISP INNER BEZEL RING + 4 CARDINAL ARMORED BOLT STUDS
  rCtx.beginPath();
  rCtx.arc(CX, CY, R * 0.728, 0, Math.PI * 2);
  rCtx.arc(CX, CY, R * 0.692, 0, Math.PI * 2, true);
  rCtx.fillStyle = 'rgb(236, 236, 236)';
  rCtx.fill();

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const bx = CX + Math.cos(ang) * R * 0.71;
    const by = CY + Math.sin(ang) * R * 0.71;
    rCtx.beginPath();
    rCtx.arc(bx, by, R * 0.024, 0, Math.PI * 2);
    rCtx.fillStyle = 'rgb(252, 252, 252)';
    rCtx.fill();
  }

  // C. STAR & DOUBLE-CHEVRON TACTICAL CREST (from SILVER AND GOLD COINS.html)
  const starY = CY - R * 0.175;
  const starOuter = R * 0.295;
  const starInner = R * 0.118;
  rCtx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? starOuter : starInner;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = CX + Math.cos(ang) * rad;
    const py = starY + Math.sin(ang) * rad;
    if (i === 0) rCtx.moveTo(px, py);
    else rCtx.lineTo(px, py);
  }
  rCtx.closePath();
  rCtx.fillStyle = 'rgb(252, 252, 252)';
  rCtx.fill();

  // Faceted inner star core
  rCtx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? starOuter * 0.56 : starInner * 0.62;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = CX + Math.cos(ang) * rad;
    const py = starY + Math.sin(ang) * rad;
    if (i === 0) rCtx.moveTo(px, py);
    else rCtx.lineTo(px, py);
  }
  rCtx.closePath();
  rCtx.fillStyle = 'rgb(206, 206, 206)';
  rCtx.fill();

  // Bold Double Tactical Chevrons
  const drawChevron = (yTop, width, depth, thickness, heightVal) => {
    rCtx.beginPath();
    rCtx.moveTo(CX - width, yTop);
    rCtx.lineTo(CX, yTop + depth);
    rCtx.lineTo(CX + width, yTop);
    rCtx.lineTo(CX + width, yTop + thickness);
    rCtx.lineTo(CX, yTop + depth + thickness);
    rCtx.lineTo(CX - width, yTop + thickness);
    rCtx.closePath();
    rCtx.fillStyle = `rgb(${heightVal}, ${heightVal}, ${heightVal})`;
    rCtx.fill();
  };
  drawChevron(CY + R * 0.075, R * 0.39, R * 0.215, R * 0.112, 250);
  drawChevron(CY + R * 0.255, R * 0.33, R * 0.185, R * 0.098, 232);

  // Flanking Armored Wing Bars
  rCtx.fillStyle = 'rgb(218, 218, 218)';
  rCtx.fillRect(CX - R * 0.54, CY - R * 0.22, R * 0.16, R * 0.044);
  rCtx.fillRect(CX - R * 0.49, CY - R * 0.145, R * 0.12, R * 0.040);
  rCtx.fillRect(CX + R * 0.38, CY - R * 0.22, R * 0.16, R * 0.044);
  rCtx.fillRect(CX + R * 0.37, CY - R * 0.145, R * 0.12, R * 0.040);

  // 2) Soft-Beveled BumpMap
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = SIZE;
  bumpCanvas.height = SIZE;
  const bCtx = bumpCanvas.getContext('2d');
  bCtx.fillStyle = 'rgb(68, 68, 68)';
  bCtx.fillRect(0, 0, SIZE, SIZE);
  bCtx.filter = 'blur(5.5px)';
  bCtx.drawImage(rawCanvas, 0, 0);
  bCtx.filter = 'blur(2.0px)';
  bCtx.globalAlpha = 0.72;
  bCtx.drawImage(rawCanvas, 0, 0);
  bCtx.filter = 'none';
  bCtx.globalAlpha = 0.42;
  bCtx.drawImage(rawCanvas, 0, 0);
  bCtx.globalAlpha = 1.0;

  // 3) Derive Albedo & Calibrated RoughnessMap pixel-by-pixel
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = SIZE;
  albedoCanvas.height = SIZE;
  const aCtx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = SIZE;
  roughCanvas.height = SIZE;
  const mCtx = roughCanvas.getContext('2d');

  const rawData = rCtx.getImageData(0, 0, SIZE, SIZE).data;
  const bumpData = bCtx.getImageData(0, 0, SIZE, SIZE).data;
  const albedoImg = aCtx.createImageData(SIZE, SIZE);
  const aPx = albedoImg.data;
  const roughImg = mCtx.createImageData(SIZE, SIZE);
  const mPx = roughImg.data;

  const lowCol  = isGold ? [190, 140, 44]  : [162, 175, 189];
  const midCol  = isGold ? [216, 166, 62]  : [184, 196, 208];
  const highCol = isGold ? [246, 210, 118] : [234, 241, 248];

  const hash2 = (x, y) => {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };

  for (let y = 0; y < SIZE; y++) {
    const dy = y - CY;
    for (let x = 0; x < SIZE; x++) {
      const dx = x - CX;
      const idx = (y * SIZE + x) * 4;
      const hRaw = rawData[idx] / 255;
      const hBevel = bumpData[idx] / 255;
      const edgeCrease = Math.max(0, hBevel - hRaw);
      const ao = 1.0 - Math.min(0.32, edgeCrease * 1.45);
      const t = Math.max(0, Math.min(1, (hBevel - 0.24) / 0.74));

      const ang = Math.atan2(dy, dx);
      const dist = Math.sqrt(dx * dx + dy * dy);
      const radialStreak = isGold
        ? (Math.sin(ang * 96) * 0.35 + Math.sin(dist * 0.45) * 0.25) * 0.022
        : (Math.sin(ang * 140) * 0.55 + Math.sin(ang * 47 + 1.3) * 0.45) * 0.042;
      const fineGrain = (hash2(x * 0.5, y * 0.5) - 0.5) * (isGold ? 0.018 : 0.024);

      let cr, cg, cb;
      if (t < 0.5) {
        const k = t * 2.0;
        cr = lowCol[0] + (midCol[0] - lowCol[0]) * k;
        cg = lowCol[1] + (midCol[1] - lowCol[1]) * k;
        cb = lowCol[2] + (midCol[2] - lowCol[2]) * k;
      } else {
        const k = (t - 0.5) * 2.0;
        cr = midCol[0] + (highCol[0] - midCol[0]) * k;
        cg = midCol[1] + (highCol[1] - midCol[1]) * k;
        cb = midCol[2] + (highCol[2] - midCol[2]) * k;
      }

      const shade = ao * (1.0 + radialStreak + fineGrain);
      aPx[idx]     = Math.max(0, Math.min(255, Math.round(cr * shade)));
      aPx[idx + 1] = Math.max(0, Math.min(255, Math.round(cg * shade)));
      aPx[idx + 2] = Math.max(0, Math.min(255, Math.round(cb * shade)));
      aPx[idx + 3] = 255;

      const recessedRough = isGold ? 0.415 : 0.43;
      const raisedRough   = isGold ? 0.195 : 0.215;
      let rough = recessedRough * (1.0 - t) + raisedRough * t;
      if (t > 0.28 && t < 0.85) rough -= 0.025;
      rough += (radialStreak * 0.55) + (fineGrain * 0.65);
      rough = Math.max(0.17, Math.min(0.46, rough));

      const rByte = Math.round(rough * 255);
      mPx[idx] = mPx[idx + 1] = mPx[idx + 2] = rByte;
      mPx[idx + 3] = 255;
    }
  }

  aCtx.putImageData(albedoImg, 0, 0);
  mCtx.putImageData(roughImg, 0, 0);

  const map = registerTex(new THREE.CanvasTexture(albedoCanvas));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = registerTex(new THREE.CanvasTexture(bumpCanvas));
  bumpMap.anisotropy = 4;

  const roughnessMap = registerTex(new THREE.CanvasTexture(roughCanvas));
  roughnessMap.anisotropy = 4;

  _coinFaceCache[key] = { map, bumpMap, roughnessMap };
  return _coinFaceCache[key];
}

function createReededEdgeTextures() {
  if (_coinEdgeCache) return _coinEdgeCache;
  const W = 512, H = 64, REEDS = 32;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = W; bumpCanvas.height = H;
  const bCtx = bumpCanvas.getContext('2d');
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = W; roughCanvas.height = H;
  const rCtx = roughCanvas.getContext('2d');

  const bImg = bCtx.createImageData(W, H);
  const rImg = rCtx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    const vNorm = y / (H - 1);
    const edgeMask = Math.min(1, Math.min(vNorm, 1 - vNorm) * 7.5);
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const phase = (x / W) * REEDS * Math.PI * 2;
      const wave = 0.5 + 0.5 * Math.cos(phase);
      const reed = Math.pow(wave, 0.72);
      const hVal = 0.18 + 0.82 * (reed * edgeMask + (1 - edgeMask) * 0.75);
      const bByte = Math.round(hVal * 255);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bByte;
      bImg.data[idx + 3] = 255;

      const roughVal = 0.42 - reed * 0.22;
      const rByte = Math.round(roughVal * 255);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rByte;
      rImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const bumpMap = registerTex(new THREE.CanvasTexture(bumpCanvas));
  bumpMap.wrapS = THREE.RepeatWrapping; bumpMap.wrapT = THREE.ClampToEdgeWrapping; bumpMap.repeat.set(4, 1);
  const roughnessMap = registerTex(new THREE.CanvasTexture(roughCanvas));
  roughnessMap.wrapS = THREE.RepeatWrapping; roughnessMap.wrapT = THREE.ClampToEdgeWrapping; roughnessMap.repeat.set(4, 1);

  _coinEdgeCache = { bumpMap, roughnessMap };
  return _coinEdgeCache;
}

function buildCoinGeometryExact(rimDetailPercent = 75) {
  const radius = 1.0;
  const thickness = 0.145;
  const halfT = thickness * 0.5;
  const detailScale = 0.55 + (rimDetailPercent / 100) * 0.45;
  const rawN = Math.round(76 + (rimDetailPercent / 100) * 36);
  const radialSegs = Math.max(76, Math.min(112, rawN - (rawN % 2)));
  const recessDepth = 0.022 * detailScale;
  const profileRings = [
    { r: radius * 0.815, z: halfT - recessDepth },
    { r: radius * 0.855, z: halfT },
    { r: radius * 0.955, z: halfT },
    { r: radius * 1.000, z: halfT * 0.68 }
  ];

  const positions = [], normals = [], uvs = [], faceIndices = [], edgeIndices = [];
  const pushVertex = (x, y, z, nx, ny, nz, u, v) => {
    positions.push(x, y, z); normals.push(nx, ny, nz); uvs.push(u, v);
    return positions.length / 3 - 1;
  };

  const buildFace = (signZ) => {
    const zCenter = profileRings[0].z * signZ;
    const centerIdx = pushVertex(0, 0, zCenter, 0, 0, signZ, 0.5, 0.5);
    const ringStarts = [];
    const numRings = profileRings.length;
    for (let rIdx = 0; rIdx < numRings; rIdx++) {
      const ring = profileRings[rIdx];
      ringStarts.push(positions.length / 3);
      const prevR = rIdx === 0 ? 0 : profileRings[rIdx - 1].r;
      const prevZ = rIdx === 0 ? profileRings[0].z : profileRings[rIdx - 1].z;
      const nextR = rIdx === numRings - 1 ? radius : profileRings[rIdx + 1].r;
      const nextZ = rIdx === numRings - 1 ? 0 : profileRings[rIdx + 1].z;
      const dr = nextR - prevR;
      const dz = (nextZ - prevZ) * signZ;
      let nr = -dz * signZ, nz = dr * signZ;
      const nLen = Math.hypot(nr, nz) || 1;
      nr /= nLen; nz /= nLen;
      if (rIdx === 0) { nr = 0; nz = signZ; }
      for (let i = 0; i <= radialSegs; i++) {
        const theta = (i / radialSegs) * Math.PI * 2;
        const cosT = Math.cos(theta), sinT = Math.sin(theta);
        const x = ring.r * cosT, y = ring.r * sinT, z = ring.z * signZ;
        const u = 0.5 + (signZ > 0 ? x : -x) / (radius * 2);
        const v = 0.5 + y / (radius * 2);
        pushVertex(x, y, z, nr * cosT, nr * sinT, nz, u, v);
      }
    }
    const r0Start = ringStarts[0];
    for (let i = 0; i < radialSegs; i++) {
      if (signZ > 0) faceIndices.push(centerIdx, r0Start + i, r0Start + i + 1);
      else faceIndices.push(centerIdx, r0Start + i + 1, r0Start + i);
    }
    for (let rIdx = 0; rIdx < numRings - 1; rIdx++) {
      const aStart = ringStarts[rIdx], bStart = ringStarts[rIdx + 1];
      for (let i = 0; i < radialSegs; i++) {
        const a0 = aStart + i, a1 = aStart + i + 1, b0 = bStart + i, b1 = bStart + i + 1;
        if (signZ > 0) { faceIndices.push(a0, b0, b1, a0, b1, a1); }
        else { faceIndices.push(a0, b1, b0, a0, a1, b1); }
      }
    }
  };
  buildFace(1);
  buildFace(-1);

  const outerZ = profileRings[profileRings.length - 1].z;
  const edgeFrontStart = positions.length / 3;
  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs, theta = u * Math.PI * 2;
    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    pushVertex(radius * cosT, radius * sinT, outerZ, cosT, sinT, 0, u, 1);
  }
  const edgeBackStart = positions.length / 3;
  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs, theta = u * Math.PI * 2;
    const cosT = Math.cos(theta), sinT = Math.sin(theta);
    pushVertex(radius * cosT, radius * sinT, -outerZ, cosT, sinT, 0, u, 0);
  }
  for (let i = 0; i < radialSegs; i++) {
    const f0 = edgeFrontStart + i, f1 = edgeFrontStart + i + 1;
    const k0 = edgeBackStart + i, k1 = edgeBackStart + i + 1;
    edgeIndices.push(f0, k0, f1, k0, k1, f1);
  }

  const allIndices = faceIndices.concat(edgeIndices);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(allIndices);
  geometry.addGroup(0, faceIndices.length, 0);
  geometry.addGroup(faceIndices.length, edgeIndices.length, 1);
  geometry.computeBoundingSphere();
  return geometry;
}

function buildCoinMesh(alloy = 'gold') {
  const faceMaps = createCoinTextureSet(alloy, 'star');
  const edgeMaps = createReededEdgeTextures();
  const isGold = alloy === 'gold';
  const rimDetail = 75;
  const rimBumpFactor = 0.014 + (rimDetail / 100) * 0.036;
  const edgeBumpFactor = 0.012 + (rimDetail / 100) * 0.034;

  const faceMat = new THREE.MeshStandardMaterial({
    map: faceMaps.map,
    bumpMap: faceMaps.bumpMap,
    bumpScale: rimBumpFactor,
    roughnessMap: faceMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.92,
    envMapIntensity: isGold ? 1.42 : 1.38
  });
  const edgeMat = new THREE.MeshStandardMaterial({
    color: isGold ? 0xE6B951 : 0xCFD9E3,
    bumpMap: edgeMaps.bumpMap,
    bumpScale: edgeBumpFactor,
    roughnessMap: edgeMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.92,
    envMapIntensity: isGold ? 1.38 : 1.35
  });

  const geo = buildCoinGeometryExact(rimDetail);
  return new THREE.Mesh(geo, [faceMat, edgeMat]);
}

const _coinPng256Cache = {};
export function renderCoin256Png(alloy = 'gold') {
  if (_coinPng256Cache[alloy]) return _coinPng256Cache[alloy];
  try {
    const renderer = getSharedAwardsRenderer();
    const prevW = renderer.domElement.width;
    const prevH = renderer.domElement.height;
    const prevPR = renderer.getPixelRatio();

    renderer.setPixelRatio(1);
    renderer.setSize(256, 256, false);

    const scene = new THREE.Scene();
    const env = getStudioEnv(renderer);
    if (env) scene.environment = env;

    const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    cam.position.set(0, 0, 3.65);

    const key = new THREE.DirectionalLight(0xFFE7BA, 2.35);
    key.position.set(4.5, 4.2, 6.8);
    const rim = new THREE.DirectionalLight(0xB8D9FF, 1.55);
    rim.position.set(-5.2, 2.2, -3.5);
    const fill = new THREE.DirectionalLight(0xDDE6F0, 0.55);
    fill.position.set(0, -3.5, 4.0);
    scene.add(key, rim, fill);

    const coin = buildCoinMesh(alloy);
    coin.rotation.set(0.10, -0.18, 0);
    scene.add(coin);

    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');

    disposeObject3D(coin);
    renderer.setPixelRatio(prevPR);
    if (prevW > 0 && prevH > 0) renderer.setSize(prevW / prevPR, prevH / prevPR, false);

    _coinPng256Cache[alloy] = url;
    return url;
  } catch (e) {
    return '';
  }
}

/* --- Live 3D Spinning Coins Showcase inside SHOP --- */
let _shopCoinsState = null;

export function unmountShopCoins3D() {
  if (!_shopCoinsState) return;
  if (_shopCoinsState.raf) cancelAnimationFrame(_shopCoinsState.raf);
  if (_shopCoinsState.cleanup) _shopCoinsState.cleanup();
  disposeObject3D(_shopCoinsState.root);
  _shopCoinsState = null;
}

export function mountShopCoins3D(canvas) {
  unmountShopCoins3D();
  if (!canvas) return;
  const renderer = getSharedAwardsRenderer();
  const scene = new THREE.Scene();
  const env = getStudioEnv(renderer);
  if (env) scene.environment = env;

  const rect = canvas.getBoundingClientRect();
  const w = Math.max(280, Math.round(rect.width || 460));
  const h = Math.max(140, Math.round(rect.height || 188));
  const pr = Math.min(window.devicePixelRatio || 1, 1.25);
  canvas.width = Math.round(w * pr);
  canvas.height = Math.round(h * pr);
  const ctx2d = canvas.getContext('2d');
  // Size shared renderer ONCE on mount (never reallocate FBO every frame!)
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);

  const cam = new THREE.PerspectiveCamera(34, w / h, 0.1, 50);
  cam.position.set(0, 0.08, 4.75);
  cam.lookAt(0, 0, 0);

  const key = new THREE.DirectionalLight(0xFFE7BA, 2.35);
  key.position.set(4.5, 4.2, 6.8);
  const rim = new THREE.DirectionalLight(0xB8D9FF, 1.55);
  rim.position.set(-5.2, 2.2, -3.5);
  const fill = new THREE.DirectionalLight(0xDDE6F0, 0.55);
  fill.position.set(0, -3.5, 4.0);
  scene.add(key, rim, fill);

  const root = new THREE.Group();
  const goldCoin = buildCoinMesh('gold');
  goldCoin.position.set(-1.18, 0, 0);
  const silverCoin = buildCoinMesh('silver');
  silverCoin.position.set(1.18, 0, 0);
  root.add(goldCoin, silverCoin);
  scene.add(root);

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let rotY = 0;
  let rotX = 0.10;

  const onDown = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; };
  const onMove = (e) => {
    if (!dragging) return;
    rotY += (e.clientX - lastX) * 0.014;
    rotX = Math.max(-0.85, Math.min(0.85, rotX + (e.clientY - lastY) * 0.01));
    lastX = e.clientX; lastY = e.clientY;
  };
  const onUp = () => { dragging = false; };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  let lastTs = performance.now();
  let lastRenderTs = 0;
  const stateObj = {
    root,
    raf: 0,
    cleanup: () => {
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    }
  };
  _shopCoinsState = stateObj;

  const tick = (now) => {
    if (_shopCoinsState !== stateObj) return;
    // Cap idle coin-spin blit to ~30 FPS (full speed when user drags) so Store menus stay silky & low-CPU
    if (!dragging && lastRenderTs > 0 && (now - lastRenderTs) < 32) {
      stateObj.raf = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    lastRenderTs = now;
    if (!dragging) rotY += dt * 0.85;

    goldCoin.rotation.set(rotX, rotY, 0);
    silverCoin.rotation.set(rotX, rotY + 0.45, 0);
    goldCoin.position.y = Math.sin(now * 0.0022) * 0.04;
    silverCoin.position.y = Math.cos(now * 0.0022) * 0.04;

    if (renderer.domElement.width !== canvas.width || renderer.domElement.height !== canvas.height) {
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
    }
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);

    if (ctx2d) {
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      ctx2d.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
    }
    stateObj.raf = requestAnimationFrame(tick);
  };
  stateObj.raf = requestAnimationFrame(tick);
}

/* ============================================================================
 * 2. 16 MILITARY HORIZONTAL RANK SLIDES (2D SVG + 3D EXTRUDED SLIDE)
 * ============================================================================ */
export const RANK_TIER_GROUPS = {
  1: { name: 'Enlisted', bg: '#2C3130', bgTop: '#353B39', bgBot: '#1F2322', border: '#4E5653', metal: 'steel' },
  2: { name: 'NCO & Warrant', bg: '#2A2F29', bgTop: '#343A32', bgBot: '#1D211C', border: '#545E52', metal: 'silver' },
  3: { name: 'Commissioned Officer', bg: '#23282E', bgTop: '#2C333B', bgBot: '#171B20', border: '#596573', metal: 'gold' },
  4: { name: 'General Officer', bg: '#251D1B', bgTop: '#322623', bgBot: '#171110', border: '#8A7039', metal: 'gold' }
};

export const RANK_STUDIO_INFO = [
  { num: 1,  tier: 1, name: 'Recruit',            abbr: 'RCT', desc: 'Entry-level armoured corps recruit. Single subdued steel service stripe.' },
  { num: 2,  tier: 1, name: 'Private',            abbr: 'PVT', desc: 'Qualified tank crewman. Single angled tactical chevron.' },
  { num: 3,  tier: 1, name: 'Corporal',           abbr: 'CPL', desc: 'Junior vehicle specialist. Twin tactical chevrons.' },
  { num: 4,  tier: 2, name: 'Sergeant',           abbr: 'SGT', desc: 'Tank commander non-commissioned officer. Triple chevrons.' },
  { num: 5,  tier: 2, name: 'Staff Sergeant',     abbr: 'SSG', desc: 'Senior section leader. Triple chevrons with lower rocker arc.' },
  { num: 6,  tier: 2, name: 'Warrant Officer',    abbr: 'WO',  desc: 'Technical armour specialist. Brushed silver-and-enamel warrant bar.' },
  { num: 7,  tier: 3, name: 'Second Lieutenant',  abbr: '2LT', desc: 'Platoon junior officer. Single gold officer bar.' },
  { num: 8,  tier: 3, name: 'First Lieutenant',   abbr: '1LT', desc: 'Senior platoon leader. Twin silver officer bars.' },
  { num: 9,  tier: 3, name: 'Captain',            abbr: 'CPT', desc: 'Armoured company commander. Linked double captain bars.' },
  { num: 10, tier: 3, name: 'Major',              abbr: 'MAJ', desc: 'Battalion operations officer. Sculpted golden oak leaf.' },
  { num: 11, tier: 3, name: 'Lieutenant Colonel', abbr: 'LTC', desc: 'Armoured battalion commander. Sculpted silver oak leaf.' },
  { num: 12, tier: 3, name: 'Colonel',            abbr: 'COL', desc: 'Regimental brigade commander. Full spread heraldic eagle.' },
  { num: 13, tier: 4, name: 'Brigadier General',  abbr: 'BG',  desc: 'Armoured brigade general. Single 5-point command star.' },
  { num: 14, tier: 4, name: 'Major General',      abbr: 'MG',  desc: 'Armoured division commander. Twin 5-point command stars.' },
  { num: 15, tier: 4, name: 'General',            abbr: 'GEN', desc: 'Armoured corps commander. Three 5-point command stars.' },
  { num: 16, tier: 4, name: 'Marshal of Armour',  abbr: 'MOA', desc: 'Supreme armoured commander. Four 5-point stars on sovereign field.' }
];

const METAL_PALETTES = {
  steel:  { light: '#B4BEC8', mid: '#8C97A3', dark: '#545E69', hex: 0x9aa4b0 },
  silver: { light: '#F2F6FA', mid: '#CBD5DF', dark: '#7B8A99', hex: 0xd4dde6 },
  gold:   { light: '#FFE58F', mid: '#D4A537', dark: '#8A6414', hex: 0xdba832 }
};

function starPoints2D(cx, cy, rOuter, rInner) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? rOuter : rInner;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function chevronPoly2D(cx, cy, w, h, thick) {
  const hw = w / 2;
  return [
    [cx - hw, cy + h / 2],
    [cx, cy - h / 2],
    [cx + hw, cy + h / 2],
    [cx + hw, cy + h / 2 + thick],
    [cx, cy - h / 2 + thick],
    [cx - hw, cy + h / 2 + thick]
  ];
}

function oakLeafPts(cx, cy, s = 1) {
  const raw = [
    [0, -10.5], [2.4, -7.8], [5.8, -8.5], [4.6, -4.4], [8.8, -4.2], [6.4, -0.4],
    [9.4, 2.2], [5.4, 4.2], [6.4, 7.6], [2.2, 6.8], [0.9, 10.6], [-0.9, 10.6],
    [-2.2, 6.8], [-6.4, 7.6], [-5.4, 4.2], [-9.4, 2.2], [-6.4, -0.4], [-8.8, -4.2],
    [-4.6, -4.4], [-5.8, -8.5], [-2.4, -7.8]
  ];
  return raw.map(([x, y]) => [cx + x * s, cy + y * s]);
}

function getRankShapes(rankNum) {
  const r = Math.max(1, Math.min(16, Math.round(Number(rankNum) || 1)));
  switch (r) {
    case 1: return [{ kind: 'rect', x: 20, y: 15.5, w: 24, h: 5, metal: 'steel' }];
    case 2: return [{ kind: 'poly', pts: chevronPoly2D(32, 16.5, 24, 7.5, 3.6), metal: 'steel' }];
    case 3: return [
      { kind: 'poly', pts: chevronPoly2D(32, 13.5, 24, 7.2, 3.3), metal: 'steel' },
      { kind: 'poly', pts: chevronPoly2D(32, 20.5, 24, 7.2, 3.3), metal: 'steel' }
    ];
    case 4: return [
      { kind: 'poly', pts: chevronPoly2D(32, 11.2, 24, 6.5, 3.0), metal: 'silver' },
      { kind: 'poly', pts: chevronPoly2D(32, 17.2, 24, 6.5, 3.0), metal: 'silver' },
      { kind: 'poly', pts: chevronPoly2D(32, 23.2, 24, 6.5, 3.0), metal: 'silver' }
    ];
    case 5: return [
      { kind: 'poly', pts: chevronPoly2D(32, 9.6, 23, 5.8, 2.7), metal: 'silver' },
      { kind: 'poly', pts: chevronPoly2D(32, 15.0, 23, 5.8, 2.7), metal: 'silver' },
      { kind: 'poly', pts: chevronPoly2D(32, 20.4, 23, 5.8, 2.7), metal: 'silver' },
      { kind: 'poly', pts: [[21, 26.5], [32, 29.8], [43, 26.5], [43, 29.2], [32, 32.4], [21, 29.2]], metal: 'silver' }
    ];
    case 6: return [
      { kind: 'rect', x: 16, y: 14, w: 32, h: 8, metal: 'silver' },
      { kind: 'rect', x: 26, y: 14.5, w: 12, h: 7, metal: 'enamel' }
    ];
    case 7: return [{ kind: 'rect', x: 28.5, y: 8.5, w: 7, h: 19, metal: 'gold' }];
    case 8: return [{ kind: 'rect', x: 28.5, y: 8.5, w: 7, h: 19, metal: 'silver' }];
    case 9: return [
      { kind: 'rect', x: 21.5, y: 8.5, w: 6.2, h: 19, metal: 'silver' },
      { kind: 'rect', x: 36.3, y: 8.5, w: 6.2, h: 19, metal: 'silver' },
      { kind: 'rect', x: 27.5, y: 12.2, w: 9, h: 2.2, metal: 'silver' },
      { kind: 'rect', x: 27.5, y: 21.6, w: 9, h: 2.2, metal: 'silver' }
    ];
    case 10: return [{ kind: 'poly', pts: oakLeafPts(32, 18, 1.0), metal: 'gold' }];
    case 11: return [{ kind: 'poly', pts: oakLeafPts(32, 18, 1.0), metal: 'silver' }];
    case 12: return [
      { kind: 'poly', pts: [[12, 13], [24, 15], [32, 9], [40, 15], [52, 13], [46, 22], [37, 21], [32, 29], [27, 21], [18, 22]], metal: 'silver' },
      { kind: 'poly', pts: [[28, 15], [36, 15], [35, 23], [32, 26], [29, 23]], metal: 'gold' }
    ];
    case 13: return [{ kind: 'poly', pts: starPoints2D(32, 18, 8.8, 3.6), metal: 'gold' }];
    case 14: return [
      { kind: 'poly', pts: starPoints2D(22.5, 18, 7.6, 3.1), metal: 'gold' },
      { kind: 'poly', pts: starPoints2D(41.5, 18, 7.6, 3.1), metal: 'gold' }
    ];
    case 15: return [
      { kind: 'poly', pts: starPoints2D(16.5, 18, 6.4, 2.6), metal: 'gold' },
      { kind: 'poly', pts: starPoints2D(32, 18, 6.4, 2.6), metal: 'gold' },
      { kind: 'poly', pts: starPoints2D(47.5, 18, 6.4, 2.6), metal: 'gold' }
    ];
    default: return [
      { kind: 'poly', pts: starPoints2D(13.5, 18, 5.4, 2.2), metal: 'gold' },
      { kind: 'poly', pts: starPoints2D(25.8, 18, 5.4, 2.2), metal: 'gold' },
      { kind: 'poly', pts: starPoints2D(38.2, 18, 5.4, 2.2), metal: 'gold' },
      { kind: 'poly', pts: starPoints2D(50.5, 18, 5.4, 2.2), metal: 'gold' }
    ];
  }
}

export function getRankSlideSvg(rankNum, widthPx = 76) {
  const r = Math.max(1, Math.min(16, Math.round(Number(rankNum) || 1)));
  const info = RANK_STUDIO_INFO[r - 1] || RANK_STUDIO_INFO[0];
  const tc = RANK_TIER_GROUPS[info.tier] || RANK_TIER_GROUPS[1];
  const hPx = Math.round(widthPx * (36 / 64));
  const uid = `rs_${r}_${Math.random().toString(36).slice(2, 6)}`;
  const shapes = getRankShapes(r);

  const shapeMarkup = shapes.map((s) => {
    const fill = s.metal === 'enamel' ? '#141920' : `url(#${uid}_${s.metal})`;
    const stroke = s.metal === 'enamel' ? '#cbd5df' : 'rgba(10,14,18,0.55)';
    if (s.kind === 'rect') {
      return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="0.8" fill="${fill}" stroke="${stroke}" stroke-width="0.7"/>`;
    }
    const pStr = s.pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    return `<polygon points="${pStr}" fill="${fill}" stroke="${stroke}" stroke-width="0.7" stroke-linejoin="round"/>`;
  }).join('');

  return `<svg width="${widthPx}" height="${hPx}" viewBox="0 0 64 36" aria-hidden="true" style="display:block;flex-shrink:0;">
    <defs>
      <linearGradient id="${uid}_bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${tc.bgTop}"/>
        <stop offset="100%" stop-color="${tc.bgBot}"/>
      </linearGradient>
      <linearGradient id="${uid}_steel" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${METAL_PALETTES.steel.light}"/>
        <stop offset="55%" stop-color="${METAL_PALETTES.steel.mid}"/>
        <stop offset="100%" stop-color="${METAL_PALETTES.steel.dark}"/>
      </linearGradient>
      <linearGradient id="${uid}_silver" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${METAL_PALETTES.silver.light}"/>
        <stop offset="55%" stop-color="${METAL_PALETTES.silver.mid}"/>
        <stop offset="100%" stop-color="${METAL_PALETTES.silver.dark}"/>
      </linearGradient>
      <linearGradient id="${uid}_gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${METAL_PALETTES.gold.light}"/>
        <stop offset="55%" stop-color="${METAL_PALETTES.gold.mid}"/>
        <stop offset="100%" stop-color="${METAL_PALETTES.gold.dark}"/>
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="62" height="34" rx="2.5" fill="url(#${uid}_bg)" stroke="${tc.border}" stroke-width="1.5"/>
    <rect x="3.5" y="3.5" width="57" height="29" rx="1.2" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="0.6" stroke-dasharray="2.2 1.6"/>
    ${shapeMarkup}
  </svg>`;
}

let _fabricBumpTex = null;
function getFabricBumpTexture() {
  if (_fabricBumpTex) return _fabricBumpTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const diag = ((x + y) % 6 === 0) ? 210 : 105;
      ctx.fillStyle = `rgb(${diag},${diag},${diag})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2.2);
  _fabricBumpTex = tex;
  return tex;
}

export function buildRankSlide3D(rankNum, exploded = false) {
  const r = Math.max(1, Math.min(16, Math.round(Number(rankNum) || 1)));
  const info = RANK_STUDIO_INFO[r - 1] || RANK_STUDIO_INFO[0];
  const tc = RANK_TIER_GROUPS[info.tier] || RANK_TIER_GROUPS[1];

  const grp = new THREE.Group();
  const W = 3.2;
  const H = 1.8;

  // Cloth tactical slide backing
  const clothMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tc.bg),
    bumpMap: getFabricBumpTexture(),
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.05
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.16), clothMat);
  grp.add(base);

  // Stitched border rim
  const borderMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tc.border),
    roughness: 0.45,
    metalness: 0.55
  });
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-W / 2, -H / 2); frameShape.lineTo(W / 2, -H / 2);
  frameShape.lineTo(W / 2, H / 2); frameShape.lineTo(-W / 2, H / 2); frameShape.closePath();
  const hole = new THREE.Path();
  const pad = 0.08;
  hole.moveTo(-W / 2 + pad, -H / 2 + pad); hole.lineTo(-W / 2 + pad, H / 2 - pad);
  hole.lineTo(W / 2 - pad, H / 2 - pad); hole.lineTo(W / 2 - pad, -H / 2 + pad); hole.closePath();
  frameShape.holes.push(hole);
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
  const frameMesh = new THREE.Mesh(frameGeo, borderMat);
  frameMesh.position.z = 0.08 + (exploded ? 0.18 : 0);
  grp.add(frameMesh);

  // Extruded metal insignia shapes
  const shapes = getRankShapes(r);
  const mapX = (x) => ((x - 32) / 64) * W;
  const mapY = (y) => (-(y - 18) / 36) * H;
  const insigGroup = new THREE.Group();
  insigGroup.position.z = 0.085 + (exploded ? 0.45 : 0);

  shapes.forEach((s) => {
    const pal = METAL_PALETTES[s.metal] || METAL_PALETTES.gold;
    const mat = s.metal === 'enamel'
      ? new THREE.MeshStandardMaterial({ color: 0x141920, roughness: 0.25, metalness: 0.3 })
      : new THREE.MeshStandardMaterial({ color: pal.hex, roughness: 0.22, metalness: 0.90, envMapIntensity: 1.3 });

    const sh = new THREE.Shape();
    if (s.kind === 'rect') {
      const x1 = mapX(s.x), x2 = mapX(s.x + s.w);
      const y1 = mapY(s.y + s.h), y2 = mapY(s.y);
      sh.moveTo(x1, y1); sh.lineTo(x2, y1); sh.lineTo(x2, y2); sh.lineTo(x1, y2); sh.closePath();
    } else {
      s.pts.forEach((p, i) => {
        const px = mapX(p[0]), py = mapY(p[1]);
        if (i === 0) sh.moveTo(px, py); else sh.lineTo(px, py);
      });
      sh.closePath();
    }
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: s.metal === 'enamel' ? 0.095 : 0.085,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.014,
      bevelSegments: 2
    });
    insigGroup.add(new THREE.Mesh(geo, mat));
  });
  grp.add(insigGroup);
  return grp;
}

/* ============================================================================
 * 3. 36 COMBAT BADGES & MEDALS — PORTED VERBATIM FROM BADGES.html
 * ============================================================================ */
export const BADGE_RARITY_THEMES = {
  common: {
    label: 'Common', orderClass: 'Combat Service Clasp', chassis: 'clasp', hasRibbon: true,
    ribbonStripes: [
      { stop: 0.00, color: '#1E293B' }, { stop: 0.14, color: '#1E293B' },
      { stop: 0.14, color: '#64748B' }, { stop: 0.22, color: '#64748B' },
      { stop: 0.22, color: '#111827' }, { stop: 0.45, color: '#111827' },
      { stop: 0.45, color: '#94A3B8' }, { stop: 0.55, color: '#94A3B8' },
      { stop: 0.55, color: '#111827' }, { stop: 0.78, color: '#111827' },
      { stop: 0.78, color: '#64748B' }, { stop: 0.86, color: '#64748B' },
      { stop: 0.86, color: '#1E293B' }, { stop: 1.00, color: '#1E293B' }
    ],
    metalLight: '#CBD5E1', metalMid: '#7C8B9E', metalDark: '#3B4758',
    enamelFill: '#121822', glyph: '#E2E8F0', accent: '#94A3B8',
    metalColor: 0x8b9ab0, enamel3D: 0x131a24, glyph3D: 0xe2e8f0, accent3D: 0xaab8c9
  },
  uncommon: {
    label: 'Uncommon', orderClass: 'Armoured Citation Medal', chassis: 'citation', hasRibbon: true,
    ribbonStripes: [
      { stop: 0.00, color: '#182C25' }, { stop: 0.18, color: '#182C25' },
      { stop: 0.18, color: '#4E9A7D' }, { stop: 0.28, color: '#4E9A7D' },
      { stop: 0.28, color: '#11201B' }, { stop: 0.46, color: '#11201B' },
      { stop: 0.46, color: '#D4B475' }, { stop: 0.54, color: '#D4B475' },
      { stop: 0.54, color: '#11201B' }, { stop: 0.72, color: '#11201B' },
      { stop: 0.72, color: '#4E9A7D' }, { stop: 0.82, color: '#4E9A7D' },
      { stop: 0.82, color: '#182C25' }, { stop: 1.00, color: '#182C25' }
    ],
    metalLight: '#B8C9BA', metalMid: '#5D8E7A', metalDark: '#2A473C',
    enamelFill: '#101D19', glyph: '#D1FAE5', accent: '#D4B475',
    metalColor: 0x6ea08b, enamel3D: 0x11201b, glyph3D: 0xd9f2e6, accent3D: 0xd4b475
  },
  rare: {
    label: 'Rare', orderClass: 'Distinguished Armour Cross', chassis: 'cross', hasRibbon: true,
    ribbonStripes: [
      { stop: 0.00, color: '#162944' }, { stop: 0.20, color: '#162944' },
      { stop: 0.20, color: '#CBD5E1' }, { stop: 0.27, color: '#CBD5E1' },
      { stop: 0.27, color: '#1D4ED8' }, { stop: 0.44, color: '#1D4ED8' },
      { stop: 0.44, color: '#E2E8F0' }, { stop: 0.56, color: '#E2E8F0' },
      { stop: 0.56, color: '#1D4ED8' }, { stop: 0.73, color: '#1D4ED8' },
      { stop: 0.73, color: '#CBD5E1' }, { stop: 0.80, color: '#CBD5E1' },
      { stop: 0.80, color: '#162944' }, { stop: 1.00, color: '#162944' }
    ],
    metalLight: '#E2E8F0', metalMid: '#94A3B8', metalDark: '#334155',
    enamelFill: '#10203A', glyph: '#F1F5F9', accent: '#60A5FA',
    metalColor: 0xb8c7da, enamel3D: 0x102447, glyph3D: 0xf8fafc, accent3D: 0x5ca0f2
  },
  epic: {
    label: 'Epic', orderClass: 'Order of the Amber Star', chassis: 'star', hasRibbon: true,
    ribbonStripes: [
      { stop: 0.00, color: '#171717' }, { stop: 0.16, color: '#171717' },
      { stop: 0.16, color: '#F59E0B' }, { stop: 0.23, color: '#F59E0B' },
      { stop: 0.23, color: '#7F1D1D' }, { stop: 0.43, color: '#7F1D1D' },
      { stop: 0.43, color: '#FBBF24' }, { stop: 0.57, color: '#FBBF24' },
      { stop: 0.57, color: '#7F1D1D' }, { stop: 0.77, color: '#7F1D1D' },
      { stop: 0.77, color: '#F59E0B' }, { stop: 0.84, color: '#F59E0B' },
      { stop: 0.84, color: '#171717' }, { stop: 1.00, color: '#171717' }
    ],
    metalLight: '#FDE68A', metalMid: '#D97706', metalDark: '#78350F',
    enamelFill: '#1B1410', glyph: '#FEF3C7', accent: '#F59E0B',
    metalColor: 0xe69f24, enamel3D: 0x1e130c, glyph3D: 0xfef3c7, accent3D: 0xf59e0b
  },
  legendary: {
    label: 'Legendary', orderClass: "Grand Marshal's Sovereign Cross", chassis: 'sovereign', hasRibbon: true,
    ribbonStripes: [
      { stop: 0.00, color: '#F59E0B' }, { stop: 0.09, color: '#F59E0B' },
      { stop: 0.09, color: '#0F172A' }, { stop: 0.22, color: '#0F172A' },
      { stop: 0.22, color: '#881337' }, { stop: 0.42, color: '#881337' },
      { stop: 0.42, color: '#FDE68A' }, { stop: 0.58, color: '#FDE68A' },
      { stop: 0.58, color: '#881337' }, { stop: 0.78, color: '#881337' },
      { stop: 0.78, color: '#0F172A' }, { stop: 0.91, color: '#0F172A' },
      { stop: 0.91, color: '#F59E0B' }, { stop: 1.00, color: '#F59E0B' }
    ],
    metalLight: '#FFFBEB', metalMid: '#F59E0B', metalDark: '#92400E',
    enamelFill: '#1C0D12', glyph: '#FFFBEB', accent: '#FBBF24',
    metalColor: 0xf6bc38, enamel3D: 0x260c13, glyph3D: 0xfffbeb, accent3D: 0xfbbf24
  },
  mastery_bronze: {
    label: 'Mastery I', orderClass: 'Armoured Qualification Badge — Bronze', chassis: 'm_bronze', hasRibbon: false,
    metalLight: '#EAB07A', metalMid: '#B86E32', metalDark: '#5C3315',
    enamelFill: '#1B1410', glyph: '#F2C191', accent: '#CD7F32',
    metalColor: 0xc27838, enamel3D: 0x1c140f, glyph3D: 0xf0be8c, accent3D: 0xcd7f32
  },
  mastery_silver: {
    label: 'Mastery II', orderClass: 'Armoured Qualification Badge — Silver', chassis: 'm_silver', hasRibbon: false,
    metalLight: '#F8FAFC', metalMid: '#94A3B8', metalDark: '#475569',
    enamelFill: '#121923', glyph: '#F8FAFC', accent: '#CBD5E1',
    metalColor: 0xcbd5e1, enamel3D: 0x131b26, glyph3D: 0xf8fafc, accent3D: 0xe2e8f0
  },
  mastery_gold: {
    label: 'Mastery III', orderClass: 'Master Gunner Qualification — Gold', chassis: 'm_gold', hasRibbon: false,
    metalLight: '#FEF08A', metalMid: '#EAB308', metalDark: '#854D0E',
    enamelFill: '#1C140A', glyph: '#FEF9C3', accent: '#F59E0B',
    metalColor: 0xebb020, enamel3D: 0x1c1408, glyph3D: 0xfef9c3, accent3D: 0xfbbf24
  },
  mastery_legend: {
    label: 'Mastery IV', orderClass: "Marshal's Sovereign Tank Qualification", chassis: 'm_legend', hasRibbon: false,
    metalLight: '#FFFBEB', metalMid: '#F59E0B', metalDark: '#78350F',
    enamelFill: '#1D0F0A', glyph: '#FFFBEB', accent: '#FBBF24',
    metalColor: 0xf8c341, enamel3D: 0x220f0b, glyph3D: 0xfffbeb, accent3D: 0xfbbf24
  }
};

const STUDIO_BADGES_LIST = [
  { id: 'first_blood', name: 'First Blood', decorationTitle: 'First Contact Service Clasp', motto: 'PRIMUS IN PROELIO', heritage: 'Modeled on NATO forward-recon combat action clasps awarded for opening an armoured engagement under fire.', rarity: 'common' },
  { id: 'double_tap', name: 'Double Tap', decorationTitle: 'Twin Salvo Commendation Medal', motto: 'BIS CITO FERIT', heritage: 'Inspired by tank gunnery qualification medals honoring rapid double-target acquisition within a single reload cycle.', rarity: 'uncommon' },
  { id: 'hat_trick', name: 'Hat Trick', decorationTitle: 'Cross of the Triple Salvo', motto: 'TRIA FULMINA', heritage: 'Styled after the Allied Distinguished Service Cross with crossed barrels, honoring crews that neutralize an entire troop section.', rarity: 'rare' },
  { id: 'heavy_reaper', name: 'Heavy Reaper', decorationTitle: 'Armoured Breacher Cross', motto: 'PER FERRUM AD VICTORIAM', heritage: 'Grounded in heavy cavalry breakthrough crosses awarded for shattering an enemy armoured platoon.', rarity: 'rare' },
  { id: 'apex_predator', name: 'Apex Predator', decorationTitle: 'Order of the Vanguard Hawk', motto: 'SUPER OMNES', heritage: 'Crafted as an 8-pointed Military Ray Star representing absolute battlefield dominance over opposing armour.', rarity: 'epic' },
  { id: 'master_destroyer', name: 'Master Destroyer', decorationTitle: 'Grand Cross of the Iron Fist', motto: 'MANUS FERREA INVICTA', heritage: 'Inspired by the Royal Armoured Corps mailed fist and sovereign grand crosses awarded for single-handedly deciding a tank battle.', rarity: 'legendary' },
  { id: 'executioner', name: 'Executioner', decorationTitle: 'Coup de Grâce Citation Medal', motto: 'FINIS BELLUM', heritage: 'Modeled on mechanized anti-armour citations for cleanly neutralizing crippled enemy vehicles before field recovery.', rarity: 'uncommon' },
  { id: 'one_man_army', name: 'One Man Army', decorationTitle: 'Order of the Last Bastion', motto: 'STANS IN RUINIS', heritage: 'A high-tier Valour Star reflecting real citations for lone surviving tanks holding a sector against superior numbers.', rarity: 'epic' },
  { id: 'giant_slayer', name: 'Giant Slayer', decorationTitle: 'Goliath Breaker Cross', motto: 'FRANGIT FORTIOREM', heritage: 'Enamelled naval-blue military cross honoring crews who defeat an enemy ace or superior-strength vehicle against the odds.', rarity: 'rare' },
  { id: 'iron_curtain', name: 'Iron Curtain', decorationTitle: 'Composite Armour Service Clasp', motto: 'SCUTUM FERREUM', heritage: 'Stamped steel clasp modeled on armored-plate proof marks for crews that absorb sustained main-gun fire.', rarity: 'common' },
  { id: 'aegis_wall', name: 'Aegis Wall', decorationTitle: 'Order of the Unbroken Bastion', motto: 'MURUS AENEUS', heritage: '8-pointed Fortification Star modeled on European star-fort bastion orders for legendary defensive tank warfare.', rarity: 'epic' },
  { id: 'unbreakable', name: 'Unbreakable', decorationTitle: 'Invictus Steel Star', motto: 'NUNQUAM FRACTUS', heritage: 'Ceremonial Valour Star honoring an armoured crew that endures repeated direct hits without losing combat effectiveness.', rarity: 'epic' },
  { id: 'on_a_thread', name: 'On a Thread', decorationTitle: 'Tempered Endurance Medal', motto: 'EX CINERE FORTIS', heritage: 'Inspired by real combat wound and survival medallions awarded for fighting on in a heavily battered hull.', rarity: 'uncommon' },
  { id: 'deflector', name: 'Deflector', decorationTitle: 'Glacis Angling Citation', motto: 'OBLIQUUS DEFENDIT', heritage: 'Commendation medallion depicting textbook 60-degree sloped-armour ricochet geometry taught at armoured warfare schools.', rarity: 'uncommon' },
  { id: 'still_rolling', name: 'Still Rolling', decorationTitle: 'Field Mobility Clasp', motto: 'SEMPER MOBILIS', heritage: 'Grounded in mechanical corps badges featuring the toothed tank drive sprocket and track links under fire.', rarity: 'common' },
  { id: 'field_medic', name: 'Field Medic', decorationTitle: 'Combat Recovery Clasp', motto: 'RESTITUERE IN IGNE', heritage: 'Modeled on Armoured Recovery Vehicle (ARV) & technical crew clasps for completing critical repairs mid-battle.', rarity: 'common' },
  { id: 'ashes_steel', name: 'Ashes & Steel', decorationTitle: 'Crucible of Fire Cross', motto: 'FERRUM ET IGNIS', heritage: 'Distinguished military cross honoring crews who keep firing their main cannon while fighting an internal compartment fire.', rarity: 'rare' },
  { id: 'deadeye', name: 'Deadeye', decorationTitle: 'Master Gunner Distinction Cross', motto: 'CERTA MANUS', heritage: 'Modeled on NATO Canadian Army Trophy & Master Gunner crosses featuring a precision stadiametric ballistic reticle.', rarity: 'rare' },
  { id: 'long_shot', name: 'Long Shot', decorationTitle: 'Long-Range Ballistics Medal', motto: 'E LONGINQUO', heritage: 'Inspired by real desert tank-gunnery records (such as Challenger 2 long-range engagements) with horizon rangefinder stadia.', rarity: 'uncommon' },
  { id: 'point_blank', name: 'Point Blank', decorationTitle: 'Close-Quarters Breacher Clasp', motto: 'COMINUS FERIRE', heritage: 'Stamped steel assault clasp honoring crews that prevail in knife-fight urban or ambush tank duels under 40 meters.', rarity: 'common' },
  { id: 'ammo_rack', name: 'Ammo Rack!', decorationTitle: 'Ordnance Detonation Cross', motto: 'ICTUS MORTALIS', heritage: 'Cobalt-enamel military cross depicting a 120mm penetrating round inducing catastrophic secondary stowage detonation.', rarity: 'rare' },
  { id: 'surgical_strike', name: 'Surgical Strike', decorationTitle: 'Precision Weak-Spot Cross', motto: 'PUNCTUM CRITICUM', heritage: 'Awarded for textbook fire-control discipline targeting turret rings, driver optics, and lower glacis weak points.', rarity: 'rare' },
  { id: 'shredder', name: 'Shredder', decorationTitle: 'Autocannon Suppression Clasp', motto: 'IGNIS CONTINUUS', heritage: 'Modeled on Remote Weapon Station (RWS) & autocannon gunner clasps featuring parallel 30mm tracer streams.', rarity: 'common' },
  { id: 'hull_down_ace', name: 'Hull Down Ace', decorationTitle: 'Defilade Gunnery Cross', motto: 'EX CRISTA VICTORIA', heritage: 'Inspired by NATO Fulda Gap defensive doctrine—rewarding textbook hull-down turret defilade marksmanship.', rarity: 'rare' },
  { id: 'through_smoke', name: 'Through the Smoke', decorationTitle: 'Thermal Optics Order', motto: 'PER FUMUM VIDET', heritage: '8-pointed Star honoring crews using FLIR/CITV thermal sight intuition to score lethal hits through smoke concealment.', rarity: 'epic' },
  { id: 'demolitionist', name: 'Demolitionist', decorationTitle: 'Combat Engineer Breacher Clasp', motto: 'VIAM APERIRE', heritage: 'Grounded in Combat Engineer & Armoured Breacher clasps depicting structural masonry cleaved by heavy ordnance.', rarity: 'common' },
  { id: 'bridge_guardian', name: 'Bridge Guardian', decorationTitle: 'Rhine-Bridge Defense Medal', motto: 'CUSTOS PONTIS', heritage: 'European theater campaign medallion featuring a riveted steel Warren-truss bridge defended by an armoured spearhead.', rarity: 'uncommon' },
  { id: 'urban_ghost', name: 'Urban Ghost', decorationTitle: 'MOUT Urban Flank Medal', motto: 'UMBRA IN URBE', heritage: 'Modeled on Military Operations in Urban Terrain (MOUT) tactical citations for silent street-block flanking maneuvers.', rarity: 'uncommon' },
  { id: 'dune_hunter', name: 'Dune Hunter', decorationTitle: 'Wadi Escarpment Campaign Medal', motto: 'DOMINUS ARENAE', heritage: 'Inspired by real North African and Gulf desert campaign stars featuring terraced ridge plateaus and compass bearings.', rarity: 'uncommon' },
  { id: 'lone_wolf', name: 'Lone Wolf', decorationTitle: 'Sovereign Solitary Valour Star', motto: 'SOLUS CONTRA OMNES', heritage: 'Highest solo combat decoration—combining sovereign crimson-gold ribbon, winged starburst, and heraldic wolf insignia.', rarity: 'legendary' },
  { id: 'high_command', name: 'High Command', decorationTitle: "Field Commander's Citation", motto: 'DUX VICTORIS', heritage: 'Inspired by Task Force Command citations featuring the 5-pointed general staff star and command baton bar.', rarity: 'uncommon' },
  { id: 'clutch_capture', name: 'Clutch Capture', decorationTitle: 'Sector Vanguard Star', motto: 'IN HORAM ULTIMAM', heritage: 'Ceremonial Star honoring decisive armored cavalry captures under extreme time pressure, bearing a planted tactical guidon.', rarity: 'epic' },
  { id: 'bronze_crew', name: 'Bronze Crew', decorationTitle: 'Armoured Crew Qualification — Class III', motto: 'QUALIFICATUS I', heritage: 'Modeled on real tunic-worn bronze oak-leaf armoured crew qualification badges earned after 10 combat sorties.', rarity: 'mastery_bronze' },
  { id: 'silver_veteran', name: 'Silver Veteran', decorationTitle: 'Armoured Veteran Qualification — Class II', motto: 'VETERANUS II', heritage: 'Silver oak-leaf wreath backed by crossed 120mm cannon barrels—mirroring real senior tank-commander qualifications.', rarity: 'mastery_silver' },
  { id: 'gold_ace', name: 'Gold Ace', decorationTitle: 'Master Tanker Qualification — Class I', motto: 'PRIMUS INTER PARES', heritage: 'Gilded wreath and 8-ray sunburst badge awarded to proven armoured aces who master their vehicle across dozens of battles.', rarity: 'mastery_gold' },
  { id: 'tank_legend', name: 'Tank Legend', decorationTitle: "Marshal's Sovereign Tank Crest", motto: 'LEGENDA FERRATA', heritage: 'Supreme lifetime honour per MBT: winged 12-ray golden star, sovereign command crown, crossed cavalry sabers, and turret crest.', rarity: 'mastery_legend' }
];

export const BADGE_STUDIO_META = Object.fromEntries(
  STUDIO_BADGES_LIST.flatMap((b) => (b.id === 'ashes_steel' ? [[b.id, b], ['ashes_and_steel', b]] : [[b.id, b]]))
);

function normalizeBadgeId(id) {
  return id === 'ashes_and_steel' ? 'ashes_steel' : id;
}

function getStudioBadge(rawId, fallbackRarity) {
  const id = normalizeBadgeId(rawId);
  const found = STUDIO_BADGES_LIST.find((b) => b.id === id);
  if (found) return found;
  return {
    id,
    name: id,
    decorationTitle: 'Combat Decoration',
    motto: 'BATTLE OF ARMOUR',
    heritage: '',
    rarity: String(fallbackRarity || 'common').toLowerCase()
  };
}

function getBadgeGlyphPrimitives(rawId) {
  const id = normalizeBadgeId(rawId);
  switch (id) {
    case 'first_blood':
      return [
        { type: 'ring', cx: 32, cy: 32, r: 11.5, w: 1.6 },
        { type: 'line', x1: 18, y1: 32, x2: 25, y2: 32, w: 1.8 },
        { type: 'line', x1: 39, y1: 32, x2: 46, y2: 32, w: 1.8 },
        { type: 'line', x1: 32, y1: 18, x2: 32, y2: 24, w: 1.8 },
        { type: 'line', x1: 32, y1: 40, x2: 32, y2: 46, w: 1.8 },
        { type: 'poly', pts: [[32,22],[36,33],[32,30],[28,33]], fill: 'accent' },
        { type: 'poly', pts: [[30.5,33],[33.5,33],[32,42]], fill: 'glyph' }
      ];
    case 'double_tap':
      return [
        { type: 'poly', pts: [[21,42],[28,22],[31,20],[31,24],[24,43]], fill: 'glyph' },
        { type: 'poly', pts: [[20,39],[23,41],[20,44],[18,42]], fill: 'accent' },
        { type: 'poly', pts: [[31,44],[38,24],[41,22],[41,26],[34,45]], fill: 'accent' },
        { type: 'poly', pts: [[30,41],[33,43],[30,46],[28,44]], fill: 'glyph' },
        { type: 'line', x1: 20, y1: 24, x2: 26, y2: 20, w: 1.6 }
      ];
    case 'hat_trick':
      return [
        { type: 'poly', pts: [[32,19],[34.5,27],[33.5,41],[30.5,41],[29.5,27]], fill: 'accent' },
        { type: 'poly', pts: [[20,23],[25,28],[29,41],[26.5,42],[21.5,30]], fill: 'glyph' },
        { type: 'poly', pts: [[44,23],[42.5,30],[37.5,42],[35,41],[39,28]], fill: 'glyph' },
        { type: 'poly', pts: [[24,42],[40,42],[38,45.5],[26,45.5]], fill: 'accent' }
      ];
    case 'heavy_reaper':
      return [
        { type: 'line', x1: 19, y1: 43, x2: 45, y2: 21, w: 2.2, color: 'accent' },
        { type: 'line', x1: 19, y1: 21, x2: 45, y2: 43, w: 2.2, color: 'accent' },
        { type: 'poly', pts: [[22,35],[25,28],[38,28],[42,33],[40,36],[22,36]], fill: 'glyph' },
        { type: 'line', x1: 37, y1: 31, x2: 47, y2: 30, w: 2.2, color: 'glyph' },
        { type: 'poly', pts: [[21,37.5],[43,37.5],[41,41],[23,41]], fill: 'glyph' }
      ];
    case 'apex_predator':
      return [
        { type: 'poly', pts: [[18,24],[28,27],[32,21],[36,27],[46,24],[41,33],[35,34],[32,39],[29,34],[23,33]], fill: 'glyph' },
        { type: 'poly', pts: [[30,24],[32,20],[34,24],[32,27]], fill: 'accent' },
        { type: 'line', x1: 18, y1: 41, x2: 46, y2: 41, w: 2.4, color: 'accent' },
        { type: 'poly', pts: [[42,39],[47,39],[47,43],[42,43]], fill: 'accent' }
      ];
    case 'master_destroyer':
      return [
        { type: 'line', x1: 19, y1: 43, x2: 45, y2: 20, w: 2.2, color: 'accent' },
        { type: 'line', x1: 19, y1: 20, x2: 45, y2: 43, w: 2.2, color: 'accent' },
        { type: 'poly', pts: [[25,25],[39,25],[40,34],[36,39],[36,44],[28,44],[28,39],[24,34]], fill: 'glyph' },
        { type: 'line', x1: 28, y1: 25, x2: 28, y2: 31, w: 1.4, color: 'dark' },
        { type: 'line', x1: 32, y1: 25, x2: 32, y2: 31, w: 1.4, color: 'dark' },
        { type: 'line', x1: 36, y1: 25, x2: 36, y2: 31, w: 1.4, color: 'dark' },
        { type: 'poly', pts: [[24,31],[34,31],[34,34.5],[24,34.5]], fill: 'accent' }
      ];
    case 'executioner':
      return [
        { type: 'poly', pts: [[32,45],[28.5,31],[30.5,19],[33.5,19],[35.5,31]], fill: 'accent' },
        { type: 'poly', pts: [[18,35],[28,35],[27,40],[18,40]], fill: 'glyph' },
        { type: 'poly', pts: [[36,35],[46,35],[46,40],[37,40]], fill: 'glyph' },
        { type: 'line', x1: 26, y1: 22, x2: 38, y2: 22, w: 2.0 }
      ];
    case 'one_man_army':
      return [
        { type: 'poly', pts: [[26,20],[29,20],[29,23],[31,23],[31,20],[33,20],[33,23],[35,23],[35,20],[38,20],[38,44],[26,44]], fill: 'glyph' },
        { type: 'poly', pts: [[30,27],[34,27],[34,35],[30,35]], fill: 'accent' },
        { type: 'line', x1: 18, y1: 37, x2: 23, y2: 33, w: 2.0, color: 'accent' },
        { type: 'line', x1: 46, y1: 37, x2: 41, y2: 33, w: 2.0, color: 'accent' },
        { type: 'line', x1: 20, y1: 44, x2: 44, y2: 44, w: 2.4 }
      ];
    case 'giant_slayer':
      return [
        { type: 'poly', pts: [[19,35],[21,23],[27,29],[29,24],[29,35]], fill: 'glyph' },
        { type: 'poly', pts: [[45,35],[43,23],[37,29],[35,24],[35,35]], fill: 'glyph' },
        { type: 'poly', pts: [[21,44],[41,19],[44,21],[24,46]], fill: 'accent' },
        { type: 'line', x1: 20, y1: 38, x2: 44, y2: 38, w: 2.0 }
      ];
    case 'iron_curtain':
      return [
        { type: 'poly', pts: [[19,21],[25,21],[25,43],[19,43]], fill: 'glyph' },
        { type: 'poly', pts: [[28.5,19],[35.5,19],[35.5,45],[28.5,45]], fill: 'accent' },
        { type: 'poly', pts: [[39,21],[45,21],[45,43],[39,43]], fill: 'glyph' },
        { type: 'disc', cx: 32, cy: 23, r: 1.5, color: 'dark' },
        { type: 'disc', cx: 32, cy: 41, r: 1.5, color: 'dark' }
      ];
    case 'aegis_wall':
      return [
        { type: 'poly', pts: [[19,21],[24,21],[24,25],[29,25],[29,21],[35,21],[35,25],[40,25],[40,21],[45,21],[45,39],[32,46],[19,39]], fill: 'glyph' },
        { type: 'poly', pts: [[25,29],[32,26],[39,29],[39,37],[32,41],[25,37]], fill: 'dark' },
        { type: 'poly', pts: [[28,31],[32,29],[36,31],[36,35.5],[32,38],[28,35.5]], fill: 'accent' }
      ];
    case 'unbreakable':
      return [
        { type: 'poly', pts: [[32,18],[44,32],[32,46],[20,32]], fill: 'glyph' },
        { type: 'poly', pts: [[32,24],[38,32],[32,40],[26,32]], fill: 'dark' },
        { type: 'poly', pts: [[32,27.5],[35.5,32],[32,36.5],[28.5,32]], fill: 'accent' },
        { type: 'line', x1: 18, y1: 22, x2: 22, y2: 25, w: 2.0, color: 'accent' },
        { type: 'line', x1: 46, y1: 22, x2: 42, y2: 25, w: 2.0, color: 'accent' }
      ];
    case 'on_a_thread':
      return [
        { type: 'poly', pts: [[20,21],[30,21],[28,31],[31,37],[29,44],[20,37]], fill: 'glyph' },
        { type: 'poly', pts: [[34,21],[44,21],[44,37],[35,44],[34,35],[37,29]], fill: 'glyph' },
        { type: 'poly', pts: [[26,31],[32,26],[38,31],[32,36]], fill: 'accent' }
      ];
    case 'deflector':
      return [
        { type: 'poly', pts: [[21,42],[39,22],[44,25],[26,45]], fill: 'glyph' },
        { type: 'line', x1: 18, y1: 25, x2: 28, y2: 32, w: 2.2, color: 'accent' },
        { type: 'line', x1: 28, y1: 32, x2: 24, y2: 19, w: 2.2, color: 'accent' },
        { type: 'poly', pts: [[24,17],[28,22],[21,22]], fill: 'accent' }
      ];
    case 'still_rolling':
      return [
        { type: 'poly', pts: [[21,25],[43,25],[46,32],[43,39],[21,39],[18,32]], fill: 'glyph' },
        { type: 'disc', cx: 24.5, cy: 32, r: 4.0, color: 'dark' },
        { type: 'disc', cx: 32, cy: 32, r: 4.2, color: 'accent' },
        { type: 'disc', cx: 39.5, cy: 32, r: 4.0, color: 'dark' },
        { type: 'disc', cx: 32, cy: 32, r: 1.8, color: 'dark' },
        { type: 'line', x1: 20, y1: 21.5, x2: 44, y2: 21.5, w: 2.0 },
        { type: 'line', x1: 20, y1: 42.5, x2: 44, y2: 42.5, w: 2.0 }
      ];
    case 'field_medic':
      return [
        { type: 'poly', pts: [[28,19],[36,19],[36,28],[45,28],[45,36],[36,36],[36,45],[28,45],[28,36],[19,36],[19,28],[28,28]], fill: 'glyph' },
        { type: 'line', x1: 25, y1: 39, x2: 39, y2: 25, w: 2.6, color: 'accent' },
        { type: 'disc', cx: 32, cy: 32, r: 3.0, color: 'dark' }
      ];
    case 'ashes_steel':
      return [
        { type: 'poly', pts: [[32,18],[38,27],[36,34],[42,30],[38,44],[26,44],[22,30],[28,34],[26,27]], fill: 'accent' },
        { type: 'line', x1: 18, y1: 35, x2: 45, y2: 35, w: 3.2, color: 'glyph' },
        { type: 'poly', pts: [[41,32],[46,32],[46,38],[41,38]], fill: 'glyph' }
      ];
    case 'deadeye':
      return [
        { type: 'ring', cx: 32, cy: 32, r: 12.5, w: 1.8 },
        { type: 'line', x1: 18, y1: 32, x2: 46, y2: 32, w: 1.6 },
        { type: 'line', x1: 32, y1: 18, x2: 32, y2: 46, w: 1.6 },
        { type: 'line', x1: 27, y1: 36, x2: 37, y2: 36, w: 1.5, color: 'accent' },
        { type: 'line', x1: 29, y1: 40, x2: 35, y2: 40, w: 1.5, color: 'accent' },
        { type: 'poly', pts: [[32,29],[35,32],[32,35],[29,32]], fill: 'accent' }
      ];
    case 'long_shot':
      return [
        { type: 'line', x1: 18, y1: 22, x2: 18, y2: 42, w: 2.0 },
        { type: 'line', x1: 46, y1: 22, x2: 46, y2: 42, w: 2.0 },
        { type: 'line', x1: 18, y1: 33, x2: 46, y2: 33, w: 1.8 },
        { type: 'line', x1: 24, y1: 30, x2: 24, y2: 36, w: 1.6 },
        { type: 'line', x1: 32, y1: 28, x2: 32, y2: 38, w: 2.0, color: 'accent' },
        { type: 'line', x1: 40, y1: 30, x2: 40, y2: 36, w: 1.6 },
        { type: 'poly', pts: [[32,20],[36,25],[28,25]], fill: 'accent' }
      ];
    case 'point_blank':
      return [
        { type: 'poly', pts: [[18,28],[31,28],[31,36],[18,36]], fill: 'glyph' },
        { type: 'poly', pts: [[28,26],[32,26],[32,38],[28,38]], fill: 'glyph' },
        { type: 'poly', pts: [[33,32],[45,20],[41,30],[46,32],[41,34],[45,44],[33,32]], fill: 'accent' }
      ];
    case 'ammo_rack':
      return [
        { type: 'poly', pts: [[32,17],[35.5,25.5],[45,22],[39,31],[45,41],[35.5,38],[32,46],[28.5,38],[19,41],[25,31],[19,22],[28.5,25.5]], fill: 'accent' },
        { type: 'poly', pts: [[29.5,26],[32,21],[34.5,26],[34.5,38],[29.5,38]], fill: 'glyph' },
        { type: 'line', x1: 28, y1: 38.5, x2: 36, y2: 38.5, w: 2.0, color: 'dark' }
      ];
    case 'surgical_strike':
      return [
        { type: 'poly', pts: [[32,26.5],[37.5,32],[32,37.5],[26.5,32]], fill: 'accent' },
        { type: 'line', x1: 19, y1: 19, x2: 26, y2: 26, w: 2.4 },
        { type: 'line', x1: 45, y1: 19, x2: 38, y2: 26, w: 2.4 },
        { type: 'line', x1: 19, y1: 45, x2: 26, y2: 38, w: 2.4 },
        { type: 'line', x1: 45, y1: 45, x2: 38, y2: 38, w: 2.4 },
        { type: 'ring', cx: 32, cy: 32, r: 9, w: 1.4 }
      ];
    case 'shredder':
      return [
        { type: 'line', x1: 18, y1: 25, x2: 35, y2: 25, w: 2.4 },
        { type: 'line', x1: 18, y1: 32, x2: 38, y2: 32, w: 2.6, color: 'accent' },
        { type: 'line', x1: 18, y1: 39, x2: 35, y2: 39, w: 2.4 },
        { type: 'poly', pts: [[38,23],[45,25],[38,27]], fill: 'accent' },
        { type: 'poly', pts: [[40,30],[47,32],[40,34]], fill: 'accent' },
        { type: 'poly', pts: [[38,37],[45,39],[38,41]], fill: 'accent' }
      ];
    case 'hull_down_ace':
      return [
        { type: 'poly', pts: [[17,43],[25,35],[39,35],[47,43]], fill: 'glyph' },
        { type: 'poly', pts: [[23,33.5],[26,26.5],[36,26.5],[39,33.5]], fill: 'accent' },
        { type: 'line', x1: 36, y1: 29.5, x2: 46, y2: 27.5, w: 2.4, color: 'accent' },
        { type: 'line', x1: 20, y1: 43, x2: 44, y2: 43, w: 1.8, color: 'dark' }
      ];
    case 'through_smoke':
      return [
        { type: 'line', x1: 21, y1: 23, x2: 43, y2: 23, w: 2.8 },
        { type: 'line', x1: 18, y1: 32, x2: 46, y2: 32, w: 2.8 },
        { type: 'line', x1: 21, y1: 41, x2: 43, y2: 41, w: 2.8 },
        { type: 'poly', pts: [[20,43],[42,19],[45,22],[23,46]], fill: 'accent' }
      ];
    case 'demolitionist':
      return [
        { type: 'poly', pts: [[18,23],[28,23],[26,43],[18,43]], fill: 'glyph' },
        { type: 'poly', pts: [[36,23],[46,23],[46,43],[38,43]], fill: 'glyph' },
        { type: 'poly', pts: [[32,19],[36,30],[32,37],[28,30]], fill: 'accent' },
        { type: 'poly', pts: [[29,39],[35,39],[34,44],[30,44]], fill: 'accent' }
      ];
    case 'bridge_guardian':
      return [
        { type: 'line', x1: 17, y1: 37, x2: 47, y2: 37, w: 2.6 },
        { type: 'poly', pts: [[19,37],[25,25],[39,25],[45,37],[41,37],[37,29],[27,29],[23,37]], fill: 'glyph' },
        { type: 'poly', pts: [[32,18],[36,23],[28,23]], fill: 'accent' },
        { type: 'line', x1: 22, y1: 37, x2: 22, y2: 44, w: 2.2 },
        { type: 'line', x1: 42, y1: 37, x2: 42, y2: 44, w: 2.2 }
      ];
    case 'urban_ghost':
      return [
        { type: 'poly', pts: [[18,24],[27,24],[27,44],[18,44]], fill: 'glyph' },
        { type: 'poly', pts: [[37,20],[46,20],[46,44],[37,44]], fill: 'glyph' },
        { type: 'poly', pts: [[32,21],[36,29],[33.5,29],[33.5,42],[30.5,42],[30.5,29],[28,29]], fill: 'accent' }
      ];
    case 'dune_hunter':
      return [
        { type: 'poly', pts: [[17,42],[26,25],[33,36],[39,28],[47,42]], fill: 'glyph' },
        { type: 'poly', pts: [[26,18],[28.5,21],[26,24],[23.5,21]], fill: 'accent' },
        { type: 'line', x1: 20, y1: 45, x2: 44, y2: 45, w: 2.0, color: 'accent' }
      ];
    case 'lone_wolf':
      return [
        { type: 'poly', pts: [[21,19],[27,26],[37,26],[43,19],[44,33],[32,45],[20,33]], fill: 'glyph' },
        { type: 'poly', pts: [[25,30],[30,32.5],[25,33.5]], fill: 'dark' },
        { type: 'poly', pts: [[39,30],[34,32.5],[39,33.5]], fill: 'dark' },
        { type: 'poly', pts: [[29.5,37],[34.5,37],[32,42]], fill: 'accent' }
      ];
    case 'high_command':
      return [
        { type: 'poly', pts: [[32,18],[35,26],[44,26],[37,31],[39.5,39.5],[32,34.5],[24.5,39.5],[27,31],[20,26],[29,26]], fill: 'accent' },
        { type: 'line', x1: 21, y1: 43.5, x2: 43, y2: 43.5, w: 2.8, color: 'glyph' }
      ];
    case 'clutch_capture':
      return [
        { type: 'line', x1: 24, y1: 19, x2: 24, y2: 44, w: 2.4 },
        { type: 'poly', pts: [[25.5,20],[44,25.5],[25.5,31]], fill: 'accent' },
        { type: 'line', x1: 19, y1: 44, x2: 45, y2: 44, w: 2.4 }
      ];
    case 'bronze_crew':
      return [
        { type: 'poly', pts: [[23,28],[26,22],[36,22],[39,28]], fill: 'glyph' },
        { type: 'line', x1: 36, y1: 24.5, x2: 46, y2: 24.5, w: 2.2, color: 'accent' },
        { type: 'poly', pts: [[20,39],[32,30],[44,39],[44,44],[32,35],[20,44]], fill: 'accent' }
      ];
    case 'silver_veteran':
      return [
        { type: 'poly', pts: [[24,25],[27,20],[37,20],[40,25],[38,27],[26,27]], fill: 'glyph' },
        { type: 'poly', pts: [[20,35],[32,27],[44,35],[44,39],[32,31],[20,39]], fill: 'glyph' },
        { type: 'poly', pts: [[20,42],[32,34],[44,42],[44,46],[32,38],[20,46]], fill: 'accent' }
      ];
    case 'gold_ace':
      return [
        { type: 'poly', pts: [[32,16],[35.5,20],[32,24],[28.5,20]], fill: 'accent' },
        { type: 'poly', pts: [[20,29],[32,22],[44,29],[44,32.5],[32,25.5],[20,32.5]], fill: 'glyph' },
        { type: 'poly', pts: [[20,36],[32,29],[44,36],[44,39.5],[32,32.5],[20,39.5]], fill: 'glyph' },
        { type: 'poly', pts: [[20,43],[32,36],[44,43],[44,46.5],[32,39.5],[20,46.5]], fill: 'accent' }
      ];
    case 'tank_legend':
      return [
        { type: 'poly', pts: [[24,21],[27.5,17],[32,20.5],[36.5,17],[40,21],[38,24],[26,24]], fill: 'accent' },
        { type: 'line', x1: 20, y1: 43, x2: 44, y2: 27, w: 2.0, color: 'accent' },
        { type: 'line', x1: 20, y1: 27, x2: 44, y2: 43, w: 2.0, color: 'accent' },
        { type: 'poly', pts: [[24,30],[32,26.5],[40,30],[41,38],[32,43],[23,38]], fill: 'glyph' },
        { type: 'poly', pts: [[28,32],[36,32],[35,36.5],[29,36.5]], fill: 'accent' }
      ];
    default:
      return [{ type: 'disc', cx: 32, cy: 32, r: 8, color: 'accent' }];
  }
}

let _badgeSvgUid = 0;
function buildSVGStarPoints(cx, cy, spikes, rOuter, rInner, rotDeg = -90) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = (rotDeg + (i * 180) / spikes) * Math.PI / 180;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
function buildSVGWreath(cx, cy, rx, ry, leavesPerSide, strokeColor, fillColor) {
  let out = '';
  [-1, 1].forEach((side) => {
    for (let i = 0; i < leavesPerSide; i++) {
      const frac = i / (leavesPerSide - 1);
      const angle = (-68 + frac * 136) * Math.PI / 180;
      const x = cx + side * rx * Math.cos(angle);
      const y = cy + ry * Math.sin(angle);
      const rot = side === 1 ? (angle * 180 / Math.PI) + 12 : (180 - angle * 180 / Math.PI) - 12;
      out += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="3.4" ry="1.8" transform="rotate(${rot.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="${fillColor}" stroke="${strokeColor}" stroke-width="0.6" />`;
    }
  });
  return out;
}
function buildSVGRibbon(t, uid) {
  const x0 = 23, w = 34;
  let stripesSVG = '';
  for (let i = 0; i < t.ribbonStripes.length; i += 2) {
    const s0 = t.ribbonStripes[i], s1 = t.ribbonStripes[i + 1];
    const rx = x0 + s0.stop * w;
    const rw = (s1.stop - s0.stop) * w;
    stripesSVG += `<rect x="${rx.toFixed(2)}" y="8" width="${(rw + 0.3).toFixed(2)}" height="31" fill="${s0.color}" />`;
  }
  let weave = '';
  for (let y = 10; y < 38; y += 2.4) {
    weave += `<line x1="22" y1="${y.toFixed(1)}" x2="58" y2="${y.toFixed(1)}" stroke="#000000" stroke-opacity="0.18" stroke-width="0.7" />`;
  }
  return `<g>
    <defs><clipPath id="ribclip-${uid}"><polygon points="23,8 57,8 57,31 40,39 23,31" /></clipPath></defs>
    <g clip-path="url(#ribclip-${uid})">${stripesSVG}${weave}<rect x="23" y="8" width="34" height="31" fill="url(#ribshade-${uid})" /></g>
    <polygon points="23,8 57,8 57,31 40,39 23,31" fill="none" stroke="${t.metalDark}" stroke-width="0.9" />
    <rect x="19" y="4" width="42" height="5.5" rx="1.4" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="0.9" />
    <line x1="21" y1="6" x2="59" y2="6" stroke="${t.metalLight}" stroke-width="0.7" opacity="0.75" />
    <rect x="35.5" y="36.5" width="9" height="3" rx="0.8" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="0.7" />
    <circle cx="40" cy="41.5" r="3.1" fill="none" stroke="url(#metal-${uid})" stroke-width="1.8" />
  </g>`;
}

export function getBadge2DSvg(badgeId, fallbackRarity = null, size = 56, showRibbon = true) {
  const badge = getStudioBadge(badgeId, fallbackRarity);
  const t = BADGE_RARITY_THEMES[badge.rarity] || BADGE_RARITY_THEMES.common;
  const primitives = getBadgeGlyphPrimitives(badge.id);
  const uid = 'm' + (++_badgeSvgUid);
  const useRib = t.hasRibbon && showRibbon !== false;

  const viewBox = useRib ? '0 0 80 106' : '0 0 80 80';
  const cy = useRib ? 71 : 40;
  const cx = 40;
  const glyphScale = 0.78;

  const defs = `<defs>
    <linearGradient id="metal-${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${t.metalLight}" />
      <stop offset="48%" stop-color="${t.metalMid}" />
      <stop offset="100%" stop-color="${t.metalDark}" />
    </linearGradient>
    <radialGradient id="enamel-${uid}" cx="38%" cy="32%" r="72%">
      <stop offset="0%" stop-color="${t.enamelFill}" />
      <stop offset="100%" stop-color="#06090F" />
    </radialGradient>
    <linearGradient id="ribshade-${uid}" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#000000" stop-opacity="0.32" />
      <stop offset="25%" stop-color="#FFFFFF" stop-opacity="0.10" />
      <stop offset="50%" stop-color="#000000" stop-opacity="0.04" />
      <stop offset="75%" stop-color="#FFFFFF" stop-opacity="0.08" />
      <stop offset="100%" stop-color="#000000" stop-opacity="0.34" />
    </linearGradient>
  </defs>`;

  const ribbonMarkup = useRib ? buildSVGRibbon(t, uid) : '';
  let chassisSVG = '';
  if (t.chassis === 'clasp') {
    chassisSVG = `
      <polygon points="${cx-24},${cy-19} ${cx+24},${cy-19} ${cx+28},${cy-13} ${cx+28},${cy+13} ${cx+24},${cy+19} ${cx-24},${cy+19} ${cx-28},${cy+13} ${cx-28},${cy-13}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.4" />
      <polygon points="${cx-21},${cy-15.5} ${cx+21},${cy-15.5} ${cx+24},${cy-11} ${cx+24},${cy+11} ${cx+21},${cy+15.5} ${cx-21},${cy+15.5} ${cx-24},${cy+11} ${cx-24},${cy-11}" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="0.9" opacity="0.95" />
      <circle cx="${cx-20.5}" cy="${cy-12}" r="1.4" fill="${t.metalLight}" /><circle cx="${cx+20.5}" cy="${cy-12}" r="1.4" fill="${t.metalLight}" />
      <circle cx="${cx-20.5}" cy="${cy+12}" r="1.4" fill="${t.metalLight}" /><circle cx="${cx+20.5}" cy="${cy+12}" r="1.4" fill="${t.metalLight}" />`;
  } else if (t.chassis === 'citation') {
    chassisSVG = `
      <circle cx="${cx}" cy="${cy}" r="26.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.3" />
      <circle cx="${cx}" cy="${cy}" r="22.8" fill="none" stroke="${t.metalDark}" stroke-width="1.0" stroke-dasharray="3,2" />
      ${buildSVGWreath(cx, cy, 22.8, 22.8, 8, t.metalDark, t.metalLight)}
      <circle cx="${cx}" cy="${cy}" r="18.2" fill="url(#enamel-${uid})" stroke="${t.accent}" stroke-width="1.3" />
      <circle cx="${cx}" cy="${cy}" r="16.2" fill="none" stroke="${t.metalLight}" stroke-width="0.6" opacity="0.55" />`;
  } else if (t.chassis === 'cross') {
    chassisSVG = `
      <g stroke="${t.metalDark}" stroke-width="0.7" fill="url(#metal-${uid})">
        <rect x="${cx-29}" y="${cy-2}" width="58" height="4" rx="1" transform="rotate(45 ${cx} ${cy})" />
        <rect x="${cx-29}" y="${cy-2}" width="58" height="4" rx="1" transform="rotate(-45 ${cx} ${cy})" />
      </g>
      <polygon points="${cx-10},${cy-27} ${cx+10},${cy-27} ${cx+6},${cy-6} ${cx+27},${cy-10} ${cx+27},${cy+10} ${cx+6},${cy+6} ${cx+10},${cy+27} ${cx-10},${cy+27} ${cx-6},${cy+6} ${cx-27},${cy+10} ${cx-27},${cy-10} ${cx-6},${cy-6}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.3" stroke-linejoin="miter" />
      <polygon points="${cx-7.5},${cy-23.5} ${cx+7.5},${cy-23.5} ${cx+4.5},${cy-4.5} ${cx+23.5},${cy-7.5} ${cx+23.5},${cy+7.5} ${cx+4.5},${cy+4.5} ${cx+7.5},${cy+23.5} ${cx-7.5},${cy+23.5} ${cx-4.5},${cy+4.5} ${cx-23.5},${cy+7.5} ${cx-23.5},${cy-7.5} ${cx-4.5},${cy-4.5}" fill="url(#enamel-${uid})" stroke="${t.accent}" stroke-width="0.9" />
      <circle cx="${cx}" cy="${cy}" r="16.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <circle cx="${cx}" cy="${cy}" r="14.2" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="0.8" />`;
  } else if (t.chassis === 'star') {
    const outerStar = buildSVGStarPoints(cx, cy, 8, 30.5, 16.5, -90);
    const innerStar = buildSVGStarPoints(cx, cy, 8, 25.5, 14.5, -67.5);
    chassisSVG = `
      <polygon points="${innerStar}" fill="${t.metalDark}" stroke="${t.metalMid}" stroke-width="0.9" />
      <polygon points="${outerStar}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.2" />
      <line x1="${cx}" y1="${cy-30}" x2="${cx}" y2="${cy+30}" stroke="${t.metalLight}" stroke-width="0.7" opacity="0.6" />
      <line x1="${cx-30}" y1="${cy}" x2="${cx+30}" y2="${cy}" stroke="${t.metalLight}" stroke-width="0.7" opacity="0.6" />
      <circle cx="${cx}" cy="${cy}" r="19.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      ${buildSVGWreath(cx, cy, 17.8, 17.8, 7, t.metalDark, t.metalLight)}
      <circle cx="${cx}" cy="${cy}" r="15.2" fill="url(#enamel-${uid})" stroke="${t.accent}" stroke-width="1.3" />`;
  } else if (t.chassis === 'sovereign') {
    const star12 = buildSVGStarPoints(cx, cy, 12, 29.5, 18.5, -90);
    chassisSVG = `
      <polygon points="${cx-37},${cy-13} ${cx-16},${cy-8} ${cx-16},${cy+11} ${cx-31},${cy+7} ${cx-35},${cy-2}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <polygon points="${cx+37},${cy-13} ${cx+16},${cy-8} ${cx+16},${cy+11} ${cx+31},${cy+7} ${cx+35},${cy-2}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <line x1="${cx-33}" y1="${cy-7}" x2="${cx-19}" y2="${cy-3}" stroke="${t.metalDark}" stroke-width="1.1" />
      <line x1="${cx-31}" y1="${cy-1}" x2="${cx-19}" y2="${cy+2}" stroke="${t.metalDark}" stroke-width="1.1" />
      <line x1="${cx+33}" y1="${cy-7}" x2="${cx+19}" y2="${cy-3}" stroke="${t.metalDark}" stroke-width="1.1" />
      <line x1="${cx+31}" y1="${cy-1}" x2="${cx+19}" y2="${cy+2}" stroke="${t.metalDark}" stroke-width="1.1" />
      <polygon points="${star12}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <polygon points="${cx},${cy-33} ${cx+4},${cy-26} ${cx-4},${cy-26}" fill="${t.metalLight}" stroke="${t.metalDark}" stroke-width="0.9" />
      <circle cx="${cx}" cy="${cy}" r="19.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      ${buildSVGWreath(cx, cy, 18.2, 18.2, 8, t.metalDark, t.metalLight)}
      <circle cx="${cx}" cy="${cy}" r="15.0" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="1.2" />`;
  } else if (t.chassis === 'm_bronze') {
    chassisSVG = `
      <ellipse cx="${cx}" cy="${cy}" rx="26.5" ry="31.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.4" />
      <ellipse cx="${cx}" cy="${cy}" rx="20.5" ry="25.5" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="1.0" />
      ${buildSVGWreath(cx, cy, 23.5, 28.5, 9, t.metalDark, t.metalLight)}
      <rect x="${cx-11}" y="${cy+26}" width="22" height="6.5" rx="1.2" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.0" />
      <text x="${cx}" y="${cy+31}" text-anchor="middle" fill="${t.enamelFill}" font-family="Inter, sans-serif" font-size="4.6" font-weight="800" letter-spacing="0.8">CLASS III</text>`;
  } else if (t.chassis === 'm_silver') {
    chassisSVG = `
      <g stroke="${t.metalDark}" stroke-width="0.8" fill="url(#metal-${uid})">
        <rect x="${cx-33}" y="${cy-2.2}" width="66" height="4.4" rx="1" transform="rotate(38 ${cx} ${cy})" />
        <rect x="${cx-33}" y="${cy-2.2}" width="66" height="4.4" rx="1" transform="rotate(-38 ${cx} ${cy})" />
      </g>
      <ellipse cx="${cx}" cy="${cy}" rx="26.5" ry="31.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.4" />
      <ellipse cx="${cx}" cy="${cy}" rx="20.5" ry="25.5" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="1.1" />
      ${buildSVGWreath(cx, cy, 23.5, 28.5, 9, t.metalDark, t.metalLight)}
      <rect x="${cx-12}" y="${cy+26}" width="24" height="6.5" rx="1.2" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.0" />
      <text x="${cx}" y="${cy+31}" text-anchor="middle" fill="${t.enamelFill}" font-family="Inter, sans-serif" font-size="4.6" font-weight="800" letter-spacing="0.8">CLASS II</text>`;
  } else if (t.chassis === 'm_gold') {
    const star8 = buildSVGStarPoints(cx, cy, 8, 35, 21, -90);
    chassisSVG = `
      <polygon points="${star8}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <g stroke="${t.metalDark}" stroke-width="0.8" fill="url(#metal-${uid})">
        <rect x="${cx-34}" y="${cy-2.2}" width="68" height="4.4" rx="1" transform="rotate(38 ${cx} ${cy})" />
        <rect x="${cx-34}" y="${cy-2.2}" width="68" height="4.4" rx="1" transform="rotate(-38 ${cx} ${cy})" />
      </g>
      <ellipse cx="${cx}" cy="${cy}" rx="24.5" ry="29.5" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.3" />
      <ellipse cx="${cx}" cy="${cy}" rx="19.0" ry="24.0" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="1.1" />
      ${buildSVGWreath(cx, cy, 22.0, 26.8, 9, t.metalDark, t.metalLight)}
      <rect x="${cx-12}" y="${cy+25.5}" width="24" height="6.5" rx="1.2" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.0" />
      <text x="${cx}" y="${cy+30.5}" text-anchor="middle" fill="${t.enamelFill}" font-family="Inter, sans-serif" font-size="4.6" font-weight="800" letter-spacing="0.8">CLASS I</text>`;
  } else {
    const star12 = buildSVGStarPoints(cx, cy, 12, 34, 21, -90);
    chassisSVG = `
      <polygon points="${cx-38},${cy-14} ${cx-18},${cy-9} ${cx-18},${cy+12} ${cx-33},${cy+8} ${cx-36},${cy-2}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <polygon points="${cx+38},${cy-14} ${cx+18},${cy-9} ${cx+18},${cy+12} ${cx+33},${cy+8} ${cx+36},${cy-2}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <polygon points="${star12}" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.1" />
      <ellipse cx="${cx}" cy="${cy}" rx="23.5" ry="28.0" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.3" />
      <ellipse cx="${cx}" cy="${cy}" rx="18.2" ry="22.8" fill="url(#enamel-${uid})" stroke="${t.metalLight}" stroke-width="1.2" />
      ${buildSVGWreath(cx, cy, 21.2, 25.6, 9, t.metalDark, t.metalLight)}
      <rect x="${cx-14}" y="${cy+25}" width="28" height="7" rx="1.3" fill="url(#metal-${uid})" stroke="${t.metalDark}" stroke-width="1.0" />
      <text x="${cx}" y="${cy+30.2}" text-anchor="middle" fill="${t.enamelFill}" font-family="Inter, sans-serif" font-size="4.5" font-weight="800" letter-spacing="0.9">LEGEND</text>`;
  }

  const resolveColor = (key) => (key === 'accent' ? t.accent : (key === 'dark' ? t.enamelFill : t.glyph));
  const glyphSVG = primitives.map((p) => {
    if (p.type === 'poly') return `<polygon points="${p.pts.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}" fill="${resolveColor(p.fill)}" />`;
    if (p.type === 'line') return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${resolveColor(p.color || 'glyph')}" stroke-width="${p.w || 2}" stroke-linecap="square" />`;
    if (p.type === 'ring') return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="none" stroke="${resolveColor(p.color || 'glyph')}" stroke-width="${p.w || 2}" />`;
    if (p.type === 'disc') return `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="${resolveColor(p.color || 'glyph')}" />`;
    return '';
  }).join('');

  const tx = cx - 32 * glyphScale;
  const ty = cy - 32 * glyphScale;
  const hPx = useRib ? Math.round(size * (106 / 80)) : size;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size}" height="${hPx}" aria-hidden="true" style="display:block;flex-shrink:0;">
    ${defs}${ribbonMarkup}
    <g>${chassisSVG}</g>
    <g transform="translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${glyphScale})">${glyphSVG}</g>
  </svg>`;
}

/* --- 3D Medal Helpers & Builder (Exact verbatim from BADGES.html) --- */
let _brushedMetalBump = null;
function getBrushedMetalBump() {
  if (_brushedMetalBump) return _brushedMetalBump;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256);
  for (let r = 8; r < 180; r += 2) {
    const shade = 112 + Math.floor((Math.sin(r * 1.7) * 0.5 + 0.5) * 32);
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(128, 128, r, 0, Math.PI * 2); ctx.stroke();
  }
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  _brushedMetalBump = tex;
  return tex;
}

let _guillocheBump = null;
function getGuillocheBump() {
  if (_guillocheBump) return _guillocheBump;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#787878'; ctx.fillRect(0, 0, 256, 256);
  ctx.translate(128, 128);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? '#bcbcbc' : '#4a4a4a';
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 130, Math.sin(a) * 130); ctx.stroke();
  }
  for (let r = 16; r < 126; r += 10) {
    ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  }
  _guillocheBump = registerTex(new THREE.CanvasTexture(c));
  return _guillocheBump;
}

let _silkBumpTex = null;
function getSilkBump() {
  if (_silkBumpTex) return _silkBumpTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? '#d8d8d8' : '#3a3a3a';
    ctx.fillRect(0, y, 128, 1);
  }
  for (let x = 0; x < 128; x += 4) {
    ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(x, 0, 1, 128);
  }
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 3);
  _silkBumpTex = tex;
  return tex;
}

function drawArcText(ctx, text, cx, cy, radius, startAngle, stepAngle, isBottom) {
  ctx.save();
  const chars = text.split('');
  const totalSpan = (chars.length - 1) * stepAngle;
  for (let i = 0; i < chars.length; i++) {
    const angle = isBottom ? startAngle + totalSpan / 2 - i * stepAngle : startAngle - totalSpan / 2 + i * stepAngle;
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.rotate(isBottom ? angle - Math.PI / 2 : angle + Math.PI / 2);
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

const _mottoRingCache = {};
function getMottoRingTexture(badge, theme) {
  const key = `${badge.id}_${badge.rarity}`;
  if (_mottoRingCache[key]) return _mottoRingCache[key];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = theme.enamelFill; ctx.fillRect(0, 0, 512, 512);
  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, 'rgba(255,255,255,0.14)'); grad.addColorStop(0.5, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.30)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = theme.metalLight; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(256, 256, 244, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(256, 256, 198, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = theme.metalLight; ctx.font = '800 22px Inter, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const motto = (badge.motto || 'BATTLE OF ARMOUR').toUpperCase();
  drawArcText(ctx, motto, 256, 256, 221, -Math.PI / 2, Math.min(0.115, 2.15 / Math.max(1, motto.length)), false);
  const sub = 'BATTLE OF ARMOUR';
  drawArcText(ctx, sub, 256, 256, 221, Math.PI / 2, Math.min(0.105, 1.95 / sub.length), true);
  ctx.fillStyle = theme.accent;
  [0, Math.PI].forEach((a) => { ctx.beginPath(); ctx.arc(256 + Math.cos(a) * 221, 256 + Math.sin(a) * 221, 6, 0, Math.PI * 2); ctx.fill(); });
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  _mottoRingCache[key] = tex;
  return tex;
}

const _backplateCache = {};
function getBackplateTexture(badge, theme, indexNum) {
  const key = `back_${badge.id}`;
  if (_backplateCache[key]) return _backplateCache[key];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  const rad = ctx.createRadialGradient(220, 200, 30, 256, 256, 256);
  rad.addColorStop(0, theme.metalLight); rad.addColorStop(0.65, theme.metalMid); rad.addColorStop(1, theme.metalDark);
  ctx.fillStyle = rad; ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(10,14,20,0.55)'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(256, 256, 224, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(256, 256, 206, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(10,14,20,0.72)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '800 22px Inter, sans-serif'; ctx.fillText('BATTLE OF ARMOUR', 256, 152);
  ctx.font = '700 15px Inter, sans-serif'; ctx.fillText('OFFICIAL COMBAT DECORATION', 256, 186);
  ctx.strokeStyle = 'rgba(10,14,20,0.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(136, 214); ctx.lineTo(376, 214); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(136, 298); ctx.lineTo(376, 298); ctx.stroke();
  ctx.font = '800 26px Inter, sans-serif'; ctx.fillText((badge.name || '').toUpperCase(), 256, 256);
  ctx.font = '700 16px Inter, sans-serif'; ctx.fillText(`SERIES // NO. ${String(indexNum).padStart(2, '0')} OF 36`, 256, 336);
  ctx.font = '600 14px Inter, sans-serif'; ctx.fillText((badge.motto || '').toUpperCase(), 256, 368);
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  _backplateCache[key] = tex;
  return tex;
}

const _barLabelCache = {};
function getBarLabelTexture(labelText, theme) {
  const key = `${labelText}_${theme.label}`;
  if (_barLabelCache[key]) return _barLabelCache[key];
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 512, 128);
  grad.addColorStop(0, theme.metalLight); grad.addColorStop(0.5, theme.metalMid); grad.addColorStop(1, theme.metalDark);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = theme.enamelFill; ctx.fillRect(14, 14, 484, 100);
  ctx.strokeStyle = theme.metalLight; ctx.lineWidth = 4; ctx.strokeRect(18, 18, 476, 92);
  ctx.fillStyle = theme.metalLight;
  [[34, 34], [478, 34], [34, 94], [478, 94]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); });
  ctx.font = '800 44px Inter, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(labelText.toUpperCase(), 256, 66);
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  _barLabelCache[key] = tex;
  return tex;
}

const _ribbonTexCache = {};
function getRibbonTexture(rarityKey, stripes) {
  if (_ribbonTexCache[rarityKey]) return _ribbonTexCache[rarityKey];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  for (let i = 0; i < stripes.length; i += 2) {
    const s0 = stripes[i], s1 = stripes[i + 1];
    ctx.fillStyle = s0.color;
    ctx.fillRect(s0.stop * 128, 0, (s1.stop - s0.stop) * 128 + 1, 128);
  }
  for (let y = 0; y < 128; y += 3) {
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, y, 128, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(0, y + 1, 128, 1);
  }
  const tex = registerTex(new THREE.CanvasTexture(c));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.RepeatWrapping;
  _ribbonTexCache[rarityKey] = tex;
  return tex;
}

function svgTo3D(x, y, scale = 0.048) { return [(x - 32) * scale, -(y - 32) * scale]; }
function createPolygonMesh(pts2D, depth, bevelSize, material, zPos, scale = 0.048) {
  const shape = new THREE.Shape();
  pts2D.forEach((pt, idx) => { const [x, y] = svgTo3D(pt[0], pt[1], scale); if (idx === 0) shape.moveTo(x, y); else shape.lineTo(x, y); });
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevelSize > 0, bevelThickness: bevelSize, bevelSize, bevelSegments: 2 });
  const mesh = new THREE.Mesh(geo, material); mesh.position.z = zPos; return mesh;
}
function createBarMesh(x1, y1, x2, y2, width2D, depth, material, zPos, scale = 0.048) {
  const [ax, ay] = svgTo3D(x1, y1, scale), [bx, by] = svgTo3D(x2, y2, scale);
  const dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy), w3D = width2D * scale;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(len + w3D * 0.4, w3D, depth), material);
  mesh.position.set((ax + bx) / 2, (ay + by) / 2, zPos + depth / 2); mesh.rotation.z = Math.atan2(dy, dx); return mesh;
}
function createRingMesh(cx, cy, r2D, width2D, depth, material, zPos, scale = 0.048) {
  const [x, y] = svgTo3D(cx, cy, scale);
  const rOut = (r2D + width2D / 2) * scale, rIn = Math.max(0.02, (r2D - width2D / 2) * scale);
  const shape = new THREE.Shape(); shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path(); hole.absarc(0, 0, rIn, 0, Math.PI * 2, true); shape.holes.push(hole);
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 }), material);
  mesh.position.set(x, y, zPos); return mesh;
}
function createDiscMesh(cx, cy, r2D, depth, material, zPos, scale = 0.048) {
  const [x, y] = svgTo3D(cx, cy, scale);
  const geo = new THREE.CylinderGeometry(r2D * scale, r2D * scale, depth, 32); geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material); mesh.position.set(x, y, zPos + depth / 2); return mesh;
}
function createFacetedStarMesh(spikes, rOuter, rInner, depth, material, zPos, rotOffset = 0) {
  const grp = new THREE.Group(), shape = new THREE.Shape();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner, a = rotOffset + (i * Math.PI) / spikes;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.35, bevelSize: 0.045, bevelSegments: 2 }), material);
  mesh.position.z = zPos - depth * 0.5; grp.add(mesh);
  for (let i = 0; i < spikes; i++) {
    const a = rotOffset + (i * Math.PI * 2) / spikes, ridgeLen = (rOuter - rInner) * 0.92;
    const ridge = new THREE.Mesh(new THREE.ConeGeometry(0.085, ridgeLen, 4), material);
    const midR = rInner + ridgeLen * 0.42;
    ridge.position.set(Math.cos(a) * midR, Math.sin(a) * midR, zPos + depth * 0.52);
    ridge.rotation.z = a - Math.PI / 2; ridge.rotation.x = Math.PI / 2; grp.add(ridge);
  }
  return grp;
}
function create3DWreath(rx, ry, leavesPerSide, material, zPos, accentMat = null) {
  const wreath = new THREE.Group(), leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.09); leafShape.quadraticCurveTo(0.14, -0.02, 0.09, 0.06);
  leafShape.quadraticCurveTo(0.14, 0.12, 0, 0.18); leafShape.quadraticCurveTo(-0.14, 0.12, -0.09, 0.06);
  leafShape.quadraticCurveTo(-0.14, -0.02, 0, -0.09);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.065, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.015, bevelSegments: 2 });
  const acornGeo = new THREE.SphereGeometry(0.045, 10, 10);
  [-1, 1].forEach((side) => {
    for (let i = 0; i < leavesPerSide; i++) {
      const frac = i / (leavesPerSide - 1), angle = (-70 + frac * 140) * Math.PI / 180;
      const lx = side * rx * Math.cos(angle), ly = -ry * Math.sin(angle);
      const mesh = new THREE.Mesh(leafGeo, material);
      mesh.position.set(lx, ly, zPos); mesh.rotation.z = side === 1 ? -angle - 0.38 : angle + 0.38; mesh.rotation.y = side * 0.24; wreath.add(mesh);
      const subLeaf = new THREE.Mesh(leafGeo, accentMat || material);
      subLeaf.scale.set(0.74, 0.74, 0.85); subLeaf.position.set(lx * 0.93, ly * 0.93, zPos + 0.025);
      subLeaf.rotation.z = side === 1 ? -angle - 0.62 : angle + 0.62; subLeaf.rotation.y = side * 0.14; wreath.add(subLeaf);
      if (i % 2 === 1 && i < leavesPerSide - 1) {
        const acorn = new THREE.Mesh(acornGeo, accentMat || material);
        acorn.position.set(lx * 1.03, ly * 1.03, zPos + 0.065); wreath.add(acorn);
      }
    }
  });
  const bowKnot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.11), accentMat || material);
  bowKnot.position.set(0, -ry * 0.97, zPos + 0.05); wreath.add(bowKnot);
  return wreath;
}
function createBeadedRim(rx, ry, count, beadRadius, material, zPos) {
  const grp = new THREE.Group(), beadGeo = new THREE.SphereGeometry(beadRadius, 10, 10);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2, m = new THREE.Mesh(beadGeo, material);
    m.position.set(Math.cos(a) * rx, Math.sin(a) * ry, zPos); grp.add(m);
  }
  return grp;
}
function create3DFeatheredWings(spreadX, scaleY, matPrimary, matHighlight, zPos) {
  const grp = new THREE.Group();
  const specs = [
    { len: 1.38, y: 0.36, rot: 0.16, h: 0.22, z: 0.00 },
    { len: 1.24, y: 0.14, rot: 0.08, h: 0.21, z: -0.02 },
    { len: 1.08, y: -0.08, rot: -0.02, h: 0.19, z: -0.04 },
    { len: 0.90, y: -0.28, rot: -0.14, h: 0.17, z: -0.06 }
  ];
  [-1, 1].forEach((side) => {
    specs.forEach((f, idx) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, -f.h * 0.45); shape.lineTo(side * f.len * 0.86, -f.h * 0.35);
      shape.lineTo(side * f.len, 0); shape.lineTo(side * f.len * 0.82, f.h * 0.55); shape.lineTo(0, f.h * 0.45); shape.closePath();
      const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.018, bevelSegments: 2 }), idx === 0 ? matHighlight : matPrimary);
      mesh.position.set(side * spreadX, f.y * scaleY, zPos + f.z); mesh.rotation.z = side * f.rot; mesh.rotation.y = side * -0.12; grp.add(mesh);
    });
    const covert = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.13), matHighlight);
    covert.position.set(side * (spreadX + 0.20), 0.12 * scaleY, zPos + 0.03); covert.rotation.z = side * 0.14; grp.add(covert);
  });
  return grp;
}
function create3DCommandCrown(matMetal, matHighlight, matAccent, yPos, zPos) {
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.16, 0.18), matMetal));
  const crownPts = [[-0.38, 0.06], [-0.46, 0.36], [-0.22, 0.22], [0, 0.48], [0.22, 0.22], [0.46, 0.36], [0.38, 0.06]];
  const shape = new THREE.Shape(); crownPts.forEach((p, i) => (i === 0 ? shape.moveTo(p[0], p[1]) : shape.lineTo(p[0], p[1]))); shape.closePath();
  const cMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.018, bevelSegments: 2 }), matHighlight);
  cMesh.position.z = -0.065; grp.add(cMesh);
  [[-0.46, 0.38], [0, 0.51], [0.46, 0.38]].forEach(([px, py]) => {
    const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 10), matHighlight); pearl.position.set(px, py, 0); grp.add(pearl);
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), matAccent); gem.position.set(0, 0.02, 0.10); grp.add(gem);
  grp.position.set(0, yPos, zPos); return grp;
}
function create3DCrossedBarrels(len, angleRad, matMetal, zPos, matAccent = null) {
  const grp = new THREE.Group();
  [-1, 1].forEach((side) => {
    const bg = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.088, len, 16), matMetal);
    const evac = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.36, 16), matAccent || matMetal); evac.position.y = len * 0.16;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 16), matAccent || matMetal); collar.position.y = -len * 0.08;
    const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.20, 0.16), matAccent || matMetal); muzzle.position.y = len * 0.48;
    const breech = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.20), matMetal); breech.position.y = -len * 0.45;
    bg.add(tube, evac, collar, muzzle, breech); bg.rotation.z = side * angleRad; bg.position.z = zPos; grp.add(bg);
  });
  return grp;
}
function create3DRibbonAssembly(rarityKey, theme, matMetal, matBright, matAccent, topY) {
  const group = new THREE.Group();
  const ribW = 1.68, ribH = 1.58, tipDrop = 0.40;
  const shape = new THREE.Shape();
  shape.moveTo(-ribW / 2, ribH); shape.lineTo(ribW / 2, ribH); shape.lineTo(ribW / 2, tipDrop);
  shape.lineTo(0, 0); shape.lineTo(-ribW / 2, tipDrop); shape.closePath();
  const ribGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.085, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 2 });
  const pos = ribGeo.attributes.position, uv = ribGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + ribW / 2) / ribW, pos.getY(i) / ribH);
  uv.needsUpdate = true;
  const ribMat = new THREE.MeshStandardMaterial({ map: getRibbonTexture(rarityKey, theme.ribbonStripes), bumpMap: getSilkBump(), bumpScale: 0.025, roughness: 0.72, metalness: 0.08 });
  const ribMesh = new THREE.Mesh(ribGeo, ribMat); ribMesh.position.set(0, topY, -0.042); group.add(ribMesh);
  [-1, 1].forEach((side) => {
    const pleat = new THREE.Mesh(new THREE.BoxGeometry(ribW * 0.52, 0.06, 0.025), ribMat);
    pleat.position.set(side * ribW * 0.24, topY + tipDrop * 0.52, 0.062); pleat.rotation.z = side * 0.44; group.add(pleat);
  });
  const brooch = new THREE.Mesh(new THREE.BoxGeometry(ribW + 0.40, 0.24, 0.20), matMetal); brooch.position.set(0, topY + ribH + 0.08, 0); group.add(brooch);
  const broochTrim = new THREE.Mesh(new THREE.BoxGeometry(ribW + 0.30, 0.07, 0.23), matBright); broochTrim.position.set(0, topY + ribH + 0.08, 0.01); group.add(broochTrim);
  [-1, 1].forEach((side) => {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.24, 14), matBright);
    cap.rotation.x = Math.PI / 2; cap.position.set(side * (ribW / 2 + 0.20), topY + ribH + 0.08, 0); group.add(cap);
  });
  if (rarityKey === 'rare') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(ribW + 0.08, 0.16, 0.15), matBright); bar.position.set(0, topY + ribH * 0.52, 0.02); group.add(bar);
  } else if (rarityKey === 'epic') {
    const pinStar = createFacetedStarMesh(5, 0.26, 0.11, 0.075, matBright, 0.095, Math.PI / 2); pinStar.position.y = topY + ribH * 0.54; group.add(pinStar);
  } else if (rarityKey === 'legendary') {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(ribW + 0.10, 0.17, 0.16), matMetal); bar.position.set(0, topY + ribH * 0.54, 0.02); group.add(bar);
    const pinStar = createFacetedStarMesh(5, 0.28, 0.12, 0.085, matBright, 0.12, Math.PI / 2); pinStar.position.y = topY + ribH * 0.54; group.add(pinStar);
    [-0.52, 0.52].forEach((ox) => {
      const pip = createFacetedStarMesh(5, 0.15, 0.065, 0.055, matAccent, 0.115, Math.PI / 2); pip.position.set(ox, topY + ribH * 0.54, 0.115); group.add(pip);
    });
  }
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.15, 0.16), matMetal); clasp.position.set(0, topY + 0.04, 0); group.add(clasp);
  const bail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.18, 12), matBright); bail.position.set(0, topY - 0.06, 0); group.add(bail);
  const jumpRing = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.048, 12, 24), matBright); jumpRing.position.set(0, topY - 0.16, 0); group.add(jumpRing);
  return group;
}

function createBadge3D(badgeId, fallbackRarity = 'common', opts = {}) {
  const badge = getStudioBadge(badgeId, fallbackRarity);
  const t = BADGE_RARITY_THEMES[badge.rarity] || BADGE_RARITY_THEMES.common;
  const badgeIdx = Math.max(1, STUDIO_BADGES_LIST.findIndex((b) => b.id === badge.id) + 1);
  const primitives = getBadgeGlyphPrimitives(badge.id);
  const showRibbon = t.hasRibbon && opts.ribbon !== false;
  const ex = opts.exploded ? 1 : 0;

  const medalRoot = new THREE.Group();
  const chassisGroup = new THREE.Group();
  const enamelGroup = new THREE.Group();
  const glyphGroup = new THREE.Group();
  const ribbonGroup = new THREE.Group();

  const brushedBump = getBrushedMetalBump();
  const guillocheBump = getGuillocheBump();

  const matMetal = new THREE.MeshStandardMaterial({ color: t.metalColor, metalness: 0.90, roughness: 0.24, bumpMap: brushedBump, bumpScale: 0.012 });
  const matMetalBright = new THREE.MeshStandardMaterial({ color: t.glyph3D, metalness: 0.94, roughness: 0.16, bumpMap: brushedBump, bumpScale: 0.008 });
  const matAccent = new THREE.MeshStandardMaterial({ color: t.accent3D, metalness: 0.88, roughness: 0.20, bumpMap: brushedBump, bumpScale: 0.01 });
  const matEnamel = new THREE.MeshStandardMaterial({ color: t.enamel3D, metalness: 0.30, roughness: 0.26, bumpMap: guillocheBump, bumpScale: 0.016 });

  let glyphScale = 0.034, glyphBaseZ = 0.19, ribbonAttachY = 1.38, backplateRadius = 0.92, backplateZ = -0.105;

  function addMottoRing(rIn, rOut, zPos) {
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(rIn, rOut, 64),
      new THREE.MeshStandardMaterial({ map: getMottoRingTexture(badge, t), metalness: 0.45, roughness: 0.34 })
    );
    ringMesh.position.z = zPos;
    enamelGroup.add(ringMesh);
  }

  if (t.chassis === 'clasp') {
    glyphScale = 0.036; glyphBaseZ = 0.21; ribbonAttachY = 1.08; backplateRadius = 0.78; backplateZ = -0.14;
    chassisGroup.add(createPolygonMesh([[8,12],[56,12],[60,18],[60,46],[56,52],[8,52],[4,46],[4,18]], 0.22, 0.042, matMetal, -0.12, 0.048));
    chassisGroup.add(createPolygonMesh([[10,14.5],[54,14.5],[57.5,19.5],[57.5,44.5],[54,49.5],[10,49.5],[6.5,44.5],[6.5,19.5]], 0.07, 0.015, matMetalBright, 0.08, 0.048));
    enamelGroup.add(createPolygonMesh([[12.5,17],[51.5,17],[54.5,21.5],[54.5,42.5],[51.5,47],[12.5,47],[9.5,42.5],[9.5,21.5]], 0.08, 0.014, matEnamel, 0.11, 0.048));
    [[-1.06, 0.65], [1.06, 0.65], [-1.06, -0.65], [1.06, -0.65]].forEach(([rx, ry]) => {
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.11, 6), matMetalBright);
      bolt.rotation.x = Math.PI / 2; bolt.position.set(rx, ry, 0.17); chassisGroup.add(bolt);
    });
    [-1, 1].forEach((side) => {
      for (let k = -2; k <= 2; k++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.045, 0.16), matMetalBright);
        rib.position.set(side * 1.36, k * 0.15, 0.0); chassisGroup.add(rib);
      }
    });
    const plateMat = new THREE.MeshStandardMaterial({ map: getBarLabelTexture(badge.motto, t), metalness: 0.62, roughness: 0.30 });
    const plateMesh = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.26, 0.12), [matMetal, matMetal, matMetal, matMetal, plateMat, matMetal]);
    plateMesh.position.set(0, -0.96, 0.16); chassisGroup.add(plateMesh);
  } else if (t.chassis === 'citation') {
    glyphScale = 0.032; glyphBaseZ = 0.21; ribbonAttachY = 1.42; backplateRadius = 1.18; backplateZ = -0.105;
    const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.40, 0.19, 64), matMetal); baseDisc.rotation.x = Math.PI / 2; chassisGroup.add(baseDisc);
    chassisGroup.add(createBeadedRim(1.32, 1.32, 44, 0.042, matMetalBright, 0.095));
    const rimRing = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.045, 12, 56), matMetalBright); rimRing.position.z = 0.095; chassisGroup.add(rimRing);
    chassisGroup.add(create3DWreath(1.13, 1.13, 9, matMetalBright, 0.085, matAccent));
    const enamelDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.09, 48), matEnamel); enamelDisc.rotation.x = Math.PI / 2; enamelDisc.position.z = 0.11; enamelGroup.add(enamelDisc);
    addMottoRing(0.75, 0.94, 0.158);
    const innerBezel = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.03, 10, 48), matAccent); innerBezel.position.z = 0.16; enamelGroup.add(innerBezel);
  } else if (t.chassis === 'cross') {
    glyphScale = 0.029; glyphBaseZ = 0.24; ribbonAttachY = 1.48; backplateRadius = 0.82; backplateZ = -0.11;
    chassisGroup.add(create3DCrossedBarrels(3.05, Math.PI / 4, matMetal, -0.075, matMetalBright));
    chassisGroup.add(createPolygonMesh([[22,4],[42,4],[38,26],[60,22],[60,42],[38,38],[42,60],[22,60],[26,38],[4,42],[4,22],[26,26]], 0.18, 0.038, matMetal, -0.08, 0.048));
    chassisGroup.add(createPolygonMesh([[23.5,6],[40.5,6],[37.2,26.8],[58,23.5],[58,40.5],[37.2,37.2],[40.5,58],[23.5,58],[26.8,37.2],[6,40.5],[6,23.5],[26.8,26.8]], 0.07, 0.015, matMetalBright, 0.07, 0.048));
    enamelGroup.add(createPolygonMesh([[25,8],[39,8],[36.2,27.8],[56,25],[56,39],[36.2,36.2],[39,56],[25,56],[27.8,36.2],[8,39],[8,25],[27.8,27.8]], 0.06, 0.012, matEnamel, 0.105, 0.048));
    [[0, 1.06], [0, -1.06], [1.06, 0], [-1.06, 0]].forEach(([sx, sy]) => {
      const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), matAccent); stud.position.set(sx, sy, 0.18); enamelGroup.add(stud);
    });
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.93, 0.16, 44), matMetalBright); boss.rotation.x = Math.PI / 2; boss.position.z = 0.13; chassisGroup.add(boss);
    chassisGroup.add(createBeadedRim(0.86, 0.86, 32, 0.032, matMetalBright, 0.21));
    const coreDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.80, 0.80, 0.07, 44), matEnamel); coreDisc.rotation.x = Math.PI / 2; coreDisc.position.z = 0.18; enamelGroup.add(coreDisc);
    addMottoRing(0.62, 0.79, 0.218);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 10, 40), matAccent); innerRing.position.z = 0.22; enamelGroup.add(innerRing);
  } else if (t.chassis === 'star') {
    glyphScale = 0.030; glyphBaseZ = 0.25; ribbonAttachY = 1.60; backplateRadius = 0.94; backplateZ = -0.11;
    chassisGroup.add(createFacetedStarMesh(8, 1.38, 0.74, 0.17, matAccent, -0.05, Math.PI / 2 + Math.PI / 8));
    chassisGroup.add(createFacetedStarMesh(8, 1.60, 0.86, 0.24, matMetal, 0.0, Math.PI / 2));
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 4, pip = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), matMetalBright);
      pip.position.set(Math.cos(a) * 1.24, Math.sin(a) * 1.24, 0.10); chassisGroup.add(pip);
    }
    const bossRing = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.08, 0.17, 48), matMetal); bossRing.rotation.x = Math.PI / 2; bossRing.position.z = 0.11; chassisGroup.add(bossRing);
    chassisGroup.add(create3DWreath(0.94, 0.94, 8, matMetalBright, 0.16, matAccent));
    const enamelCore = new THREE.Mesh(new THREE.CylinderGeometry(0.81, 0.81, 0.08, 44), matEnamel); enamelCore.rotation.x = Math.PI / 2; enamelCore.position.z = 0.19; enamelGroup.add(enamelCore);
    addMottoRing(0.63, 0.80, 0.233);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.028, 10, 44), matAccent); bezel.position.z = 0.235; enamelGroup.add(bezel);
  } else if (t.chassis === 'sovereign') {
    glyphScale = 0.030; glyphBaseZ = 0.26; ribbonAttachY = 1.88; backplateRadius = 0.98; backplateZ = -0.12;
    chassisGroup.add(create3DCrossedBarrels(3.18, Math.PI / 4, matMetal, -0.12, matMetalBright));
    chassisGroup.add(create3DFeatheredWings(0.88, 1.0, matMetal, matMetalBright, -0.09));
    chassisGroup.add(createFacetedStarMesh(12, 1.36, 0.88, 0.16, matAccent, -0.05, Math.PI / 2 + Math.PI / 12));
    chassisGroup.add(createFacetedStarMesh(12, 1.54, 0.96, 0.26, matMetal, 0.0, Math.PI / 2));
    chassisGroup.add(create3DCommandCrown(matMetal, matMetalBright, matAccent, 1.44, 0.02));
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(1.03, 1.09, 0.17, 48), matMetal); boss.rotation.x = Math.PI / 2; boss.position.z = 0.12; chassisGroup.add(boss);
    chassisGroup.add(create3DWreath(0.95, 0.95, 9, matMetalBright, 0.17, matAccent));
    chassisGroup.add(createBeadedRim(0.84, 0.84, 36, 0.028, matMetalBright, 0.22));
    const enamelCore = new THREE.Mesh(new THREE.CylinderGeometry(0.81, 0.81, 0.08, 44), matEnamel); enamelCore.rotation.x = Math.PI / 2; enamelCore.position.z = 0.20; enamelGroup.add(enamelCore);
    addMottoRing(0.63, 0.80, 0.243);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.03, 10, 44), matMetalBright); bezel.position.z = 0.245; enamelGroup.add(bezel);
  } else {
    glyphScale = 0.036; glyphBaseZ = 0.22; backplateRadius = 0.96; backplateZ = -0.095;
    const barLabelMap = { m_bronze: 'CLASS III', m_silver: 'CLASS II', m_gold: 'CLASS I', m_legend: 'LEGEND' };
    if (t.chassis === 'm_silver' || t.chassis === 'm_gold' || t.chassis === 'm_legend') chassisGroup.add(create3DCrossedBarrels(3.45, 0.68, matMetal, -0.10, matMetalBright));
    if (t.chassis === 'm_gold') chassisGroup.add(createFacetedStarMesh(8, 1.76, 1.06, 0.19, matAccent, -0.06, Math.PI / 2));
    if (t.chassis === 'm_legend') {
      chassisGroup.add(create3DFeatheredWings(0.94, 1.05, matMetal, matMetalBright, -0.11));
      chassisGroup.add(createFacetedStarMesh(12, 1.70, 1.06, 0.22, matMetal, -0.05, Math.PI / 2));
      chassisGroup.add(create3DCommandCrown(matMetal, matMetalBright, matAccent, 1.54, 0.04));
    }
    const ovalOuter = new THREE.Shape(); ovalOuter.absellipse(0, 0, 1.32, 1.56, 0, Math.PI * 2, false, 0);
    const ovalMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(ovalOuter, { depth: 0.17, bevelEnabled: true, bevelThickness: 0.038, bevelSize: 0.032, bevelSegments: 2 }), matMetal);
    ovalMesh.position.z = -0.06; chassisGroup.add(ovalMesh);
    chassisGroup.add(create3DWreath(1.16, 1.38, 10, matMetalBright, 0.12, matAccent));
    chassisGroup.add(createBeadedRim(0.98, 1.22, 42, 0.032, matMetalBright, 0.195));
    const ovalInner = new THREE.Shape(); ovalInner.absellipse(0, 0, 0.95, 1.19, 0, Math.PI * 2, false, 0);
    const enamelMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(ovalInner, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.016, bevelSegments: 2 }), matEnamel);
    enamelMesh.position.z = 0.115; enamelGroup.add(enamelMesh);
    const barW = t.chassis === 'm_legend' ? 1.48 : 1.24;
    const barFrontMat = new THREE.MeshStandardMaterial({ map: getBarLabelTexture(barLabelMap[t.chassis] || 'CLASS I', t), metalness: 0.70, roughness: 0.25 });
    const barMesh = new THREE.Mesh(new THREE.BoxGeometry(barW, 0.34, 0.20), [matMetal, matMetal, matMetal, matMetal, barFrontMat, matMetal]);
    barMesh.position.set(0, -1.44, 0.16); chassisGroup.add(barMesh);
  }

  const backDisc = new THREE.Mesh(
    new THREE.CircleGeometry(backplateRadius, 48),
    new THREE.MeshStandardMaterial({ map: getBackplateTexture(badge, t, badgeIdx), metalness: 0.78, roughness: 0.32, bumpMap: brushedBump, bumpScale: 0.008 })
  );
  backDisc.rotation.y = Math.PI; backDisc.position.z = backplateZ; chassisGroup.add(backDisc);

  const resolveMat3D = (key) => (key === 'accent' ? matAccent : (key === 'dark' ? matEnamel : matMetalBright));
  primitives.forEach((p, idx) => {
    const zLayer = glyphBaseZ + (p.fill === 'dark' || p.color === 'dark' ? 0.055 : idx * 0.005);
    if (p.type === 'poly') glyphGroup.add(createPolygonMesh(p.pts, 0.10, 0.016, resolveMat3D(p.fill), zLayer, glyphScale));
    else if (p.type === 'line') glyphGroup.add(createBarMesh(p.x1, p.y1, p.x2, p.y2, p.w || 2.0, 0.10, resolveMat3D(p.color || 'glyph'), zLayer, glyphScale));
    else if (p.type === 'ring') glyphGroup.add(createRingMesh(p.cx, p.cy, p.r, p.w || 2.0, 0.10, resolveMat3D(p.color || 'glyph'), zLayer, glyphScale));
    else if (p.type === 'disc') glyphGroup.add(createDiscMesh(p.cx, p.cy, p.r, 0.11, resolveMat3D(p.color || 'glyph'), zLayer, glyphScale));
  });

  const yShift = showRibbon ? -0.74 : 0;
  chassisGroup.position.set(0, yShift, -0.58 * ex);
  enamelGroup.position.set(0, yShift, 0.25 * ex);
  glyphGroup.position.set(0, yShift, 0.98 * ex);
  medalRoot.add(chassisGroup, enamelGroup, glyphGroup);

  if (showRibbon) {
    ribbonGroup.add(create3DRibbonAssembly(badge.rarity, t, matMetal, matMetalBright, matAccent, yShift + ribbonAttachY));
    ribbonGroup.position.set(0, 0.72 * ex, -0.25 * ex);
    medalRoot.add(ribbonGroup);
  }
  return medalRoot;
}

/* ============================================================================
 * 4. SHARED INTERACTIVE 3D AWARD INSPECTOR (BADGE OR RANK SLIDE)
 * ============================================================================ */
let _inspectorState = null;

export function unmountAwardInspector3D() {
  if (!_inspectorState) return;
  if (_inspectorState.raf) cancelAnimationFrame(_inspectorState.raf);
  if (_inspectorState.cleanup) _inspectorState.cleanup();
  disposeObject3D(_inspectorState.model);
  _inspectorState = null;
}

export function mountAwardInspector3D(canvas, kind, id, opts = {}) {
  unmountAwardInspector3D();
  if (!canvas) return;
  const renderer = getSharedAwardsRenderer();
  const scene = new THREE.Scene();
  const env = getStudioEnv(renderer);
  if (env) scene.environment = env;

  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  cam.position.set(0, 0.1, kind === 'rank' ? 4.8 : 6.4);

  const key = new THREE.DirectionalLight(0xfff6e5, 2.3);
  key.position.set(3.2, 4.4, 5.2);
  const fill = new THREE.DirectionalLight(0x9fc6ff, 1.15);
  fill.position.set(-4.0, -1.5, 3.6);
  const rim = new THREE.DirectionalLight(0xffcf77, 1.1);
  rim.position.set(0, 2.2, -5.0);
  scene.add(new THREE.AmbientLight(0xffffff, 0.48), key, fill, rim);

  const st = {
    canvas,
    scene,
    cam,
    kind,
    id,
    rarity: opts.rarity || 'Common',
    exploded: !!opts.exploded,
    ribbon: opts.ribbon !== false,
    autoSpin: opts.autoSpin !== false,
    rotX: 0.10,
    rotY: -0.25,
    zoom: kind === 'rank' ? 4.8 : 6.4,
    model: null,
    raf: 0,
    cleanup: null
  };

  const rebuild = () => {
    if (st.model) {
      scene.remove(st.model);
      disposeObject3D(st.model);
    }
    st.model = st.kind === 'rank'
      ? buildRankSlide3D(st.id, st.exploded)
      : createBadge3D(st.id, st.rarity, { exploded: st.exploded, ribbon: st.ribbon });
    scene.add(st.model);
  };
  st.rebuild = rebuild;
  rebuild();

  let dragging = false;
  let lastX = 0, lastY = 0;
  const onDown = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; };
  const onMove = (e) => {
    if (!dragging) return;
    st.rotY += (e.clientX - lastX) * 0.013;
    st.rotX = Math.max(-1.1, Math.min(1.1, st.rotX + (e.clientY - lastY) * 0.011));
    lastX = e.clientX; lastY = e.clientY;
  };
  const onUp = () => { dragging = false; };
  const onWheel = (e) => {
    e.preventDefault();
    st.zoom = Math.max(2.6, Math.min(8.5, st.zoom + Math.sign(e.deltaY) * 0.35));
  };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  st.cleanup = () => {
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('wheel', onWheel);
  };

  _inspectorState = st;
  const ctx2d = canvas.getContext('2d');
  let lastTs = performance.now();

  const tick = (now) => {
    if (_inspectorState !== st) return;
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    if (st.autoSpin && !dragging) st.rotY += dt * 0.72;

    if (st.model) {
      st.model.rotation.set(st.rotX, st.rotY, 0);
    }
    st.cam.position.z += (st.zoom - st.cam.position.z) * 0.15;

    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || 420));
    const h = Math.max(200, Math.round(rect.height || 420));
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      canvas.width = Math.round(w * pr);
      canvas.height = Math.round(h * pr);
    }
    st.cam.aspect = w / h;
    st.cam.updateProjectionMatrix();

    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(st.scene, st.cam);

    if (ctx2d) {
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      ctx2d.drawImage(renderer.domElement, 0, 0, canvas.width, canvas.height);
    }
    st.raf = requestAnimationFrame(tick);
  };
  st.raf = requestAnimationFrame(tick);
}

export function updateAwardInspector3D(opts = {}) {
  if (!_inspectorState) return;
  let needRebuild = false;
  if (typeof opts.autoSpin === 'boolean') _inspectorState.autoSpin = opts.autoSpin;
  if (typeof opts.exploded === 'boolean' && opts.exploded !== _inspectorState.exploded) {
    _inspectorState.exploded = opts.exploded;
    needRebuild = true;
  }
  if (typeof opts.ribbon === 'boolean' && opts.ribbon !== _inspectorState.ribbon) {
    _inspectorState.ribbon = opts.ribbon;
    needRebuild = true;
  }
  if (opts.resetView) {
    _inspectorState.rotX = 0.10;
    _inspectorState.rotY = -0.25;
    _inspectorState.zoom = _inspectorState.kind === 'rank' ? 4.8 : 5.4;
  }
  if (needRebuild && _inspectorState.rebuild) _inspectorState.rebuild();
}
