import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';
import type { AcousticRoomMode } from '../config/state';

export interface SpatialAcousticMetrics {
  azimuthDeg: number;
  elevationDeg: number;
  distanceM: number;
  dopplerFactor: number;
  forwardLobe: number;
  lateralLobe: number;
  machConeLobe: number;
  aftSubLobe: number;
  airCutoffHz: number;
}

/**
 * 10-Dimensional+ HRTF Binaural Spatializer & Atmospheric Acoustic Field
 *
 * Implements:
 * 1-2. 360-deg Azimuth & +-90-deg Elevation via Web Audio HRTF PannerNodes + 3D AudioListener
 * 3. Radial Distance Attenuation & Near-Field Proximity Sub-Bass Boost
 * 4. Authentic NASA Directional Polar Radiation Lobes (Forward, Lateral, 45-deg Mach Cone, Direct Aft)
 * 5. Real-Time Kinematic Doppler Shift
 * 6. Atmospheric Absorption Low-Pass Filter coupled to Distance & ISA Density
 * 7. 4-Zone Multi-Emitter Spatialization (Inlet, Compressor/AGB, Combustor/AB, Exhaust Shear Layer)
 * 8. Procedural Stereo Impulse-Response Convolver (Open Test Stand vs Studio Cyclorama)
 * 9. Continuous Time-Scale / Phantom Slow-Motion Pitch Warping
 * 10. Non-Linear Shockwave Asymmetric Waveshaper + Master Brickwall Limiter
 */
export class SpatialAcousticField {
  public readonly ctx: AudioContext;
  public readonly masterGain: GainNode;
  public readonly mediaDest: MediaStreamAudioDestinationNode | null;
  public readonly analyser: AnalyserNode;
  public readonly fftBins: Uint8Array;

  public readonly inletBus: GainNode;
  public readonly coreBus: GainNode;
  public readonly reheatBus: GainNode;
  public readonly exhaustBus: GainNode;
  public readonly scoreBus: GainNode;

  private readonly inletPanner: PannerNode;
  private readonly corePanner: PannerNode;
  private readonly reheatPanner: PannerNode;
  private readonly exhaustPanner: PannerNode;

  private readonly airAbsorptionFilter: BiquadFilterNode;
  private readonly proximitySubShelf: BiquadFilterNode;
  private readonly shockSaturation: WaveShaperNode;
  private readonly masterLimiter: DynamicsCompressorNode;
  private readonly dryBus: GainNode;
  private readonly wetBus: GainNode;
  private readonly convolver: ConvolverNode;

  private readonly prevCamPos = new THREE.Vector3();
  private readonly camFwd = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly camVel = new THREE.Vector3();
  private hasPrevCam = false;
  private roomMode: AcousticRoomMode = 'open_stand';

  public metrics: SpatialAcousticMetrics = {
    azimuthDeg: 0,
    elevationDeg: 0,
    distanceM: 6.5,
    dopplerFactor: 1.0,
    forwardLobe: 0.5,
    lateralLobe: 0.8,
    machConeLobe: 0.5,
    aftSubLobe: 0.4,
    airCutoffHz: 14000,
  };

  constructor(ctx: AudioContext) {
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(ctx.destination);

    this.mediaDest = typeof ctx.createMediaStreamDestination === 'function' ? ctx.createMediaStreamDestination() : null;
    if (this.mediaDest) this.masterGain.connect(this.mediaDest);

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.smoothingTimeConstant = 0.76;
    this.fftBins = new Uint8Array(this.analyser.frequencyBinCount);

    // Master broadcast brickwall limiter
    this.masterLimiter = ctx.createDynamicsCompressor();
    this.masterLimiter.threshold.value = -6.0;
    this.masterLimiter.knee.value = 8.0;
    this.masterLimiter.ratio.value = 12.0;
    this.masterLimiter.attack.value = 0.002;
    this.masterLimiter.release.value = 0.10;
    this.masterLimiter.connect(this.analyser);
    this.analyser.connect(this.masterGain);

    // Non-linear asymmetric shockwave waveshaper
    this.shockSaturation = this._createAsymmetricShaper(1.85);
    this.shockSaturation.connect(this.masterLimiter);

    // Near-field proximity sub-bass shelf + atmospheric air absorption lowpass
    this.proximitySubShelf = ctx.createBiquadFilter();
    this.proximitySubShelf.type = 'lowshelf';
    this.proximitySubShelf.frequency.value = 95;
    this.proximitySubShelf.gain.value = 2.5;

    this.airAbsorptionFilter = ctx.createBiquadFilter();
    this.airAbsorptionFilter.type = 'lowpass';
    this.airAbsorptionFilter.frequency.value = 14000;
    this.airAbsorptionFilter.Q.value = 0.7;

    this.airAbsorptionFilter.connect(this.proximitySubShelf);
    this.proximitySubShelf.connect(this.shockSaturation);

    // Dry / Wet Test-Cell Convolver
    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 0.90;
    this.wetBus = ctx.createGain();
    this.wetBus.gain.value = 0.14;

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this._createImpulseResponse('open_stand');

    this.dryBus.connect(this.airAbsorptionFilter);
    this.wetBus.connect(this.convolver);
    this.convolver.connect(this.airAbsorptionFilter);

    // 4-Zone HRTF 3D Emitters
    this.inletBus = ctx.createGain();
    this.coreBus = ctx.createGain();
    this.reheatBus = ctx.createGain();
    this.exhaustBus = ctx.createGain();
    this.scoreBus = ctx.createGain();
    this.scoreBus.gain.value = 0.0;
    this.scoreBus.connect(this.masterLimiter);

    this.inletPanner = this._createZonePanner(-2.6, 0.0, 0.0, -1, 0, 0, 95, 160, 0.45);
    this.corePanner = this._createZonePanner(-0.5, -0.1, 0.0, 0, -1, 0, 180, 360, 0.75);
    this.reheatPanner = this._createZonePanner(1.8, 0.0, 0.0, 1, 0, 0, 130, 220, 0.55);
    this.exhaustPanner = this._createZonePanner(4.4, 0.0, 0.0, 1, 0, 0, 110, 195, 0.38);

    this.inletBus.connect(this.inletPanner);
    this.coreBus.connect(this.corePanner);
    this.reheatBus.connect(this.reheatPanner);
    this.exhaustBus.connect(this.exhaustPanner);

    [this.inletPanner, this.corePanner, this.reheatPanner, this.exhaustPanner].forEach((p) => {
      p.connect(this.dryBus);
      p.connect(this.wetBus);
    });
  }

  private _createZonePanner(
    x: number,
    y: number,
    z: number,
    ox: number,
    oy: number,
    oz: number,
    coneInner: number,
    coneOuter: number,
    outerGain: number
  ): PannerNode {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 2.8;
    p.maxDistance = 45.0;
    p.rolloffFactor = 1.15;
    p.coneInnerAngle = coneInner;
    p.coneOuterAngle = coneOuter;
    p.coneOuterGain = outerGain;
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
    p.orientationX.value = ox;
    p.orientationY.value = oy;
    p.orientationZ.value = oz;
    return p;
  }

  private _createAsymmetricShaper(drive: number): WaveShaperNode {
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      // Asymmetric compression mimics steep supersonic N-wave pressure rise
      curve[i] = Math.tanh(x * drive + 0.16 * x * x * Math.sign(x));
    }
    const ws = this.ctx.createWaveShaper();
    ws.curve = curve;
    ws.oversample = '2x';
    return ws;
  }

  private _createImpulseResponse(mode: AcousticRoomMode): AudioBuffer {
    const sr = this.ctx.sampleRate;
    const dur = mode === 'open_stand' ? 0.38 : 1.15;
    const len = Math.floor(sr * dur);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const decay = mode === 'open_stand' ? Math.pow(1 - t, 3.6) * Math.exp(-t * 6.5) : Math.pow(1 - t, 2.0) * Math.exp(-t * 3.0);
        const w = (Math.random() * 2 - 1) * decay;
        lp = lp * (mode === 'open_stand' ? 0.78 : 0.64) + w * (mode === 'open_stand' ? 0.22 : 0.36);
        // Distinct concrete tarmac ground reflection at ~14ms
        if (i === Math.floor(sr * 0.014)) d[i] = 0.42;
        else d[i] = lp;
      }
    }
    return buf;
  }

  public setRoomMode(mode: AcousticRoomMode): void {
    if (this.roomMode === mode) return;
    this.roomMode = mode;
    this.convolver.buffer = this._createImpulseResponse(mode);
    const now = this.ctx.currentTime;
    this.wetBus.gain.setTargetAtTime(mode === 'open_stand' ? 0.14 : 0.36, now, 0.08);
    this.dryBus.gain.setTargetAtTime(mode === 'open_stand' ? 0.90 : 0.78, now, 0.08);
  }

  public updateListenerAndField(
    camera: THREE.Camera,
    dt: number,
    rho0: number,
    flightMach: number,
    abLevel: number
  ): SpatialAcousticMetrics {
    const now = this.ctx.currentTime;
    const pos = camera.position;

    // Sync Web Audio 3D Listener to Three.js Camera
    camera.getWorldDirection(this.camFwd);
    this.camUp.copy(camera.up).applyQuaternion(camera.quaternion).normalize();

    const listener = this.ctx.listener;
    if (listener.positionX) {
      listener.positionX.setTargetAtTime(pos.x, now, 0.02);
      listener.positionY.setTargetAtTime(pos.y, now, 0.02);
      listener.positionZ.setTargetAtTime(pos.z, now, 0.02);
      listener.forwardX.setTargetAtTime(this.camFwd.x, now, 0.02);
      listener.forwardY.setTargetAtTime(this.camFwd.y, now, 0.02);
      listener.forwardZ.setTargetAtTime(this.camFwd.z, now, 0.02);
      listener.upX.setTargetAtTime(this.camUp.x, now, 0.02);
      listener.upY.setTargetAtTime(this.camUp.y, now, 0.02);
      listener.upZ.setTargetAtTime(this.camUp.z, now, 0.02);
    }

    // Kinematic Doppler Shift from relative camera velocity
    const dist = Math.max(0.6, pos.length());
    let radialVel = 0.0;
    if (this.hasPrevCam && dt > 1e-4) {
      this.camVel.subVectors(pos, this.prevCamPos).divideScalar(dt);
      radialVel = clamp(this.camVel.dot(pos) / dist, -40, 40);
    }
    this.prevCamPos.copy(pos);
    this.hasPrevCam = true;

    const cSound = 340.0;
    const camDoppler = clamp(cSound / Math.max(240, cSound + radialVel * 2.2), 0.84, 1.18);
    // Subtle flight Mach aerodynamic pitch shift when listener is forward vs aft
    const angleFromInletRad = Math.acos(clamp(-pos.x / dist, -1, 1));
    const angleDeg = THREE.MathUtils.radToDeg(angleFromInletRad);
    const machShift = 1.0 + Math.cos(angleFromInletRad) * Math.min(0.18, flightMach * 0.055);
    const dopplerFactor = clamp(camDoppler * machShift, 0.78, 1.28);

    // 4 NASA Directional Polar Radiation Lobes
    // Forward cone (0-55 deg): Compressor whine & inlet shock buzz
    const forwardLobe = clamp(1.0 - Math.max(0, angleDeg - 18) / 88.0, 0.16, 1.0);
    // Lateral cone (60-115 deg): Mechanical AGB/shaft/casing resonance
    const lateralLobe = Math.exp(-Math.pow((angleDeg - 88) / 42.0, 2.0));
    // Rear Mach-Wave Cone (120-155 deg, peaking at 136 deg = 44 deg off jet axis): Max Mach Crackle & BBSAN!
    const machConeLobe = clamp(0.28 + 0.92 * Math.exp(-Math.pow((angleDeg - 136) / 26.0, 2.0)), 0.25, 1.20);
    // Directly aft (165-180 deg): Deep refracted sub-bass core roar (high-freq cone of silence)
    const aftSubLobe = clamp(0.32 + 0.78 * Math.exp(-Math.pow((angleDeg - 172) / 36.0, 2.0)), 0.30, 1.10);

    // Apply lobe weighting to the 4 spatialized buses
    const densityScale = clamp(Math.pow(rho0 / 1.225, 0.38), 0.38, 1.12);
    this.inletBus.gain.setTargetAtTime((0.38 + 0.78 * forwardLobe) * densityScale, now, 0.05);
    this.coreBus.gain.setTargetAtTime((0.42 + 0.65 * lateralLobe) * densityScale, now, 0.05);
    this.reheatBus.gain.setTargetAtTime((0.48 + 0.65 * Math.max(lateralLobe, machConeLobe)) * densityScale, now, 0.05);
    this.exhaustBus.gain.setTargetAtTime((0.45 + 0.85 * Math.max(machConeLobe, aftSubLobe)) * densityScale, now, 0.05);

    // Atmospheric absorption (distance + altitude density + cone-of-silence aft dip)
    const aftDip = angleDeg > 160 ? 1.0 - ((angleDeg - 160) / 20) * 0.42 : 1.0;
    const airCutoffHz = clamp((16800 - dist * 540) * clamp(0.55 + 0.45 * densityScale, 0.55, 1.05) * aftDip, 1450, 17500);
    this.airAbsorptionFilter.frequency.setTargetAtTime(airCutoffHz, now, 0.07);

    // Near-field proximity chest-thump sub-bass boost
    const proxDb = clamp(2.0 + (1.0 - clamp((dist - 2.0) / 10.0, 0, 1)) * 4.5 + abLevel * 3.5, 1.5, 10.0);
    this.proximitySubShelf.gain.setTargetAtTime(proxDb, now, 0.08);

    const azimuthDeg = THREE.MathUtils.radToDeg(Math.atan2(pos.z, -pos.x));
    const elevationDeg = THREE.MathUtils.radToDeg(Math.asin(clamp(pos.y / dist, -1, 1)));

    this.metrics = {
      azimuthDeg,
      elevationDeg,
      distanceM: dist,
      dopplerFactor,
      forwardLobe,
      lateralLobe,
      machConeLobe,
      aftSubLobe,
      airCutoffHz,
    };
    return this.metrics;
  }
}
