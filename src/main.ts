import './ui/styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BORESCOPE_PORTS,
  EXPLODE_OFFSETS,
  STAGE_CALLOUTS,
  STAGE_CAMERA_PRESETS,
  type BorescopePortKey,
  type ModuleKey,
} from './config/constants';
import { appState, type QualityTier, type StudioTheme, type ViewMode } from './config/state';
import { clamp, smoothstep } from './physics/aerodynamics';
import { TurbojetPhysicsEngine } from './physics/TurbojetPhysicsEngine';
import { TurbojetAudioEngine } from './audio/TurbojetAudioEngine';
import { createVolumeNoise3D } from './materials/volumeNoise3D';
import { createProceduralTexturePack } from './materials/proceduralTextures';
import { createMaterialLibrary } from './materials/materialLibrary';
import { createStudioLighting } from './materials/studioIBL';
import { createStudioFloor } from './shaders/floorReflectShader';
import { assembleTurbojetEngine } from './cad/EngineAssembler';
import { CfdWindTunnel } from './effects/CfdWindTunnel';
import { createParticleSystems } from './effects/ParticleSystems';
import { createForceVectorsOverlay } from './effects/ForceVectorsOverlay';
import { createRenderPipeline } from './rendering/RenderPipeline';
import { FilmDirector } from './cinema/FilmDirector';
import { WebCodecsExporter } from './cinema/WebCodecsExporter';
import { EicasDisplay } from './ui/EicasDisplay';
import { createCadInspector, MODULE_METADATA } from './ui/CadInspector';
import { createHudController } from './ui/HudController';

function bootstrap(): void {
  const container = document.getElementById('canvas-container');
  if (!container) return;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    34,
    Math.max(320, window.innerWidth) / Math.max(200, window.innerHeight),
    0.02,
    140
  );
  camera.position.set(-1.1, 1.05, 7.2);

  // 1. Physics, Textures, 64^3 3D Volumetric Noise & Render Pipeline
  const physics = new TurbojetPhysicsEngine();
  const audio = new TurbojetAudioEngine();

  // Temp pipeline init
  const volNoise3D = createVolumeNoise3D(64);
  const texPack = createProceduralTexturePack(4);
  const pipeline = createRenderPipeline(container, scene, camera, texPack.turbAtlas);
  const mats = createMaterialLibrary(texPack);

  // 2. HDR Softbox Studio IBL & Floor
  const lights = createStudioLighting(pipeline.renderer, scene);
  const floor = createStudioFloor();
  scene.add(floor.group);

  // 3. Modular Zero-Bypass Supersonic Afterburning Turbojet Assembly
  const engine = assembleTurbojetEngine(mats, volNoise3D);
  scene.add(engine.root);

  // 4. Effects (Wall-Contained CFD + Schlieren, Particles, Axial Force Vectors)
  const cfd = new CfdWindTunnel(scene, texPack.turbAtlas);
  const particles = createParticleSystems(scene, engine.modules.inlet, engine.modules.agb, texPack.softSprite);
  const forceVectors = createForceVectorsOverlay(scene);

  // 5. OrbitControls & Smooth Camera Transitions
  const controls = new OrbitControls(camera, pipeline.renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.minDistance = 0.22;
  controls.maxDistance = 24.0;
  const camGoal = { active: false, pos: new THREE.Vector3(), target: new THREE.Vector3() };

  const showToast = (msg: string, durationMs = 3400): void => {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('visible');
    window.clearTimeout((showToast as unknown as { _tid?: number })._tid);
    (showToast as unknown as { _tid?: number })._tid = window.setTimeout(() => t.classList.remove('visible'), durationMs);
  };

  const fitCameraToEngine = (immediate = false): void => {
    const box = new THREE.Box3();
    engine.root.updateMatrixWorld(true);
    engine.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.visible && !obj.userData.excludeFromFit) {
        let p = obj.parent;
        let vis = true;
        while (p) {
          if (!p.visible) {
            vis = false;
            break;
          }
          p = p.parent;
        }
        if (vis) box.expandByObject(obj);
      }
    });
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(fovRad / 2) * camera.aspect);
    const dist = Math.max((size.y * 0.5) / Math.tan(fovRad / 2), (size.x * 0.5) / Math.tan(hFovRad / 2)) * 1.15 + size.z * 0.55;
    const targetPos = new THREE.Vector3(center.x - dist * 0.22, center.y + dist * 0.16, center.z + dist * 0.94);
    if (immediate) {
      camera.position.copy(targetPos);
      controls.target.copy(center);
      controls.update();
      camGoal.active = false;
    } else {
      camGoal.pos.copy(targetPos);
      camGoal.target.copy(center);
      camGoal.active = true;
    }
  };

  // FLIR Thermal IR Material Swapper (up to 2,000 C)
  const flirSavedMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const flirTempMats: Partial<Record<ModuleKey, THREE.MeshBasicMaterial>> = {};
  const flirRaycaster = new THREE.Raycaster();

  const setFlirMode = (on: boolean): void => {
    appState.flirEnabled = on;
    pipeline.flirPass.uniforms.uEnabled.value = on ? 1.0 : 0.0;
    if (pipeline.gtaoPass) pipeline.gtaoPass.enabled = appState.qualityTier === 'ULTRA' && !on && !appState.exportActive;
    document.getElementById('flir-hud')?.classList.toggle('visible', on);
    document.getElementById('btn-flir')?.classList.toggle('active', on);
    document.getElementById('q-flir')?.classList.toggle('active', on);
    if (on) {
      (Object.entries(engine.modules) as Array<[ModuleKey, THREE.Group]>).forEach(([k, grp]) => {
        if (!flirTempMats[k]) flirTempMats[k] = new THREE.MeshBasicMaterial({ color: 0x333333 });
        grp.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.isMesh && !m.userData.excludeFromFit) {
            if (!flirSavedMats.has(m)) flirSavedMats.set(m, m.material);
            m.material = flirTempMats[k]!;
          }
        });
      });
    } else {
      flirSavedMats.forEach((origMat, mesh) => {
        mesh.material = origMat;
      });
      flirSavedMats.clear();
    }
  };

  const setViewMode = (m: ViewMode): void => {
    appState.viewMode = m;
    engine.applyViewMode(m);
  };

  const setStudioTheme = (theme: StudioTheme): void => {
    appState.studioTheme = theme;
    document.body.classList.remove('theme-imax', 'theme-light');
    if (theme === 'imax') document.body.classList.add('theme-imax');
    else if (theme === 'pearl') document.body.classList.add('theme-light');
    ['obsidian', 'imax', 'pearl'].forEach((t) =>
      document.getElementById(`btn-studio-${t}`)?.classList.toggle('active', t === theme)
    );
    floor.uniforms.uLightMode.value = theme === 'pearl' ? 1.0 : 0.0;
    floor.shadowMat.opacity = theme === 'pearl' ? 0.22 : 0.36;
    lights.hemiLight.intensity = theme === 'pearl' ? 0.62 : theme === 'imax' ? 0.24 : 0.36;
  };

  const setTimeScale = (ts: number): void => {
    physics.timeScale = clamp(ts, 0.03, 1.0);
    const s = document.getElementById('timescale-slider') as HTMLInputElement | null;
    if (s) s.value = String(Math.round(physics.timeScale * 100));
    const v = document.getElementById('timescale-val');
    if (v) v.textContent = `${physics.timeScale.toFixed(2)}x`;
    document.getElementById('q-slomo')?.classList.toggle('active', physics.timeScale < 0.25);
  };

  const setBorescopeMode = (on: boolean, port: BorescopePortKey = appState.borescopePort): void => {
    appState.borescopeActive = on;
    appState.borescopePort = port;
    document.getElementById('borescope-hud')?.classList.toggle('visible', on);
    document.getElementById('bs-port-bar')?.classList.toggle('visible', on);
    document.getElementById('btn-borescope')?.classList.toggle('active', on);
    document.getElementById('q-scope')?.classList.toggle('active', on);
    document.querySelectorAll<HTMLElement>('[data-bs]').forEach((b) => b.classList.toggle('active', b.dataset.bs === port));
    if (on) {
      if (appState.viewMode !== 'cutaway') setViewMode('cutaway');
      const cfg = BORESCOPE_PORTS[port];
      camera.fov = 68;
      camera.updateProjectionMatrix();
      camGoal.pos.set(...cfg.pos);
      camGoal.target.set(...cfg.look);
      camGoal.active = true;
      lights.borescopeLight.intensity = 3.8;
    } else {
      camera.fov = 34;
      camera.updateProjectionMatrix();
      lights.borescopeLight.intensity = 0.0;
      if (!director.active) fitCameraToEngine(false);
    }
  };

  const applyQualityTier = (tier: QualityTier): void => {
    appState.qualityTier = tier;
    pipeline.applyQualityTier(tier, appState.flirEnabled, appState.exportActive, engine.exhaustPlume.uniforms.uSteps);
    ['ultra', 'high', 'perf'].forEach((t) =>
      document.getElementById(`btn-tier-${t}`)?.classList.toggle('active', t.toUpperCase() === tier)
    );
  };

  const selectStage = (stage: string): void => {
    if (appState.borescopeActive) setBorescopeMode(false);
    appState.stage = stage;
    document.querySelectorAll<HTMLElement>('.stage-btn').forEach((b) => b.classList.toggle('active', b.dataset.stage === stage));
    const card = document.getElementById('callout-card');
    if (stage !== 'all' && STAGE_CALLOUTS[stage] && !director.active) {
      const info = STAGE_CALLOUTS[stage];
      const setT = (id: string, txt: string): void => {
        const el = document.getElementById(id);
        if (el) el.textContent = txt;
      };
      setT('callout-station', info.station);
      setT('callout-title', info.title);
      setT('callout-desc', info.desc);
      const specs = document.getElementById('callout-specs');
      if (specs) specs.innerHTML = info.specs.map((s) => `<span class="spec-chip">${s}</span>`).join('');
      card?.classList.add('visible');
    } else {
      card?.classList.remove('visible');
    }
    if (stage === 'all') fitCameraToEngine(false);
    else if (STAGE_CAMERA_PRESETS[stage]) {
      const p = STAGE_CAMERA_PRESETS[stage];
      camGoal.pos.set(...p.pos);
      camGoal.target.set(...p.target);
      camGoal.active = true;
    }
  };

  // 6. 120-Second 30-Shot IMAX FilmDirector
  let hudWasHidden = false;
  let dofWasOn = false;
  let hudControls: ReturnType<typeof createHudController> | null = null;

  const director = new FilmDirector({
    setViewMode,
    setStudioTheme,
    setFlirMode,
    setBorescopeMode,
    setCfdSmoke: (on) => {
      cfd.enabled = on;
      document.getElementById('btn-cfd-smoke')?.classList.toggle('active', on);
      document.getElementById('q-cfd')?.classList.toggle('active', on);
    },
    setSchlieren: (on) => {
      cfd.schlierenEnabled = on;
      document.getElementById('btn-schlieren')?.classList.toggle('active', on);
      document.getElementById('q-schlieren')?.classList.toggle('active', on);
    },
    setVectors: (on) => {
      appState.vectorsEnabled = on;
      const chk = document.getElementById('chk-vectors') as HTMLInputElement | null;
      if (chk) chk.checked = on;
    },
    setExplode: (v01) => {
      appState.explodeTarget = v01;
      hudControls?.syncExplodeUI(v01);
    },
    setTimeScale,
    setFlightCondition: (mach, altM) => {
      physics.flightMach = mach;
      physics.altitudeM = altM;
      const ms = document.getElementById('mach-slider') as HTMLInputElement | null;
      if (ms) ms.value = String(Math.round(mach * 100));
      const mv = document.getElementById('mach-val');
      if (mv) mv.textContent = `M ${mach.toFixed(2)}`;
      const as = document.getElementById('alt-slider') as HTMLInputElement | null;
      if (as) as.value = String(altM);
      const av = document.getElementById('alt-val');
      if (av) av.textContent = altM === 0 ? '0 m (SL)' : `${(altM / 1000).toFixed(2)} km`;
    },
    setEngineCommand: (mode, throttle, rev) => {
      if (mode === 'AUTOSTART') physics.startAutoStart();
      else physics.mode = mode;
      if (throttle !== undefined) physics.throttleCmd = throttle;
      if (rev !== undefined) physics.reverserCommanded = rev;
      hudControls?.syncThrottleLabel();
      hudControls?.syncModeButtons();
    },
    triggerSurge: () => {
      physics.triggerSurge();
      audio.triggerSurgeCannonBang();
    },
    triggerBraaam: () => audio.triggerImaxBraaam(2.8),
    onDirectorStateChange: (active) => {
      if (active) {
        hudWasHidden = document.body.classList.contains('hud-hidden');
        dofWasOn = appState.dofEnabled;
        appState.dofEnabled = true;
        document.body.classList.add('hud-hidden', 'cinema-bars-on');
        document.getElementById('cinema-progress-wrap')?.classList.add('visible');
        document.getElementById('btn-cinema-exit')?.classList.add('visible');
        document.getElementById('btn-directors-cut')?.classList.add('playing');
        const txt = document.getElementById('btn-film-txt');
        if (txt) txt.textContent = 'STOP FILM';
        pipeline.cinemaGradePass.uniforms.uCinema.value = 1.0;
      } else {
        appState.dofEnabled = dofWasOn;
        document.body.classList.remove('cinema-bars-on');
        if (!hudWasHidden) document.body.classList.remove('hud-hidden');
        document.getElementById('cinema-progress-wrap')?.classList.remove('visible');
        document.getElementById('btn-cinema-exit')?.classList.remove('visible');
        document.getElementById('btn-directors-cut')?.classList.remove('playing');
        const txt = document.getElementById('btn-film-txt');
        if (txt) txt.textContent = 'PLAY FILM (120s)';
        pipeline.cinemaGradePass.uniforms.uCinema.value = 0.0;
        camera.fov = 34;
        camera.up.set(0, 1, 0);
        camera.updateProjectionMatrix();
        fitCameraToEngine(false);
      }
    },
    onShotChange: (idx, shot) => {
      const numStr = String(idx + 1).padStart(2, '0');
      const setT = (id: string, t: string): void => {
        const el = document.getElementById(id);
        if (el) el.textContent = t;
      };
      setT('cinema-kicker', `SHOT ${numStr} / 30 // ${shot.act}`);
      setT('cinema-title', shot.title);
      setT('cinema-sub', shot.sub);
      setT('shot-scrubber-readout', `${numStr} / 30`);
      document.querySelectorAll('.shot-item').forEach((b, bi) => b.classList.toggle('current', bi === idx));
    },
    onFadeUpdate: (alpha, color) => {
      const f = document.getElementById('cinema-fade-overlay');
      if (f) {
        f.style.background = color;
        f.style.opacity = alpha.toFixed(3);
      }
    },
    onCaptionVisibility: (visible) => {
      document.getElementById('cinema-lower-third')?.classList.toggle('visible', visible);
    },
    onProgress: (pct) => {
      const fill = document.getElementById('cinema-progress-fill');
      if (fill) fill.style.width = `${pct.toFixed(2)}%`;
    },
    onDofUpdate: (focus, ap) => {
      appState.dofFocusDist = focus;
      appState.dofAperture = ap;
    },
  });

  controls.addEventListener('start', () => {
    camGoal.active = false;
    if (director.active) director.stop();
  });

  // 7. EICAS Display, CAD Inspector, WebCodecs Exporter & HUD Controller
  const eicas = new EicasDisplay();
  createCadInspector(pipeline.renderer.domElement, camera, engine.root, physics, () => director.active);

  const projStart = new THREE.Vector3();
  const projEnd = new THREE.Vector3();
  const projRad = new THREE.Vector3();
  let simClock = 0;
  let hudTimer = 0;
  let frameCount = 0;

  const stepSimulationAndRender = (dt: number, wallSec: number, isOffline = false, lowVram = false): void => {
    director.update(dt, wallSec, camera, controls.target, physics.netThrustKn, physics.reverserDeploy);
    physics.step(dt);
    const dtSim = dt * physics.timeScale;
    simClock += dtSim;
    frameCount++;

    appState.explodeCurrent += (appState.explodeTarget - appState.explodeCurrent) * Math.min(1, dt * 7.0);
    const jitterVal = (frameCount * 1.6180339) % 100.0;

    engine.updateKinematics(physics, camera, dt, simClock, jitterVal, appState.explodeCurrent, appState.viewMode, appState.flirEnabled);
    cfd.update(physics, simClock, appState.explodeCurrent);
    particles.update(physics, dtSim, appState.explodeCurrent, appState.flirEnabled);
    forceVectors.update(physics, appState.vectorsEnabled);

    // Heat-Haze projection
    const nozOff = EXPLODE_OFFSETS.nozzle * appState.explodeCurrent;
    projStart.set(3.4 + nozOff, 0, 0).project(camera);
    projEnd.set(9.8 + nozOff, 0, 0).project(camera);
    projRad.set(4.6 + nozOff, 0.56, 0).project(camera);
    pipeline.heatHazePass.uniforms.uPlumeStartUV.value.set(projStart.x * 0.5 + 0.5, projStart.y * 0.5 + 0.5);
    pipeline.heatHazePass.uniforms.uPlumeEndUV.value.set(projEnd.x * 0.5 + 0.5, projEnd.y * 0.5 + 0.5);
    pipeline.heatHazePass.uniforms.uPlumeRadiusUV.value = clamp(
      Math.hypot((projRad.x - projStart.x) * 0.5, (projRad.y - projStart.y) * 0.5) * 1.4,
      0.03,
      0.24
    );
    pipeline.heatHazePass.uniforms.uHeatStrength.value =
      projStart.z < 1.0 && physics.flameIntensity > 0.03 ? 0.012 * (physics.flameIntensity + physics.abZoneLevel * 0.7) : 0.0;
    pipeline.heatHazePass.uniforms.uTime.value = simClock;

    // Localized Lights, Floor Bounce & Zero-Glare Bloom
    lights.sparkLight.intensity = physics.sparkFlash * 5.2;
    lights.abTorchLight.intensity = physics.abTorchActive ? 5.5 : 0.0;
    lights.combustorLight.intensity = (physics.flameIntensity + physics.lightOffPulse * 0.5) * 3.6;
    lights.combustorLight.position.x = 0.64 + EXPLODE_OFFSETS.combustor * appState.explodeCurrent;
    lights.afterburnerLight.intensity = physics.abFlameIntensity * 6.4;
    lights.afterburnerLight.position.x = 2.25 + EXPLODE_OFFSETS.afterburner * appState.explodeCurrent;
    lights.surgeFrontLight.intensity = physics.surgeFlash * 7.2;

    const flicker = 0.86 + 0.14 * Math.sin(simClock * 39.0) * Math.cos(simClock * 25.0);
    lights.exhaustFireLight.position.x = 4.85 + nozOff;
    lights.exhaustFireLight.intensity = (physics.flameIntensity * 3.2 + physics.abFlameIntensity * 7.5) * flicker;

    floor.uniforms.uFirePos.value.set(5.1 + nozOff, -1.18, 0.0);
    floor.uniforms.uFireIntensity.value = physics.flameIntensity * 0.45 + physics.abFlameIntensity * 0.95;
    floor.uniforms.uTime.value = simClock;

    const hotBloom =
      physics.mode === 'OFF' || physics.mode === 'DRY' || appState.flirEnabled
        ? physics.sparkFlash * 0.55
        : Math.max(
            smoothstep(0.06, 0.95, physics.flameIntensity) * 0.72,
            physics.abFlameIntensity * 1.05,
            smoothstep(580, 1020, physics.abMetalC) * 0.65,
            physics.sparkFlash * 0.65
          );
    pipeline.bloomPass.strength = clamp(hotBloom * 0.28, 0.0, 0.30);

    // Physical 12-Tap Bokeh DoF
    const useDof = appState.dofEnabled && !appState.flirEnabled && !lowVram;
    pipeline.bokehDofPass.uniforms.uEnabled.value = useDof ? 1.0 : 0.0;
    if (useDof) {
      pipeline.bokehDofPass.uniforms.uFocusDist.value = appState.dofFocusDist;
      pipeline.bokehDofPass.uniforms.uAperture.value = appState.dofAperture;
      const prevTarget = pipeline.renderer.getRenderTarget();
      pipeline.renderer.setRenderTarget(pipeline.depthTarget);
      pipeline.renderer.render(scene, camera);
      pipeline.renderer.setRenderTarget(prevTarget);
    }

    pipeline.flirPass.uniforms.uTime.value = wallSec;
    pipeline.cinemaGradePass.uniforms.uTime.value = wallSec;
    if (appState.borescopeActive) lights.borescopeLight.position.copy(camera.position);

    // Update FLIR spot temperature (up to 2,000 C)
    if (appState.flirEnabled) {
      (Object.keys(flirTempMats) as ModuleKey[]).forEach((k) => {
        const tempC = MODULE_METADATA[k].tempC(physics);
        const norm = clamp((tempC + 20.0) / 2020.0, 0.04, 0.99);
        flirTempMats[k]?.color.setRGB(norm, norm, norm);
      });
      flirRaycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
      const hits = flirRaycaster.intersectObjects(engine.root.children, true);
      let spotT = physics.T0_K - 273.15;
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.moduleKey) obj = obj.parent;
        const k = obj?.userData.moduleKey as ModuleKey | undefined;
        if (k && MODULE_METADATA[k]) spotT = MODULE_METADATA[k].tempC(physics);
      }
      const sr = document.getElementById('flir-spot-readout');
      if (sr) sr.textContent = `SPOT: ${Math.round(spotT)} C`;
    }

    if (!isOffline) audio.update(physics, camera, dt, director.active);

    if (!director.active) {
      if (camGoal.active) {
        const a = Math.min(1, dt * 5.2);
        camera.position.lerp(camGoal.pos, a);
        controls.target.lerp(camGoal.target, a);
        if (camera.position.distanceTo(camGoal.pos) < 0.015 && controls.target.distanceTo(camGoal.target) < 0.015) {
          camGoal.active = false;
        }
      }
      controls.update();
    }

    if (!isOffline) {
      hudTimer += dt;
      if (hudTimer >= 0.055) {
        hudTimer = 0;
        eicas.update(physics, audio, wallSec);
        hudControls?.syncModeButtons();
        if (appState.borescopeActive) {
          const bp = BORESCOPE_PORTS[appState.borescopePort];
          const tLoc =
            appState.borescopePort === 'hpc'
              ? physics.Tt3_K - 273.15
              : appState.borescopePort === 'combustor'
                ? physics.Tt4_K - 273.15
                : appState.borescopePort === 'hpt'
                  ? physics.Tt45_K - 273.15
                  : physics.Tt7_K - 273.15;
          const bt = document.getElementById('bs-telemetry');
          if (bt) bt.textContent = `BORESCOPE // PORT: ${bp.label} // N2: ${physics.n2Pct.toFixed(1)}% // TEMP: ${Math.round(tLoc)} C`;
        }
      }
    }

    if (lowVram) pipeline.renderer.render(scene, camera);
    else pipeline.composer.render();
  };

  const exporter = new WebCodecsExporter(
    pipeline,
    scene,
    camera,
    physics,
    audio,
    director,
    stepSimulationAndRender,
    showToast
  );

  hudControls = createHudController(physics, audio, cfd, director, exporter, mats, {
    setViewMode,
    setStudioTheme,
    applyQualityTier,
    setFlirMode,
    setBorescopeMode,
    setTimeScale,
    selectStage,
    fitCamera: fitCameraToEngine,
    showToast,
  });

  // Initial State
  setStudioTheme('obsidian');
  applyQualityTier('ULTRA');
  setViewMode('cutaway');
  fitCameraToEngine(true);
  hudControls.syncThrottleLabel();
  hudControls.syncModeButtons();
  eicas.update(physics, audio, 0);

  window.addEventListener('resize', () => {
    if (appState.exportActive) return;
    pipeline.resize(window.innerWidth, window.innerHeight);
    if (appState.stage === 'all' && !director.active && !appState.borescopeActive) fitCameraToEngine(false);
  });

  let lastTime = performance.now();
  const animate = (now: number): void => {
    requestAnimationFrame(animate);
    if (appState.exportActive) return;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;
    stepSimulationAndRender(dt, now * 0.001, false, false);
  };
  requestAnimationFrame(animate);
}

bootstrap();
