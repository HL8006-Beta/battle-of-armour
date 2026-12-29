/* ==========================================================================
   Battle of Armour — Real-Time Performance Telemetry & Lag-Spike Profiler
   Records per-frame FPS, frame time, 5-second rolling buckets, GPU draw calls,
   triangles, memory, CPU stage timings, and automatic lag-spike root causes.
   ========================================================================== */

export const BoaTelemetry = (() => {
  const SPIKE_MS_THRESHOLD = 33.4;   // < 30 FPS
  const SEVERE_SPIKE_MS = 55.0;      // < 18 FPS
  const MAX_STORED_SPIKES = 60;      // Keep top worst spikes across the ENTIRE session
  const MAX_BUCKETS = 720;           // Up to 60 minutes of 5-second intervals

  let recording = false;
  let sessionLabel = 'session';
  let startWallMs = 0;
  let lastFrameWallMs = 0;
  let currentPhase = 'hangar';

  // Aggregate session counters
  let totalFrames = 0;
  let totalFrameMs = 0;
  let totalSpikeCount = 0;
  let globalMinFps = 999;
  let globalMaxMs = 0;
  const allFrameSamples = [];        // Capped reservoir for accurate 1% low / p95
  const MAX_RESERVOIR = 18000;

  // 5-second bucket state
  let bucketIdx = 0;
  let bucketStartSec = 0;
  let bFrames = 0;
  let bSumMs = 0;
  let bMaxMs = 0;
  let bCallsSum = 0;
  let bTrisSum = 0;
  let bSpikes = 0;
  let bSamples = [];
  let bStageSums = Object.create(null);
  let bSceneCounts = Object.create(null);

  const buckets5s = [];
  const spikes = [];
  const byScene = Object.create(null);
  const causeCounts = Object.create(null);

  function resetState() {
    totalFrames = 0;
    totalFrameMs = 0;
    totalSpikeCount = 0;
    globalMinFps = 999;
    globalMaxMs = 0;
    allFrameSamples.length = 0;

    bucketIdx = 0;
    bucketStartSec = 0;
    bFrames = 0;
    bSumMs = 0;
    bMaxMs = 0;
    bCallsSum = 0;
    bTrisSum = 0;
    bSpikes = 0;
    bSamples = [];
    bStageSums = Object.create(null);
    bSceneCounts = Object.create(null);

    buckets5s.length = 0;
    spikes.length = 0;
    for (const k of Object.keys(byScene)) delete byScene[k];
    for (const k of Object.keys(causeCounts)) delete causeCounts[k];
  }

  function percentile(sortedArr, p) {
    if (!sortedArr.length) return 0;
    const idx = Math.min(sortedArr.length - 1, Math.max(0, Math.floor(sortedArr.length * p)));
    return sortedArr[idx];
  }

  function classifySpikeCause(sceneTag, frameMs, calls, tris, topStage, topStageMs) {
    if (frameMs >= 140 && (topStageMs < frameMs * 0.45)) {
      return 'Scene/Map Build or Shader Compile Stall';
    }
    if (sceneTag.startsWith('menu:') && calls > 25) {
      return 'Hidden Hangar 3D Rendering Behind Fullscreen Menu';
    }
    if (topStage === 'webgl_render' || topStage === 'hangar_render') {
      if (tris > 260000) return 'High Scenery/Mesh Triangle Load (GPU Vertex/Overdraw)';
      if (calls > 180) return 'High WebGL Draw Calls (Unbatched Props/Tracks)';
      return 'WebGL GPU Render & Shadow/Alpha-Test Overdraw';
    }
    if (topStage === 'physics_ai' || topStage === 'raycast_pen') {
      return 'AI Pathing, LOS Raycasts & Track Animation CPU';
    }
    if (topStage === 'explosions_vfx' || topStage === 'wreck_char' || topStage === 'ammo_rack') {
      return 'Combat VFX / Explosion / Smoke Burst';
    }
    if (topStage === 'hud_minimap') {
      return 'HUD / Minimap DOM & Canvas Redraw';
    }
    if (topStage === 'audio') {
      return 'Web Audio Decode / Voice Scheduling';
    }
    if (frameMs >= SEVERE_SPIKE_MS && topStageMs < frameMs * 0.35) {
      return 'Browser GC / Compositor Stall';
    }
    return 'General Main-Thread / GPU Sync';
  }

  function flushBucket(force = false) {
    if (bFrames === 0) return;
    if (!force && buckets5s.length >= MAX_BUCKETS) return;
    const sorted = bSamples.slice().sort((a, b) => a - b);
    const avgMs = bSumMs / bFrames;
    const avgFps = avgMs > 0 ? 1000 / avgMs : 0;
    const p95Ms = percentile(sorted, 0.95);
    const minFps = bMaxMs > 0 ? 1000 / bMaxMs : 0;

    let dominantScene = currentPhase;
    let bestScCnt = -1;
    for (const k of Object.keys(bSceneCounts)) {
      if (bSceneCounts[k] > bestScCnt) { bestScCnt = bSceneCounts[k]; dominantScene = k; }
    }

    let topStage = 'webgl_render';
    let topStageAvg = 0;
    for (const k of Object.keys(bStageSums)) {
      const avg = bStageSums[k] / bFrames;
      if (avg > topStageAvg) { topStageAvg = avg; topStage = k; }
    }

    const t0 = bucketIdx * 5;
    buckets5s.push({
      index: bucketIdx,
      window: `${t0}s-${t0 + 5}s`,
      tStartSec: t0,
      tEndSec: t0 + 5,
      scene: dominantScene,
      frames: bFrames,
      avgFps: +avgFps.toFixed(1),
      avgFrameMs: +avgMs.toFixed(2),
      p95FrameMs: +p95Ms.toFixed(2),
      maxFrameMs: +bMaxMs.toFixed(2),
      minFps: +minFps.toFixed(1),
      avgCalls: Math.round(bCallsSum / bFrames),
      avgTriangles: Math.round(bTrisSum / bFrames),
      spikes: bSpikes,
      topStage,
      topStageMs: +topStageAvg.toFixed(2)
    });

    bucketIdx += 1;
    bucketStartSec = bucketIdx * 5;
    bFrames = 0;
    bSumMs = 0;
    bMaxMs = 0;
    bCallsSum = 0;
    bTrisSum = 0;
    bSpikes = 0;
    bSamples = [];
    bStageSums = Object.create(null);
    bSceneCounts = Object.create(null);
  }

  function start(label = 'benchmark') {
    resetState();
    sessionLabel = String(label || 'benchmark');
    startWallMs = performance.now();
    lastFrameWallMs = startWallMs;
    recording = true;
    console.log(`[BoaTelemetry] Recording started (${sessionLabel})`);
    return true;
  }

  function stop() {
    if (!recording) return getReport();
    flushBucket(true);
    recording = false;
    const rep = getReport();
    console.log(`[BoaTelemetry] Recording stopped (${sessionLabel}) | ${rep.summary.durationSec}s | avg ${rep.summary.avgFps} FPS | 1% low ${rep.summary.onePctLowFps} FPS | spikes ${rep.summary.spikeCount}`);
    return rep;
  }

  function markPhase(phaseLabel) {
    currentPhase = String(phaseLabel || 'unknown');
  }

  function recordFrame(sample) {
    if (!recording || !sample) return;
    const now = performance.now();
    const rawWallDt = Math.max(0.5, now - lastFrameWallMs);
    lastFrameWallMs = now;
    const tSec = (now - startWallMs) * 0.001;
    // Use actual wall-clock frame pacing (captures GPU stalls, GC pauses & render bottlenecks!)
    const frameMs = Math.min(2000, Math.max(sample.cpuMs || 0, rawWallDt));
    const fps = 1000 / Math.max(0.5, frameMs);
    const sceneTag = sample.sceneTag || currentPhase || 'unknown';
    const calls = sample.calls || 0;
    const tris = sample.triangles || 0;
    const stages = sample.stages || null;

    // Close completed 5-second bucket(s)
    while (tSec >= bucketStartSec + 5.0 && bFrames > 0) {
      flushBucket(false);
    }
    if (tSec >= bucketStartSec + 5.0 && bFrames === 0) {
      bucketIdx = Math.floor(tSec / 5.0);
      bucketStartSec = bucketIdx * 5.0;
    }

    totalFrames += 1;
    totalFrameMs += frameMs;
    if (fps < globalMinFps) globalMinFps = fps;
    if (frameMs > globalMaxMs) globalMaxMs = frameMs;
    if (allFrameSamples.length < MAX_RESERVOIR) {
      allFrameSamples.push(frameMs);
    } else {
      const rIdx = Math.floor(Math.random() * totalFrames);
      if (rIdx < MAX_RESERVOIR) allFrameSamples[rIdx] = frameMs;
    }

    bFrames += 1;
    bSumMs += frameMs;
    if (frameMs > bMaxMs) bMaxMs = frameMs;
    bCallsSum += calls;
    bTrisSum += tris;
    bSamples.push(frameMs);
    bSceneCounts[sceneTag] = (bSceneCounts[sceneTag] || 0) + 1;

    let topStage = sample.defaultStage || 'webgl_render';
    let topStageMs = 0;
    if (stages) {
      for (const k of Object.keys(stages)) {
        const v = Number(stages[k]) || 0;
        bStageSums[k] = (bStageSums[k] || 0) + v;
        if (v > topStageMs) { topStageMs = v; topStage = k; }
      }
    } else {
      topStageMs = sample.cpuMs || 0;
      bStageSums[topStage] = (bStageSums[topStage] || 0) + topStageMs;
    }

    // Per-scene rollup
    let sc = byScene[sceneTag];
    if (!sc) {
      sc = { frames: 0, sumMs: 0, maxMs: 0, sumCalls: 0, sumTris: 0, spikes: 0, samples: [], stageSums: Object.create(null) };
      byScene[sceneTag] = sc;
    }
    sc.frames += 1;
    sc.sumMs += frameMs;
    if (frameMs > sc.maxMs) sc.maxMs = frameMs;
    sc.sumCalls += calls;
    sc.sumTris += tris;
    if (sc.samples.length < 4000) sc.samples.push(frameMs);
    if (stages) {
      for (const k of Object.keys(stages)) sc.stageSums[k] = (sc.stageSums[k] || 0) + (Number(stages[k]) || 0);
    } else {
      sc.stageSums[topStage] = (sc.stageSums[topStage] || 0) + topStageMs;
    }

    // Automatic sudden lag-spike capture & root-cause tagging
    if (frameMs >= SPIKE_MS_THRESHOLD) {
      totalSpikeCount += 1;
      bSpikes += 1;
      sc.spikes += 1;
      const cause = classifySpikeCause(sceneTag, frameMs, calls, tris, topStage, topStageMs);
      causeCounts[cause] = (causeCounts[cause] || 0) + 1;
      const entry = {
        tSec: +tSec.toFixed(2),
        scene: sceneTag,
        frameMs: +frameMs.toFixed(1),
        fps: +(1000 / frameMs).toFixed(1),
        calls,
        triangles: tris,
        topStage,
        topStageMs: +topStageMs.toFixed(1),
        cause,
        heapMB: (performance && performance.memory) ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null
      };
      if (spikes.length < MAX_STORED_SPIKES) {
        spikes.push(entry);
      } else {
        // Replace smallest stored spike if this one is worse, ensuring worst spikes across ALL phases are kept!
        let minIdx = 0;
        for (let si = 1; si < spikes.length; si++) {
          if (spikes[si].frameMs < spikes[minIdx].frameMs) minIdx = si;
        }
        if (entry.frameMs > spikes[minIdx].frameMs) spikes[minIdx] = entry;
      }
    }
  }

  function getReport() {
    const durationSec = startWallMs ? +((performance.now() - startWallMs) * 0.001).toFixed(1) : 0;
    const sortedAll = allFrameSamples.slice().sort((a, b) => a - b);
    const avgFrameMs = totalFrames > 0 ? totalFrameMs / totalFrames : 0;
    const avgFps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;
    const p95Ms = percentile(sortedAll, 0.95);
    const p99Ms = percentile(sortedAll, 0.99);
    const onePctLowFps = p99Ms > 0 ? 1000 / p99Ms : 0;

    const sceneSummary = {};
    for (const k of Object.keys(byScene)) {
      const sc = byScene[k];
      const sSorted = sc.samples.slice().sort((a, b) => a - b);
      const sAvgMs = sc.frames > 0 ? sc.sumMs / sc.frames : 0;
      const sP99 = percentile(sSorted, 0.99);
      let topSt = 'webgl_render', topVal = 0;
      for (const sk of Object.keys(sc.stageSums)) {
        const av = sc.stageSums[sk] / Math.max(1, sc.frames);
        if (av > topVal) { topVal = av; topSt = sk; }
      }
      sceneSummary[k] = {
        frames: sc.frames,
        avgFps: +(sAvgMs > 0 ? 1000 / sAvgMs : 0).toFixed(1),
        avgFrameMs: +sAvgMs.toFixed(2),
        onePctLowFps: +(sP99 > 0 ? 1000 / sP99 : 0).toFixed(1),
        maxFrameMs: +sc.maxMs.toFixed(1),
        avgCalls: Math.round(sc.sumCalls / Math.max(1, sc.frames)),
        avgTriangles: Math.round(sc.sumTris / Math.max(1, sc.frames)),
        spikes: sc.spikes,
        topStage: topSt,
        topStageMs: +topVal.toFixed(2)
      };
    }

    return {
      sessionLabel,
      recording,
      summary: {
        durationSec,
        totalFrames,
        avgFps: +avgFps.toFixed(1),
        avgFrameMs: +avgFrameMs.toFixed(2),
        p95FrameMs: +p95Ms.toFixed(2),
        onePctLowFps: +onePctLowFps.toFixed(1),
        worstFrameMs: +globalMaxMs.toFixed(1),
        minFps: +(globalMinFps < 999 ? globalMinFps : 0).toFixed(1),
        spikeCount: totalSpikeCount
      },
      byScene: sceneSummary,
      buckets5s: buckets5s.slice(),
      spikeCauseBreakdown: { ...causeCounts },
      topSpikes: spikes.slice().sort((a, b) => b.frameMs - a.frameMs).slice(0, 30)
    };
  }

  /**
   * Walks a live Three.js scene graph and breaks down visible meshes, shadow casters,
   * instanced meshes, and triangle counts by subsystem (trees, rocks, grass, buildings,
   * player tank, AI tanks, tracks, modular armor, VFX, etc.).
   */
  function auditSceneGraph(rootScene, opts = {}) {
    if (!rootScene) return null;
    const playerObj = opts.playerObj || null;
    const aiRoots = new Set(opts.aiRoots || []);
    const cats = Object.create(null);
    const addCat = (key, tris, isShadow, isInst, instCount, nameSample) => {
      let c = cats[key];
      if (!c) { c = { meshes: 0, shadowCasters: 0, instancedMeshes: 0, instances: 0, triangles: 0, samples: [] }; cats[key] = c; }
      c.meshes += 1;
      if (isShadow) c.shadowCasters += 1;
      if (isInst) { c.instancedMeshes += 1; c.instances += instCount; }
      c.triangles += tris;
      if (nameSample && c.samples.length < 6 && !c.samples.includes(nameSample)) c.samples.push(nameSample);
    };

    const getTriCount = (obj) => {
      const g = obj.geometry;
      if (!g) return 0;
      const base = g.index ? (g.index.count / 3) : (g.attributes?.position ? g.attributes.position.count / 3 : 0);
      const mult = obj.isInstancedMesh ? Math.max(0, obj.count || 0) : 1;
      return Math.round(base * mult);
    };

    const classifyNode = (node) => {
      let cur = node;
      let underPlayer = false;
      let underAi = false;
      let isArmor = false;
      let isTrack = false;
      let isSecW = false;
      const chainNames = [];
      while (cur && cur !== rootScene) {
        if (cur === playerObj) underPlayer = true;
        if (aiRoots.has(cur)) underAi = true;
        const nm = String(cur.name || '');
        if (nm) chainNames.push(nm);
        if (nm.startsWith('EngineeringArmor_') || nm.startsWith('TankEngArmor_') || nm.startsWith('EngSlot_') || cur.userData?._isEngineeringMountGroup) isArmor = true;
        if (nm.includes('Track') || nm.includes('track') || cur.userData?._isTrackBelt || cur.userData?._trackInstanced) isTrack = true;
        if (nm === 'EquippedSecondaryWeaponWrap' || nm.includes('SecW')) isSecW = true;
        cur = cur.parent;
      }
      const joined = chainNames.join(' ').toLowerCase();
      if (underPlayer) {
        if (isTrack) return 'player:tracks';
        if (isArmor) return 'player:modular_armor';
        if (isSecW) return 'player:secondary_weapon';
        return 'player:chassis_turret';
      }
      if (underAi) {
        if (isTrack) return 'ai:tracks';
        if (isArmor) return 'ai:modular_armor';
        if (isSecW) return 'ai:secondary_weapon';
        return 'ai:chassis_turret';
      }
      if (joined.includes('tree') || joined.includes('pine') || joined.includes('oak') || joined.includes('birch') || joined.includes('palm') || joined.includes('spruce') || joined.includes('foliage') || joined.includes('fallen')) return 'scenery:trees';
      if (joined.includes('grass') || joined.includes('bush') || joined.includes('fern') || joined.includes('scrub')) return 'scenery:grass_bushes';
      if (joined.includes('rock') || joined.includes('boulder') || joined.includes('cliff') || joined.includes('mesa') || joined.includes('stone')) return 'scenery:rocks_cliffs';
      if (joined.includes('building') || joined.includes('city') || joined.includes('town') || joined.includes('house') || joined.includes('wall') || joined.includes('street')) return 'scenery:buildings_city';
      if (joined.includes('staticchunks') || joined.includes('chunk')) return 'scenery:static_chunks';
      if (joined.includes('terrain') || joined.includes('ground') || joined.includes('water') || joined.includes('river') || joined.includes('canal')) return 'scenery:terrain_water';
      if (joined.includes('bridge') || joined.includes('road')) return 'scenery:bridges_roads';
      if (joined.includes('decal') || joined.includes('smoke') || joined.includes('fire') || joined.includes('tracer') || joined.includes('spark') || joined.includes('shell')) return 'vfx_combat';
      return 'other:' + (chainNames[chainNames.length - 1] || node.name || node.type || 'unnamed').slice(0, 28);
    };

    const stack = [{ obj: rootScene, vis: true }];
    let totalMeshes = 0, totalShadows = 0, totalTris = 0;
    while (stack.length) {
      const { obj, vis } = stack.pop();
      const nowVis = vis && obj.visible !== false;
      if (!nowVis) continue;
      if (obj.isMesh || obj.isInstancedMesh) {
        if (obj.isInstancedMesh && (obj.count || 0) <= 0) continue;
        const tris = getTriCount(obj);
        const cat = classifyNode(obj);
        addCat(cat, tris, !!obj.castShadow, !!obj.isInstancedMesh, obj.isInstancedMesh ? (obj.count || 0) : 0, obj.name || obj.parent?.name || '');
        totalMeshes += 1;
        if (obj.castShadow) totalShadows += 1;
        totalTris += tris;
      }
      if (obj.children && obj.children.length) {
        for (let i = obj.children.length - 1; i >= 0; i--) {
          stack.push({ obj: obj.children[i], vis: nowVis });
        }
      }
    }
    return { totalMeshes, totalShadows, totalTris, categories: cats };
  }

  function exportJson() {
    const rep = getReport();
    try {
      const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `boa-telemetry-${sessionLabel}-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (_) {}
    return rep;
  }

  return {
    start,
    stop,
    isRecording: () => recording,
    markPhase,
    recordFrame,
    auditSceneGraph,
    getReport,
    exportJson
  };
})();

if (typeof window !== 'undefined') window.BoaTelemetry = BoaTelemetry;
