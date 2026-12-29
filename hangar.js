/* ==========================================================================
   Battle of Armour — Forest Armored Field Camp & Hangar Environment Module
   ========================================================================== */
export function createHangarEnvironment(ctx) {
  const {
    THREE,
    mergeGeometries,
    ProceduralPBRCache,
    FractalTreeBuilder,
    atmosphereRefs,
    getCachedTankTex,
    invalidateHangarShadow,
    getSceneryTier
  } = ctx;

    function createConcreteTexture() {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#383838';
      ctx.fillRect(0, 0, 512, 512);

      // Subtle aggregate grain & oil patches
      for (let i = 0; i < 4200; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const v = 42 + Math.floor(Math.random() * 28);
        ctx.fillStyle = `rgba(${v}, ${v}, ${v - 2}, 0.35)`;
        ctx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
      }
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const r = 18 + Math.random() * 44;
        const g = ctx.createRadialGradient(x, y, 2, x, y, r);
        g.addColorStop(0, 'rgba(18, 17, 16, 0.34)');
        g.addColorStop(1, 'rgba(18, 17, 16, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Slab expansion seams
      ctx.strokeStyle = 'rgba(18, 18, 18, 0.55)';
      ctx.lineWidth = 2;
      for (let p = 0; p <= 512; p += 128) {
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(7, 7);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    function createTurntableTexture() {
      return getCachedTankTex('hangar_turntable_tex', () => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 512;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#25282c';
      ctx.fillRect(0, 0, 512, 512);

      // Brushed metal concentric ring
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 2;
      for (let r = 40; r < 245; r += 18) {
        ctx.beginPath();
        ctx.arc(256, 256, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Yellow/black industrial caution rim
      ctx.save();
      ctx.translate(256, 256);
      for (let a = 0; a < 48; a++) {
        ctx.rotate((Math.PI * 2) / 48);
        ctx.fillStyle = a % 2 === 0 ? '#d98c16' : '#1b1d20';
        ctx.fillRect(-16, 224, 32, 20);
      }
      ctx.restore();

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
      });
    }

    function createSteelGrainTexture() {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 1600; i++) {
        const v = 105 + Math.floor(Math.random() * 48);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 7, 1.5);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(3, 3);
      return tex;
    }

    function createSunbeamTexture() {
      return getCachedTankTex('hangar_sunbeam_tex', () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext('2d');
      const hGrad = ctx.createLinearGradient(0, 0, 256, 0);
      hGrad.addColorStop(0.0, 'rgba(255, 214, 150, 0)');
      hGrad.addColorStop(0.28, 'rgba(255, 214, 150, 0.45)');
      hGrad.addColorStop(0.5, 'rgba(255, 224, 175, 0.85)');
      hGrad.addColorStop(0.72, 'rgba(255, 214, 150, 0.45)');
      hGrad.addColorStop(1.0, 'rgba(255, 214, 150, 0)');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, 256, 256);

      ctx.globalCompositeOperation = 'destination-in';
      const vGrad = ctx.createLinearGradient(0, 0, 0, 256);
      vGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
      vGrad.addColorStop(0.2, 'rgba(0,0,0,0.85)');
      vGrad.addColorStop(0.8, 'rgba(0,0,0,0.5)');
      vGrad.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, 256, 256);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
      });
    }

    function createDustTexture() {
      return getCachedTankTex('hangar_dust_tex', () => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
      g.addColorStop(0, 'rgba(255, 236, 195, 1)');
      g.addColorStop(0.4, 'rgba(255, 224, 165, 0.45)');
      g.addColorStop(1, 'rgba(255, 224, 165, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
      });
    }


  const armorBumpMap = createSteelGrainTexture();

    function createMotorpoolPadTexture() {
      return getCachedTankTex('hangar_motorpool_pad_tex', () => {
        const sz = 512;
        const c = document.createElement('canvas');
        c.width = sz; c.height = sz;
        const ctx = c.getContext('2d');
        // Weathered field concrete base
        ctx.fillStyle = '#5c5e58';
        ctx.fillRect(0, 0, sz, sz);
        // Subtle mottled gravel / aggregate grain
        let seed = 13371;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        for (let i = 0; i < 4200; i++) {
          const x = rnd() * sz, y = rnd() * sz;
          const v = 72 + Math.floor(rnd() * 38);
          ctx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.22)`;
          ctx.fillRect(x, y, 2 + rnd() * 3, 2 + rnd() * 3);
        }
        // Hexagonal / slab concrete expansion joints
        ctx.strokeStyle = 'rgba(26, 28, 25, 0.42)';
        ctx.lineWidth = 2;
        const step = 64;
        for (let p = 0; p <= sz; p += step) {
          ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, sz); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(sz, p); ctx.stroke();
        }
        // Dark oil stains around central bay
        for (const [ox, oy, or] of [[256, 232, 54], [210, 290, 34], [308, 276, 38], [262, 170, 28]]) {
          const g = ctx.createRadialGradient(ox, oy, 4, ox, oy, or);
          g.addColorStop(0, 'rgba(18, 17, 15, 0.48)');
          g.addColorStop(0.65, 'rgba(24, 22, 18, 0.22)');
          g.addColorStop(1, 'rgba(24, 22, 18, 0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(ox, oy, or, 0, Math.PI * 2); ctx.fill();
        }
        // Muddy tank track ruts leading into the bay along Z
        ctx.fillStyle = 'rgba(66, 52, 34, 0.34)';
        ctx.fillRect(194, 0, 32, sz);
        ctx.fillRect(286, 0, 32, sz);
        for (let y = 0; y < sz; y += 12) {
          ctx.fillStyle = 'rgba(46, 36, 22, 0.28)';
          ctx.fillRect(196, y, 28, 5);
          ctx.fillRect(288, y, 28, 5);
        }
        // Painted amber safety hazard perimeter border
        ctx.strokeStyle = '#d48d18';
        ctx.lineWidth = 8;
        ctx.strokeRect(22, 22, sz - 44, sz - 44);
        ctx.strokeStyle = 'rgba(22, 24, 20, 0.65)';
        ctx.setLineDash([14, 14]);
        ctx.strokeRect(22, 22, sz - 44, sz - 44);
        ctx.setLineDash([]);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        return tex;
      });
    }

    function createMarstonPspTexture() {
      return getCachedTankTex('hangar_marston_psp_tex', () => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 128;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#474c48';
        ctx.fillRect(0, 0, 256, 128);
        // Corrugated steel ribs
        for (let y = 0; y < 128; y += 16) {
          ctx.fillStyle = '#5a605b';
          ctx.fillRect(0, y, 256, 5);
          ctx.fillStyle = '#313532';
          ctx.fillRect(0, y + 11, 256, 4);
        }
        // Stamped PSP drainage perforations
        ctx.fillStyle = '#232620';
        for (let y = 8; y < 128; y += 32) {
          for (let x = 16; x < 256; x += 32) {
            ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
          }
        }
        // Muddy rust dust tint
        ctx.fillStyle = 'rgba(92, 68, 42, 0.18)';
        ctx.fillRect(0, 0, 256, 128);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 1);
        return tex;
      });
    }

    function createCampCamoNetTexture() {
      return getCachedTankTex('hangar_camo_net_tex', () => {
        const sz = 256;
        const c = document.createElement('canvas');
        c.width = sz; c.height = sz;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, sz, sz);
        let seed = 90210;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        // Fine net mesh cords
        ctx.strokeStyle = 'rgba(56, 66, 44, 0.65)';
        ctx.lineWidth = 1.5;
        for (let p = 0; p <= sz; p += 16) {
          ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, sz); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(sz, p); ctx.stroke();
        }
        // Scalloped olive/khaki/forest-brown camo leaf patches
        const cols = ['#4b5a36', '#3d4a2d', '#636d45', '#524933', '#334026'];
        for (let i = 0; i < 420; i++) {
          ctx.fillStyle = cols[Math.floor(rnd() * cols.length)];
          const x = rnd() * sz, y = rnd() * sz;
          const rw = 8 + rnd() * 14, rh = 5 + rnd() * 9;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(rnd() * Math.PI);
          ctx.beginPath();
          ctx.ellipse(0, 0, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(3, 2);
        return tex;
      });
    }

    function createHescoCageTexture() {
      return getCachedTankTex('hangar_hesco_cage_tex', () => {
        const sz = 256;
        const c = document.createElement('canvas');
        c.width = sz; c.height = sz;
        const ctx = c.getContext('2d');
        // Tan geotextile earth-filled bag backing
        ctx.fillStyle = '#9a8a6b';
        ctx.fillRect(0, 0, sz, sz);
        let seed = 44211;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        for (let i = 0; i < 1800; i++) {
          const v = Math.floor((rnd() - 0.5) * 28);
          ctx.fillStyle = `rgba(${145 + v},${130 + v},${100 + v},0.28)`;
          ctx.fillRect(rnd() * sz, rnd() * sz, 2 + rnd() * 4, 2 + rnd() * 4);
        }
        // Subtle horizontal earth bulge shading
        const g = ctx.createLinearGradient(0, 0, 0, sz);
        g.addColorStop(0, 'rgba(30,24,18,0.22)');
        g.addColorStop(0.5, 'rgba(255,245,220,0.06)');
        g.addColorStop(1, 'rgba(25,20,14,0.34)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, sz, sz);
        // Galvanized welded steel wire mesh grid
        ctx.strokeStyle = 'rgba(186, 194, 200, 0.72)';
        ctx.lineWidth = 2;
        for (let p = 0; p <= sz; p += 32) {
          ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, sz); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(sz, p); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(40, 44, 48, 0.45)';
        ctx.lineWidth = 1;
        for (let p = 2; p <= sz; p += 32) {
          ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, sz); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(sz, p); ctx.stroke();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      });
    }

    function createTentCanvasTexture() {
      return getCachedTankTex('hangar_tent_canvas_tex', () => {
        const sz = 256;
        const c = document.createElement('canvas');
        c.width = sz; c.height = sz;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#4e583d';
        ctx.fillRect(0, 0, sz, sz);
        // Canvas weave & weathered vertical panel seams
        for (let x = 0; x < sz; x += 64) {
          ctx.fillStyle = 'rgba(22, 26, 18, 0.24)';
          ctx.fillRect(x, 0, 4, sz);
          ctx.fillStyle = 'rgba(255, 255, 235, 0.06)';
          ctx.fillRect(x + 4, 0, 2, sz);
        }
        for (let y = 0; y < sz; y += 4) {
          ctx.fillStyle = y % 8 === 0 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.03)';
          ctx.fillRect(0, y, sz, 2);
        }
        // Bottom mud splash
        const mg = ctx.createLinearGradient(0, sz * 0.72, 0, sz);
        mg.addColorStop(0, 'rgba(62, 50, 34, 0)');
        mg.addColorStop(1, 'rgba(54, 42, 28, 0.45)');
        ctx.fillStyle = mg;
        ctx.fillRect(0, sz * 0.72, sz, sz * 0.28);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      });
    }

    function createAmmoCrateTexture() {
      return getCachedTankTex('hangar_ammo_crate_tex', () => {
        const sz = 256;
        const c = document.createElement('canvas');
        c.width = sz; c.height = sz;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#455138';
        ctx.fillRect(0, 0, sz, sz);
        // Timber slat planks & steel corner brackets
        ctx.strokeStyle = 'rgba(18, 22, 14, 0.55)';
        ctx.lineWidth = 3;
        for (let y = 0; y <= sz; y += 52) {
          ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(sz, y); ctx.stroke();
        }
        ctx.strokeStyle = '#262b22';
        ctx.lineWidth = 14;
        ctx.strokeRect(7, 7, sz - 14, sz - 14);
        // Stenciled yellow ordnance marking
        ctx.fillStyle = 'rgba(235, 195, 72, 0.78)';
        ctx.font = 'bold 26px monospace';
        ctx.fillText('120MM APFSDS', 32, 118);
        ctx.font = 'bold 18px monospace';
        ctx.fillText('LOT 04-B  HEAVY', 48, 152);
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      });
    }

    function applyHangarSceneryTier(tier) {
      let t = tier || 'high';
      if (t === 'med') t = 'medium';
      const tg = atmosphereRefs.tierGroups;
      if (!tg) return;
      if (tg.mediumClutter) tg.mediumClutter.visible = (t !== 'extra_low' && t !== 'low');
      if (tg.highDetails) tg.highDetails.visible = (t === 'high' || t === 'ultra');
      if (tg.denseFoliage) tg.denseFoliage.visible = (t === 'high' || t === 'ultra');
      if (atmosphereRefs.campSmoke) atmosphereRefs.campSmoke.visible = (t !== 'extra_low');
      if (typeof invalidateHangarShadow === 'function') invalidateHangarShadow();
    }

    function buildDefaultSunlitHangar() {
      const group = new THREE.Group();
      group.name = 'DefaultSunlitHangar';
      atmosphereRefs.sunbeams = [];
      atmosphereRefs.swayFoliage = [];

      const mediumClutter = new THREE.Group();
      mediumClutter.name = 'HangarMediumClutter';
      const highDetails = new THREE.Group();
      highDetails.name = 'HangarHighDetails';
      const denseFoliage = new THREE.Group();
      denseFoliage.name = 'HangarDenseFoliage';
      group.add(mediumClutter, highDetails, denseFoliage);
      atmosphereRefs.tierGroups = { mediumClutter, highDetails, denseFoliage };

      // Deterministic PRNG so the camp layout is always crisp & reproducible
      let campSeed = 773419;
      const rand = () => ((campSeed = (campSeed * 16807) % 2147483647) - 1) / 2147483646;

      // Shared PBR Materials (Minimal draw calls & shared GPU state)
      const padMat = new THREE.MeshStandardMaterial({
        map: createMotorpoolPadTexture(),
        roughness: 0.90,
        metalness: 0.08
      });
      const pspMat = new THREE.MeshStandardMaterial({
        map: createMarstonPspTexture(),
        roughness: 0.64,
        metalness: 0.62
      });
      const darkSteelMat = new THREE.MeshStandardMaterial({
        color: 0x262c33,
        roughness: 0.54,
        metalness: 0.74,
        bumpMap: armorBumpMap,
        bumpScale: 0.008
      });
      const steelLightMat = new THREE.MeshStandardMaterial({
        color: 0x525b66,
        roughness: 0.46,
        metalness: 0.68
      });
      const concreteBarrierMat = new THREE.MeshStandardMaterial({
        color: 0x767872,
        roughness: 0.93,
        metalness: 0.04
      });
      const oliveMetalMat = new THREE.MeshStandardMaterial({
        map: createAmmoCrateTexture(),
        roughness: 0.78,
        metalness: 0.20
      });
      const tentCanvasMat = new THREE.MeshStandardMaterial({
        map: createTentCanvasTexture(),
        roughness: 0.94,
        metalness: 0.02,
        side: THREE.DoubleSide
      });
      const hescoMat = new THREE.MeshStandardMaterial({
        map: createHescoCageTexture(),
        roughness: 0.90,
        metalness: 0.14
      });
      const sandbagMat = new THREE.MeshStandardMaterial({
        color: 0x9c8d6d,
        roughness: 0.96,
        metalness: 0.02
      });
      const woodMat = new THREE.MeshStandardMaterial({
        color: 0x6f5539,
        roughness: 0.90,
        metalness: 0.04
      });
      const rubberMat = new THREE.MeshStandardMaterial({
        color: 0x1e2124,
        roughness: 0.88,
        metalness: 0.08
      });
      const rustDrumMat = new THREE.MeshStandardMaterial({
        color: 0x7d3b23,
        roughness: 0.68,
        metalness: 0.42
      });
      const warningYellowMat = new THREE.MeshStandardMaterial({
        color: 0xd99018,
        roughness: 0.48,
        metalness: 0.28
      });
      const redCabinetMat = new THREE.MeshStandardMaterial({
        color: 0x942c24,
        roughness: 0.46,
        metalness: 0.48
      });
      const oxyGreenMat = new THREE.MeshStandardMaterial({
        color: 0x265c3a,
        roughness: 0.42,
        metalness: 0.56
      });
      const lampGlowMat = new THREE.MeshStandardMaterial({
        color: 0xfff3d4,
        emissive: 0xffd27d,
        emissiveIntensity: 2.3,
        roughness: 0.2
      });
      const tentInteriorMat = new THREE.MeshStandardMaterial({
        color: 0x1c2019,
        roughness: 0.96,
        metalness: 0.02
      });
      const ledAmberMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.8,
        roughness: 0.25
      });
      const rockMat = new THREE.MeshStandardMaterial({
        color: 0x5c605a,
        roughness: 0.94,
        metalness: 0.04
      });
      const pineBarkMat = new THREE.MeshStandardMaterial({
        color: 0x4a3829,
        roughness: 0.95,
        metalness: 0.02
      });
      const birchBarkMat = new THREE.MeshStandardMaterial({
        color: 0xc8c3b8,
        roughness: 0.88,
        metalness: 0.02
      });
      const pineFoliageMat = new THREE.MeshStandardMaterial({
        color: 0x2f4d2d,
        roughness: 0.90,
        metalness: 0.02
      });
      const spruceFoliageMat = new THREE.MeshStandardMaterial({
        color: 0x243f29,
        roughness: 0.90,
        metalness: 0.02
      });
      const birchFoliageMat = new THREE.MeshStandardMaterial({
        color: 0x5d7a36,
        roughness: 0.88,
        metalness: 0.02
      });
      const bushMat = new THREE.MeshStandardMaterial({
        color: 0x3b592c,
        roughness: 0.92,
        metalness: 0.02
      });
      const grassMat = new THREE.MeshStandardMaterial({
        color: 0x4d6b32,
        roughness: 0.92,
        metalness: 0.02,
        side: THREE.DoubleSide
      });

      // Helper for gently rising 360° forest clearing terrain height
      function getClearingHeight(x, z) {
        const r = Math.hypot(x, z);
        if (r <= 19.5) return -0.08;
        // Keep dirt supply roads slightly recessed along +Z/-Z and +X
        const roadZ = Math.abs(x - Math.sin(z * 0.045) * 6.5) < 4.4 && z < -18;
        const roadE = Math.abs(z - Math.cos(x * 0.05) * 4.5) < 3.8 && x > 18;
        const t = THREE.MathUtils.smoothstep(r, 19.5, 118.0);
        const h1 = Math.sin(x * 0.055 + 0.4) * Math.cos(z * 0.048 - 0.3) * 4.8;
        const h2 = Math.sin(x * 0.11 - z * 0.09) * 2.1;
        let h = -0.08 + t * (8.5 + h1 + h2);
        if (roadZ || roadE) h *= 0.38;
        return Math.max(-0.08, h);
      }

      // =========================================================================
      // 1. 360° SUNLIT FOREST SKY DOME & UNEVEN FOREST CLEARING TERRAIN (28m–140m)
      // =========================================================================
      const outdoorSkyMat = new THREE.ShaderMaterial({
        depthWrite: false,
        fog: false,
        side: THREE.BackSide,
        uniforms: {
          uTime: { value: 0 },
          uTop: { value: new THREE.Color(0x3a6fa8) },
          uHorizon: { value: new THREE.Color(0xdbe3e8) },
          uSunDir: { value: new THREE.Vector3(16, 19.5, 13).normalize() }
        },
        vertexShader: `
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform vec3 uTop;
          uniform vec3 uHorizon;
          uniform vec3 uSunDir;
          varying vec3 vWorldDir;
          float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
          float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
          float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<3;i++){v+=a*vn(p);p*=2.05;a*=0.5;}return v;}
          void main() {
            vec3 d = normalize(vWorldDir);
            float h = clamp(d.y, 0.0, 1.0);
            vec3 sky = mix(uHorizon, uTop, pow(h, 0.58));
            float sunDot = max(0.0, dot(d, normalize(uSunDir)));
            sky += vec3(1.0, 0.88, 0.68) * (pow(sunDot, 14.0) * 0.35 + pow(sunDot, 160.0) * 0.95);
            if (d.y > 0.02) {
              vec2 cuv = d.xz / (d.y + 0.24) * 1.45 + vec2(uTime * 0.012, uTime * 0.004);
              float cl = fbm(cuv);
              float cm = smoothstep(0.50, 0.82, cl) * smoothstep(0.03, 0.34, d.y);
              vec3 clCol = mix(vec3(0.92, 0.93, 0.94), vec3(1.0, 0.95, 0.86), pow(sunDot, 3.0) * 0.65);
              sky = mix(sky, clCol, cm * 0.68);
            }
            gl_FragColor = vec4(sky, 1.0);
          }
        `
      });
      const skyDome = new THREE.Mesh(new THREE.SphereGeometry(210, 28, 18), outdoorSkyMat);
      group.add(skyDome);
      atmosphereRefs.outdoorSkyMat = outdoorSkyMat;

      // Uneven 360° Forest Clearing Terrain with mossy hills & dirt supply roads
      const terrGeo = new THREE.PlaneGeometry(280, 280, 68, 68);
      terrGeo.rotateX(-Math.PI / 2);
      const tPos = terrGeo.attributes.position;
      const tCol = new Float32Array(tPos.count * 3);
      const cMoss = new THREE.Color(0x3a4a2b);
      const cGrass = new THREE.Color(0x4c5c34);
      const cDirt = new THREE.Color(0x5b4c39);
      const cMud = new THREE.Color(0x4a3e2e);
      const _tmpC = new THREE.Color();
      for (let i = 0; i < tPos.count; i++) {
        const vx = tPos.getX(i);
        const vz = tPos.getZ(i);
        const vy = getClearingHeight(vx, vz);
        tPos.setY(i, vy);
        const r = Math.hypot(vx, vz);
        const onRoadZ = Math.abs(vx - Math.sin(vz * 0.045) * 6.5) < 4.2 && vz < -10;
        const onRoadE = Math.abs(vz - Math.cos(vx * 0.05) * 4.5) < 3.6 && vx > 10;
        if (r < 17.5 || onRoadZ || onRoadE) {
          _tmpC.copy(cDirt).lerp(cMud, 0.35 + 0.3 * Math.sin(vx * 0.3 + vz * 0.25));
        } else {
          const blend = 0.5 + 0.5 * Math.sin(vx * 0.14) * Math.cos(vz * 0.14);
          _tmpC.copy(cMoss).lerp(cGrass, blend);
          if (vy > 4.5) _tmpC.multiplyScalar(0.86);
        }
        tCol[i * 3] = _tmpC.r;
        tCol[i * 3 + 1] = _tmpC.g;
        tCol[i * 3 + 2] = _tmpC.b;
      }
      terrGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 3));
      terrGeo.computeVertexNormals();
      const terrPbr = ProceduralPBRCache.getSet('terrain_forest', 'high', [18, 18]);
      const terrainMesh = new THREE.Mesh(
        terrGeo,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          map: terrPbr.map || null,
          normalMap: terrPbr.normalMap || null,
          normalScale: new THREE.Vector2(0.55, 0.55),
          roughnessMap: terrPbr.roughnessMap || null,
          roughness: 0.94,
          metalness: 0.02
        })
      );
      terrainMesh.receiveShadow = true;
      group.add(terrainMesh);

      // =========================================================================
      // 2. CENTRAL ARMORED MAINTENANCE PAD, MARSTON PSP MATTING & OPEN FIELD GANTRY
      // =========================================================================
      const motorpoolPad = new THREE.Mesh(new THREE.BoxGeometry(26.8, 0.10, 26.8), padMat);
      motorpoolPad.position.set(0, -0.095, 0);
      motorpoolPad.receiveShadow = true;
      group.add(motorpoolPad);

      // Corrugated Marston Steel Matting (PSP Planks) bordering the enlarged concrete motorpool slab
      const pspGeo = new THREE.BoxGeometry(4.0, 0.045, 0.95);
      const pspTransforms = [];
      for (let i = -3; i <= 3; i++) {
        pspTransforms.push([i * 4.1, -0.068, 13.9, 0]);
        pspTransforms.push([i * 4.1, -0.068, -13.9, 0]);
        pspTransforms.push([-13.9, -0.068, i * 4.1, Math.PI / 2]);
        pspTransforms.push([13.9, -0.068, i * 4.1, Math.PI / 2]);
      }
      const pspInst = new THREE.InstancedMesh(pspGeo, pspMat, pspTransforms.length);
      pspInst.receiveShadow = true;
      const _dum = new THREE.Object3D();
      pspTransforms.forEach(([x, y, z, ry], idx) => {
        _dum.position.set(x, y, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        pspInst.setMatrixAt(idx, _dum.matrix);
      });
      pspInst.instanceMatrix.needsUpdate = true;
      group.add(pspInst);

      // Flush vehicle turntable pad (top surface strictly at y = 0.0)
      const turntable = new THREE.Mesh(
        new THREE.CylinderGeometry(4.15, 4.35, 0.05, 64),
        new THREE.MeshStandardMaterial({
          map: createTurntableTexture(),
          roughness: 0.60,
          metalness: 0.50
        })
      );
      turntable.position.y = -0.025;
      turntable.receiveShadow = true;
      group.add(turntable);

      // Outer sunken turntable steel trim ring + 16 recessed amber bay perimeter LEDs (Instanced)
      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(4.26, 0.05, 10, 64), darkSteelMat);
      trimRing.rotation.x = Math.PI / 2;
      trimRing.position.y = -0.02;
      group.add(trimRing);

      const ledHousingInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.10, 0.03, 10), darkSteelMat, 16);
      const ledBulbInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.035, 10), ledAmberMat, 16);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        _dum.position.set(Math.cos(ang) * 4.55, -0.035, Math.sin(ang) * 4.55);
        _dum.rotation.set(0, 0, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        ledHousingInst.setMatrixAt(i, _dum.matrix);
        _dum.position.y = -0.03;
        _dum.updateMatrix();
        ledBulbInst.setMatrixAt(i, _dum.matrix);
      }
      ledHousingInst.instanceMatrix.needsUpdate = true;
      ledBulbInst.instanceMatrix.needsUpdate = true;
      group.add(ledHousingInst, ledBulbInst);

      // Recessed Floor Drainage Grates flanking the turntable
      [-6.2, 6.2].forEach((gx) => {
        const grate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.02, 13.5), darkSteelMat);
        grate.position.set(gx, -0.04, 0);
        grate.receiveShadow = true;
        group.add(grate);
      });

      // Open-Air Steel Field Maintenance Gantry / A-Frame Crane (Straddling Rear & Sides — Front/3/4 100% Unobstructed!)
      const gantryZ = -6.2;
      const gantrySpanX = 7.4;
      const gantryH = 7.2;
      const gantryGroup = new THREE.Group();
      [-gantrySpanX, gantrySpanX].forEach((gx) => {
        // Concrete footing plinth + amber hazard stripe
        const foot = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 3.2), concreteBarrierMat);
        foot.position.set(gx, 0.22, gantryZ);
        foot.receiveShadow = true;
        const haz = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 3.24), warningYellowMat);
        haz.position.set(gx, 0.42, gantryZ);
        gantryGroup.add(foot, haz);
        // Twin angled A-frame steel legs
        [-1.15, 1.15].forEach((dz) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.26, gantryH + 0.35, 0.26), darkSteelMat);
          leg.position.set(gx, gantryH * 0.5 + 0.15, gantryZ + dz * 0.55);
          leg.rotation.x = dz > 0 ? 0.16 : -0.16;
          leg.castShadow = true;
          gantryGroup.add(leg);
        });
        // Horizontal A-frame cross ties
        [2.6, 5.1].forEach((ty) => {
          const tie = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, ty < 4 ? 1.8 : 1.1), steelLightMat);
          tie.position.set(gx, ty, gantryZ);
          gantryGroup.add(tie);
        });
        // Top knee brace angling inward to main girder
        const brace = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.20, 0.20), darkSteelMat);
        brace.position.set(gx + (gx < 0 ? 0.95 : -0.95), gantryH - 0.85, gantryZ);
        brace.rotation.z = gx < 0 ? 0.72 : -0.72;
        gantryGroup.add(brace);
      });
      // Main overhead yellow steel I-beam girder + top truss rail
      const girderMain = new THREE.Mesh(new THREE.BoxGeometry(gantrySpanX * 2 + 1.4, 0.52, 0.36), warningYellowMat);
      girderMain.position.set(0, gantryH, gantryZ);
      girderMain.castShadow = true;
      const girderTop = new THREE.Mesh(new THREE.BoxGeometry(gantrySpanX * 2 + 1.6, 0.12, 0.54), darkSteelMat);
      girderTop.position.set(0, gantryH + 0.30, gantryZ);
      gantryGroup.add(girderMain, girderTop);
      // Chain hoist trolley, dual steel hoist cables & yellow hook block
      const trolley = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.55, 0.92), darkSteelMat);
      trolley.position.set(-2.4, gantryH - 0.32, gantryZ);
      const cableL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.0, 6), steelLightMat);
      cableL.position.set(-2.62, gantryH - 1.45, gantryZ);
      const cableR = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.0, 6), steelLightMat);
      cableR.position.set(-2.18, gantryH - 1.45, gantryZ);
      const hookBlk = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.28), warningYellowMat);
      hookBlk.position.set(-2.4, gantryH - 2.52, gantryZ);
      const hookC = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.038, 8, 14, Math.PI * 1.35), darkSteelMat);
      hookC.position.set(-2.4, gantryH - 2.86, gantryZ);
      hookC.rotation.z = 2.4;
      gantryGroup.add(trolley, cableL, cableR, hookBlk, hookC);
      // Work floodlights mounted to the steel truss
      [-4.6, 0.0, 4.6].forEach((lx) => {
        const hood = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.20, 0.34), darkSteelMat);
        hood.position.set(lx, gantryH - 0.34, gantryZ + 0.28);
        hood.rotation.x = 0.42;
        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.12, 0.06), lampGlowMat);
        bulb.position.set(lx, gantryH - 0.38, gantryZ + 0.42);
        bulb.rotation.x = 0.42;
        gantryGroup.add(hood, bulb);
      });
      // Coiled power cables hung on left gantry leg
      for (let ci = 0; ci < 3; ci++) {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.032, 6, 16), rubberMat);
        coil.position.set(-gantrySpanX + 0.18, 1.55 + ci * 0.05, gantryZ + 0.52);
        coil.rotation.y = Math.PI / 2;
        gantryGroup.add(coil);
      }
      group.add(gantryGroup);

      // Draped Olive Camo Netting spanning upper rear gantry frame (High/Ultra tier)
      const camoNetMat = new THREE.MeshStandardMaterial({
        map: createCampCamoNetTexture(),
        transparent: true,
        alphaTest: 0.25,
        roughness: 0.94,
        metalness: 0.0,
        side: THREE.DoubleSide
      });
      const netGeo = new THREE.PlaneGeometry(13.8, 4.6, 16, 6);
      const np = netGeo.attributes.position;
      for (let i = 0; i < np.count; i++) {
        const nx = np.getX(i), ny = np.getY(i);
        // Natural catenary drape sag between frame supports
        const sag = -Math.cos((nx / 6.9) * Math.PI * 0.5) * 0.42 - Math.sin(nx * 0.9 + ny * 0.8) * 0.12;
        np.setZ(i, sag);
      }
      netGeo.computeVertexNormals();
      const camoNetRoof = new THREE.Mesh(netGeo, camoNetMat);
      camoNetRoof.position.set(0, gantryH + 0.45, gantryZ - 1.65);
      camoNetRoof.rotation.x = -Math.PI / 2 + 0.24;
      highDetails.add(camoNetRoof);

      // Contact Ambient Occlusion Decal directly beneath tank tracks on turntable (y = 0.002)
      const aoCanvas = document.createElement('canvas');
      aoCanvas.width = 256; aoCanvas.height = 256;
      const aoCtx = aoCanvas.getContext('2d');
      const aoGrad = aoCtx.createRadialGradient(128, 128, 22, 128, 128, 118);
      aoGrad.addColorStop(0.0, 'rgba(0, 0, 0, 0.72)');
      aoGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.44)');
      aoGrad.addColorStop(0.85, 'rgba(0, 0, 0, 0.14)');
      aoGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      aoCtx.fillStyle = aoGrad;
      aoCtx.fillRect(0, 0, 256, 256);
      const aoTex = new THREE.CanvasTexture(aoCanvas);
      const contactAoDecal = new THREE.Mesh(
        new THREE.PlaneGeometry(5.6, 8.8),
        new THREE.MeshBasicMaterial({
          map: aoTex, transparent: true, opacity: 0.92,
          depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        })
      );
      contactAoDecal.rotation.x = -Math.PI / 2;
      contactAoDecal.position.set(0, 0.002, 0);
      group.add(contactAoDecal);

      // Expanding translucent track dust ring triggered on tank switches
      const dustRingMat = new THREE.MeshBasicMaterial({
        color: 0xd4c3a3, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide
      });
      const dustRing = new THREE.Mesh(new THREE.RingGeometry(2.1, 3.0, 48), dustRingMat);
      dustRing.rotation.x = -Math.PI / 2;
      dustRing.position.set(0, 0.04, 0);
      dustRing.visible = false;
      group.add(dustRing);
      atmosphereRefs.dustRing = dustRing;
      atmosphereRefs.dustRingT = 0;

      // =========================================================================
      // 3. PACKED GARAGE & MILITARY CAMP PROPS — MIDGROUND RING (8m to 26m)
      // =========================================================================
      // 3A. Two Olive Drab Military Command & Maintenance Canvas Tents with Guy Ropes & Warm Interior Lamps
      function buildMilitaryTent(tx, tz, ry, scale = 1.0) {
        const tg = new THREE.Group();
        tg.position.set(tx, getClearingHeight(tx, tz), tz);
        tg.rotation.y = ry;
        tg.scale.setScalar(scale);
        // Side walls + pitched ridge canopy
        const w = 5.4, h = 2.1, l = 7.8;
        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, l), tentCanvasMat);
        leftWall.position.set(-w * 0.5, h * 0.5, 0);
        const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, l), tentCanvasMat);
        rightWall.position.set(w * 0.5, h * 0.5, 0);
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.14), tentCanvasMat);
        backWall.position.set(0, h * 0.5, -l * 0.5);
        // Pitched roof slopes
        const roofSpan = Math.hypot(w * 0.5 + 0.35, 1.55);
        const roofAng = Math.atan2(1.55, w * 0.5 + 0.35);
        const roofL = new THREE.Mesh(new THREE.BoxGeometry(roofSpan, 0.12, l + 0.5), tentCanvasMat);
        roofL.position.set(-w * 0.25 - 0.1, h + 0.72, 0);
        roofL.rotation.z = roofAng;
        roofL.castShadow = true;
        const roofR = new THREE.Mesh(new THREE.BoxGeometry(roofSpan, 0.12, l + 0.5), tentCanvasMat);
        roofR.position.set(w * 0.25 + 0.1, h + 0.72, 0);
        roofR.rotation.z = -roofAng;
        roofR.castShadow = true;
        // Shaded matte interior canvas rear flap (no glowing light panel)
        const tentInnerBack = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.3, h - 0.1), tentInteriorMat);
        tentInnerBack.position.set(0, h * 0.5, -l * 0.48);
        const ridgePole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, l + 0.9, 6), woodMat);
        ridgePole.rotation.x = Math.PI / 2;
        ridgePole.position.set(0, h + 1.48, 0);
        tg.add(leftWall, rightWall, backWall, roofL, roofR, tentInnerBack, ridgePole);
        // Guy ropes anchored outward
        [-l * 0.42, 0, l * 0.42].forEach((gz) => {
          [-1, 1].forEach((side) => {
            const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.75, 4), sandbagMat);
            rope.position.set(side * (w * 0.5 + 0.85), 1.05, gz);
            rope.rotation.z = side * 0.64;
            tg.add(rope);
          });
        });
        return tg;
      }
      group.add(buildMilitaryTent(-14.2, -13.8, 0.48, 1.08));
      group.add(buildMilitaryTent(14.8, -12.6, -0.58, 0.98));

      // 3B. Steel Lattice Comms / Radio Mast with Slow Blinking Red Aviation Beacon
      const mastX = -16.8, mastZ = -19.2;
      const mastY = getClearingHeight(mastX, mastZ);
      const mastGroup = new THREE.Group();
      mastGroup.position.set(mastX, mastY, mastZ);
      const mastBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.8, 1.8), concreteBarrierMat);
      mastBase.position.y = 0.4;
      mastGroup.add(mastBase);
      // 4 tapered lattice corner legs
      [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.075, 18.5, 6), darkSteelMat);
        leg.position.set(lx * 0.65, 9.6, lz * 0.65);
        leg.rotation.z = lx > 0 ? 0.035 : -0.035;
        leg.rotation.x = lz > 0 ? -0.035 : 0.035;
        mastGroup.add(leg);
      });
      for (let my = 2.5; my <= 17.5; my += 3.0) {
        const wRing = Math.max(0.45, 1.15 - my * 0.038);
        const ring = new THREE.Mesh(new THREE.BoxGeometry(wRing, 0.09, wRing), steelLightMat);
        ring.position.y = my;
        mastGroup.add(ring);
      }
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.14, 0.28, 14), steelLightMat);
      dish.position.set(0.55, 14.2, 0.45);
      dish.rotation.x = Math.PI / 2 - 0.35;
      dish.rotation.z = -0.5;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.055, 3.2, 6), steelLightMat);
      spire.position.y = 20.2;
      const radarBeaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.25, 0.18) });
      const radarBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), radarBeaconMat);
      radarBeacon.position.y = 21.85;
      mastGroup.add(dish, spire, radarBeacon);
      group.add(mastGroup);
      atmosphereRefs.radarBeaconMat = radarBeaconMat;

      // 3C. Two Tall Field Floodlight Towers casting warm perimeter highlights
      [[-12.2, 11.4, 2.35], [12.8, -10.8, -0.78]].forEach(([fx, fz, ry]) => {
        const fy = getClearingHeight(fx, fz);
        const ft = new THREE.Group();
        ft.position.set(fx, fy, fz);
        ft.rotation.y = ry;
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.65, 1.25), oliveMetalMat);
        base.position.y = 0.32;
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 6.2, 8), darkSteelMat);
        mast.position.y = 3.4;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 0.14), darkSteelMat);
        bar.position.y = 6.55;
        [-0.48, 0.48].forEach((lx) => {
          const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.22), darkSteelMat);
          head.position.set(lx, 6.58, 0.14);
          head.rotation.x = 0.35;
          const lens = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.26, 0.05), lampGlowMat);
          lens.position.set(lx, 6.54, 0.25);
          lens.rotation.x = 0.35;
          ft.add(head, lens);
        });
        ft.add(base, mast, bar);
        group.add(ft);
      });

      // 3D. Fortifications: Stacked Hesco Blast Baskets & Concrete Jersey Barriers (Instanced)
      const hescoList = [
        [-17.2, -3.5, 0.12], [-17.2, -1.7, 0.06], [-17.2, 0.1, -0.05], [-17.2, 1.9, 0.08], [-17.2, 3.7, -0.10],
        [17.5, -2.5, -0.08], [17.5, -0.7, 0.05], [17.5, 1.1, 0.02], [17.5, 2.9, -0.06],
        [-7.5, -18.5, 0.04], [-5.7, -18.5, -0.04], [-3.9, -18.5, 0.02],
        [4.2, -18.5, -0.05], [6.0, -18.5, 0.03], [7.8, -18.5, -0.02]
      ];
      const hescoInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.65, 1.45, 1.65), hescoMat, hescoList.length);
      hescoInst.castShadow = true;
      hescoInst.receiveShadow = true;
      hescoList.forEach(([x, z, ry], i) => {
        _dum.position.set(x, getClearingHeight(x, z) + 0.72, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        hescoInst.setMatrixAt(i, _dum.matrix);
      });
      hescoInst.instanceMatrix.needsUpdate = true;
      group.add(hescoInst);

      // Concrete Jersey Barriers bordering the camp drive entrance
      const jerseyList = [
        [-13.5, 13.8, 0.25], [-10.2, 14.8, 0.18], [10.4, 14.6, -0.18], [13.6, 13.6, -0.28],
        [16.2, 7.8, 1.38], [16.6, 11.0, 1.48], [-16.2, 7.6, -1.36]
      ];
      const jerseyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.9, 0.96, 0.68), concreteBarrierMat, jerseyList.length);
      jerseyInst.castShadow = true;
      jerseyInst.receiveShadow = true;
      jerseyList.forEach(([x, z, ry], i) => {
        _dum.position.set(x, getClearingHeight(x, z) + 0.48, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        jerseyInst.setMatrixAt(i, _dum.matrix);
      });
      jerseyInst.instanceMatrix.needsUpdate = true;
      group.add(jerseyInst);

      // 3E. Medium+ Tier Maintenance Clutter: Road Wheels, Spare Tracks, Tool Chests, Ammo Crates, Drums, Jerrycans, Welding Cylinders, Generator, Sandbags
      // Stacked Olive 120mm/125mm Wooden Ammo Crates + Open Shell Tubes
      const crateList = [
        [-11.2, 0.36, -6.8, 1.85, 0.72, 0.92, 0.18], [-11.1, 1.08, -6.8, 1.55, 0.68, 0.84, -0.10],
        [-12.2, 0.36, -4.6, 1.65, 0.72, 0.96, 0.42], [11.6, 0.36, -6.2, 1.90, 0.76, 0.96, -0.24],
        [11.7, 1.08, -6.2, 1.45, 0.64, 0.82, 0.08], [12.4, 0.36, 4.4, 1.75, 0.72, 0.94, 0.32],
        [-12.6, 0.36, 5.2, 1.70, 0.74, 0.92, -0.28], [8.8, 0.36, -12.4, 1.85, 0.76, 1.05, 0.14]
      ];
      const crateInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), oliveMetalMat, crateList.length);
      crateInst.castShadow = true;
      crateInst.receiveShadow = true;
      crateList.forEach(([x, y, z, w, h, d, ry], i) => {
        _dum.position.set(x, y - 0.05, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(w, h, d);
        _dum.updateMatrix();
        crateInst.setMatrixAt(i, _dum.matrix);
      });
      crateInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(crateInst);

      // Wooden Pallets & Folded Lengths of Spare Tank Track Links
      const palletCoords = [[-10.4, 2.2, 0.12], [10.6, 2.0, -0.18], [-9.8, -10.8, 0.35], [10.2, -9.8, -0.22]];
      const palletInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.55, 0.14, 1.35), woodMat, palletCoords.length);
      palletInst.receiveShadow = true;
      palletCoords.forEach(([x, z, ry], i) => {
        _dum.position.set(x, 0.02, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        palletInst.setMatrixAt(i, _dum.matrix);
      });
      palletInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(palletInst);

      // Folded spare track link stacks resting on pallets
      const trackLinkInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.68, 0.08, 1.18), darkSteelMat, 8);
      for (let i = 0; i < 8; i++) {
        const p = palletCoords[i % 2];
        const stackIdx = Math.floor(i / 2);
        _dum.position.set(p[0] + (stackIdx % 2 === 0 ? -0.32 : 0.32), 0.14 + Math.floor(stackIdx / 2) * 0.095, p[1]);
        _dum.rotation.set(0, p[2] + (stackIdx * 0.04), 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        trackLinkInst.setMatrixAt(i, _dum.matrix);
      }
      trackLinkInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(trackLinkInst);

      // Spare Tank Road Wheels leaning against timber racks
      const wheelCoords = [
        [-9.8, 0.38, -2.6, 0.18, 0.3], [-9.8, 0.38, -1.9, 0.22, 0.25], [-9.8, 0.38, -1.2, 0.15, 0.28],
        [10.2, 0.38, -2.8, -0.20, -0.25], [10.2, 0.38, -2.1, -0.16, -0.28], [10.2, 0.38, -1.4, -0.22, -0.22]
      ];
      const wheelTireInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.39, 0.39, 0.22, 16), rubberMat, wheelCoords.length);
      const wheelHubInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 12), oliveMetalMat, wheelCoords.length);
      wheelTireInst.castShadow = true;
      wheelCoords.forEach(([x, y, z, rz, ry], i) => {
        _dum.position.set(x, y, z);
        _dum.rotation.set(0, ry, Math.PI / 2 + rz);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        wheelTireInst.setMatrixAt(i, _dum.matrix);
        wheelHubInst.setMatrixAt(i, _dum.matrix);
      });
      wheelTireInst.instanceMatrix.needsUpdate = true;
      wheelHubInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(wheelTireInst, wheelHubInst);

      // Red Steel Tool Chests + Workbenches + Welding Gas Cylinders + Portable Field Generator
      [[-10.8, 4.4, 0.22], [11.2, -4.4, -0.35]].forEach(([tx, tz, ry]) => {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 1.95), redCabinetMat);
        cab.position.set(tx, 0.52, tz);
        cab.rotation.y = ry;
        cab.castShadow = true;
        const top = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 2.02), darkSteelMat);
        top.position.set(tx, 1.12, tz);
        top.rotation.y = ry;
        mediumClutter.add(cab, top);
      });

      // Welding gas cylinders (Oxygen green + Acetylene red) beside left gantry leg
      [[-8.9, -6.9, oxyGreenMat, 1.48], [-9.28, -6.7, redCabinetMat, 1.24], [8.8, -6.9, oxyGreenMat, 1.48]].forEach(([cx, cz, mat, h]) => {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, h, 10), mat);
        cyl.position.set(cx, h * 0.5 - 0.04, cz);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.16, 8), steelLightMat);
        cap.position.set(cx, h + 0.04, cz);
        mediumClutter.add(cyl, cap);
      });

      // Portable Field Generator (at rear-left camp edge, emitting subtle smoke wisps)
      const genX = -11.4, genZ = -10.2;
      const genBody = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.12, 1.05), oliveMetalMat);
      genBody.position.set(genX, 0.52, genZ);
      genBody.rotation.y = 0.28;
      genBody.castShadow = true;
      const genFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 1.15), darkSteelMat);
      genFrame.position.set(genX, 0.04, genZ);
      genFrame.rotation.y = 0.28;
      const genPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.72, 8), darkSteelMat);
      genPipe.position.set(genX + 0.45, 1.38, genZ - 0.18);
      mediumClutter.add(genBody, genFrame, genPipe);

      // Rusted Oil Drums & Olive Fuel Jerrycans (Instanced)
      const drumCoords = [
        [-12.8, -8.4], [-13.5, -7.7], [-12.2, -7.6],
        [12.4, -8.2], [13.1, -7.5], [13.2, 2.2], [12.5, 2.9], [-13.4, 2.8]
      ];
      const drumInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.34, 0.98, 14), rustDrumMat, drumCoords.length);
      drumInst.castShadow = true;
      drumInst.receiveShadow = true;
      drumCoords.forEach(([x, z], i) => {
        _dum.position.set(x, getClearingHeight(x, z) + 0.48, z);
        _dum.rotation.set(0, i * 0.7, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        drumInst.setMatrixAt(i, _dum.matrix);
      });
      drumInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(drumInst);

      // Jerrycans & Open 120mm Shell Tubes
      const jerryCoords = [[-10.1, -8.8, 0.2], [-9.7, -8.6, -0.3], [10.4, 0.8, 0.5], [10.8, 1.1, 0.1], [-10.6, 6.2, -0.4]];
      const jerryInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.46, 0.36), oliveMetalMat, jerryCoords.length);
      jerryCoords.forEach(([x, z, ry], i) => {
        _dum.position.set(x, 0.19, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        jerryInst.setMatrixAt(i, _dum.matrix);
      });
      jerryInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(jerryInst);

      const shellTubeInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.085, 1.12, 8), darkSteelMat, 6);
      for (let i = 0; i < 6; i++) {
        _dum.position.set(-10.8 + (i % 3) * 0.22, 0.05 + Math.floor(i / 3) * 0.16, -5.8);
        _dum.rotation.set(Math.PI / 2, 0.18, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        shellTubeInst.setMatrixAt(i, _dum.matrix);
      }
      shellTubeInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(shellTubeInst);

      // Sandbag Firing Wall Arcs along front-left and rear-right camp perimeter (Instanced)
      const bagTransforms = [];
      const addSandbagWall = (cx, cz, baseYaw, cols, rows) => {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const offset = (c - (cols - 1) * 0.5 + (r % 2) * 0.45) * 0.68;
            const bx = cx + Math.cos(baseYaw) * offset;
            const bz = cz - Math.sin(baseYaw) * offset;
            const by = getClearingHeight(bx, bz) + 0.14 + r * 0.22;
            bagTransforms.push([bx, by, bz, baseYaw + (rand() - 0.5) * 0.12]);
          }
        }
      };
      addSandbagWall(-14.6, 8.8, 0.65, 6, 3);
      addSandbagWall(14.8, 8.2, -0.72, 6, 3);
      addSandbagWall(0.0, -17.4, 0.0, 7, 3);
      const sandbagInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.64, 0.22, 0.38), sandbagMat, bagTransforms.length);
      sandbagInst.receiveShadow = true;
      bagTransforms.forEach(([x, y, z, ry], i) => {
        _dum.position.set(x, y, z);
        _dum.rotation.set(0, ry, 0);
        _dum.scale.set(1, 1, 1);
        _dum.updateMatrix();
        sandbagInst.setMatrixAt(i, _dum.matrix);
      });
      sandbagInst.instanceMatrix.needsUpdate = true;
      mediumClutter.add(sandbagInst);

      // 3F. Distant Parked 6x6 Armored Recovery / Supply Truck Silhouette outside the main ring
      const truckX = 21.8, truckZ = -17.5;
      const truckGrp = new THREE.Group();
      truckGrp.position.set(truckX, getClearingHeight(truckX, truckZ), truckZ);
      truckGrp.rotation.y = -0.68;
      const tChassis = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.55, 7.2), darkSteelMat);
      tChassis.position.y = 0.85;
      const tCab = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.55, 2.2), oliveMetalMat);
      tCab.position.set(0, 1.85, 2.15);
      const tHood = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.95, 1.3), oliveMetalMat);
      tHood.position.set(0, 1.55, 3.65);
      const tBed = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.95, 4.35), tentCanvasMat);
      tBed.position.set(0, 2.08, -1.25);
      truckGrp.add(tChassis, tCab, tHood, tBed);
      for (const tz of [2.5, -0.9, -2.35]) {
        for (const tx of [-1.22, 1.22]) {
          const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.36, 12), rubberMat);
          tw.rotation.z = Math.PI / 2;
          tw.position.set(tx, 0.56, tz);
          truckGrp.add(tw);
        }
      }
      group.add(truckGrp);

      // =========================================================================
      // 4. 360° SUNLIT FOREST CLEARING BACKDROP (24m to 132m) — 2x2 CHUNKED INSTANCED FRACTAL TREES!
      // =========================================================================
      const pineCoords = [];
      const spruceCoords = [];
      const birchCoords = [];
      const totalTrees = 136;
      for (let i = 0; i < totalTrees; i++) {
        // Golden-angle spiral distribution from 23m to 124m with slightly fuller scale for gapless 360° treeline
        const frac = i / totalTrees;
        const dist = 23.5 + Math.pow(frac, 0.85) * 98.0 + (rand() - 0.5) * 4.5;
        const ang = i * 2.399963 + (rand() - 0.5) * 0.24;
        const tx = Math.cos(ang) * dist;
        const tz = Math.sin(ang) * dist;
        // Keep the two supply roads & parked truck clear
        if (Math.abs(tx - Math.sin(tz * 0.045) * 6.5) < 5.2 && tz < -16) continue;
        if (Math.abs(tz - Math.cos(tx * 0.05) * 4.5) < 4.6 && tx > 16) continue;
        if (Math.hypot(tx - truckX, tz - truckZ) < 6.5) continue;
        const ty = getClearingHeight(tx, tz);
        const sc = 0.96 + rand() * 0.68 + (dist > 62 ? 0.34 : 0);
        const rot = rand() * Math.PI * 2;
        const rType = rand();
        if (rType < 0.45) pineCoords.push([tx, ty, tz, sc, rot]);
        else if (rType < 0.78) spruceCoords.push([tx, ty, tz, sc, rot]);
        else birchCoords.push([tx, ty, tz, sc, rot]);
      }

      // Reuse the engine's ProceduralPBRCache bark + leaf-cluster alpha-cutout textures & FractalTreeBuilder!
      const barkPbr = ProceduralPBRCache.getSet('bark_forest', 'medium', [2, 4]);
      const leafPbr = ProceduralPBRCache.getSet('foliage_leaf', 'medium', [1, 1]);
      const fractalBarkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: barkPbr.map || null,
        normalMap: barkPbr.normalMap || null,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness: 0.94,
        metalness: 0.02
      });
      const fractalLeafMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: leafPbr.map || null,
        alphaTest: 0.38,
        roughness: 0.86,
        metalness: 0.02,
        side: THREE.DoubleSide
      });

      const addInstancedFractalSpecies = (species, seed, coords, tintColor) => {
        if (!coords.length) return;
        const variant = FractalTreeBuilder.buildTreeVariant(species, seed, 'medium');
        // Split Hangar trees into 2x2 spatial quadrants with accurate computeBoundingSphere() so behind-camera trees cull cleanly!
        const quads = [[], [], [], []];
        for (let i = 0; i < coords.length; i++) {
          const c = coords[i];
          const qIdx = (c[0] >= 0 ? 1 : 0) + (c[2] >= 0 ? 2 : 0);
          quads[qIdx].push(c);
        }
        const col = new THREE.Color();
        for (let q = 0; q < 4; q++) {
          const list = quads[q];
          if (!list.length) continue;
          const trunkIm = new THREE.InstancedMesh(variant.trunkGeo, fractalBarkMat, list.length);
          const leafIm = new THREE.InstancedMesh(variant.foliageGeo, fractalLeafMat, list.length);
          trunkIm.name = `HangarTree_${species}_trunk_q${q}`;
          leafIm.name = `HangarTree_${species}_leaf_q${q}`;
          trunkIm.frustumCulled = true;
          leafIm.frustumCulled = true;
          for (let i = 0; i < list.length; i++) {
            const [x, y, z, sc, rot] = list[i];
            _dum.position.set(x, y - 0.15, z);
            _dum.rotation.set(0, rot, 0);
            _dum.scale.setScalar(sc);
            _dum.updateMatrix();
            trunkIm.setMatrixAt(i, _dum.matrix);
            leafIm.setMatrixAt(i, _dum.matrix);
            const shade = 0.84 + (((q * 31 + i) * 37) % 100) * 0.0032;
            col.setHex(tintColor).multiplyScalar(shade);
            leafIm.setColorAt(i, col);
          }
          trunkIm.instanceMatrix.needsUpdate = true;
          leafIm.instanceMatrix.needsUpdate = true;
          if (leafIm.instanceColor) leafIm.instanceColor.needsUpdate = true;
          if (typeof trunkIm.computeBoundingSphere === 'function') trunkIm.computeBoundingSphere();
          if (typeof leafIm.computeBoundingSphere === 'function') leafIm.computeBoundingSphere();
          group.add(trunkIm, leafIm);
          atmosphereRefs.swayFoliage.push(leafIm);
        }
      };

      addInstancedFractalSpecies('pine', 1041, pineCoords, 0xd8ead2);
      addInstancedFractalSpecies('pine', 2089, spruceCoords, 0xb2cfb0);
      addInstancedFractalSpecies('birch', 3117, birchCoords, 0xe8f2c8);

      // High/Ultra Forest Edge Details: Boulders, Fallen Logs, Alpha-Cutout Fern/Bush Clusters & Tall Grass Patches
      const boulderInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.85, 1), rockMat, 28);
      for (let i = 0; i < 28; i++) {
        const a = rand() * Math.PI * 2;
        const d = 20.5 + rand() * 36.0;
        const bx = Math.cos(a) * d, bz = Math.sin(a) * d;
        _dum.position.set(bx, getClearingHeight(bx, bz) + 0.25, bz);
        _dum.rotation.set(rand() * 2, rand() * 6, rand() * 2);
        _dum.scale.set(0.7 + rand() * 1.4, 0.5 + rand() * 0.85, 0.7 + rand() * 1.3);
        _dum.updateMatrix();
        boulderInst.setMatrixAt(i, _dum.matrix);
      }
      boulderInst.instanceMatrix.needsUpdate = true;
      highDetails.add(boulderInst);

      // Fallen Mossy Logs
      const logInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.28, 4.2, 7), pineBarkMat, 10);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.35;
        const d = 23.0 + rand() * 18.0;
        const lx = Math.cos(a) * d, lz = Math.sin(a) * d;
        _dum.position.set(lx, getClearingHeight(lx, lz) + 0.18, lz);
        _dum.rotation.set(Math.PI / 2, rand() * Math.PI, 0);
        _dum.scale.set(1, 0.8 + rand() * 0.6, 1);
        _dum.updateMatrix();
        logInst.setMatrixAt(i, _dum.matrix);
      }
      logInst.instanceMatrix.needsUpdate = true;
      highDetails.add(logInst);

      // Dense Low Fern / Bush Clusters (2-card crossed alpha-cutout leaf cards for -60% overdraw)
      const bq1 = new THREE.PlaneGeometry(1.95, 1.45);
      bq1.translate(0, 0.66, 0);
      const bq2 = new THREE.PlaneGeometry(1.95, 1.45);
      bq2.rotateY(Math.PI * 0.5);
      bq2.translate(0, 0.66, 0);
      const bushCardGeo = mergeGeometries([bq1, bq2], false);
      bq1.dispose(); bq2.dispose();
      const bushCardMat = new THREE.MeshStandardMaterial({
        map: leafPbr.map || null,
        color: 0x7da356,
        alphaTest: 0.36,
        roughness: 0.90,
        metalness: 0.02,
        side: THREE.DoubleSide
      });
      const bushInst = new THREE.InstancedMesh(bushCardGeo, bushCardMat, 56);
      bushInst.name = 'HangarBushCards';
      for (let i = 0; i < 56; i++) {
        const a = rand() * Math.PI * 2;
        const d = 13.5 + rand() * 28.0;
        const fx = Math.cos(a) * d, fz = Math.sin(a) * d;
        _dum.position.set(fx, getClearingHeight(fx, fz) - 0.05, fz);
        _dum.rotation.set(0, rand() * Math.PI * 2, 0);
        _dum.scale.set(0.9 + rand() * 1.15, 0.72 + rand() * 0.75, 0.9 + rand() * 1.15);
        _dum.updateMatrix();
        bushInst.setMatrixAt(i, _dum.matrix);
      }
      bushInst.instanceMatrix.needsUpdate = true;
      if (typeof bushInst.computeBoundingSphere === 'function') bushInst.computeBoundingSphere();
      denseFoliage.add(bushInst);

      // Natural crossed alpha-cutout grass tufts spread organically outside the expanded motorpool apron
      const grassTuftTex = getCachedTankTex('hangar_grass_tuft_alpha', () => {
        const c = document.createElement('canvas');
        c.width = 128; c.height = 96;
        const ctx = c.getContext('2d');
        ctx.clearRect(0, 0, 128, 96);
        let gs = 44219;
        const gr = () => ((gs = (gs * 16807) % 2147483647) - 1) / 2147483646;
        for (let b = 0; b < 26; b++) {
          const x0 = 12 + gr() * 104;
          const h = 26 + gr() * 58;
          const lean = (gr() - 0.5) * 34;
          const w = 2.6 + gr() * 3.4;
          const gVal = Math.floor(82 + gr() * 52);
          const rVal = Math.floor(gVal * (0.64 + gr() * 0.18));
          const bVal = Math.floor(gVal * (0.36 + gr() * 0.12));
          ctx.beginPath();
          ctx.moveTo(x0 - w * 0.5, 96);
          ctx.quadraticCurveTo(x0 + lean * 0.45, 96 - h * 0.58, x0 + lean, 96 - h);
          ctx.quadraticCurveTo(x0 + lean * 0.45 + w * 0.35, 96 - h * 0.52, x0 + w * 0.5, 96);
          ctx.closePath();
          const grad = ctx.createLinearGradient(x0, 96, x0 + lean, 96 - h);
          grad.addColorStop(0, `rgb(${Math.floor(rVal * 0.52)},${Math.floor(gVal * 0.56)},${Math.floor(bVal * 0.48)})`);
          grad.addColorStop(1, `rgb(${Math.min(255, rVal + 24)},${Math.min(255, gVal + 26)},${Math.min(255, bVal + 10)})`);
          ctx.fillStyle = grad;
          ctx.fill();
        }
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        return tex;
      });
      const gp1 = new THREE.PlaneGeometry(1.06, 0.62);
      gp1.translate(0, 0.27, 0);
      const gp2 = new THREE.PlaneGeometry(1.06, 0.62);
      gp2.rotateY(Math.PI * 0.5);
      gp2.translate(0, 0.27, 0);
      const grassTuftGeo = mergeGeometries([gp1, gp2], false);
      gp1.dispose(); gp2.dispose();
      const grassTuftMat = new THREE.MeshStandardMaterial({
        map: grassTuftTex,
        alphaTest: 0.28,
        roughness: 0.94,
        metalness: 0.01,
        side: THREE.DoubleSide
      });
      const grassInst = new THREE.InstancedMesh(grassTuftGeo, grassTuftMat, 140);
      grassInst.name = 'HangarGrassTufts';
      let grassPlaced = 0;
      for (let i = 0; i < 320 && grassPlaced < 140; i++) {
        const a = rand() * Math.PI * 2;
        const d = 15.2 + Math.pow(rand(), 0.72) * 24.5;
        const gx = Math.cos(a) * d, gz = Math.sin(a) * d;
        // Keep the expanded concrete apron & PSP border completely clear of grass
        if (Math.abs(gx) < 14.8 && Math.abs(gz) < 14.8) continue;
        _dum.position.set(gx, getClearingHeight(gx, gz) - 0.02, gz);
        _dum.rotation.set((rand() - 0.5) * 0.08, rand() * Math.PI * 2, (rand() - 0.5) * 0.08);
        const sXZ = 0.84 + rand() * 1.05;
        const sY = 0.62 + rand() * 0.76;
        _dum.scale.set(sXZ, sY, sXZ);
        _dum.updateMatrix();
        grassInst.setMatrixAt(grassPlaced++, _dum.matrix);
      }
      grassInst.count = grassPlaced;
      grassInst.instanceMatrix.needsUpdate = true;
      if (typeof grassInst.computeBoundingSphere === 'function') grassInst.computeBoundingSphere();
      denseFoliage.add(grassInst);

      // =========================================================================
      // 5. ATMOSPHERE: VOLUMETRIC SUNBEAMS, FLOATING DUST & GENERATOR SMOKE WISPS
      // =========================================================================
      const beamMat = new THREE.MeshBasicMaterial({
        map: createSunbeamTexture(),
        transparent: true,
        opacity: 0.11,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      [[-4.5, 8.2, -5.0], [3.5, 8.6, 1.2], [7.2, 8.0, 6.0]].forEach(([bx, by, bz]) => {
        const beam = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 22), beamMat);
        beam.position.set(bx, by, bz);
        beam.rotation.z = 0.58;
        beam.rotation.y = 0.32;
        group.add(beam);
        atmosphereRefs.sunbeams.push(beam);
      });

      // Floating Sunlit Forest Dust / Pollen Motes
      const dustCount = 220;
      const dustPos = new Float32Array(dustCount * 3);
      for (let i = 0; i < dustCount; i++) {
        dustPos[i * 3]     = (rand() - 0.5) * 28;
        dustPos[i * 3 + 1] = 0.5 + rand() * 8.5;
        dustPos[i * 3 + 2] = (rand() - 0.5) * 28;
      }
      const dustGeo = new THREE.BufferGeometry();
      dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
      const dustMat = new THREE.PointsMaterial({
        map: createDustTexture(),
        color: 0xffe6ba,
        size: 0.085,
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const dustPoints = new THREE.Points(dustGeo, dustMat);
      group.add(dustPoints);
      atmosphereRefs.dustPoints = dustPoints;

      // Subtle Drifting Generator / Campfire Smoke Wisps rising from the portable field generator
      const smokeCount = 22;
      const smokePos = new Float32Array(smokeCount * 3);
      for (let i = 0; i < smokeCount; i++) {
        const f = i / smokeCount;
        smokePos[i * 3]     = genX + 0.45 + Math.sin(f * 6.0) * 0.35;
        smokePos[i * 3 + 1] = 1.8 + f * 6.2;
        smokePos[i * 3 + 2] = genZ - 0.18 + Math.cos(f * 5.0) * 0.35;
      }
      const smokeGeo = new THREE.BufferGeometry();
      smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
      const smokeMat = new THREE.PointsMaterial({
        map: createDustTexture(),
        color: 0xcbd5e1,
        size: 1.35,
        transparent: true,
        opacity: 0.16,
        depthWrite: false
      });
      const campSmoke = new THREE.Points(smokeGeo, smokeMat);
      campSmoke.userData._genOrigin = { x: genX + 0.45, y: 1.75, z: genZ - 0.18 };
      group.add(campSmoke);
      atmosphereRefs.campSmoke = campSmoke;

      // Apply active Scenery tier cleanly without touching const TDZ during early boot
      let initTier = 'high';
      try {
        if (typeof getSceneryTier === 'function') initTier = getSceneryTier() || 'high';
      } catch (_) {}
      applyHangarSceneryTier(initTier);

      return group;
    }

    const HANGAR_BACKGROUNDS = [
      { id: 'field_camp', label: 'Field Camp', desc: 'Armored forward maintenance motorpool & forest camp' },
      { id: 'plain_ground', label: 'Plain Ground', desc: 'Clean flat matte ground with zero camp clutter' }
    ];

    function buildPlainGroundHangar() {
      const group = new THREE.Group();
      group.name = 'PlainGroundHangar';
      atmosphereRefs.sunbeams = [];
      atmosphereRefs.swayFoliage = [];

      const mediumClutter = new THREE.Group();
      mediumClutter.name = 'HangarMediumClutter';
      const highDetails = new THREE.Group();
      highDetails.name = 'HangarHighDetails';
      const denseFoliage = new THREE.Group();
      denseFoliage.name = 'HangarDenseFoliage';
      group.add(mediumClutter, highDetails, denseFoliage);
      atmosphereRefs.tierGroups = { mediumClutter, highDetails, denseFoliage };

      // Seamless plain matte concrete ground extending far into horizon haze
      const plainTex = createConcreteTexture();
      plainTex.repeat.set(36, 36);
      const groundMat = new THREE.MeshStandardMaterial({
        color: 0x5c626b,
        map: plainTex,
        roughness: 0.95,
        metalness: 0.03
      });
      const groundMesh = new THREE.Mesh(new THREE.CircleGeometry(220, 64), groundMat);
      groundMesh.rotation.x = -Math.PI / 2;
      groundMesh.position.y = 0.0;
      groundMesh.receiveShadow = true;
      groundMesh.name = 'PlainGroundFloor';
      group.add(groundMesh);

      // Subtle grounded contact shadow decal directly beneath the tank (no bulky turntable rim)
      const aoCanvas = document.createElement('canvas');
      aoCanvas.width = 256;
      aoCanvas.height = 256;
      const aoCtx = aoCanvas.getContext('2d');
      const aoGrad = aoCtx.createRadialGradient(128, 128, 22, 128, 128, 122);
      aoGrad.addColorStop(0.0, 'rgba(6, 9, 14, 0.56)');
      aoGrad.addColorStop(0.55, 'rgba(6, 9, 14, 0.24)');
      aoGrad.addColorStop(1.0, 'rgba(6, 9, 14, 0.0)');
      aoCtx.fillStyle = aoGrad;
      aoCtx.fillRect(0, 0, 256, 256);
      const aoTex = new THREE.CanvasTexture(aoCanvas);
      const aoMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(9.2, 12.6),
        new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity: 0.85 })
      );
      aoMesh.rotation.x = -Math.PI / 2;
      aoMesh.position.y = 0.003;
      group.add(aoMesh);

      let initTier = 'high';
      try {
        if (typeof getSceneryTier === 'function') initTier = getSceneryTier() || 'high';
      } catch (_) {}
      applyHangarSceneryTier(initTier);

      return group;
    }


  return {
    armorBumpMap,
    createConcreteTexture,
    createTurntableTexture,
    createSteelGrainTexture,
    createSunbeamTexture,
    createDustTexture,
    applyHangarSceneryTier,
    HANGAR_BACKGROUNDS,
    buildDefaultSunlitHangar,
    buildPlainGroundHangar
  };
}
