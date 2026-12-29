/* ==========================================================================
   Battle of Armour — Procedural Web Audio Engine (Optimized ES Module)
   ========================================================================== */
export const AudioEngine = (() => {
      const STORAGE_KEY = 'boa_audio_prefs_v1';
      let prefs = { master: 0.7, amb: 0.55, sfx: 0.85, mute: false };
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
        if (saved && typeof saved === 'object') {
          prefs = {
            master: Math.max(0, Math.min(1, Number(saved.master ?? 0.7))),
            amb: Math.max(0, Math.min(1, Number(saved.amb ?? 0.55))),
            sfx: Math.max(0, Math.min(1, Number(saved.sfx ?? 0.85))),
            mute: !!saved.mute
          };
        }
      } catch {}

      let ctx = null, comp = null, masterGain = null, ambGain = null, sfxGain = null;
      // Pre-generated shared noise buffers (created ONCE on unlock — zero runtime AudioBuffer allocations!)
      let whiteBuf = null, pinkBuf = null, brownBuf = null, gritBuf = null;
      let softClipCurve = null, hardClipCurve = null, gritClipCurve = null;

      // Local CC0 AudioBuffer Sample Pool (preloaded & leading-silence-trimmed ONCE on first user gesture!)
      const SAMPLE_URLS = Object.freeze({
        cannon_main:    './assets/audio/cannon_main.mp3',
        autocannon:     './assets/audio/autocannon_20_30mm.mp3',
        ricochet:       './assets/audio/ricochet.mp3',
        non_pen:        './assets/audio/non_pen.mp3',
        pen_hit:        './assets/audio/pen_hit.mp3',
        ammo_rack_boom: './assets/audio/ammo_rack_boom.mp3',
        smoke_deploy:   './assets/audio/smoke_deploy.mp3',
        fire_loop:      './assets/audio/fire_loop.mp3',
        ui_click:       './assets/audio/ui_click.mp3'
      });
      const sampleBuffers = Object.create(null);
      let samplePreloadStarted = false;
      let sampleLoadedCount = 0;
      let fireLoopSrc = null, fireLoopGain = null, fireLoopActive = false;

      // Continuous Hangar & Vehicle Synthesis Nodes (allocated once on unlock)
      let hangarToneGain = null, hangarToneOsc = null;
      // M1A2 Abrams AGT1500 Gas Turbine Rig
      let turbOsc1 = null, turbOsc2 = null, turbBP = null, turbWhineGain = null;
      let turbExhaustBP = null, turbExhaustGain = null;
      let turbCombustLP = null, turbCombustGain = null;
      // Multi-Harmonic V12 Diesel Rig (Leopard 2A7+, T-90A, Challenger 2, Type 99A)
      let v12Fund = null, v12H2 = null, v12H3 = null, v12H6 = null;
      let v12FundGain = null, v12H2Gain = null, v12H3Gain = null, v12H6Gain = null;
      let v12Shaper = null, v12LP = null, v12Gain = null;
      let turboOsc = null, turboBP = null, turboGain = null;
      // Continuous Track Rolling Bed + Differential Pivot Groan / Squeal
      let clatBP = null, clatterGain = null;
      let surfLP = null, surfGain = null;
      let pivotGroanBP = null, pivotGroanGain = null;
      let pivotSquealOsc = null, pivotSquealBP = null, pivotSquealGain = null;
      // Turret Servo
      let turretOsc = null, turretGain = null;

      let inHangarMode = true;
      let isPausedState = false;
      let unlocked = false;

      // Engine / Transmission / Track Procedural State
      let simRpmNorm = 0.08;
      let turbineSpool = 0.12;
      let prevThrottle = false;
      let turboLiftTimer = 0;
      let curGear = 1;
      let gearShiftDip = 0;
      let lfoPhase = 0;
      let trackImpulseAccum = 0;
      let trackImpulsePanSign = 1;
      let lastEngineUpdateMs = 0;

      // Voice Budget, Priority & Per-Category Cooldowns (9v9 stress-proof, zero array splice GC!)
      let activeVoices = 0;
      const VOICE_RING_SIZE = 32;
      const voiceRing = new Float64Array(VOICE_RING_SIZE);
      let voiceRingIdx = 0;
      let lastEngineParamMs = 0;
      let activeContinuousRig = 'none'; // 'none' | 'hangar' | 'turbine' | 'v12'
      const MAX_LOW_VOICES = 11;      // Distant AI gunfire (>110m)
      const MAX_NORMAL_VOICES = 16;   // Standard combat SFX, tracks, reloads
      const MAX_CRITICAL_VOICES = 24; // Player gun, incoming hits on player, explosions <120m
      const lastCategoryMs = Object.create(null);

      function setParamIfChanged(param, val, now, tc, eps) {
        if (!param) return;
        const prev = param._lastVal;
        if (prev !== undefined && Math.abs(val - prev) < eps) return;
        param._lastVal = val;
        param.setTargetAtTime(val, now, tc);
      }

      function syncContextSuspend() {
        if (!ctx) return;
        const shouldSuspend = !!(prefs.mute || document.hidden || isPausedState);
        if (shouldSuspend && ctx.state === 'running') {
          ctx.suspend().catch(() => {});
        } else if (!shouldSuspend && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
      }

      function safeConnect(src, dest) {
        if (!src || !dest) return;
        try { src.connect(dest); } catch {}
      }
      function safeDisconnect(src, dest) {
        if (!src) return;
        try { if (dest) src.disconnect(dest); else src.disconnect(); } catch {}
      }
      function syncActiveContinuousRig(targetRig) {
        if (!ctx || !ambGain || activeContinuousRig === targetRig) return;
        // Disconnect unused continuous rigs so Web Audio stops processing silent oscillators/filters!
        if (targetRig !== 'hangar') safeDisconnect(hangarToneGain, ambGain);
        if (targetRig !== 'turbine') {
          safeDisconnect(turbWhineGain, ambGain);
          safeDisconnect(turbExhaustGain, ambGain);
          safeDisconnect(turbCombustGain, ambGain);
        }
        if (targetRig !== 'v12') {
          safeDisconnect(v12Gain, ambGain);
          safeDisconnect(turboGain, ambGain);
        }
        if (targetRig === 'hangar') {
          safeConnect(hangarToneGain, ambGain);
        } else if (targetRig === 'turbine') {
          safeConnect(turbWhineGain, ambGain);
          safeConnect(turbExhaustGain, ambGain);
          safeConnect(turbCombustGain, ambGain);
        } else if (targetRig === 'v12') {
          safeConnect(v12Gain, ambGain);
          safeConnect(turboGain, ambGain);
        }
        activeContinuousRig = targetRig;
      }

      // Anti-Repetition Randomization System
      const lastVariantMap = Object.create(null);
      function randRange(min, max) {
        return min + Math.random() * (max - min);
      }
      function jitter(base, pct = 0.08) {
        return base * (1 + (Math.random() * 2 - 1) * pct);
      }
      function pickVariant(key, count = 4) {
        if (count <= 1) return 0;
        const prev = lastVariantMap[key];
        let next;
        if (prev === undefined) {
          next = Math.floor(Math.random() * count);
        } else {
          // Circular non-repeating step (1..count-1) guarantees same template NEVER plays twice in a row
          next = (prev + 1 + Math.floor(Math.random() * (count - 1))) % count;
        }
        lastVariantMap[key] = next;
        return next;
      }

      // Per-Tank Powerpack Acoustic Profiles
      const ENGINE_PROFILES = Object.freeze({
        m1a2:        { kind: 'turbine', idleHz: 650, maxHz: 1940, spoolUp: 2.1, spoolDown: 1.35, autoloader: false },
        leopard2a7:  { kind: 'v12', baseHz: 33, revSpan: 58, h2: 0.56, h3: 0.44, h6: 0.18, lpBase: 190, lpSpan: 440, turboLevel: 0.058, turboBase: 1080, turboSpan: 1550, drive: 'soft', autoloader: false },
        t90a:        { kind: 'v12', baseHz: 29, revSpan: 52, h2: 0.48, h3: 0.54, h6: 0.36, lpBase: 225, lpSpan: 490, turboLevel: 0.022, turboBase: 920,  turboSpan: 1120, drive: 'grit', autoloader: true  },
        challenger2: { kind: 'v12', baseHz: 25, revSpan: 44, h2: 0.62, h3: 0.36, h6: 0.15, lpBase: 155, lpSpan: 330, turboLevel: 0.028, turboBase: 860,  turboSpan: 1050, drive: 'soft', autoloader: false },
        type99a:     { kind: 'v12', baseHz: 37, revSpan: 68, h2: 0.54, h3: 0.46, h6: 0.24, lpBase: 215, lpSpan: 510, turboLevel: 0.052, turboBase: 1220, turboSpan: 1680, drive: 'soft', autoloader: true  }
      });

      function pruneExpiredVoices() {
        if (!ctx || ctx.state !== 'running') {
          voiceRing.fill(0);
          activeVoices = 0;
          return;
        }
        const now = ctx.currentTime;
        let count = 0;
        for (let i = 0; i < VOICE_RING_SIZE; i++) {
          const endT = voiceRing[i];
          if (endT > 0) {
            if (now >= endT + 0.06) {
              voiceRing[i] = 0;
            } else {
              count++;
            }
          }
        }
        activeVoices = count;
      }

      function silenceContinuous(rampSec = 0.08) {
        if (!ctx) return;
        const now = ctx.currentTime;
        const zero = (g) => { if (g) g.gain.setTargetAtTime(0, now, rampSec); };
        zero(turbWhineGain);
        zero(turbExhaustGain);
        zero(turbCombustGain);
        zero(v12Gain);
        zero(turboGain);
        zero(clatterGain);
        zero(surfGain);
        zero(pivotGroanGain);
        zero(pivotSquealGain);
        zero(turretGain);
        zero(fireLoopGain);
        fireLoopActive = false;
      }

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          voiceRing.fill(0);
          activeVoices = 0;
          silenceContinuous(0.05);
        } else {
          pruneExpiredVoices();
        }
        syncContextSuspend();
      });

      function checkCooldown(catKey, minGapMs) {
        const nowMs = performance.now();
        const prev = lastCategoryMs[catKey] || 0;
        if (nowMs - prev < minGapMs) return false;
        lastCategoryMs[catKey] = nowMs;
        return true;
      }

      function savePrefs() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch {}
      }

      function applyGains() {
        if (!ctx || !masterGain || !ambGain || !sfxGain) return;
        const now = ctx.currentTime;
        masterGain.gain.setTargetAtTime(prefs.mute ? 0 : prefs.master, now, 0.04);
        ambGain.gain.setTargetAtTime(prefs.amb, now, 0.05);
        sfxGain.gain.setTargetAtTime(prefs.sfx, now, 0.03);
      }

      function makeWaveShaperCurve(amount = 8) {
        const n = 512;
        const curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const x = (i * 2) / n - 1;
          curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
        }
        return curve;
      }

      function createSharedNoiseBuffers(ac) {
        const sr = ac.sampleRate;
        const len2 = Math.floor(sr * 1.0);
        const lenGrit = Math.floor(sr * 1.0);

        // 1. White Noise
        whiteBuf = ac.createBuffer(1, len2, sr);
        const wd = whiteBuf.getChannelData(0);
        for (let i = 0; i < len2; i++) wd[i] = Math.random() * 2 - 1;

        // 2. Pink Noise (Paul Kellet 7-pole approximation)
        pinkBuf = ac.createBuffer(1, len2, sr);
        const pd = pinkBuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < len2; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + w * 0.0555179;
          b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.96900 * b2 + w * 0.1538520;
          b3 = 0.86650 * b3 + w * 0.3104856;
          b4 = 0.55000 * b4 + w * 0.5329522;
          b5 = -0.7616 * b5 - w * 0.0168980;
          pd[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11));
          b6 = w * 0.115926;
        }

        // 3. Brown Noise (deep low-frequency rumble & distant thunder)
        brownBuf = ac.createBuffer(1, len2, sr);
        const bd = brownBuf.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < len2; i++) {
          const w = Math.random() * 2 - 1;
          lastOut = (lastOut + 0.024 * w) / 1.024;
          bd[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
        }

        // 4. Gritty Metallic Transient Buffer (sparse resonant spikes + brushed steel texture)
        gritBuf = ac.createBuffer(1, lenGrit, sr);
        const gd = gritBuf.getChannelData(0);
        let ring = 0;
        for (let i = 0; i < lenGrit; i++) {
          const r = Math.random();
          if (r < 0.0085) {
            ring = (Math.random() * 2 - 1) * 0.95;
          } else {
            ring *= 0.91;
          }
          const hiss = (Math.random() * 2 - 1) * 0.18;
          gd[i] = Math.max(-1, Math.min(1, ring * Math.sin(i * 0.34) + hiss));
        }

        softClipCurve = makeWaveShaperCurve(2.4);
        hardClipCurve = makeWaveShaperCurve(6.2);
        gritClipCurve = makeWaveShaperCurve(4.4);
      }

      function unlock() {
        if (unlocked && ctx) {
          if (ctx.state === 'suspended' && !prefs.mute && !document.hidden && !isPausedState) {
            ctx.resume().then(() => {
              if (ctx && ctx.state === 'running') {
                window.removeEventListener('pointerdown', unlock);
                window.removeEventListener('keydown', unlock);
              }
            }).catch(() => {});
          } else if (ctx.state === 'running') {
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
          }
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
          ctx = new AC();
          comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -10;
          comp.knee.value = 18;
          comp.ratio.value = 6;
          comp.attack.value = 0.004;
          comp.release.value = 0.14;

          masterGain = ctx.createGain();
          ambGain = ctx.createGain();
          sfxGain = ctx.createGain();
          ambGain.connect(comp);
          sfxGain.connect(comp);
          comp.connect(masterGain);
          masterGain.connect(ctx.destination);

          createSharedNoiseBuffers(ctx);
          preloadSampleBuffers(ctx);

          // Hangar subtle low room tone (fades out cleanly in battle)
          hangarToneOsc = ctx.createOscillator();
          hangarToneOsc.type = 'sawtooth';
          hangarToneOsc.frequency.value = 54;
          const hLP = ctx.createBiquadFilter();
          hLP.type = 'lowpass';
          hLP.frequency.value = 135;
          hangarToneGain = ctx.createGain();
          hangarToneGain.gain.value = inHangarMode ? 0.045 : 0;
          hangarToneOsc.connect(hLP).connect(hangarToneGain).connect(ambGain);
          hangarToneOsc.start();

          // A. M1A2 Abrams AGT1500 Gas Turbine Rig
          turbOsc1 = ctx.createOscillator();
          turbOsc1.type = 'sine';
          turbOsc1.frequency.value = 720;
          turbOsc2 = ctx.createOscillator();
          turbOsc2.type = 'triangle';
          turbOsc2.frequency.value = 1065;
          const turbOsc2Gain = ctx.createGain();
          turbOsc2Gain.gain.value = 0.34;
          turbBP = ctx.createBiquadFilter();
          turbBP.type = 'bandpass';
          turbBP.frequency.value = 980;
          turbBP.Q.value = 1.9;
          turbWhineGain = ctx.createGain();
          turbWhineGain.gain.value = 0;
          turbOsc1.connect(turbBP);
          turbOsc2.connect(turbOsc2Gain).connect(turbBP);
          turbBP.connect(turbWhineGain);
          turbOsc1.start();
          turbOsc2.start();

          const turbExhSrc = ctx.createBufferSource();
          turbExhSrc.buffer = pinkBuf;
          turbExhSrc.loop = true;
          turbExhaustBP = ctx.createBiquadFilter();
          turbExhaustBP.type = 'bandpass';
          turbExhaustBP.frequency.value = 460;
          turbExhaustBP.Q.value = 0.85;
          turbExhaustGain = ctx.createGain();
          turbExhaustGain.gain.value = 0;
          turbExhSrc.connect(turbExhaustBP).connect(turbExhaustGain);
          turbExhSrc.start();

          const turbCombSrc = ctx.createBufferSource();
          turbCombSrc.buffer = brownBuf;
          turbCombSrc.loop = true;
          turbCombustLP = ctx.createBiquadFilter();
          turbCombustLP.type = 'lowpass';
          turbCombustLP.frequency.value = 135;
          turbCombustGain = ctx.createGain();
          turbCombustGain.gain.value = 0;
          turbCombSrc.connect(turbCombustLP).connect(turbCombustGain);
          turbCombSrc.start();

          // B. Multi-Harmonic V12 Diesel Rig (1x, 2x, 3x, 6x firing-order harmonics -> WaveShaper -> LP)
          v12Fund = ctx.createOscillator(); v12Fund.type = 'sawtooth'; v12Fund.frequency.value = 32;
          v12H2   = ctx.createOscillator(); v12H2.type = 'triangle';   v12H2.frequency.value = 64;
          v12H3   = ctx.createOscillator(); v12H3.type = 'sawtooth';   v12H3.frequency.value = 96;
          v12H6   = ctx.createOscillator(); v12H6.type = 'square';     v12H6.frequency.value = 192;
          v12FundGain = ctx.createGain(); v12FundGain.gain.value = 0.65;
          v12H2Gain   = ctx.createGain(); v12H2Gain.gain.value = 0.50;
          v12H3Gain   = ctx.createGain(); v12H3Gain.gain.value = 0.42;
          v12H6Gain   = ctx.createGain(); v12H6Gain.gain.value = 0.20;
          v12Shaper = ctx.createWaveShaper();
          v12Shaper.curve = softClipCurve;
          v12Shaper.oversample = 'none';
          v12LP = ctx.createBiquadFilter();
          v12LP.type = 'lowpass';
          v12LP.frequency.value = 190;
          v12LP.Q.value = 1.4;
          v12Gain = ctx.createGain();
          v12Gain.gain.value = 0;
          v12Fund.connect(v12FundGain).connect(v12Shaper);
          v12H2.connect(v12H2Gain).connect(v12Shaper);
          v12H3.connect(v12H3Gain).connect(v12Shaper);
          v12H6.connect(v12H6Gain).connect(v12Shaper);
          v12Shaper.connect(v12LP).connect(v12Gain);
          v12Fund.start(); v12H2.start(); v12H3.start(); v12H6.start();

          // Diesel Twin-Turbo Whistle Layer (Leopard 2A7+ throttle lift & Type 99A high-rev sweep)
          turboOsc = ctx.createOscillator();
          turboOsc.type = 'sine';
          turboOsc.frequency.value = 1150;
          turboBP = ctx.createBiquadFilter();
          turboBP.type = 'bandpass';
          turboBP.frequency.value = 1450;
          turboBP.Q.value = 2.4;
          turboGain = ctx.createGain();
          turboGain.gain.value = 0;
          turboOsc.connect(turboBP).connect(turboGain);
          turboOsc.start();

          // C. Continuous Track Clatter Bed + Terrain Surface Rolling Bed
          const clatSrc = ctx.createBufferSource();
          clatSrc.buffer = gritBuf;
          clatSrc.loop = true;
          clatBP = ctx.createBiquadFilter();
          clatBP.type = 'bandpass';
          clatBP.frequency.value = 380;
          clatBP.Q.value = 1.8;
          clatterGain = ctx.createGain();
          clatterGain.gain.value = 0;
          clatSrc.connect(clatBP).connect(clatterGain).connect(ambGain);
          clatSrc.start();

          const surfSrc = ctx.createBufferSource();
          surfSrc.buffer = pinkBuf;
          surfSrc.loop = true;
          surfLP = ctx.createBiquadFilter();
          surfLP.type = 'bandpass';
          surfLP.frequency.value = 320;
          surfLP.Q.value = 0.9;
          surfGain = ctx.createGain();
          surfGain.gain.value = 0;
          surfSrc.connect(surfLP).connect(surfGain).connect(ambGain);
          surfSrc.start();

          // D. Differential Turn / Neutral Pivot Heavy Track Groan & Metallic Squeal
          const groanSrc = ctx.createBufferSource();
          groanSrc.buffer = gritBuf;
          groanSrc.loop = true;
          pivotGroanBP = ctx.createBiquadFilter();
          pivotGroanBP.type = 'bandpass';
          pivotGroanBP.frequency.value = 185;
          pivotGroanBP.Q.value = 3.2;
          pivotGroanGain = ctx.createGain();
          pivotGroanGain.gain.value = 0;
          groanSrc.connect(pivotGroanBP).connect(pivotGroanGain).connect(ambGain);
          groanSrc.start();

          pivotSquealOsc = ctx.createOscillator();
          pivotSquealOsc.type = 'sawtooth';
          pivotSquealOsc.frequency.value = 1180;
          pivotSquealBP = ctx.createBiquadFilter();
          pivotSquealBP.type = 'bandpass';
          pivotSquealBP.frequency.value = 1260;
          pivotSquealBP.Q.value = 6.5;
          pivotSquealGain = ctx.createGain();
          pivotSquealGain.gain.value = 0;
          pivotSquealOsc.connect(pivotSquealBP).connect(pivotSquealGain).connect(ambGain);
          pivotSquealOsc.start();

          // E. Turret Hydraulic/Electric Servo Whine
          turretOsc = ctx.createOscillator();
          turretOsc.type = 'sine';
          turretOsc.frequency.value = 185;
          turretGain = ctx.createGain();
          turretGain.gain.value = 0;
          turretOsc.connect(turretGain).connect(ambGain);
          turretOsc.start();

          unlocked = true;
          syncActiveContinuousRig(inHangarMode ? 'hangar' : 'none');
          applyGains();
          if (ctx.state === 'suspended' && !prefs.mute && !document.hidden && !isPausedState) {
            ctx.resume().then(() => {
              if (ctx && ctx.state === 'running') {
                window.removeEventListener('pointerdown', unlock);
                window.removeEventListener('keydown', unlock);
              }
            }).catch(() => {});
          } else if (ctx.state === 'running') {
            window.removeEventListener('pointerdown', unlock);
            window.removeEventListener('keydown', unlock);
          }
          syncContextSuspend();
        } catch {}
      }

      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });

      function canPlay() { return !!(ctx && !prefs.mute && ctx.state === 'running'); }

      function reserveVoice(endAt, priority = 'normal') {
        pruneExpiredVoices();
        const limit = priority === 'critical'
          ? MAX_CRITICAL_VOICES
          : (priority === 'low' ? MAX_LOW_VOICES : MAX_NORMAL_VOICES);
        if (activeVoices >= limit) return null;
        const slot = voiceRingIdx;
        voiceRingIdx = (voiceRingIdx + 1) & (VOICE_RING_SIZE - 1);
        voiceRing[slot] = endAt;
        activeVoices++;
        let released = false;
        return () => {
          if (released) return;
          released = true;
          if (voiceRing[slot] === endAt) {
            voiceRing[slot] = 0;
            if (activeVoices > 0) activeVoices--;
          }
        };
      }

      function connectWithOptionalPan(node, dest, panVal = 0) {
        if (Math.abs(panVal) >= 0.05 && ctx && typeof ctx.createStereoPanner === 'function') {
          const panner = ctx.createStereoPanner();
          panner.pan.value = Math.max(-0.85, Math.min(0.85, panVal));
          node.connect(panner).connect(dest);
          return panner;
        }
        node.connect(dest);
        return null;
      }

      function trimLeadingSilence(ac, buf, isLoop = false) {
        if (!buf || !buf.length) return buf;
        const sr = buf.sampleRate || 44100;
        const ch0 = buf.getChannelData(0);
        const thresh = isLoop ? 0.008 : 0.015;
        let startIdx = 0;
        while (startIdx < ch0.length - 128 && Math.abs(ch0[startIdx]) < thresh) startIdx++;
        // Keep a 1ms pre-attack cushion so transients never click
        startIdx = Math.max(0, startIdx - Math.floor(sr * 0.001));
        let endIdx = ch0.length;
        if (isLoop) {
          while (endIdx > startIdx + 2048 && Math.abs(ch0[endIdx - 1]) < 0.005) endIdx--;
        }
        const newLen = Math.max(64, endIdx - startIdx);
        if (startIdx === 0 && newLen === buf.length && !isLoop) return buf;
        const out = ac.createBuffer(buf.numberOfChannels, newLen, sr);
        const fadeN = isLoop ? Math.min(Math.floor(sr * 0.018), Math.floor(newLen * 0.08)) : 0;
        for (let c = 0; c < buf.numberOfChannels; c++) {
          const srcData = buf.getChannelData(c);
          const dstData = out.getChannelData(c);
          dstData.set(srcData.subarray(startIdx, startIdx + newLen));
          if (fadeN > 8) {
            // Smooth crossfade on loop boundaries for seamless fire crackle playback
            for (let i = 0; i < fadeN; i++) {
              const f = i / fadeN;
              dstData[i] = dstData[i] * f + dstData[newLen - fadeN + i] * (1 - f);
            }
          }
        }
        return out;
      }

      function preloadSampleBuffers(ac) {
        if (!ac || samplePreloadStarted) return;
        samplePreloadStarted = true;
        const keys = Object.keys(SAMPLE_URLS);
        for (let i = 0; i < keys.length; i++) {
          const k = keys[i];
          const url = SAMPLE_URLS[k];
          fetch(url)
            .then((res) => (res.ok ? res.arrayBuffer() : null))
            .then((ab) => (ab ? ac.decodeAudioData(ab) : null))
            .then((decoded) => {
              if (!decoded) return;
              sampleBuffers[k] = trimLeadingSilence(ac, decoded, k === 'fire_loop');
              sampleLoadedCount += 1;
            })
            .catch(() => {});
        }
      }

      function playSample(key, opts = null) {
        const buf = sampleBuffers[key];
        if (!buf || !canPlay()) return false;
        const o = opts || {};
        const delay = o.delay || 0;
        const rate = Math.max(0.45, Math.min(2.2, o.rate !== undefined ? o.rate : 1.0));
        const dur = (buf.duration / rate);
        const now = ctx.currentTime + delay;
        const prio = o.priority || 'normal';
        const releaseVoice = reserveVoice(now + Math.min(dur, 2.5), prio);
        if (!releaseVoice) return false;

        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.setValueAtTime(rate, now);
        src.onended = releaseVoice;

        let head = src;
        if (o.airLpHz && o.airLpHz < 12000) {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(Math.max(480, o.airLpHz), now);
          head.connect(lp);
          head = lp;
        }
        const g = ctx.createGain();
        const vol = Math.max(0.0001, o.gain !== undefined ? o.gain : 0.75);
        g.gain.setValueAtTime(vol, now);
        head.connect(g);
        connectWithOptionalPan(g, o.dest || sfxGain, o.pan || 0);
        src.start(now, 0);
        if (o.maxDur && o.maxDur < dur) {
          g.gain.setTargetAtTime(0.0001, now + Math.max(0.02, o.maxDur - 0.04), 0.025);
          src.stop(now + o.maxDur + 0.05);
        }
        return true;
      }

      function getNoiseBufferByKind(kind) {
        if (kind === 'pink') return pinkBuf || whiteBuf;
        if (kind === 'brown') return brownBuf || whiteBuf;
        if (kind === 'grit') return gritBuf || whiteBuf;
        return whiteBuf;
      }

      // Upgraded noise burst supporting pre-generated buffers, filter sweep, waveshaper drive & micro stereo pan
      function playNoiseBurst(dur, freq, q, gainVal, type = 'bandpass', delay = 0, priorityOrCrit = false, opts = null) {
        if (!canPlay() || !whiteBuf) return;
        const priority = priorityOrCrit === true ? 'critical' : (priorityOrCrit === false ? 'normal' : (priorityOrCrit || 'normal'));
        const safeDur = Math.max(0.015, Number(dur) || 0.05);
        const safeDelay = Math.max(0, Number(delay) || 0);
        const now = ctx.currentTime + safeDelay;
        const endAt = now + safeDur + 0.025;
        const releaseVoice = reserveVoice(endAt, priority);
        if (!releaseVoice) return;
        try {
          const buf = getNoiseBufferByKind(opts?.buf || 'white');
          const src = ctx.createBufferSource();
          src.buffer = buf;
          // Randomize playback offset inside pre-generated buffer so two bursts never sample identical noise!
          const maxOff = Math.max(0.05, buf.duration - safeDur - 0.05);
          const offset = Math.random() * maxOff;
          if (opts?.rate) src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(3.0, opts.rate)), now);

          const f = ctx.createBiquadFilter();
          f.type = type;
          const f0 = Math.max(25, Math.min(18000, Number(freq) || 800));
          f.frequency.setValueAtTime(f0, now);
          if (opts?.freqEnd && opts.freqEnd !== f0) {
            f.frequency.exponentialRampToValueAtTime(Math.max(25, Math.min(18000, opts.freqEnd)), now + safeDur);
          }
          f.Q.value = Math.max(0.1, Math.min(20, Number(q) || 1.0));

          const g = ctx.createGain();
          const atk = Math.min(opts?.attack ?? 0.005, safeDur * 0.42);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(Math.max(0.0005, gainVal), now + Math.max(0.001, atk));
          g.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);

          let tailNode = f;
          if (opts?.drive && priority !== 'low') {
            const ws = ctx.createWaveShaper();
            ws.curve = opts.drive === 'hard' ? hardClipCurve : (opts.drive === 'grit' ? gritClipCurve : softClipCurve);
            src.connect(f).connect(ws);
            tailNode = ws;
          } else {
            src.connect(f);
          }
          if (opts?.airLpHz && opts.airLpHz < 12000 && priority !== 'low') {
            const air = ctx.createBiquadFilter();
            air.type = 'lowpass';
            air.frequency.setValueAtTime(Math.max(220, opts.airLpHz), now);
            tailNode.connect(air);
            tailNode = air;
          }
          tailNode.connect(g);
          connectWithOptionalPan(g, opts?.bus === 'amb' ? ambGain : sfxGain, opts?.pan || 0);

          src.onended = releaseVoice;
          src.start(now, offset, safeDur + 0.02);
        } catch {
          releaseVoice();
        }
      }

      // Upgraded tone voice supporting mid-point pitch bend, waveshaping, air-LP & micro stereo pan
      function playTone(freq0, freq1, dur, gainVal, wave = 'sine', delay = 0, priorityOrCrit = false, opts = null) {
        if (!canPlay()) return;
        const priority = priorityOrCrit === true ? 'critical' : (priorityOrCrit === false ? 'normal' : (priorityOrCrit || 'normal'));
        const safeDur = Math.max(0.015, Number(dur) || 0.05);
        const safeDelay = Math.max(0, Number(delay) || 0);
        const now = ctx.currentTime + safeDelay;
        const endAt = now + safeDur + 0.025;
        const releaseVoice = reserveVoice(endAt, priority);
        if (!releaseVoice) return;
        try {
          const osc = ctx.createOscillator();
          osc.type = wave;
          const startF = Math.max(20, Number(freq0) || 120);
          const endF = Math.max(20, Number(freq1) || startF);
          osc.frequency.setValueAtTime(startF, now);
          if (opts?.freqMid) {
            const midT = now + safeDur * (opts.midFrac || 0.28);
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqMid), midT);
            osc.frequency.exponentialRampToValueAtTime(endF, now + safeDur);
          } else if (endF !== startF) {
            osc.frequency.exponentialRampToValueAtTime(endF, now + safeDur);
          }

          const g = ctx.createGain();
          const atk = Math.min(opts?.attack ?? 0.004, safeDur * 0.42);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime(Math.max(0.0005, gainVal), now + Math.max(0.001, atk));
          g.gain.exponentialRampToValueAtTime(0.0001, now + safeDur);

          let tailNode = osc;
          if (opts?.drive && priority !== 'low') {
            const ws = ctx.createWaveShaper();
            ws.curve = opts.drive === 'hard' ? hardClipCurve : (opts.drive === 'grit' ? gritClipCurve : softClipCurve);
            tailNode.connect(ws);
            tailNode = ws;
          }
          if (opts?.filterFreq) {
            const flt = ctx.createBiquadFilter();
            flt.type = opts.filterType || 'lowpass';
            flt.frequency.setValueAtTime(Math.max(40, opts.filterFreq), now);
            flt.Q.value = opts.filterQ || 1.2;
            tailNode.connect(flt);
            tailNode = flt;
          }
          tailNode.connect(g);
          connectWithOptionalPan(g, opts?.bus === 'amb' ? ambGain : sfxGain, opts?.pan || 0);

          osc.onended = releaseVoice;
          osc.start(now);
          osc.stop(endAt);
        } catch {
          releaseVoice();
        }
      }

      // Distance air-absorption cutoff (>80m rolls off bright highs so distant blasts boom deeply)
      function calcAirAbsorptionHz(distance) {
        if (distance <= 80) return 14000;
        return Math.max(420, 12500 * Math.exp(-(distance - 80) / 135));
      }

      // Procedural speed-synced track-link clack, surface texture impulse & occasional idler squeak
      function triggerTrackLinkImpulse(speedNorm, turnMag, surfaceId, trackId, clatterGainMult) {
        if (!canPlay() || activeVoices >= 12) return;
        const isSteelTrack = trackId === 'steel_cleated' || trackId === 'armoured_link';
        const isRubberTrack = trackId === 'composite_rubber';
        const trackSharpMult = isSteelTrack ? 1.38 : (isRubberTrack ? 0.62 : 0.92);
        const volBase = Math.min(0.16, (0.022 + speedNorm * 0.068 + turnMag * 0.045) * Math.max(0.3, clatterGainMult) * trackSharpMult);
        trackImpulsePanSign = -trackImpulsePanSign;
        const pan = trackImpulsePanSign * randRange(0.08, 0.24);

        // 1. Steel link / pin clack transient (+/- 12% jittered pitch & randomized bandpass)
        const baseClackHz = isSteelTrack ? randRange(740, 1380) : (isRubberTrack ? randRange(240, 420) : randRange(440, 780));
        const clackHz = jitter(baseClackHz, 0.12);
        playNoiseBurst(
          randRange(0.024, 0.046),
          clackHz,
          randRange(1.8, 3.8),
          volBase,
          'bandpass',
          0,
          'normal',
          { buf: isSteelTrack ? 'grit' : 'pink', pan, bus: 'amb', rate: jitter(1.0, 0.12) }
        );

        // 2. Terrain-specific micro-impulse (skip secondary bursts when voice pressure >= 8 so main guns/hits never clip or steal slots!)
        if (activeVoices >= 8) return;
        if (surfaceId === 'asphalt') {
          // Sharp rubber-pad slap on paved road
          playTone(jitter(165, 0.12), jitter(82, 0.10), 0.028, volBase * 0.55, 'triangle', 0, 'normal', { pan, bus: 'amb' });
        } else if (surfaceId === 'dirt_track' || surfaceId === 'compacted_track' || surfaceId === 'hardpan_gravel' || surfaceId === 'offroad') {
          // Randomized gravel crunch burst
          if (Math.random() < 0.65) {
            playNoiseBurst(randRange(0.032, 0.065), randRange(1100, 2600), randRange(1.2, 2.5), volBase * 0.62, 'bandpass', randRange(0, 0.014), 'normal', { buf: 'grit', pan: -pan, bus: 'amb' });
          }
        } else if (surfaceId === 'mud' || surfaceId === 'shallow_water') {
          // Low-mid wet squelch burst
          if (Math.random() < 0.72) {
            playNoiseBurst(randRange(0.045, 0.095), randRange(220, 440), randRange(2.4, 4.4), volBase * 0.85, 'bandpass', 0, 'normal', { buf: 'pink', freqEnd: randRange(480, 820), pan, bus: 'amb' });
          }
        }

        // 3. Occasional louder sprocket / idler metallic squeak (~14% chance, higher when turning)
        const squeakChance = (isSteelTrack ? 0.18 : 0.11) + turnMag * 0.16;
        if (Math.random() < squeakChance && checkCooldown('track_squeak', 220)) {
          const sqF0 = randRange(1450, 2650);
          playTone(sqF0, sqF0 * randRange(0.84, 1.14), randRange(0.075, 0.16), volBase * (isSteelTrack ? 0.42 : 0.28), 'sine', 0, 'normal', {
            pan: randRange(-0.35, 0.35),
            bus: 'amb',
            filterFreq: sqF0 * 1.1,
            filterType: 'bandpass',
            filterQ: 5.5
          });
        }
      }

      return {
        getPrefs: () => ({ ...prefs }),
        setPrefs(patch) {
          Object.assign(prefs, patch);
          savePrefs();
          applyGains();
          syncContextSuspend();
        },
        unlock,
        setPaused(paused) {
          const next = !!paused;
          if (isPausedState === next) return;
          isPausedState = next;
          if (isPausedState) silenceContinuous(0.06);
          syncContextSuspend();
        },
        setHangarMode(active) {
          inHangarMode = !!active;
          if (!ctx) return;
          const now = ctx.currentTime;
          if (inHangarMode) {
            isPausedState = false;
            syncActiveContinuousRig('hangar');
            if (hangarToneGain) setParamIfChanged(hangarToneGain.gain, 0.045, now, 0.25, 0.002);
            silenceContinuous(0.12);
          } else {
            if (hangarToneGain) setParamIfChanged(hangarToneGain.gain, 0, now, 0.12, 0.002);
            syncActiveContinuousRig('none');
          }
          syncContextSuspend();
        },
        updateEngineAudio(speedNorm = 0, throttleActive = false, clatterGainMult = 1.0, clatterFreq = 340, opts = null) {
          if (!ctx || inHangarMode || prefs.mute || ctx.state !== 'running') return;
          const now = ctx.currentTime;
          if (opts?.paused || isPausedState) {
            silenceContinuous(0.06);
            return;
          }

          // Throttle continuous AudioParam scheduling to ~20 Hz (50ms) matching setTargetAtTime (0.06-0.09s)
          const nowMs = performance.now();
          if (lastEngineParamMs > 0 && nowMs - lastEngineParamMs < 50) return;
          const dt = Math.min(0.12, Math.max(0.016, ((nowMs - (lastEngineUpdateMs || nowMs - 50)) / 1000) || 0.05));
          lastEngineUpdateMs = nowMs;
          lastEngineParamMs = nowMs;

          const tankId = opts?.tankId || 'm1a2';
          const prof = ENGINE_PROFILES[tankId] || ENGINE_PROFILES.leopard2a7;
          const s = Math.max(0, Math.min(1, Number(speedNorm) || 0));
          const turnRate = Math.min(1, Math.abs(Number(opts?.turnRate) || 0) / 0.85);
          const diffTrack = (opts?.leftTrackSpeed !== undefined && opts?.rightTrackSpeed !== undefined)
            ? Math.min(1, Math.abs(opts.leftTrackSpeed - opts.rightTrackSpeed) / 7.5)
            : turnRate;
          const turnMag = Math.max(turnRate, diffTrack);
          const slopeLoad = Math.max(0, Math.min(1, (Number(opts?.slopeGrade) || 0) * 2.4));
          const surfaceId = opts?.surfaceId || 'offroad';
          const trackId = opts?.trackId || 'standard_padded';
          const scopedDamp = opts?.isScoped ? 0.84 : 1.0;

          // Slow organic LFO micro-modulation (prevents static synthetic drone!)
          lfoPhase += dt * (1.7 + s * 1.4);
          const organicLfo = Math.sin(lfoPhase) * 0.016 + Math.sin(lfoPhase * 2.37) * 0.008;

          // Simulated 5-speed transmission gear-shift RPM dips during acceleration
          const targetGear = s < 0.16 ? 1 : (s < 0.34 ? 2 : (s < 0.56 ? 3 : (s < 0.78 ? 4 : 5)));
          if (targetGear > curGear && throttleActive) {
            gearShiftDip = 0.22;
          }
          curGear = targetGear;
          if (gearShiftDip > 0) gearShiftDip = Math.max(0, gearShiftDip - dt * 0.95);
          const gearLow = [0, 0, 0.16, 0.34, 0.56, 0.78][curGear] || 0;
          const gearSpan = [0.16, 0.16, 0.18, 0.22, 0.22, 0.24][curGear] || 0.2;
          const inGearNorm = Math.max(0, Math.min(1, (s - gearLow) / gearSpan));
          const gearRpm = Math.max(0.05, Math.min(1.0, (0.14 + inGearNorm * 0.62 + (curGear - 1) * 0.065) - gearShiftDip + (throttleActive ? 0.14 : 0) + turnMag * 0.18 + slopeLoad * 0.12));

          // Detect throttle lift-off for Leopard 2A7+ / turbo whistle blow-off
          if (prevThrottle && !throttleActive && simRpmNorm > 0.38) {
            turboLiftTimer = 0.72;
          }
          prevThrottle = !!throttleActive;
          if (turboLiftTimer > 0) turboLiftTimer = Math.max(0, turboLiftTimer - dt);

          simRpmNorm += (gearRpm - simRpmNorm) * Math.min(1, dt * (throttleActive ? 4.2 : 2.8));
          const effRpm = Math.max(0.04, Math.min(1.12, simRpmNorm * (1 + organicLfo)));

          if (prof.kind === 'turbine') {
            syncActiveContinuousRig('turbine');
            // M1A2 ABRAMS AGT1500 GAS TURBINE (Dual compressor whine + filtered jet exhaust + low combustor rumble)
            const targetSpool = Math.max(0.10, Math.min(1.0, 0.12 + s * 0.58 + (throttleActive ? 0.22 : 0) + turnMag * 0.16 + slopeLoad * 0.18 - gearShiftDip * 0.35));
            const spoolRate = targetSpool > turbineSpool ? prof.spoolUp : prof.spoolDown;
            turbineSpool += (targetSpool - turbineSpool) * Math.min(1, dt * spoolRate);
            const sp = Math.max(0.08, Math.min(1.08, turbineSpool * (1 + organicLfo * 0.7)));

            const whineHz = prof.idleHz + (prof.maxHz - prof.idleHz) * sp;
            setParamIfChanged(turbOsc1.frequency, whineHz, now, 0.08, 1.0);
            setParamIfChanged(turbOsc2.frequency, whineHz * 1.485, now, 0.08, 1.0);
            setParamIfChanged(turbBP.frequency, whineHz * 1.05, now, 0.08, 1.0);
            setParamIfChanged(turbWhineGain.gain, (0.022 + sp * 0.056) * scopedDamp, now, 0.08, 0.002);

            setParamIfChanged(turbExhaustBP.frequency, 310 + sp * 680 + slopeLoad * 140, now, 0.09, 1.0);
            setParamIfChanged(turbExhaustGain.gain, (0.028 + sp * 0.085 + slopeLoad * 0.032) * scopedDamp, now, 0.09, 0.002);

            setParamIfChanged(turbCombustLP.frequency, 92 + sp * 88 + slopeLoad * 35, now, 0.09, 1.0);
            setParamIfChanged(turbCombustGain.gain, (0.055 + sp * 0.095 + slopeLoad * 0.045) * scopedDamp, now, 0.09, 0.002);
          } else {
            syncActiveContinuousRig('v12');
            // V12 DIESEL MBTS (Multi-harmonic firing-order synthesis + waveshaper + turbo whistle)
            const fundHz = prof.baseHz + prof.revSpan * effRpm;
            setParamIfChanged(v12Fund.frequency, fundHz, now, 0.07, 1.0);
            setParamIfChanged(v12H2.frequency, fundHz * 2.0, now, 0.07, 1.0);
            setParamIfChanged(v12H3.frequency, fundHz * 3.0, now, 0.07, 1.0);
            setParamIfChanged(v12H6.frequency, fundHz * 6.0, now, 0.07, 1.0);

            setParamIfChanged(v12FundGain.gain, 0.66 + slopeLoad * 0.18, now, 0.08, 0.002);
            setParamIfChanged(v12H2Gain.gain, prof.h2, now, 0.08, 0.002);
            setParamIfChanged(v12H3Gain.gain, prof.h3 + slopeLoad * 0.12, now, 0.08, 0.002);
            // Extra raw low-idle injector clatter on T-90A
            const idleBoost = tankId === 't90a' ? Math.max(0, 1 - s * 2.2) * 0.18 : 0;
            setParamIfChanged(v12H6Gain.gain, prof.h6 + idleBoost, now, 0.08, 0.002);

            const wantCurve = prof.drive === 'grit' ? gritClipCurve : softClipCurve;
            if (v12Shaper.curve !== wantCurve) v12Shaper.curve = wantCurve;

            const lpCut = (prof.lpBase + prof.lpSpan * effRpm + (throttleActive ? 75 : 0) - slopeLoad * 45) * (1 + organicLfo * 2.0);
            setParamIfChanged(v12LP.frequency, Math.max(85, Math.min(1200, lpCut)), now, 0.08, 1.0);
            const dieselLvl = (0.048 + effRpm * 0.082 + (throttleActive ? 0.026 : 0) + slopeLoad * 0.036) * scopedDamp;
            setParamIfChanged(v12Gain.gain, dieselLvl, now, 0.08, 0.002);

            // Twin-Turbo Whistle (prominent on Leopard 2A7+ throttle lift & Type 99A high-rev sweep)
            const liftBoost = turboLiftTimer > 0 ? (turboLiftTimer / 0.72) * (tankId === 'leopard2a7' ? 1.55 : 0.75) : 0;
            const turboHz = prof.turboBase + prof.turboSpan * effRpm - (liftBoost * 240);
            setParamIfChanged(turboOsc.frequency, Math.max(650, turboHz), now, 0.07, 1.0);
            setParamIfChanged(turboBP.frequency, Math.max(700, turboHz), now, 0.07, 1.0);
            const tLvl = (effRpm > 0.25 || liftBoost > 0.05)
              ? Math.min(0.085, prof.turboLevel * (Math.max(0, effRpm - 0.20) * 1.15 + liftBoost)) * scopedDamp
              : 0;
            setParamIfChanged(turboGain.gain, tLvl, now, 0.07, 0.002);
          }

          // Continuous Track Clatter Bed + Terrain Surface Rolling Bed
          const effTrackMotion = Math.min(1, s + turnMag * 0.48);
          const isSteelTrack = trackId === 'steel_cleated' || trackId === 'armoured_link';
          const isRubberTrack = trackId === 'composite_rubber';
          const trackMatMult = isSteelTrack ? 1.28 : (isRubberTrack ? 0.65 : 1.0);
          if (clatBP) {
            const baseClat = Math.max(140, Math.min(1150, (clatterFreq || 340) * (isSteelTrack ? 1.25 : 0.95) + effTrackMotion * 115));
            setParamIfChanged(clatBP.frequency, baseClat, now, 0.08, 1.0);
          }
          const cGain = effTrackMotion > 0.04
            ? Math.min(0.18, effTrackMotion * 0.058 * Math.max(0.2, clatterGainMult) * trackMatMult) * scopedDamp
            : 0;
          setParamIfChanged(clatterGain.gain, cGain, now, 0.08, 0.002);

          // Surface-tuned rolling bed (asphalt slap, gravel crunch, sand hiss, mud squelch)
          let sFreq = 340, sQ = 0.9, sMult = 0.05;
          if (surfaceId === 'asphalt') { sFreq = 520; sQ = 1.2; sMult = 0.042; }
          else if (surfaceId === 'sand_dune' || surfaceId === 'loose_wadi_silt') { sFreq = 1280; sQ = 0.7; sMult = 0.068; }
          else if (surfaceId === 'mud' || surfaceId === 'shallow_water') { sFreq = 240; sQ = 1.9; sMult = 0.075; }
          else if (surfaceId === 'dirt_track' || surfaceId === 'compacted_track' || surfaceId === 'hardpan_gravel') { sFreq = 720; sQ = 1.1; sMult = 0.056; }
          setParamIfChanged(surfLP.frequency, sFreq + effTrackMotion * 180, now, 0.09, 1.0);
          setParamIfChanged(surfLP.Q, sQ, now, 0.09, 0.05);
          setParamIfChanged(surfGain.gain, effTrackMotion > 0.04 ? effTrackMotion * sMult * scopedDamp : 0, now, 0.09, 0.002);

          // Differential Turning / Neutral Pivot Heavy Track Groan & Metallic Squeal
          const pivotActive = turnMag > 0.14;
          setParamIfChanged(pivotGroanBP.frequency, 145 + turnMag * 95 + s * 40, now, 0.08, 1.0);
          setParamIfChanged(pivotGroanGain.gain, pivotActive ? Math.min(0.12, turnMag * 0.078 * trackMatMult) * scopedDamp : 0, now, 0.08, 0.002);

          setParamIfChanged(pivotSquealOsc.frequency, 980 + turnMag * 520 + Math.sin(lfoPhase * 3.1) * 85, now, 0.07, 1.0);
          setParamIfChanged(pivotSquealBP.frequency, 1120 + turnMag * 480, now, 0.07, 1.0);
          setParamIfChanged(pivotSquealGain.gain, pivotActive && turnMag > 0.28 ? Math.min(0.032, (turnMag - 0.24) * 0.034 * trackMatMult) * scopedDamp : 0, now, 0.08, 0.002);

          // Speed-Synced Procedural Track-Link / Pin Clack Impulses (capped <= 10 Hz!)
          if (effTrackMotion > 0.05) {
            const impulseRateHz = Math.min(10.0, 2.6 + effTrackMotion * 7.4);
            trackImpulseAccum += dt * impulseRateHz;
            if (trackImpulseAccum >= 1.0) {
              trackImpulseAccum = Math.min(0.35, trackImpulseAccum - 1.0);
              if (checkCooldown('track_link', 100)) {
                triggerTrackLinkImpulse(s, turnMag, surfaceId, trackId, clatterGainMult);
              }
            }
          } else {
            trackImpulseAccum = 0;
          }
        },
        playTrackImmunePing(distance = 0) {
          if (!canPlay() || distance > 220) return;
          pruneExpiredVoices();
          if (distance > 110 && activeVoices >= MAX_LOW_VOICES) return;
          if (!checkCooldown('track_ping', 55)) return;
          const atten = Math.max(0.12, 1.0 / (1.0 + distance * 0.015));
          const pan = randRange(-0.18, 0.18);
          playTone(jitter(2350, 0.12), jitter(1420, 0.12), jitter(0.11, 0.15), 0.21 * atten, 'triangle', 0, 'normal', { pan });
          playNoiseBurst(0.055, jitter(3200, 0.14), randRange(2.0, 3.4), 0.14 * atten, 'bandpass', 0, 'normal', { buf: 'grit', pan });
        },
        updateTurretSlewAudio(angularVelNorm = 0) {
          if (!ctx || inHangarMode || prefs.mute || isPausedState) return;
          const now = ctx.currentTime;
          const v = Math.max(0, Math.min(1, angularVelNorm));
          turretGain.gain.setTargetAtTime(v > 0.04 ? v * 0.042 : 0, now, 0.06);
          turretOsc.frequency.setTargetAtTime(170 + v * 155, now, 0.06);
        },
        playMainGunFire(isPlayer = true, distance = 0, caliberMm = 120, ammoType = 'APFSDS', isScoped = false, mapId = 'map1', tankId = null) {
          if (!canPlay()) return;
          if (!isPlayer && distance > 300) return;
          pruneExpiredVoices();
          const prio = isPlayer ? 'critical' : (distance < 120 ? 'normal' : 'low');
          if (!isPlayer && distance > 110 && activeVoices >= MAX_LOW_VOICES) return;
          if (!isPlayer && !checkCooldown('ai_cannon', 65)) return;

          const atten = isPlayer ? 1.0 : Math.max(0.07, 1.0 / (1.0 + distance * 0.013));
          const airLp = isPlayer ? 14000 : calcAirAbsorptionHz(distance);
          const calRatio = Math.max(0, Math.min(1, ((caliberMm || 120) - 76) / (130 - 76)));
          const variant = pickVariant(isPlayer ? 'gun_player' : 'gun_ai', 4);
          const varPitch = [0.95, 1.0, 1.05, 0.98][variant];
          const pan = isPlayer ? randRange(-0.04, 0.04) : randRange(-0.28, 0.28);

          const ammoNorm = String(ammoType || 'APFSDS').toUpperCase();
          const isHe = ammoNorm.includes('HE') && !ammoNorm.includes('HEAT');
          const isHeat = ammoNorm.includes('HEAT');

          // 1. Real CC0 120mm Cannon Blast Sample (leading-silence trimmed, ±6% pitch randomization, distance falloff)
          const calPitch = (1.06 - calRatio * 0.14) * jitter(1.0, 0.06);
          const playedCannonSample = playSample('cannon_main', {
            gain: (isScoped ? 0.78 : 0.96) * (0.86 + calRatio * 0.22) * atten,
            rate: calPitch * (isHe ? 0.94 : 1.0),
            airLpHz: isScoped ? Math.min(airLp, 3200) : airLp,
            pan,
            priority: prio
          });
          if (!playedCannonSample) {
            // Procedural fallback while sample decodes
            const thumpHi = jitter((176 - calRatio * 68) * varPitch, 0.06);
            const thumpLo = jitter((46 - calRatio * 20) * (isHe ? 0.86 : 1.0), 0.06);
            const thumpDur = jitter(0.24 + calRatio * 0.16 + (isHe ? 0.08 : 0), 0.08);
            const thumpVol = (0.54 + calRatio * 0.18 + (isHe ? 0.08 : 0)) * atten;
            playTone(thumpHi, thumpLo, thumpDur, thumpVol, 'triangle', 0, prio, { drive: 'soft', pan });
            const crackFreq = jitter((1960 - calRatio * 580) * (isScoped ? 0.68 : 1.0), 0.10);
            playNoiseBurst(
              jitter(0.10 + calRatio * 0.04, 0.10),
              Math.min(airLp, crackFreq),
              randRange(0.75, 1.35),
              (0.46 + calRatio * 0.12) * atten * (isScoped ? 0.78 : 1.0),
              'lowpass',
              0,
              prio,
              { buf: 'white', drive: 'hard', airLpHz: airLp, pan }
            );
          }

          // Distant AI (>110m): deep air-absorbed rolling boom without burning extra voices
          if (!isPlayer && distance > 110) {
            playNoiseBurst(
              jitter(0.55 + calRatio * 0.22, 0.12),
              Math.min(airLp, jitter(310, 0.12)),
              0.6,
              0.24 * atten,
              'lowpass',
              randRange(0.05, 0.11),
              'low',
              { buf: 'brown', airLpHz: airLp, pan }
            );
            return;
          }

          // 3. Supersonic shockwave snap / round signature (AP sharp whip, HE deep boom, HEAT heavy whoosh)
          if (isHe) {
            playNoiseBurst(jitter(0.44 + calRatio * 0.16, 0.10), jitter(360, 0.10), 0.65, 0.36 * atten, 'lowpass', 0.014, prio, { buf: 'brown', freqEnd: 110, drive: 'soft', airLpHz: airLp, pan });
          } else if (isHeat) {
            playNoiseBurst(jitter(0.32 + calRatio * 0.12, 0.10), jitter(780, 0.12), randRange(1.1, 1.7), 0.30 * atten, 'bandpass', 0.012, prio, { buf: 'pink', freqEnd: 260, airLpHz: airLp, pan });
          } else {
            // AP / APFSDS supersonic shockwave whip-snap
            playNoiseBurst(jitter(0.068, 0.14), Math.min(airLp, jitter(3600, 0.14)), randRange(1.0, 1.9), 0.28 * atten * (isScoped ? 0.55 : 1.0), 'highpass', 0.008, prio, { buf: 'white', drive: 'hard', airLpHz: airLp, pan: -pan });
          }

          if (isPlayer) {
            // 4. Metallic breech ring (sharper & louder in Gunner Scope interior!)
            const ringBase = jitter((980 - calRatio * 240) * varPitch, 0.08);
            playTone(ringBase, ringBase * randRange(0.36, 0.46), jitter(0.22, 0.12), (isScoped ? 0.13 : 0.085) * atten, 'sine', 0.008, 'critical', { pan: randRange(-0.10, 0.10) });

            // Gunner Scope interior hull resonance, sharp breech slam & post-shot loader foley
            if (isScoped) {
              playTone(jitter(118, 0.08), jitter(48, 0.08), 0.16, 0.28, 'sine', 0.005, 'critical'); // Muted interior hull thud
              playNoiseBurst(0.055, jitter(1420, 0.12), 2.4, 0.22, 'bandpass', 0.032, 'critical', { buf: 'grit', drive: 'grit' }); // Mechanical breech recoil slam

              const pProf = ENGINE_PROFILES[tankId || 'm1a2'] || ENGINE_PROFILES.m1a2;
              if (pProf.autoloader) {
                // T-90A / Type 99A: Motorized autoloader carousel whine + hydraulic rammer thud
                const wDelay = randRange(0.58, 0.76);
                playTone(jitter(340, 0.08), jitter(520, 0.08), 0.42, 0.085, 'sawtooth', wDelay, 'normal', { filterFreq: 920, filterType: 'bandpass', filterQ: 2.2, pan: 0.14 });
                playTone(jitter(135, 0.10), jitter(58, 0.10), 0.13, 0.16, 'triangle', wDelay + 0.44, 'normal', { pan: -0.08 });
                playNoiseBurst(0.06, jitter(1100, 0.12), 2.2, 0.11, 'bandpass', wDelay + 0.45, 'normal', { buf: 'grit', pan: -0.08 });
              } else {
                // M1A2 / Leopard 2A7+ / Challenger 2: Manual loader hot casing clatter on turret basket floor
                const cDelay = randRange(0.48, 0.68);
                const cPan = randRange(-0.26, 0.26);
                playTone(jitter(1680, 0.12), jitter(1180, 0.10), 0.08, 0.09, 'triangle', cDelay, 'normal', { pan: cPan });
                playTone(jitter(2150, 0.12), jitter(1540, 0.10), 0.065, 0.075, 'sine', cDelay + randRange(0.09, 0.15), 'normal', { pan: cPan * 0.7 });
                playNoiseBurst(0.07, jitter(1900, 0.14), 2.6, 0.08, 'bandpass', cDelay + 0.02, 'normal', { buf: 'grit', pan: cPan });
              }
            }

            // 5. Map-Aware Tail Echoes
            const mId = String(mapId || 'map1').toLowerCase();
            if (mId === 'map2') {
              // Classic City: 2 to 3 randomized multi-tap urban concrete slapback echoes (90ms - 310ms)
              const tap1 = randRange(0.095, 0.155);
              const tap2 = randRange(0.185, 0.255);
              const tap3 = randRange(0.265, 0.315);
              playNoiseBurst(jitter(0.18, 0.12), jitter(720, 0.14), 1.1, 0.19, 'bandpass', tap1, 'normal', { buf: 'pink', pan: randRange(-0.48, -0.18) });
              playNoiseBurst(jitter(0.22, 0.12), jitter(520, 0.14), 0.9, 0.14, 'bandpass', tap2, 'normal', { buf: 'pink', pan: randRange(0.18, 0.48) });
              playNoiseBurst(jitter(0.28, 0.14), jitter(360, 0.14), 0.7, 0.10, 'lowpass',  tap3, 'low',    { buf: 'brown', pan: randRange(-0.22, 0.22) });
            } else if (mId === 'map3') {
              // Arid Desert Ridge: Wide dry desert thunder roll
              playNoiseBurst(jitter(0.82 + calRatio * 0.26, 0.10), jitter(440, 0.12), 0.55, 0.21, 'lowpass', 0.11, 'normal', { buf: 'brown', freqEnd: 130, pan: randRange(-0.18, 0.18) });
              playNoiseBurst(jitter(0.42, 0.14), jitter(960, 0.12), 0.9, 0.10, 'bandpass', randRange(0.18, 0.26), 'low', { buf: 'pink', freqEnd: 340, pan: randRange(-0.35, 0.35) });
            } else {
              // Map 1 European Forest: Diffused warm low-mid woodland rumble
              playNoiseBurst(jitter(0.64 + calRatio * 0.22, 0.12), jitter(320 - calRatio * 55, 0.12), 0.55, 0.19, 'lowpass', 0.13, 'normal', { buf: 'brown', freqEnd: 115, pan: randRange(-0.15, 0.15) });
            }
          }
        },
        playMgShot(distance = 0, caliberMm = 12.7, isPlayerArg = null) {
          if (!canPlay() || distance > 240) return;
          pruneExpiredVoices();
          const isPlayer = isPlayerArg === null ? (distance < 6) : !!isPlayerArg;
          const prio = isPlayer ? 'normal' : (distance < 90 ? 'normal' : 'low');
          if (!isPlayer && distance > 90 && activeVoices >= MAX_LOW_VOICES) return;
          const cal = Number(caliberMm) || 12.7;
          const minGap = cal >= 20 ? 55 : (cal <= 6.5 ? 24 : (cal <= 8 ? 34 : 44));
          if (!checkCooldown(isPlayer ? 'mg_player' : 'mg_ai', minGap)) return;

          const atten = isPlayer ? 1.0 : Math.max(0.06, 1.0 / (1.0 + distance * 0.019));
          const airLp = isPlayer ? 14000 : calcAirAbsorptionHz(distance);
          const pan = isPlayer ? randRange(-0.08, 0.08) : randRange(-0.32, 0.32);

          if (cal >= 20) {
            // 20mm / 30mm Autocannon: crisp pooled CC0 shot sample (±7% pitch jitter, distance falloff)
            const is30 = cal >= 28;
            const playedAc = playSample('autocannon', {
              gain: (is30 ? 0.72 : 0.60) * atten,
              rate: jitter(is30 ? 0.86 : 1.02, 0.07),
              airLpHz: airLp,
              pan,
              priority: isPlayer ? 'critical' : prio,
              maxDur: 0.34
            });
            if (!playedAc) {
              playTone(jitter(is30 ? 185 : 225, 0.08), jitter(is30 ? 56 : 72, 0.08), jitter(0.11, 0.10), (is30 ? 0.32 : 0.26) * atten, 'triangle', 0, isPlayer ? 'critical' : prio, { drive: 'hard', pan });
              playNoiseBurst(jitter(0.085, 0.10), Math.min(airLp, jitter(is30 ? 1550 : 1950, 0.12)), randRange(0.85, 1.45), (is30 ? 0.30 : 0.25) * atten, 'bandpass', 0, prio, { buf: 'white', drive: 'hard', airLpHz: airLp, pan });
            }
          } else if (cal <= 8.5) {
            // 7.62mm Coax / Light MG: crisp fast snappy crack + light mechanical bolt click
            playTone(jitter(390, 0.08), jitter(145, 0.08), jitter(0.036, 0.10), 0.12 * atten, 'square', 0, prio, { filterFreq: 1600, pan });
            playNoiseBurst(jitter(0.034, 0.12), Math.min(airLp, jitter(2950, 0.12)), randRange(1.1, 1.9), 0.17 * atten, 'bandpass', 0, prio, { buf: 'white', airLpHz: airLp, pan });
          } else {
            // 12.7mm / 14.5mm Heavy MG: chunky bark + mechanical bolt clack
            playTone(jitter(265, 0.08), jitter(88, 0.08), jitter(0.062, 0.10), 0.19 * atten, 'sawtooth', 0, prio, { drive: 'soft', filterFreq: 1200, pan });
            playNoiseBurst(jitter(0.052, 0.12), Math.min(airLp, jitter(2150, 0.12)), randRange(1.0, 1.7), 0.21 * atten, 'bandpass', 0, prio, { buf: 'white', drive: 'soft', airLpHz: airLp, pan });
            if (isPlayer && Math.random() < 0.55) {
              playNoiseBurst(0.024, jitter(3100, 0.14), 2.8, 0.075, 'bandpass', 0.015, 'normal', { buf: 'grit', pan: -pan });
            }
          }

          // Occasional brass casing ping on player bursts (~26% chance, randomized stereo pan)
          if (isPlayer && Math.random() < 0.26 && activeVoices < MAX_NORMAL_VOICES - 2) {
            const pingHz = cal >= 20 ? randRange(1550, 2150) : randRange(2800, 4100);
            playTone(pingHz, pingHz * 0.92, randRange(0.035, 0.065), 0.042, 'sine', randRange(0.055, 0.13), 'low', { pan: randRange(-0.42, 0.42) });
          }
        },
        playShellImpact(resultType = 'ground_wood', distance = 0, meta = null) {
          if (!canPlay()) return;
          const isDestr = resultType === 'destruction' || resultType === 'explode';
          if (distance > (isDestr ? 380 : 250)) return;
          pruneExpiredVoices();
          const isIncomingPlayer = distance < 12;
          const prio = (isDestr && distance < 120) || isIncomingPlayer ? 'critical' : (distance < 110 ? 'normal' : 'low');
          if (prio === 'low' && activeVoices >= MAX_LOW_VOICES) return;

          const minGap = isDestr ? 60 : (resultType === 'ricochet' ? 48 : 42);
          if (!checkCooldown('imp_' + resultType, minGap)) return;

          const atten = Math.max(0.08, 1.0 / (1.0 + distance * 0.014));
          const airLp = calcAirAbsorptionHz(distance);
          const v = pickVariant('imp_' + resultType, 4);
          const pan = meta?.pan !== undefined ? meta.pan : randRange(-0.24, 0.24);

          if (resultType === 'ricochet') {
            // Heavy metallic armor deflection: real CC0 ricochet sample (±8% pitch jitter) + sharp steel graze transient
            const playedRic = playSample('ricochet', {
              gain: 0.78 * atten,
              rate: jitter(0.94, 0.08),
              airLpHz: airLp,
              pan,
              priority: prio,
              maxDur: 0.72
            });
            // Subtle glancing steel strike transient so tank shell deflections feel heavy & metallic
            playNoiseBurst(jitter(0.048, 0.14), Math.min(airLp, jitter(2600, 0.14)), randRange(1.8, 3.0), 0.16 * atten, 'bandpass', 0, prio, { buf: 'grit', drive: 'hard', airLpHz: airLp, pan });
            if (!playedRic) {
              playTone(jitter(2150, 0.10), jitter(380, 0.12), jitter(0.46, 0.12), 0.22 * atten, 'sawtooth', 0.008, prio, { filterFreq: Math.min(airLp, 2800), filterType: 'bandpass', filterQ: 2.8, pan });
            }
          } else if (resultType === 'non_pen') {
            // Material-Aware Armor Block: real CC0 heavy metallic clang/thud + RHA gong / Composite damp / ERA crack
            const armorMat = meta?.armorMat || 'rha';
            if (armorMat === 'era') {
              playSample('non_pen', { gain: 0.58 * atten, rate: jitter(1.12, 0.06), airLpHz: airLp, pan, priority: prio, maxDur: 0.35 });
              playNoiseBurst(jitter(0.11, 0.12), Math.min(airLp, jitter(2600, 0.14)), randRange(0.9, 1.6), 0.34 * atten, 'bandpass', 0, prio, { buf: 'white', drive: 'hard', airLpHz: airLp, pan });
              playTone(jitter(240, 0.10), jitter(68, 0.10), 0.14, 0.26 * atten, 'triangle', 0, prio, { drive: 'hard', pan });
            } else if (armorMat === 'composite') {
              const playedComp = playSample('non_pen', { gain: 0.76 * atten, rate: jitter(0.74, 0.06), airLpHz: Math.min(airLp, 1150), pan, priority: prio, maxDur: 0.48 });
              const cBase = [156, 178, 138, 194][v];
              playTone(jitter(cBase, 0.08), jitter(cBase * 0.36, 0.08), jitter(0.14, 0.12), (playedComp ? 0.22 : 0.34) * atten, 'triangle', 0, prio, { drive: 'soft', pan });
            } else {
              // Heavy solid RHA steel block: real metallic thud/clang + subtle thick steel armor resonance
              const playedRha = playSample('non_pen', { gain: 0.84 * atten, rate: jitter(0.90, 0.06), airLpHz: Math.min(airLp, 2800), pan, priority: prio, maxDur: 0.58 });
              const gongF = jitter([255, 305, 225, 345][v], 0.08);
              playTone(gongF, gongF * 0.86, jitter(0.24, 0.12), (playedRha ? 0.18 : 0.28) * atten, 'triangle', 0, prio, { drive: 'soft', pan });
              if (!playedRha) {
                playTone(gongF * randRange(1.44, 1.54), gongF * 1.38, jitter(0.20, 0.14), 0.15 * atten, 'sine', 0.005, prio, { pan: -pan });
                playNoiseBurst(jitter(0.085, 0.12), Math.min(airLp, jitter(1120, 0.16)), randRange(1.6, 2.8), 0.20 * atten, 'bandpass', 0, prio, { buf: 'grit', airLpHz: airLp, pan });
              }
            }
          } else if (resultType === 'penetration') {
            // Heavy metallic crunch/impact sample (±6% pitch jitter) + optional subtle internal spall pings
            const playedPen = playSample('pen_hit', {
              gain: 0.84 * atten,
              rate: jitter(0.95, 0.06),
              airLpHz: airLp,
              pan,
              priority: prio
            });
            if (!playedPen) {
              const pBase = [195, 224, 168, 242][v];
              playTone(jitter(pBase, 0.08), jitter(46, 0.10), jitter(0.21, 0.12), 0.44 * atten, 'triangle', 0, prio, { drive: 'hard', pan });
              playNoiseBurst(jitter(0.24, 0.12), Math.min(airLp, jitter([1080, 1340, 860, 1480][v], 0.12)), randRange(0.85, 1.6), 0.34 * atten, 'bandpass', 0.006, prio, { buf: 'grit', freqEnd: 280, drive: 'grit', airLpHz: airLp, pan });
            }
            if (prio !== 'low') {
              const spallCount = isIncomingPlayer ? (2 + (v % 2)) : 1;
              for (let s = 0; s < spallCount; s++) {
                const sDelay = 0.042 + s * randRange(0.036, 0.058);
                const sFreq = randRange(1850, 4200);
                playTone(sFreq, sFreq * randRange(0.68, 0.88), randRange(0.032, 0.075), 0.09 * atten * (1 - s * 0.18), 'sine', sDelay, prio, { pan: randRange(-0.48, 0.48) });
              }
            }
          } else if (resultType === 'shatter') {
            // Brittle ceramic/tungsten core fracture burst + showering metal shrapnel ticks (4 templates)
            const crackF = jitter([2850, 3400, 2350, 3950][v], 0.10);
            playNoiseBurst(jitter(0.11, 0.14), Math.min(airLp, crackF), randRange(1.4, 2.8), 0.32 * atten, 'highpass', 0, prio, { buf: 'grit', drive: 'hard', airLpHz: airLp, pan });
            playTone(jitter(420, 0.12), jitter(135, 0.12), 0.12, 0.24 * atten, 'sawtooth', 0, prio, { drive: 'grit', filterFreq: 1400, pan });
            if (prio !== 'low') {
              const ticks = 3 + (v % 3);
              for (let t = 0; t < ticks; t++) {
                const tDelay = 0.025 + t * randRange(0.028, 0.052);
                const tFreq = randRange(2400, 5200);
                playNoiseBurst(randRange(0.018, 0.038), Math.min(airLp, tFreq), randRange(2.4, 4.5), 0.12 * atten * (1 - t * 0.14), 'bandpass', tDelay, 'normal', { buf: 'grit', pan: randRange(-0.55, 0.55) });
              }
            }
          } else if (isDestr) {
            // Realistic multi-layered tank destruction / ammo rack detonation (cinematic CC0 boom + sub-bass shockwave + metallic debris)
            const playedBoom = playSample('ammo_rack_boom', {
              gain: 1.0 * atten,
              rate: jitter(0.92, 0.06),
              airLpHz: airLp,
              pan,
              priority: 'critical'
            });
            // Deep pressure-wave sub-bass punch
            const blastP = [88, 76, 96, 82][v];
            playTone(jitter(blastP, 0.08), jitter(22, 0.08), jitter(0.68, 0.10), (playedBoom ? 0.36 : 0.66) * atten, 'triangle', 0, 'critical', { drive: 'soft', pan });
            if (!playedBoom) {
              playNoiseBurst(jitter(0.92, 0.10), Math.min(airLp, jitter(360, 0.12)), 0.55, 0.50 * atten, 'lowpass', 0, 'critical', { buf: 'brown', freqEnd: 95, drive: 'soft', airLpHz: airLp, pan });
            } else if (distance < 170) {
              // Subtle secondary metallic hull-tear crunch on close tank explosions
              playSample('pen_hit', { gain: 0.36 * atten, rate: jitter(0.76, 0.06), delay: 0.03, airLpHz: Math.min(airLp, 2200), pan: -pan, priority: 'normal', maxDur: 0.45 });
            }
          } else {
            // Dirt / Timber / Masonry ground impact (4 randomized variants)
            const gBase = jitter([122, 104, 138, 112][v], 0.10);
            playTone(gBase, jitter(42, 0.10), jitter(0.22, 0.12), 0.27 * atten, 'sine', 0, prio, { pan });
            playNoiseBurst(jitter(0.32, 0.14), Math.min(airLp, jitter(540, 0.14)), randRange(0.55, 1.05), 0.25 * atten, 'lowpass', 0, prio, { buf: 'pink', freqEnd: 150, airLpHz: airLp, pan });
          }
        },
        getActiveVoices: () => { pruneExpiredVoices(); return activeVoices; },
        playReloadClunk(tankId = null, isScoped = false) {
          if (!canPlay()) return;
          const prof = ENGINE_PROFILES[tankId || 'm1a2'] || ENGINE_PROFILES.m1a2;
          const boost = isScoped ? 1.25 : 1.0;
          if (prof.autoloader) {
            // Autoloader hydraulic tray lock + steel breech bolt clack
            playTone(jitter(310, 0.08), jitter(480, 0.08), 0.11, 0.11 * boost, 'sawtooth', 0, 'normal', { filterFreq: 860, filterType: 'bandpass', filterQ: 2.2 });
            playTone(jitter(185, 0.08), jitter(95, 0.08), 0.09, 0.18 * boost, 'triangle', 0.10, 'normal');
            playNoiseBurst(0.055, jitter(1450, 0.12), 2.4, 0.13 * boost, 'bandpass', 0.11, 'normal', { buf: 'grit' });
          } else {
            // Manual loader brass thump + heavy sliding breech-block latch
            playTone(jitter(215, 0.08), jitter(128, 0.08), 0.085, 0.17 * boost, 'triangle', 0, 'normal');
            playTone(jitter(560, 0.08), jitter(265, 0.08), 0.095, 0.14 * boost, 'square', 0.085, 'normal', { filterFreq: 1300 });
            playNoiseBurst(0.048, jitter(1850, 0.14), 2.5, 0.11 * boost, 'bandpass', 0.09, 'normal', { buf: 'grit' });
          }
        },
        playSmokeDeploy(distance = 0) {
          if (!canPlay() || distance > 220) return;
          const atten = Math.max(0.08, 1.0 / (1.0 + distance * 0.018));
          const played = playSample('smoke_deploy', {
            gain: 0.70 * atten,
            rate: jitter(1.0, 0.05),
            airLpHz: calcAirAbsorptionHz(distance),
            priority: distance < 25 ? 'critical' : 'normal'
          });
          if (!played) {
            playNoiseBurst(0.45, 1600, 1.2, 0.28 * atten, 'bandpass', 0, 'normal', { buf: 'white' });
          }
        },
        setBurningFireAudio(active = false, distance = 0) {
          if (!ctx || !sfxGain) return;
          const now = ctx.currentTime;
          if (!active || prefs.mute || inHangarMode || isPausedState || distance > 80) {
            if (fireLoopGain && fireLoopActive) {
              fireLoopGain.gain.setTargetAtTime(0, now, 0.08);
              fireLoopActive = false;
            }
            return;
          }
          const buf = sampleBuffers.fire_loop;
          if (!buf) return;
          if (!fireLoopGain) {
            fireLoopGain = ctx.createGain();
            fireLoopGain.gain.setValueAtTime(0, now);
            fireLoopGain.connect(sfxGain);
          }
          if (!fireLoopSrc) {
            fireLoopSrc = ctx.createBufferSource();
            fireLoopSrc.buffer = buf;
            fireLoopSrc.loop = true;
            fireLoopSrc.connect(fireLoopGain);
            fireLoopSrc.start(now);
          }
          const atten = Math.max(0.06, 1.0 / (1.0 + distance * 0.045));
          setParamIfChanged(fireLoopGain.gain, 0.34 * atten, now, 0.10, 0.004);
          fireLoopActive = true;
        },
        playUiHitMarker() {
          if (!playSample('ui_click', { gain: 0.48, rate: jitter(1.22, 0.05), priority: 'critical' })) {
            playTone(jitter(1320, 0.05), jitter(880, 0.05), 0.055, 0.18, 'triangle', 0, 'critical');
          }
        },
        playUiClick() {
          if (!playSample('ui_click', { gain: 0.42, rate: jitter(1.0, 0.05), priority: 'normal' })) {
            playTone(jitter(1180, 0.04), 920, 0.025, 0.055, 'sine');
          }
        },
        playUiTick() {
          if (!playSample('ui_click', { gain: 0.34, rate: jitter(1.06, 0.05), priority: 'normal' })) {
            playTone(jitter(1180, 0.04), 920, 0.025, 0.055, 'sine');
          }
        },
        playUiLatch() {
          if (!playSample('ui_click', { gain: 0.46, rate: jitter(0.88, 0.05), priority: 'normal' })) {
            playTone(jitter(460, 0.05), 180, 0.055, 0.11, 'triangle');
          }
        },
        playUiRackClunk() { playTone(jitter(280, 0.06), 95, 0.085, 0.15, 'triangle'); playNoiseBurst(0.04, jitter(1400, 0.10), 1.8, 0.08, 'bandpass', 0, 'normal', { buf: 'grit' }); },
        playBattleConfirm() { playTone(196, 392, 0.34, 0.24, 'triangle'); playTone(293.6, 587.3, 0.42, 0.16, 'sine', 0.07); },
        playHydraulicThud() { playTone(jitter(98, 0.06), 42, 0.18, 0.22, 'sine'); playNoiseBurst(0.11, 240, 1.1, 0.11, 'lowpass', 0, 'normal', { buf: 'brown' }); },
        getDiagnostics: () => ({
          unlocked,
          state: ctx ? ctx.state : 'uninitialized',
          activeVoices: (pruneExpiredVoices(), activeVoices),
          buffersReady: !!(whiteBuf && pinkBuf && brownBuf && gritBuf),
          samplesLoaded: `${sampleLoadedCount}/${Object.keys(SAMPLE_URLS).length}`,
          fireLoopActive,
          simRpmNorm: +simRpmNorm.toFixed(2),
          turbineSpool: +turbineSpool.toFixed(2),
          curGear
        })
      };
    })();
if (typeof window !== "undefined") window.AudioEngine = AudioEngine;
