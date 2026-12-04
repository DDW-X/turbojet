import * as THREE from 'three';
import { clamp, smoothstep } from '../physics/aerodynamics';
import type { BorescopePortKey } from '../config/constants';
import type { StudioTheme, ViewMode } from '../config/state';

export interface FilmShot {
  tStart: number;
  tEnd: number;
  cutType: 'FADE_BLACK' | 'HARD_CUT' | 'FLASH_WHITE_IGNITION' | 'MATCH_CUT';
  act: string;
  title: string;
  sub: string;
  pos: (u: number) => THREE.Vector3;
  look: (u: number) => THREE.Vector3;
  fov: (u: number) => number;
  roll: (u: number) => number;
  ts: (u: number) => number;
  shake: number;
  dofFocus: number;
  dofAp: number;
  onEnter?: (cb: FilmDirectorCallbacks) => void;
  onUpdate?: (u: number, cb: FilmDirectorCallbacks) => void;
}

export interface FilmDirectorCallbacks {
  setViewMode: (m: ViewMode) => void;
  setStudioTheme: (t: StudioTheme) => void;
  setFlirMode: (on: boolean) => void;
  setBorescopeMode: (on: boolean, port?: BorescopePortKey) => void;
  setCfdSmoke: (on: boolean) => void;
  setSchlieren: (on: boolean) => void;
  setVectors: (on: boolean) => void;
  setExplode: (v01: number) => void;
  setTimeScale: (ts: number) => void;
  setFlightCondition: (mach: number, altM: number) => void;
  setEngineCommand: (mode: 'OFF' | 'DRY' | 'AUTOSTART' | 'COMBUSTION', throttle?: number, rev?: boolean) => void;
  triggerSurge: () => void;
  triggerBraaam: () => void;
  onDirectorStateChange: (active: boolean) => void;
  onShotChange: (idx: number, shot: FilmShot) => void;
  onFadeUpdate: (alpha: number, color: string) => void;
  onCaptionVisibility: (visible: boolean, alpha: number) => void;
  onProgress: (pct: number) => void;
  onDofUpdate: (focus: number, aperture: number) => void;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const linV3 = (a: [number, number, number], b: [number, number, number]) => (u: number): THREE.Vector3 =>
  _vA.set(...a).lerp(_vB.set(...b), u).clone();
const easeV3 = (a: [number, number, number], b: [number, number, number]) => (u: number): THREE.Vector3 => {
  const s = smoothstep(0, 1, u);
  return _vA.set(...a).lerp(_vB.set(...b), s).clone();
};
const orbitV3 =
  (cx: number, _cy: number, cz: number, r: number, a0: number, a1: number, y0: number, y1: number) =>
  (u: number): THREE.Vector3 => {
    const a = THREE.MathUtils.lerp(a0, a1, u);
    return new THREE.Vector3(cx + Math.cos(a) * r, THREE.MathUtils.lerp(y0, y1, u), cz + Math.sin(a) * r);
  };

/**
 * 120-Second 30-Shot 6-Act IMAX Director's Cut for STJ-593X "APEX"
 */
export function buildDirectorShots(): FilmShot[] {
  return [
    // ACT I — SUPERSONIC INLET PROLOGUE (Shots 01-05, 0.0 - 20.0s)
    {
      tStart: 0.0, tEnd: 4.0, cutType: 'FADE_BLACK', act: 'ACT I // MACH SPIKE PROLOGUE',
      title: 'AXISYMMETRIC SHOCK CONE', sub: '20 DEG MACRO // F/2.0 DOF // INCONEL 718 TIP & BLEED RINGS',
      pos: linV3([-4.10, 0.36, 1.15], [-3.55, 0.52, 1.05]), look: linV3([-2.95, 0.02, 0.0], [-2.55, 0.04, 0.0]),
      fov: () => 22, roll: (u) => THREE.MathUtils.degToRad(-3 + u * 2), ts: () => 1.0, shake: 0.0, dofFocus: 1.45, dofAp: 2.0,
      onEnter: (cb) => {
        cb.setFlirMode(false); cb.setBorescopeMode(false); cb.setStudioTheme('imax'); cb.setViewMode('shroud');
        cb.setFlightCondition(0.0, 0); cb.setEngineCommand('OFF', 0.0, false); cb.setExplode(0);
        cb.setCfdSmoke(false); cb.setSchlieren(false); cb.setVectors(false);
      },
    },
    {
      tStart: 4.0, tEnd: 8.0, cutType: 'HARD_CUT', act: 'ACT I // MACH SPIKE PROLOGUE',
      title: 'SHARP TITANIUM COWL LIP', sub: 'ZERO-BYPASS SUPERSONIC DIFFUSER // T1/P1 PROBES & AUX DOORS',
      pos: easeV3([-3.85, -0.18, 1.95], [-3.15, 0.18, 2.35]), look: linV3([-2.35, 0.05, 0.0], [-1.95, 0.02, 0.0]),
      fov: (u) => 26 + u * 4, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 2.3, dofAp: 2.8,
      onEnter: (cb) => { cb.setStudioTheme('obsidian'); },
    },
    {
      tStart: 8.0, tEnd: 12.0, cutType: 'HARD_CUT', act: 'ACT I // MACH SPIKE PROLOGUE',
      title: 'SERVICE PANELS 58 DEG REVEAL', sub: 'HIGH-FINENESS-RATIO SUPERSONIC POD // ZERO BYPASS DUCT',
      pos: easeV3([-2.6, 0.15, 5.1], [0.4, 0.95, 5.4]), look: linV3([-0.2, 0.0, 0.0], [0.4, 0.0, 0.0]),
      fov: () => 34, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 5.4, dofAp: 4.0,
      onEnter: (cb) => { cb.setViewMode('panels'); },
    },
    {
      tStart: 12.0, tEnd: 16.0, cutType: 'HARD_CUT', act: 'ACT I // MACH SPIKE PROLOGUE',
      title: 'NASA GLENN STJ-593X PLATE', sub: 'ENGRAVED TITANIUM SPEC PLATE // CUT INTO 115 DEG SOLID CUTAWAY',
      pos: linV3([-2.05, -0.20, 1.48], [-1.82, -0.14, 1.32]), look: linV3([-1.95, -0.18, 0.52], [-1.75, -0.14, 0.45]),
      fov: () => 22, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 0.95, dofAp: 2.2,
      onEnter: (cb) => { cb.setViewMode('cutaway'); },
    },
    {
      tStart: 16.0, tEnd: 20.0, cutType: 'HARD_CUT', act: 'ACT I // MACH SPIKE PROLOGUE',
      title: '6-STAGE AXIAL LPC BLISKS', sub: 'TI-6AL-4V TRANSONIC DCA AIRFOILS // 100% CORE MASS FLOW',
      pos: linV3([-1.85, 0.36, 1.65], [-0.95, 0.38, 1.55]), look: linV3([-1.25, 0.02, 0.0], [-0.95, 0.02, 0.0]),
      fov: () => 26, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 1.65, dofAp: 2.8,
    },

    // ACT II — MECHANICAL PRECISION MONTAGE (Shots 06-11, 20.0 - 40.0s)
    {
      tStart: 20.0, tEnd: 23.5, cutType: 'HARD_CUT', act: 'ACT II // MECHANICAL MONTAGE',
      title: 'SLIM AGB: M=4.0MM INVOLUTE TRAIN', sub: 'PNEUMATIC ATS CRANK // PHASE-LOCKED 6-GEAR SPUR MESH',
      pos: linV3([-0.72, -0.68, 1.25], [-0.92, -0.62, 1.05]), look: linV3([-0.92, -0.62, 0.0], [-0.92, -0.60, 0.0]),
      fov: () => 19, roll: () => THREE.MathUtils.degToRad(-2), ts: () => 1.0, shake: 0.0, dofFocus: 1.12, dofAp: 2.2,
      onEnter: (cb) => { cb.setEngineCommand('AUTOSTART', 0.0, false); },
    },
    {
      tStart: 23.5, tEnd: 27.0, cutType: 'HARD_CUT', act: 'ACT II // MECHANICAL MONTAGE',
      title: 'WINDOWED BRONZE BEARINGS', sub: 'EPICYCLIC 0.5x OMEGA CAGE // CARBON FACE SEAL & OIL JETS',
      pos: linV3([0.26, 0.14, 0.78], [0.36, 0.20, 0.68]), look: linV3([0.32, 0.06, 0.0], [0.32, 0.08, 0.0]),
      fov: () => 22, roll: () => THREE.MathUtils.degToRad(3), ts: () => 1.0, shake: 0.0, dofFocus: 0.72, dofAp: 2.0,
    },
    {
      tStart: 27.0, tEnd: 30.5, cutType: 'HARD_CUT', act: 'ACT II // MECHANICAL MONTAGE',
      title: 'LIVE PITCHING 6-STAGE HPC VSV', sub: 'HYDRAULIC UNISON RINGS ROTATING INTERNAL STATORS',
      pos: linV3([-0.68, 0.34, 1.38], [0.05, 0.36, 1.28]), look: linV3([-0.38, 0.08, 0.0], [-0.08, 0.08, 0.0]),
      fov: () => 25, roll: () => THREE.MathUtils.degToRad(2), ts: () => 1.0, shake: 0.0, dofFocus: 1.35, dofAp: 2.8,
    },
    {
      tStart: 30.5, tEnd: 33.5, cutType: 'HARD_CUT', act: 'ACT II // MECHANICAL MONTAGE',
      title: 'J58-CLASS BLEED-BYPASS DUCTS', sub: '6 EXTERNAL CORRUGATED BELLOWS TUBES TO AFTERBURNER',
      pos: linV3([0.25, 0.45, -1.75], [1.15, 0.42, -1.65]), look: linV3([0.55, 0.05, -0.25], [1.10, 0.05, -0.25]),
      fov: () => 28, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 1.7, dofAp: 3.2,
    },
    {
      tStart: 33.5, tEnd: 36.8, cutType: 'HARD_CUT', act: 'ACT II // MECHANICAL MONTAGE',
      title: 'HERO 20,000V SPARK IGNITER #1', sub: '7-PART CNC PLUG // RIBBED ALUMINA INSULATOR & JP-7 MIST',
      pos: linV3([0.52, -0.38, 0.92], [0.56, -0.32, 0.82]), look: linV3([0.56, -0.26, 0.25], [0.56, -0.24, 0.22]),
      fov: () => 18, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 0.70, dofAp: 1.8,
    },
    {
      tStart: 36.8, tEnd: 40.0, cutType: 'HARD_CUT', act: 'ACT II // MECHANICAL MONTAGE',
      title: 'CMSX-4 FILM-COOLED HPT NGVs', sub: 'HOLLOW COOLING IMPINGEMENT INSERT & 18-NOZZLE PRE-SWIRL',
      pos: linV3([0.92, 0.26, 1.05], [1.14, 0.28, 0.98]), look: linV3([1.02, 0.08, 0.0], [1.12, 0.08, 0.0]),
      fov: () => 22, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 1.02, dofAp: 2.2,
    },

    // ACT III — 0.03x PHANTOM IGNITION & 5-ZONE REHEAT (Shots 12-16, 40.0 - 62.0s)
    {
      tStart: 40.0, tEnd: 45.0, cutType: 'FLASH_WHITE_IGNITION', act: 'ACT III // 0.03x PHANTOM IGNITION',
      title: '20,000V 3D TUBULAR LIGHTNING', sub: '0.03x BULLET-TIME // 360 DEG CIRCUMFERENTIAL LIGHT-OFF WAVE',
      pos: linV3([0.54, -0.32, 0.90], [0.74, -0.18, 1.04]), look: linV3([0.58, -0.22, 0.20], [0.68, -0.06, 0.06]),
      fov: (u) => 20 + u * 5, roll: (u) => THREE.MathUtils.degToRad(-3 + u * 4), ts: () => 0.03, shake: 0.004, dofFocus: 0.85, dofAp: 1.8,
      onEnter: (cb) => { cb.setEngineCommand('COMBUSTION', 0.85, false); cb.triggerBraaam(); },
    },
    {
      tStart: 45.0, tEnd: 49.0, cutType: 'HARD_CUT', act: 'ACT III // 5-ZONE REHEAT LIGHT-OFF',
      title: 'AFTERBURNER V-GUTTER RINGS', sub: '3 CONCENTRIC FLAMEHOLDERS + 18 MULTI-ZONE SPRAYBARS',
      pos: linV3([1.75, 0.22, 1.45], [2.15, 0.26, 1.38]), look: linV3([1.96, 0.0, 0.0], [2.15, 0.0, 0.0]),
      fov: () => 26, roll: () => 0, ts: () => 0.22, shake: 0.006, dofFocus: 1.45, dofAp: 2.4,
      onEnter: (cb) => { cb.setEngineCommand('COMBUSTION', 1.12, false); },
    },
    {
      tStart: 49.0, tEnd: 53.5, cutType: 'FLASH_WHITE_IGNITION', act: 'ACT III // 5-ZONE REHEAT LIGHT-OFF',
      title: 'AB-1 TO AB-5 MAX REHEAT', sub: '40-STEP VOLUMETRIC REHEAT FIRE // Tt7 2,280 K // 215 kN SLS',
      pos: easeV3([1.85, 0.34, 2.05], [2.85, 0.42, 2.35]), look: linV3([2.20, 0.0, 0.0], [2.65, 0.0, 0.0]),
      fov: () => 30, roll: () => THREE.MathUtils.degToRad(3), ts: () => 1.0, shake: 0.015, dofFocus: 2.3, dofAp: 3.6,
      onEnter: (cb) => { cb.setEngineCommand('COMBUSTION', 1.5, false); cb.triggerBraaam(); },
    },
    {
      tStart: 53.5, tEnd: 57.5, cutType: 'HARD_CUT', act: 'ACT III // 5-ZONE REHEAT LIGHT-OFF',
      title: 'INDEPENDENT A8/A9 CON-DI FLARE', sub: '18 PRIMARY PETALS + 18 TURKEY FEATHERS OPENING FOR REHEAT',
      pos: linV3([2.75, 0.46, 1.68], [3.55, 0.38, 1.58]), look: linV3([3.16, 0.0, 0.0], [3.35, 0.0, 0.0]),
      fov: () => 26, roll: () => THREE.MathUtils.degToRad(3), ts: () => 1.0, shake: 0.012, dofFocus: 1.65, dofAp: 2.8,
    },
    {
      tStart: 57.5, tEnd: 62.0, cutType: 'HARD_CUT', act: 'ACT III // 5-ZONE REHEAT LIGHT-OFF',
      title: '12 STANDING MACH SHOCK DIAMONDS', sub: 'VERTIGO DOLLY-ZOOM // 64-STEP BEER-LAMBERT SUPERSONIC PLUME',
      pos: linV3([5.25, 0.16, 3.65], [6.85, 0.30, 5.45]), look: linV3([4.85, 0.0, 0.0], [5.20, 0.0, 0.0]),
      fov: (u) => THREE.MathUtils.lerp(40, 22, u), roll: () => THREE.MathUtils.degToRad(-2), ts: () => 1.0, shake: 0.016, dofFocus: 4.8, dofAp: 5.6,
      onEnter: (cb) => { cb.triggerBraaam(); },
    },

    // ACT IV — MACH 3.2 FLIGHT, SCHLIEREN & SURGE (Shots 17-22, 62.0 - 86.0s)
    {
      tStart: 62.0, tEnd: 66.5, cutType: 'HARD_CUT', act: 'ACT IV // MACH 3.2 CRUISE',
      title: 'MACH 3.2 SPIKE TRANSLATION', sub: '24,000 M // SPIKE RETRACTED 52 CM // MIL-E-5008B RECOVERY',
      pos: linV3([-4.15, 0.32, 2.75], [-2.55, 0.42, 2.95]), look: linV3([-2.55, 0.0, 0.0], [-2.15, 0.0, 0.0]),
      fov: () => 30, roll: () => 0, ts: () => 1.0, shake: 0.008, dofFocus: 2.9, dofAp: 4.0,
      onEnter: (cb) => { cb.setFlightCondition(3.2, 24000); cb.setSchlieren(true); },
    },
    {
      tStart: 66.5, tEnd: 70.5, cutType: 'HARD_CUT', act: 'ACT IV // MACH 3.2 CRUISE',
      title: 'NASA OPTICAL SCHLIEREN SHOCKS', sub: 'CONICAL OBLIQUE INLET SHOCK + TERMINAL NORMAL SHOCK + MACH CELLS',
      pos: orbitV3(0.4, 0.0, 0.0, 6.8, 1.95, 1.25, 0.55, 0.72), look: linV3([-0.5, 0.0, 0.0], [1.5, 0.0, 0.0]),
      fov: () => 35, roll: () => 0, ts: () => 1.0, shake: 0.008, dofFocus: 6.8, dofAp: 5.6,
    },
    {
      tStart: 70.5, tEnd: 74.5, cutType: 'HARD_CUT', act: 'ACT IV // MACH 3.2 CRUISE',
      title: 'DOWN-THE-BARREL SUPERSONIC EXIT', sub: '+6 DEG DUTCH ROLL // CON-DI EXIT M9 > 2.2 // GLOWING V-GUTTERS',
      pos: linV3([9.4, 0.24, 0.92], [8.5, 0.14, 0.52]), look: linV3([2.6, 0.0, 0.0], [2.4, 0.0, 0.0]),
      fov: () => 30, roll: () => THREE.MathUtils.degToRad(6), ts: () => 1.0, shake: 0.015, dofFocus: 6.2, dofAp: 5.6,
      onEnter: (cb) => { cb.setSchlieren(false); },
    },
    {
      tStart: 74.5, tEnd: 78.5, cutType: 'HARD_CUT', act: 'ACT IV // SURGE & OPTICS',
      title: 'COMPRESSOR SURGE & FADEC RECOVERY', sub: 'ROTATING STALL FLASH // INTER-STAGE BLEED & VSV RECOVERY',
      pos: linV3([-3.45, 0.24, 2.85], [-2.85, 0.34, 3.25]), look: linV3([-1.45, 0.0, 0.0], [-0.65, 0.0, 0.0]),
      fov: () => 32, roll: (u) => THREE.MathUtils.degToRad(-4 * (1 - u)), ts: () => 1.0, shake: 0.022, dofFocus: 3.4, dofAp: 4.0,
      onEnter: (cb) => { cb.setFlightCondition(0.0, 0); cb.setEngineCommand('COMBUSTION', 1.0, false); cb.triggerSurge(); },
    },
    {
      tStart: 78.5, tEnd: 82.5, cutType: 'MATCH_CUT', act: 'ACT IV // SURGE & OPTICS',
      title: 'FLIR IRONBOW THERMAL IR', sub: 'LWIR 8-14 UM // 2,000 C REHEAT CORE VS COLD TITANIUM INLET',
      pos: linV3([0.85, 0.36, 6.2], [-0.25, 0.36, 6.2]), look: linV3([0.55, 0.0, 0.0], [0.20, 0.0, 0.0]),
      fov: () => 34, roll: () => 0, ts: () => 1.0, shake: 0.004, dofFocus: 6.2, dofAp: 8.0,
      onEnter: (cb) => { cb.setEngineCommand('COMBUSTION', 1.45, false); cb.setFlirMode(true); },
    },
    {
      tStart: 82.5, tEnd: 86.0, cutType: 'HARD_CUT', act: 'ACT IV // SURGE & OPTICS',
      title: 'BORESCOPE: AFTERBURNER V-GUTTERS', sub: 'PORT 4 FIBER-OPTIC INSPECTION INSIDE SCREECH-LINED AUGMENTER',
      pos: linV3([1.76, 0.37, 0.16], [1.80, 0.39, 0.12]), look: linV3([1.96, 0.25, 0.0], [2.00, 0.22, 0.0]),
      fov: () => 66, roll: () => 0, ts: () => 0.18, shake: 0.003, dofFocus: 0.28, dofAp: 4.0,
      onEnter: (cb) => { cb.setFlirMode(false); cb.setBorescopeMode(true, 'afterburner'); },
    },

    // ACT V — CFD WIND TUNNEL & CLAMSHELL BUCKET REVERSER (Shots 23-26, 86.0 - 102.0s)
    {
      tStart: 86.0, tEnd: 90.5, cutType: 'HARD_CUT', act: 'ACT V // CFD & THRUST REVERSAL',
      title: '96 WALL-CONTAINED CFD RIBBONS', sub: '100% AXIAL CORE STREAMLINES // ZERO WALL LEAKAGE',
      pos: orbitV3(0.3, 0.0, 0.0, 6.2, 2.25, 1.40, 0.48, 0.78), look: linV3([-0.2, 0.0, 0.0], [0.6, 0.0, 0.0]),
      fov: () => 35, roll: () => 0, ts: () => 1.0, shake: 0.005, dofFocus: 6.2, dofAp: 5.6,
      onEnter: (cb) => { cb.setBorescopeMode(false); cb.setCfdSmoke(true); },
    },
    {
      tStart: 90.5, tEnd: 94.5, cutType: 'HARD_CUT', act: 'ACT V // CFD & THRUST REVERSAL',
      title: 'CLAMSHELL BUCKET THRUST REVERSER', sub: 'OLYMPUS 593 CLASS // DRY-POWER INTERLOCK // 72 DEG BUCKET SWING',
      pos: orbitV3(3.4, 0.0, 0.0, 3.6, 0.72, 1.65, 0.85, 0.45), look: linV3([3.55, 0.0, 0.0], [3.35, 0.0, 0.0]),
      fov: () => 33, roll: () => THREE.MathUtils.degToRad(3), ts: () => 1.0, shake: 0.012, dofFocus: 3.6, dofAp: 4.5,
      onEnter: (cb) => { cb.setEngineCommand('COMBUSTION', 0.82, true); },
    },
    {
      tStart: 94.5, tEnd: 98.5, cutType: 'HARD_CUT', act: 'ACT V // CFD & THRUST REVERSAL',
      title: 'REVERSER STOW & AXIAL VECTORS', sub: 'STATION-BY-STATION INTERNAL THRUST & DRAG BALANCE (kN)',
      pos: linV3([2.4, 0.65, 5.8], [-0.4, 0.78, 6.2]), look: linV3([0.6, 0.0, 0.0], [0.2, 0.0, 0.0]),
      fov: () => 35, roll: () => 0, ts: () => 1.0, shake: 0.005, dofFocus: 6.0, dofAp: 5.6,
      onEnter: (cb) => { cb.setEngineCommand('COMBUSTION', 1.0, false); cb.setCfdSmoke(false); cb.setVectors(true); },
    },
    {
      tStart: 98.5, tEnd: 102.0, cutType: 'HARD_CUT', act: 'ACT V // CFD & THRUST REVERSAL',
      title: 'FULL-LENGTH SUPERSONIC SILHOUETTE', sub: '6.76 M HIGH-FINENESS ZERO-BYPASS AFTERBURNING TURBOJET',
      pos: linV3([-1.2, 0.52, 6.6], [1.4, 0.58, 6.6]), look: linV3([0.2, 0.0, 0.0], [0.4, 0.0, 0.0]),
      fov: () => 34, roll: () => 0, ts: () => 1.0, shake: 0.004, dofFocus: 6.6, dofAp: 5.6,
      onEnter: (cb) => { cb.setVectors(false); },
    },

    // ACT VI — 90% EXPLODED TEARDOWN & SYMPHONY OF SILENCE (Shots 27-30, 102.0 - 120.0s)
    {
      tStart: 102.0, tEnd: 107.0, cutType: 'HARD_CUT', act: 'ACT VI // EXPLODED TEARDOWN',
      title: '90% EXPLODED AXIAL TEARDOWN', sub: 'GRAND CRANE SWEEP // 10 MODULAR SAE AS755 ASSEMBLIES',
      pos: easeV3([-1.8, 1.45, 8.4], [1.8, 1.25, 8.8]), look: linV3([0.25, -0.05, 0.0], [0.45, -0.05, 0.0]),
      fov: () => 37, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 8.6, dofAp: 8.0,
      onUpdate: (u, cb) => { cb.setExplode(smoothstep(0.0, 0.60, u) * 0.90); },
    },
    {
      tStart: 107.0, tEnd: 111.5, cutType: 'HARD_CUT', act: 'ACT VI // EXPLODED TEARDOWN',
      title: 'COAXIAL CENTERLINE FLY-THROUGH', sub: 'MARAGING-300 N1 + INCONEL N2 + 6 WINDOWED EPICYCLIC BEARINGS',
      pos: linV3([-1.6, 0.42, 2.55], [2.65, 0.44, 2.35]), look: linV3([-0.3, 0.0, 0.0], [1.75, 0.0, 0.0]),
      fov: () => 32, roll: (u) => THREE.MathUtils.degToRad(3 * Math.sin(u * Math.PI)), ts: () => 1.0, shake: 0.0, dofFocus: 2.5, dofAp: 2.8,
      onEnter: (cb) => { cb.setExplode(0.90); },
    },
    {
      tStart: 111.5, tEnd: 116.0, cutType: 'HARD_CUT', act: 'ACT VI // SYMPHONY OF SILENCE',
      title: 'REASSEMBLY & BLACKBODY COOL-DOWN', sub: 'FUEL CUT // CON-DI PETALS CLOSING // PLANCK GLOW FADING',
      pos: easeV3([2.4, 0.95, 7.2], [-0.4, 0.85, 6.4]), look: linV3([0.35, -0.02, 0.0], [0.10, -0.02, 0.0]),
      fov: () => 35, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 6.8, dofAp: 5.6,
      onEnter: (cb) => { cb.setEngineCommand('OFF', 0.0, false); },
      onUpdate: (u, cb) => { cb.setExplode((1.0 - smoothstep(0.0, 0.68, u)) * 0.90); },
    },
    {
      tStart: 116.0, tEnd: 120.0, cutType: 'FADE_BLACK', act: 'ACT VI // SYMPHONY OF SILENCE',
      title: 'STJ-593X "APEX" — ECLIPSE FINALE', sub: 'NASA GLENN PROPULSION GOVERNANCE // MACH 3.2 DIGITAL TWIN',
      pos: orbitV3(0.0, 0.0, 0.0, 6.4, 1.65, 2.05, 0.58, 0.30), look: linV3([0.0, 0.0, 0.0], [-0.35, 0.0, 0.0]),
      fov: () => 34, roll: () => 0, ts: () => 1.0, shake: 0.0, dofFocus: 6.4, dofAp: 3.2,
      onEnter: (cb) => { cb.setExplode(0); cb.setStudioTheme('imax'); },
    },
  ];
}

export class FilmDirector {
  public active = false;
  public time = 0.0;
  public duration = 120.0;
  public currentShotIdx = -1;
  public currentKicker = '';
  public currentTitle = '';
  public currentSub = '';
  public captionAlpha = 0.0;
  public fadeAlpha = 0.0;
  public fadeColor = '#000000';
  public readonly shots: FilmShot[];

  private readonly cb: FilmDirectorCallbacks;

  constructor(cb: FilmDirectorCallbacks) {
    this.cb = cb;
    this.shots = buildDirectorShots();
  }

  public start(startTimeSec = 0.0, endTimeSec = 120.0): void {
    this.active = true;
    this.time = startTimeSec;
    this.duration = endTimeSec;
    this.currentShotIdx = -1;
    this.cb.onDirectorStateChange(true);
  }

  public jumpToShot(idx: number): void {
    const s = this.shots[clamp(idx, 0, this.shots.length - 1)];
    if (!this.active) this.start(s.tStart, 120.0);
    else {
      this.time = s.tStart;
      this.currentShotIdx = -1;
    }
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;
    this.fadeAlpha = 0;
    this.cb.onFadeUpdate(0, '#000000');
    this.cb.onCaptionVisibility(false, 0);
    this.cb.setTimeScale(1.0);
    this.cb.setFlirMode(false);
    this.cb.setBorescopeMode(false);
    this.cb.onDirectorStateChange(false);
  }

  public update(
    dt: number,
    nowSec: number,
    camera: THREE.PerspectiveCamera,
    controlsTarget: THREE.Vector3,
    thrustKn: number,
    revDeploy: number
  ): void {
    if (!this.active) return;
    this.time += dt;
    this.cb.onProgress(clamp((this.time / this.duration) * 100, 0, 100));

    if (this.time >= this.duration) {
      this.cb.setExplode(0);
      this.stop();
      return;
    }

    let idx = this.shots.length - 1;
    for (let i = 0; i < this.shots.length; i++) {
      if (this.time >= this.shots[i].tStart && this.time < this.shots[i].tEnd) {
        idx = i;
        break;
      }
    }
    const shot = this.shots[idx];
    const u = clamp((this.time - shot.tStart) / Math.max(0.01, shot.tEnd - shot.tStart), 0, 1);

    if (idx !== this.currentShotIdx) {
      this.currentShotIdx = idx;
      shot.onEnter?.(this.cb);
      const numStr = String(idx + 1).padStart(2, '0');
      this.currentKicker = `SHOT ${numStr} / 30 // ${shot.act}`;
      this.currentTitle = shot.title;
      this.currentSub = shot.sub;
      this.cb.onShotChange(idx, shot);
    }

    shot.onUpdate?.(u, this.cb);
    this.cb.setTimeScale(shot.ts(u));
    this.cb.onDofUpdate(shot.dofFocus, shot.dofAp);

    let fAlpha = 0.0;
    let fCol = '#000000';
    if (idx === 0 && u < 0.25) fAlpha = 1.0 - smoothstep(0.0, 0.25, u);
    else if (idx === this.shots.length - 1 && u > 0.62) fAlpha = smoothstep(0.62, 1.0, u);
    else if (shot.cutType === 'FLASH_WHITE_IGNITION' && u < 0.14) {
      fCol = '#e8f4ff';
      fAlpha = (1.0 - u / 0.14) * 0.72;
    }
    this.fadeAlpha = fAlpha;
    this.fadeColor = fCol;
    this.cb.onFadeUpdate(fAlpha, fCol);

    this.captionAlpha = smoothstep(0.06, 0.16, u) * (1.0 - smoothstep(0.82, 0.94, u));
    this.cb.onCaptionVisibility(u > 0.06 && u < 0.90, this.captionAlpha);

    const pos = shot.pos(u);
    const look = shot.look(u);
    const shakeAmp = shot.shake * clamp(Math.abs(thrustKn) / 160.0 + revDeploy * 0.6, 0, 1.35);
    if (shakeAmp > 0.0004) {
      pos.x += Math.sin(nowSec * 49.0) * shakeAmp * 0.6;
      pos.y += Math.cos(nowSec * 57.0) * shakeAmp;
      pos.z += Math.sin(nowSec * 63.0) * shakeAmp * 0.5;
    }
    camera.position.copy(pos);
    controlsTarget.copy(look);
    const fovVal = shot.fov(u);
    if (Math.abs(camera.fov - fovVal) > 0.02) {
      camera.fov = fovVal;
      camera.updateProjectionMatrix();
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    const rollRad = shot.roll(u);
    if (Math.abs(rollRad) > 1e-4) camera.rotateZ(rollRad);
  }
}
