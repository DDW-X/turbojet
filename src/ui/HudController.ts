import { BORESCOPE_PORTS, STAGE_CALLOUTS, STAGE_CAMERA_PRESETS, type BorescopePortKey } from '../config/constants';
import { appState, type PlotTab, type QualityTier, type StudioTheme, type ViewMode } from '../config/state';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import type { TurbojetAudioEngine } from '../audio/TurbojetAudioEngine';
import type { CfdWindTunnel } from '../effects/CfdWindTunnel';
import type { FilmDirector } from '../cinema/FilmDirector';
import type { WebCodecsExporter } from '../cinema/WebCodecsExporter';
import type { MaterialLibrary } from '../materials/materialLibrary';

export interface HudActions {
  setViewMode: (m: ViewMode) => void;
  setStudioTheme: (t: StudioTheme) => void;
  applyQualityTier: (tier: QualityTier) => void;
  setFlirMode: (on: boolean) => void;
  setBorescopeMode: (on: boolean, port?: BorescopePortKey) => void;
  setTimeScale: (ts: number) => void;
  selectStage: (stage: string) => void;
  fitCamera: (immediate?: boolean) => void;
  showToast: (msg: string, ms?: number) => void;
}

export function createHudController(
  physics: TurbojetPhysicsEngine,
  audio: TurbojetAudioEngine,
  cfd: CfdWindTunnel,
  director: FilmDirector,
  exporter: WebCodecsExporter,
  mats: MaterialLibrary,
  actions: HudActions
): { syncModeButtons: () => void; syncThrottleLabel: () => void; syncExplodeUI: (v01: number) => void } {
  const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

  const syncThrottleLabel = (): void => {
    const pct = Math.round(physics.throttleCmd * 100);
    const slider = byId<HTMLInputElement>('throttle-slider');
    if (Number(slider.value) !== pct) slider.value = String(pct);
    const lbl =
      pct > 100
        ? `REHEAT AB-${Math.min(5, Math.ceil((pct - 100) / 10))} (${pct}%)`
        : pct >= 98
          ? 'MIL (100% DRY)'
          : `${pct}% DRY`;
    byId('throttle-val').textContent = lbl;
  };

  const syncModeButtons = (): void => {
    const m = physics.mode;
    byId('btn-mode-off').className = 'seg-btn' + (m === 'OFF' ? ' active-off' : '');
    byId('btn-mode-dry').className = 'seg-btn' + (m === 'DRY' ? ' active-dry' : '');
    byId('btn-mode-start').className = 'seg-btn' + (m === 'AUTOSTART' ? ' active-start' : '');
    byId('btn-mode-comb').className = 'seg-btn' + (m === 'COMBUSTION' ? ' active-run' : '');

    const revBtn = byId('btn-reverser');
    revBtn.classList.toggle('deployed', physics.reverserCommanded && m === 'COMBUSTION');
    revBtn.textContent = physics.reverserCommanded && m === 'COMBUSTION' ? 'REV ON' : 'REV';
    byId('btn-cont-ign').classList.toggle('active', physics.contIgn);

    const dot = byId('status-dot');
    dot.className =
      'status-led ' +
      (physics.surgeActive || physics.abZone > 0 ? 'ab' : m === 'OFF' ? 'off' : 'hot');

    const ann = byId('eicas-annun');
    if (physics.surgeActive) {
      ann.className = 'eicas-annun surge';
      ann.textContent = 'SURGE RECOVERY';
    } else if (appState.flirEnabled) {
      ann.className = 'eicas-annun warn';
      ann.textContent = 'FLIR IR // 2000 C';
    } else if (appState.borescopeActive) {
      ann.className = 'eicas-annun neutral';
      ann.textContent = `SCOPE // ${BORESCOPE_PORTS[appState.borescopePort].label}`;
    } else if (physics.reverserDeploy > 0.1) {
      ann.className = 'eicas-annun warn';
      ann.textContent = 'CLAMSHELL REV';
    } else if (physics.abZone > 0) {
      ann.className = 'eicas-annun surge';
      ann.textContent = `REHEAT ZONE AB-${physics.abZone}`;
    } else if (m === 'AUTOSTART') {
      ann.className = 'eicas-annun neutral';
      ann.textContent = physics.startStageLabel || 'AUTO-START';
    } else if (m === 'OFF') {
      ann.className = 'eicas-annun warn';
      ann.textContent = physics.windmilling ? 'WINDMILL' : 'SHUTDOWN';
    } else {
      ann.className = 'eicas-annun';
      ann.textContent = `NORMAL // ${physics.getRegimeLabel()}`;
    }
  };

  const syncExplodeUI = (val01: number): void => {
    const pct = Math.round(val01 * 100);
    byId<HTMLInputElement>('explode-slider').value = String(pct);
    byId('explode-val').textContent = `${pct}%`;
  };

  // Drawer tabs
  document.querySelectorAll<HTMLButtonElement>('.dtab').forEach((btn) =>
    btn.addEventListener('click', () => {
      document.querySelectorAll('.dtab').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === `pane-${btn.dataset.tab}`));
    })
  );

  // Build 30-shot timeline scrubber
  const shotList = byId('shot-list');
  director.shots.forEach((s, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shot-item';
    btn.innerHTML = `<span class="shot-num">${String(idx + 1).padStart(2, '0')}</span><span class="shot-name">${s.title}</span><span class="shot-time">${s.tStart.toFixed(0)}s</span>`;
    btn.addEventListener('click', () => director.jumpToShot(idx));
    shotList.appendChild(btn);
  });

  // Propulsion sliders & presets
  byId<HTMLInputElement>('alt-slider').addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    physics.altitudeM = v;
    byId('alt-val').textContent = v === 0 ? '0 m (SL)' : `${(v / 1000).toFixed(2)} km`;
  });
  byId<HTMLInputElement>('oat-slider').addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    physics.dT_ISA = v;
    byId('oat-val').textContent = v === 0 ? '0 C (STD)' : `${v > 0 ? '+' : ''}${v} C`;
  });
  byId<HTMLInputElement>('mach-slider').addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value) / 100;
    physics.flightMach = v;
    byId('mach-val').textContent = `M ${v.toFixed(2)}`;
  });
  byId<HTMLInputElement>('timescale-slider').addEventListener('input', (e) => {
    actions.setTimeScale(Number((e.target as HTMLInputElement).value) / 100);
  });

  const applyFlightPreset = (mach: number, altM: number, throttle: number, activeId: string): void => {
    physics.flightMach = mach;
    physics.altitudeM = altM;
    physics.throttleCmd = throttle;
    byId<HTMLInputElement>('mach-slider').value = String(Math.round(mach * 100));
    byId('mach-val').textContent = `M ${mach.toFixed(2)}`;
    byId<HTMLInputElement>('alt-slider').value = String(altM);
    byId('alt-val').textContent = altM === 0 ? '0 m (SL)' : `${(altM / 1000).toFixed(2)} km`;
    ['btn-preset-sls', 'btn-preset-m2', 'btn-preset-m32'].forEach((id) =>
      byId(id).classList.toggle('active', id === activeId)
    );
    syncThrottleLabel();
    syncModeButtons();
  };
  byId('btn-preset-sls').addEventListener('click', () => applyFlightPreset(0.0, 0, 1.0, 'btn-preset-sls'));
  byId('btn-preset-m2').addEventListener('click', () => applyFlightPreset(2.02, 16000, 1.25, 'btn-preset-m2'));
  byId('btn-preset-m32').addEventListener('click', () => applyFlightPreset(3.2, 24000, 1.5, 'btn-preset-m32'));

  byId('btn-surge').addEventListener('click', () => {
    physics.triggerSurge();
    audio.triggerSurgeCannonBang();
    actions.showToast('COMPRESSOR SURGE // FADEC Inter-Stage Bleed Recovery', 2800);
    syncModeButtons();
  });

  byId('btn-test-room').addEventListener('click', () => {
    appState.acousticRoom = appState.acousticRoom === 'open_stand' ? 'studio_hall' : 'open_stand';
    audio.setRoomMode(appState.acousticRoom);
    byId('btn-test-room').textContent = appState.acousticRoom === 'open_stand' ? 'ENV: OPEN STAND' : 'ENV: STUDIO HALL';
  });

  byId<HTMLInputElement>('chk-bleed-bypass').addEventListener('change', (e) => {
    physics.bleedBypassEnabled = (e.target as HTMLInputElement).checked;
  });
  byId<HTMLInputElement>('chk-windmill').addEventListener('change', (e) => {
    physics.windmilling = (e.target as HTMLInputElement).checked;
  });

  // CAD View Modes, Teardown, Stage Cameras & Cut Cap
  const viewMap: Record<ViewMode, string> = {
    cutaway: 'btn-view-cutaway',
    shroud: 'btn-view-shroud',
    panels: 'btn-view-panels',
    bare: 'btn-view-bare',
    xray: 'btn-view-xray',
  };
  (Object.entries(viewMap) as Array<[ViewMode, string]>).forEach(([k, id]) =>
    byId(id).addEventListener('click', () => {
      actions.setViewMode(k);
      Object.values(viewMap).forEach((bid) => byId(bid).classList.toggle('active', bid === id));
    })
  );

  byId<HTMLInputElement>('explode-slider').addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value);
    appState.explodeTarget = v / 100;
    byId('explode-val').textContent = `${v}%`;
  });

  document.querySelectorAll<HTMLButtonElement>('.stage-btn').forEach((btn) =>
    btn.addEventListener('click', () => actions.selectStage(btn.dataset.stage || 'all'))
  );
  byId('callout-close').addEventListener('click', () => actions.selectStage('all'));
  byId('btn-reset-cam').addEventListener('click', () => actions.selectStage('all'));

  byId('btn-cap-crimson').addEventListener('click', () => {
    mats.cutCap.color.setHex(0x8b1e24);
    mats.cutCap.roughness = 0.42;
    mats.cutCap.metalness = 0.14;
    byId('btn-cap-crimson').classList.add('active');
    byId('btn-cap-silver').classList.remove('active');
  });
  byId('btn-cap-silver').addEventListener('click', () => {
    mats.cutCap.color.setHex(0xcbd5e1);
    mats.cutCap.roughness = 0.24;
    mats.cutCap.metalness = 0.84;
    byId('btn-cap-silver').classList.add('active');
    byId('btn-cap-crimson').classList.remove('active');
  });

  // Optics & Studio
  byId('btn-tier-ultra').addEventListener('click', () => actions.applyQualityTier('ULTRA'));
  byId('btn-tier-high').addEventListener('click', () => actions.applyQualityTier('HIGH'));
  byId('btn-tier-perf').addEventListener('click', () => actions.applyQualityTier('PERF'));
  byId<HTMLInputElement>('chk-dof').addEventListener('change', (e) => {
    appState.dofEnabled = (e.target as HTMLInputElement).checked;
  });
  byId<HTMLInputElement>('dof-focus-slider').addEventListener('input', (e) => {
    appState.dofFocusDist = Number((e.target as HTMLInputElement).value) / 100;
    byId('dof-focus-val').textContent = `${appState.dofFocusDist.toFixed(1)} m`;
  });
  byId<HTMLInputElement>('dof-ap-slider').addEventListener('input', (e) => {
    appState.dofAperture = Number((e.target as HTMLInputElement).value) / 10;
    byId('dof-ap-val').textContent = `f/${appState.dofAperture.toFixed(1)}`;
  });

  const toggleCfd = (): void => {
    cfd.enabled = !cfd.enabled;
    byId('btn-cfd-smoke').classList.toggle('active', cfd.enabled);
    byId('q-cfd').classList.toggle('active', cfd.enabled);
  };
  const toggleSchlieren = (): void => {
    cfd.schlierenEnabled = !cfd.schlierenEnabled;
    byId('btn-schlieren').classList.toggle('active', cfd.schlierenEnabled);
    byId('q-schlieren').classList.toggle('active', cfd.schlierenEnabled);
  };

  byId('btn-cfd-smoke').addEventListener('click', toggleCfd);
  byId('q-cfd').addEventListener('click', toggleCfd);
  byId('btn-cfd-palette').addEventListener('click', () => {
    cfd.thermalMode = !cfd.thermalMode;
    byId('btn-cfd-palette').textContent = cfd.thermalMode ? 'CFD THERMAL' : 'NASA SMOKE';
    byId('btn-cfd-palette').classList.toggle('active', cfd.thermalMode);
  });
  byId('btn-schlieren').addEventListener('click', toggleSchlieren);
  byId('q-schlieren').addEventListener('click', toggleSchlieren);

  byId('btn-flir').addEventListener('click', () => actions.setFlirMode(!appState.flirEnabled));
  byId('q-flir').addEventListener('click', () => actions.setFlirMode(!appState.flirEnabled));
  byId('btn-borescope').addEventListener('click', () => actions.setBorescopeMode(!appState.borescopeActive));
  byId('q-scope').addEventListener('click', () => actions.setBorescopeMode(!appState.borescopeActive));
  byId('btn-bs-exit').addEventListener('click', () => actions.setBorescopeMode(false));
  document.querySelectorAll<HTMLButtonElement>('[data-bs]').forEach((b) =>
    b.addEventListener('click', () => actions.setBorescopeMode(true, b.dataset.bs as BorescopePortKey))
  );

  byId<HTMLInputElement>('chk-vectors').addEventListener('change', (e) => {
    appState.vectorsEnabled = (e.target as HTMLInputElement).checked;
  });
  byId<HTMLInputElement>('chk-inspector').addEventListener('change', (e) => {
    appState.inspectorEnabled = (e.target as HTMLInputElement).checked;
    if (!appState.inspectorEnabled) byId('cad-tooltip').style.display = 'none';
  });

  byId('btn-studio-obsidian').addEventListener('click', () => actions.setStudioTheme('obsidian'));
  byId('btn-studio-imax').addEventListener('click', () => actions.setStudioTheme('imax'));
  byId('btn-studio-pearl').addEventListener('click', () => actions.setStudioTheme('pearl'));

  // Throttle Quadrant & Modes
  byId('btn-mode-off').addEventListener('click', () => {
    physics.mode = 'OFF';
    physics.reverserCommanded = false;
    syncModeButtons();
  });
  byId('btn-mode-dry').addEventListener('click', () => {
    physics.mode = 'DRY';
    physics.reverserCommanded = false;
    syncModeButtons();
  });
  byId('btn-mode-start').addEventListener('click', () => {
    physics.startAutoStart();
    syncThrottleLabel();
    syncModeButtons();
  });
  byId('btn-mode-comb').addEventListener('click', () => {
    physics.mode = 'COMBUSTION';
    syncModeButtons();
  });

  byId<HTMLInputElement>('throttle-slider').addEventListener('input', (e) => {
    physics.throttleCmd = Number((e.target as HTMLInputElement).value) / 100;
    syncThrottleLabel();
    syncModeButtons();
  });

  document.querySelectorAll<HTMLElement>('[data-detent]').forEach((el) =>
    el.addEventListener('click', () => {
      const val = Number(el.dataset.detent);
      physics.mode = 'COMBUSTION';
      physics.throttleCmd = val / 100;
      syncThrottleLabel();
      syncModeButtons();
    })
  );

  const toggleReverser = (): void => {
    if (physics.mode !== 'COMBUSTION') physics.mode = 'COMBUSTION';
    if (!physics.reverserCommanded && physics.throttleCmd > 1.0) {
      physics.throttleCmd = 0.85; // Dry-power interlock
      syncThrottleLabel();
      actions.showToast('Clamshell Reverser: Auto-retarded to Dry Power (Interlock)', 2500);
    }
    physics.reverserCommanded = !physics.reverserCommanded;
    syncModeButtons();
  };
  byId('btn-reverser').addEventListener('click', toggleReverser);

  byId('btn-cont-ign').addEventListener('click', () => {
    physics.contIgn = !physics.contIgn;
    syncModeButtons();
  });
  byId('btn-test-sparks').addEventListener('click', () => {
    physics.testSparkTimer = 2.6;
    audio.triggerSparkClick();
    actions.showToast('20,000V Plasma Igniter Test Active (4 Core + AB Torch)', 2200);
  });
  byId('q-slomo').addEventListener('click', () => actions.setTimeScale(physics.timeScale < 0.25 ? 1.0 : 0.03));

  // Audio, HUD Zen, Cinema & Export Modal
  byId('btn-audio').addEventListener('click', () => {
    const on = audio.toggle();
    byId('audio-label').textContent = on ? '10D ON' : '10D OFF';
  });
  byId<HTMLInputElement>('vol-slider').addEventListener('input', (e) => {
    audio.setVolume(Number((e.target as HTMLInputElement).value) / 100);
  });
  byId('btn-toggle-hud').addEventListener('click', () => {
    const hidden = document.body.classList.toggle('hud-hidden');
    byId('btn-toggle-hud').classList.toggle('active', !hidden);
  });

  byId('btn-directors-cut').addEventListener('click', () => (director.active ? director.stop() : director.start(0, 120)));
  byId('btn-play-film-tab').addEventListener('click', () => (director.active ? director.stop() : director.start(0, 120)));
  byId('btn-cinema-exit').addEventListener('click', () => {
    exporter.stopRealtimeCapture();
    director.stop();
  });
  byId('btn-imax-score').addEventListener('click', () => {
    audio.imaxScoreEnabled = !audio.imaxScoreEnabled;
    byId('btn-imax-score').classList.toggle('active', audio.imaxScoreEnabled);
    byId('btn-imax-score').textContent = audio.imaxScoreEnabled ? 'SCORE: ON' : 'SCORE: OFF';
  });

  // EICAS Analyzer 5 tabs
  document.querySelectorAll<HTMLButtonElement>('.an-tab').forEach((btn) =>
    btn.addEventListener('click', () => {
      appState.plotTab = (btn.dataset.plot as PlotTab) || 'ts';
      document.querySelectorAll('.an-tab').forEach((b) => b.classList.toggle('active', b === btn));
    })
  );

  // Export Studio Modal
  const expModal = byId('export-modal-backdrop');
  const openExp = (): void => {
    expModal.classList.add('visible');
    void exporter.probeHardwareCodec();
  };
  byId('btn-open-export').addEventListener('click', openExp);
  byId('btn-open-export-tab').addEventListener('click', openExp);
  byId('btn-export-close').addEventListener('click', () => expModal.classList.remove('visible'));

  document.querySelectorAll<HTMLButtonElement>('[data-res]').forEach((b) =>
    b.addEventListener('click', () => {
      const [w, h] = (b.dataset.res || '3840x2160').split('x').map(Number);
      exporter.cfg.width = w;
      exporter.cfg.height = h;
      document.querySelectorAll('[data-res]').forEach((x) => x.classList.toggle('active', x === b));
      void exporter.probeHardwareCodec();
    })
  );
  document.querySelectorAll<HTMLButtonElement>('[data-fps]').forEach((b) =>
    b.addEventListener('click', () => {
      exporter.cfg.fps = Number(b.dataset.fps);
      document.querySelectorAll('[data-fps]').forEach((x) => x.classList.toggle('active', x === b));
      void exporter.probeHardwareCodec();
    })
  );
  document.querySelectorAll<HTMLButtonElement>('[data-fmt]').forEach((b) =>
    b.addEventListener('click', () => {
      exporter.cfg.fmt = (b.dataset.fmt as 'mp4' | 'webm') || 'mp4';
      document.querySelectorAll('[data-fmt]').forEach((x) => x.classList.toggle('active', x === b));
      void exporter.probeHardwareCodec();
    })
  );
  document.querySelectorAll<HTMLButtonElement>('[data-mbps]').forEach((b) =>
    b.addEventListener('click', () => {
      exporter.cfg.mbps = Number(b.dataset.mbps);
      document.querySelectorAll('[data-mbps]').forEach((x) => x.classList.toggle('active', x === b));
      void exporter.probeHardwareCodec();
    })
  );
  document.querySelectorAll<HTMLButtonElement>('[data-clip]').forEach((b) =>
    b.addEventListener('click', () => {
      exporter.cfg.clip = (b.dataset.clip as 'full120' | 'highlight20' | 'verify5') || 'full120';
      document.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('active', x === b));
    })
  );
  byId<HTMLInputElement>('chk-burnin').addEventListener('change', (e) => {
    exporter.cfg.burnIn = (e.target as HTMLInputElement).checked;
  });
  byId('btn-export-webcodecs').addEventListener('click', () => {
    expModal.classList.remove('visible');
    void exporter.runMasterExport();
  });
  byId('btn-export-png').addEventListener('click', () => {
    expModal.classList.remove('visible');
    exporter.saveHighResPng();
  });
  byId('btn-export-realtime').addEventListener('click', () => {
    expModal.classList.remove('visible');
    exporter.startRealtimeAudioCapture();
  });
  byId('btn-export-cancel').addEventListener('click', () => {
    appState.exportCancelled = true;
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && director.active) director.stop();
    else if (k === 'h') {
      const hidden = document.body.classList.toggle('hud-hidden');
      byId('btn-toggle-hud').classList.toggle('active', !hidden);
    } else if (k === ' ') {
      e.preventDefault();
      physics.paused = !physics.paused;
    } else if (k === 'r') actions.selectStage('all');
    else if (k === 'c') director.active ? director.stop() : director.start(0, 120);
    else if (k === 'i') {
      physics.contIgn = !physics.contIgn;
      syncModeButtons();
    } else if (k === 'v') toggleReverser();
    else if (k === 't') actions.setFlirMode(!appState.flirEnabled);
    else if (k === 'b') actions.setBorescopeMode(!appState.borescopeActive);
    else if (k === 's') actions.setTimeScale(physics.timeScale < 0.25 ? 1.0 : 0.03);
    else if (k === '1') { physics.mode = 'OFF'; physics.reverserCommanded = false; syncModeButtons(); }
    else if (k === '2') { physics.mode = 'DRY'; physics.reverserCommanded = false; syncModeButtons(); }
    else if (k === '3') { physics.startAutoStart(); syncThrottleLabel(); syncModeButtons(); }
    else if (k === '4') { physics.mode = 'COMBUSTION'; syncModeButtons(); }
  });

  // Ensure references are kept clean
  void STAGE_CALLOUTS;
  void STAGE_CAMERA_PRESETS;

  return { syncModeButtons, syncThrottleLabel, syncExplodeUI };
}
