import { clamp, smoothstep } from '../physics/aerodynamics';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import type { SpatialAcousticField, SpatialAcousticMetrics } from './SpatialAcousticField';

function createNoiseBuffer(ctx: AudioContext, seconds = 4, color: 'white' | 'pink' | 'brown' | 'crackle' = 'white'): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = sr * seconds;
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let brown = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (color === 'pink') {
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        b3 = 0.85 * b3 + w * 0.075;
        data[i] = (b0 + b1 + b2 + b3 + w * 0.14) * 0.55;
      } else if (color === 'brown') {
        brown = (brown + 0.028 * w) / 1.028;
        data[i] = brown * 3.3;
      } else if (color === 'crackle') {
        // Skewed impulsive Ffowcs Williams supersonic Mach-wave crackle distribution
        const u = Math.random();
        const impulse = u > 0.965 ? Math.pow((u - 0.965) / 0.035, 2.0) * 1.65 : (Math.random() - 0.52) * 0.48;
        data[i] = clamp(impulse, -1, 1);
      } else {
        data[i] = w * 0.82;
      }
    }
  }
  return buf;
}

/**
 * 12+ Independent Physics-Coupled Supersonic Afterburning Turbojet DSP Synthesis Layers
 */
export class TurbojetAcousticLayers {
  private readonly ctx: AudioContext;
  private readonly field: SpatialAcousticField;
  private readonly whiteBuf: AudioBuffer;

  // Layer 1: Supersonic Inlet Shock Buzz & Intake Suction Hum
  private readonly inletBuzzOsc: OscillatorNode;
  private readonly inletBuzzBP: BiquadFilterNode;
  private readonly inletBuzzGain: GainNode;

  // Layer 2: LPC 6-Stage Axial Blade-Passing Frequency (BPF)
  private readonly lpcBpf1: OscillatorNode;
  private readonly lpcBpf2: OscillatorNode;
  private readonly lpcGain: GainNode;

  // Layer 3: HPC Razor-Sharp Piercing Turbojet Compressor Whistle (J79 / Olympus 593 signature)
  private readonly hpcWhistleA: OscillatorNode;
  private readonly hpcWhistleB: OscillatorNode;
  private readonly hpcWhistleBP: BiquadFilterNode;
  private readonly hpcWhistleGain: GainNode;

  // Layer 4: AGB Involute Gear Mesh & Coaxial Bearing Whir
  private readonly agbOsc: OscillatorNode;
  private readonly agbGain: GainNode;

  // Layer 5: Core Combustor Low-Frequency Helmholtz Rumble (95-220 Hz)
  private readonly combBP: BiquadFilterNode;
  private readonly combGain: GainNode;

  // Layer 8: Afterburner Screech-Lined Continuous Reheat Roar
  private readonly abSubLP: BiquadFilterNode;
  private readonly abSubGain: GainNode;
  private readonly abMidBP: BiquadFilterNode;
  private readonly abMidGain: GainNode;

  // Layer 9: Supersonic Jet Mixing Roar (Lighthill V9^8 scaling across Sub/Mid/High)
  private readonly jetSubLP: BiquadFilterNode;
  private readonly jetSubGain: GainNode;
  private readonly jetMidBP: BiquadFilterNode;
  private readonly jetMidGain: GainNode;
  private readonly jetHiBP: BiquadFilterNode;
  private readonly jetHiGain: GainNode;

  // Layer 10: Supersonic Mach-Wave Crackle & Broadband Shock-Associated Noise (BBSAN)
  private readonly crackleBP: BiquadFilterNode;
  private readonly crackleGain: GainNode;

  // Layer 11: Pneumatic Air Turbine Starter Whine + Bleed Valve Hiss
  private readonly starterOsc: OscillatorNode;
  private readonly starterGain: GainNode;
  private readonly bleedHP: BiquadFilterNode;
  private readonly bleedGain: GainNode;

  // Layer 12: Con-Di Nozzle Hydraulic Servo & Clamshell Bucket Reverser Deflection Roar
  private readonly revBP: BiquadFilterNode;
  private readonly revGain: GainNode;
  private readonly shepOscs: Array<{ o: OscillatorNode; g: GainNode }>;

  private sparkAccum = 0;
  private shepardPhase = 0;

  constructor(ctx: AudioContext, field: SpatialAcousticField) {
    this.ctx = ctx;
    this.field = field;

    this.whiteBuf = createNoiseBuffer(ctx, 4, 'white');
    const pinkBuf = createNoiseBuffer(ctx, 4, 'pink');
    const brownBuf = createNoiseBuffer(ctx, 4, 'brown');
    const crackleBuf = createNoiseBuffer(ctx, 4, 'crackle');

    const mkLoop = (buf: AudioBuffer): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start();
      return s;
    };

    // 1. Inlet Shock Buzz
    this.inletBuzzOsc = ctx.createOscillator();
    this.inletBuzzOsc.type = 'sawtooth';
    this.inletBuzzBP = ctx.createBiquadFilter();
    this.inletBuzzBP.type = 'bandpass';
    this.inletBuzzBP.frequency.value = 180;
    this.inletBuzzBP.Q.value = 3.2;
    this.inletBuzzGain = ctx.createGain();
    this.inletBuzzGain.gain.value = 0;
    this.inletBuzzOsc.connect(this.inletBuzzBP).connect(this.inletBuzzGain).connect(field.inletBus);
    this.inletBuzzOsc.start();

    // 2. LPC 6-Stage Metallic BPF
    this.lpcBpf1 = ctx.createOscillator();
    this.lpcBpf1.type = 'triangle';
    this.lpcBpf2 = ctx.createOscillator();
    this.lpcBpf2.type = 'sawtooth';
    const lpcLP = ctx.createBiquadFilter();
    lpcLP.type = 'lowpass';
    lpcLP.frequency.value = 2600;
    this.lpcGain = ctx.createGain();
    this.lpcGain.gain.value = 0;
    this.lpcBpf1.connect(lpcLP);
    this.lpcBpf2.connect(lpcLP);
    lpcLP.connect(this.lpcGain).connect(field.inletBus);
    this.lpcBpf1.start();
    this.lpcBpf2.start();

    // 3. HPC Razor-Sharp Piercing Turbojet Whistle (J79/Olympus signature howl)
    this.hpcWhistleA = ctx.createOscillator();
    this.hpcWhistleA.type = 'sine';
    this.hpcWhistleB = ctx.createOscillator();
    this.hpcWhistleB.type = 'triangle';
    this.hpcWhistleBP = ctx.createBiquadFilter();
    this.hpcWhistleBP.type = 'bandpass';
    this.hpcWhistleBP.frequency.value = 2400;
    this.hpcWhistleBP.Q.value = 5.5;
    this.hpcWhistleGain = ctx.createGain();
    this.hpcWhistleGain.gain.value = 0;
    this.hpcWhistleA.connect(this.hpcWhistleBP);
    this.hpcWhistleB.connect(this.hpcWhistleBP);
    this.hpcWhistleBP.connect(this.hpcWhistleGain).connect(field.inletBus);
    this.hpcWhistleA.start();
    this.hpcWhistleB.start();

    // 4. AGB Gear Mesh & Bearing Mechanical Whir
    this.agbOsc = ctx.createOscillator();
    this.agbOsc.type = 'triangle';
    this.agbGain = ctx.createGain();
    this.agbGain.gain.value = 0;
    this.agbOsc.connect(this.agbGain).connect(field.coreBus);
    this.agbOsc.start();

    // 5. Core Combustor Helmholtz Rumble
    this.combBP = ctx.createBiquadFilter();
    this.combBP.type = 'bandpass';
    this.combBP.frequency.value = 148;
    this.combBP.Q.value = 2.1;
    this.combGain = ctx.createGain();
    this.combGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.combBP).connect(this.combGain).connect(field.reheatBus);

    // 8. Afterburner Screech-Lined Continuous Reheat Roar
    this.abSubLP = ctx.createBiquadFilter();
    this.abSubLP.type = 'lowpass';
    this.abSubLP.frequency.value = 92;
    this.abSubLP.Q.value = 1.6;
    this.abSubGain = ctx.createGain();
    this.abSubGain.gain.value = 0;
    mkLoop(brownBuf).connect(this.abSubLP).connect(this.abSubGain).connect(field.reheatBus);

    this.abMidBP = ctx.createBiquadFilter();
    this.abMidBP.type = 'bandpass';
    this.abMidBP.frequency.value = 260;
    this.abMidBP.Q.value = 0.85;
    this.abMidGain = ctx.createGain();
    this.abMidGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.abMidBP).connect(this.abMidGain).connect(field.reheatBus);

    // 9. Supersonic Jet Mixing Roar (Sub / Mid / High)
    this.jetSubLP = ctx.createBiquadFilter();
    this.jetSubLP.type = 'lowpass';
    this.jetSubLP.frequency.value = 84;
    this.jetSubGain = ctx.createGain();
    this.jetSubGain.gain.value = 0;
    mkLoop(brownBuf).connect(this.jetSubLP).connect(this.jetSubGain).connect(field.exhaustBus);

    this.jetMidBP = ctx.createBiquadFilter();
    this.jetMidBP.type = 'bandpass';
    this.jetMidBP.frequency.value = 480;
    this.jetMidBP.Q.value = 0.65;
    this.jetMidGain = ctx.createGain();
    this.jetMidGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.jetMidBP).connect(this.jetMidGain).connect(field.exhaustBus);

    this.jetHiBP = ctx.createBiquadFilter();
    this.jetHiBP.type = 'bandpass';
    this.jetHiBP.frequency.value = 3400;
    this.jetHiBP.Q.value = 0.85;
    this.jetHiGain = ctx.createGain();
    this.jetHiGain.gain.value = 0;
    mkLoop(this.whiteBuf).connect(this.jetHiBP).connect(this.jetHiGain).connect(field.exhaustBus);

    // 10. Supersonic Mach-Wave Crackle & BBSAN (ripping/tearing Mach 2+ jet signature!)
    this.crackleBP = ctx.createBiquadFilter();
    this.crackleBP.type = 'bandpass';
    this.crackleBP.frequency.value = 1850;
    this.crackleBP.Q.value = 0.72;
    this.crackleGain = ctx.createGain();
    this.crackleGain.gain.value = 0;
    mkLoop(crackleBuf).connect(this.crackleBP).connect(this.crackleGain).connect(field.exhaustBus);

    // 11. Pneumatic Starter + Bleed Hiss
    this.starterOsc = ctx.createOscillator();
    this.starterOsc.type = 'triangle';
    this.starterGain = ctx.createGain();
    this.starterGain.gain.value = 0;
    this.starterOsc.connect(this.starterGain).connect(field.coreBus);
    this.starterOsc.start();

    this.bleedHP = ctx.createBiquadFilter();
    this.bleedHP.type = 'highpass';
    this.bleedHP.frequency.value = 2100;
    this.bleedGain = ctx.createGain();
    this.bleedGain.gain.value = 0;
    mkLoop(this.whiteBuf).connect(this.bleedHP).connect(this.bleedGain).connect(field.coreBus);

    // 12. Clamshell Bucket Reverser Roar + IMAX Shepard Riser
    this.revBP = ctx.createBiquadFilter();
    this.revBP.type = 'bandpass';
    this.revBP.frequency.value = 560;
    this.revBP.Q.value = 0.65;
    this.revGain = ctx.createGain();
    this.revGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.revBP).connect(this.revGain).connect(field.exhaustBus);

    this.shepOscs = [0, 1, 2].map(() => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 580;
      const g = ctx.createGain();
      g.gain.value = 0.0;
      o.connect(lp).connect(g).connect(field.scoreBus);
      o.start();
      return { o, g };
    });
  }

  public triggerSparkClick(): void {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 3100;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.011);
    src.connect(hp).connect(g).connect(this.field.reheatBus);
    src.start(now, Math.random() * 2.0, 0.015);
  }

  public triggerLightOffWhoosh(): void {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(110, now);
    bp.frequency.exponentialRampToValueAtTime(480, now + 0.42);
    bp.frequency.exponentialRampToValueAtTime(160, now + 1.35);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.46, now + 0.22);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    src.connect(bp).connect(g).connect(this.field.reheatBus);
    src.start(now, 0, 1.45);
  }

  /** Layer 7: 5-Zone Afterburner Ignition Concussion ("THUMP-BOOM!") */
  public triggerAfterburnerConcussion(zone: number): void {
    const now = this.ctx.currentTime;
    const intensity = clamp(0.45 + zone * 0.12, 0.45, 1.0);

    // Sub-harmonic chest-thump sine sweep (65 Hz -> 24 Hz)
    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(68, now);
    subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.65);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.58 * intensity, now + 0.035);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    subOsc.connect(subG).connect(this.field.reheatBus);
    subOsc.start(now);
    subOsc.stop(now + 1.0);

    // Broadband ignition concussion burst
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(620, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.85);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.52 * intensity, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    src.connect(lp).connect(g).connect(this.field.reheatBus);
    src.start(now, 0, 0.95);
  }

  public triggerSurgeCannonBang(): void {
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1500, now);
    lp.frequency.exponentialRampToValueAtTime(90, now + 0.78);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.88, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    src.connect(lp).connect(g).connect(this.field.inletBus);
    src.start(now, 0, 0.9);
  }

  public triggerImaxBraaam(duration = 2.6): void {
    const now = this.ctx.currentTime;
    [36.71, 55.0, 73.42, 110.0].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 0.96, now + duration);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(90, now);
      lp.frequency.exponentialRampToValueAtTime(440, now + 0.35);
      lp.frequency.exponentialRampToValueAtTime(110, now + duration);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.10, now + 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(lp).connect(g).connect(this.field.scoreBus);
      osc.start(now);
      osc.stop(now + duration + 0.05);
    });
  }

  public update(
    p: TurbojetPhysicsEngine,
    metrics: SpatialAcousticMetrics,
    dt: number,
    cinemaScoreActive: boolean
  ): void {
    const now = this.ctx.currentTime;
    const n1f = clamp(p.n1Pct / 100, 0, 1.1);
    const n2f = clamp(p.n2Pct / 100, 0, 1.1);
    // Dimension 9: Continuous Time-Scale / Phantom Slow-Mo Pitch Warping + Dimension 5: Doppler
    const pitchScale = (0.34 + 0.66 * p.timeScale) * metrics.dopplerFactor;

    // Layer 1: Supersonic Inlet Shock Buzz (M0 > 0.85)
    const buzzAmt = smoothstep(0.82, 2.2, p.flightMach) * 0.14 * n1f;
    this.inletBuzzOsc.frequency.setTargetAtTime((92 + p.flightMach * 46) * pitchScale, now, 0.06);
    this.inletBuzzBP.frequency.setTargetAtTime((220 + p.flightMach * 190) * pitchScale, now, 0.06);
    this.inletBuzzGain.gain.setTargetAtTime(buzzAmt, now, 0.08);

    // Layer 2: LPC 6-Stage Metallic BPF
    const fN1 = Math.max(18, n1f * (p.N1_MAX_RPM / 60.0)) * pitchScale;
    const fLpcBpf = Math.min(3400, 26.0 * fN1 * 0.5);
    this.lpcBpf1.frequency.setTargetAtTime(Math.max(45, fLpcBpf * 0.5), now, 0.05);
    this.lpcBpf2.frequency.setTargetAtTime(Math.max(90, fLpcBpf), now, 0.05);
    this.lpcGain.gain.setTargetAtTime(n1f > 0.03 ? (0.018 + n1f * 0.068) * metrics.forwardLobe : 0.0, now, 0.07);

    // Layer 3: HPC Razor-Sharp Piercing Turbojet Whistle (J79 / Olympus 593 signature)
    const fHpc = (480 + n2f * 3150) * pitchScale;
    this.hpcWhistleA.frequency.setTargetAtTime(fHpc, now, 0.05);
    this.hpcWhistleB.frequency.setTargetAtTime(fHpc * 1.0055, now, 0.05);
    this.hpcWhistleBP.frequency.setTargetAtTime(fHpc, now, 0.06);
    this.hpcWhistleGain.gain.setTargetAtTime(n2f > 0.05 ? (0.02 + n2f * 0.085) * (0.4 + 0.6 * metrics.forwardLobe) : 0.0, now, 0.07);

    // Layer 4: AGB Involute Gear Mesh & Bearing Whir
    this.agbOsc.frequency.setTargetAtTime((310 + n2f * 1450) * pitchScale, now, 0.06);
    this.agbGain.gain.setTargetAtTime(n2f > 0.04 ? 0.022 * n2f * metrics.lateralLobe : 0.0, now, 0.08);

    // Layer 5: Core Combustor Helmholtz Rumble
    this.combBP.frequency.setTargetAtTime((105 + p.flameIntensity * 115) * pitchScale, now, 0.07);
    this.combGain.gain.setTargetAtTime(p.flameIntensity * 0.19, now, 0.08);

    // Layer 6 & 7: 20,000V Spark Clicks + Light-Off + AB Concussion
    if (p.igniterActive || p.contIgn || p.testSparkTimer > 0 || p.abTorchActive) {
      this.sparkAccum += dt * (p.testSparkTimer > 0 ? 1.8 : Math.max(0.25, p.timeScale));
      if (this.sparkAccum >= 0.48) {
        this.sparkAccum = 0;
        this.triggerSparkClick();
      }
    } else {
      this.sparkAccum = 0.45;
    }
    if (p.lightOffEvent) this.triggerLightOffWhoosh();
    if (p.abLightOffEvent) this.triggerAfterburnerConcussion(p.abZone);
    if (p.surgeEvent) this.triggerSurgeCannonBang();

    // Layer 8: Afterburner Screech-Lined Continuous Reheat Roar
    const abAmt = p.abZoneLevel;
    this.abSubLP.frequency.setTargetAtTime((52 + abAmt * 55) * pitchScale, now, 0.08);
    this.abSubGain.gain.setTargetAtTime(abAmt > 0.01 ? (0.14 + abAmt * 0.42) : 0.0, now, 0.08);
    this.abMidBP.frequency.setTargetAtTime((195 + abAmt * 210) * pitchScale, now, 0.08);
    this.abMidGain.gain.setTargetAtTime(abAmt > 0.01 ? (0.10 + abAmt * 0.34) : 0.0, now, 0.08);

    // Layer 9: Supersonic Jet Mixing Roar (Lighthill V9^8 acoustic power scaling)
    const vNorm = clamp(p.V9 / 920.0, 0, 1.55);
    const jetPow = Math.pow(vNorm, 2.35);
    this.jetSubLP.frequency.setTargetAtTime((48 + vNorm * 72) * pitchScale, now, 0.09);
    this.jetSubGain.gain.setTargetAtTime(p.flameIntensity > 0.02 ? clamp((0.06 + jetPow * 0.34) * metrics.aftSubLobe, 0, 0.48) : 0.0, now, 0.09);

    this.jetMidBP.frequency.setTargetAtTime((240 + p.M9 * 360) * pitchScale, now, 0.09);
    this.jetMidGain.gain.setTargetAtTime(p.flameIntensity > 0.02 ? clamp(0.04 + jetPow * 0.30, 0, 0.44) : n1f * 0.04, now, 0.09);

    this.jetHiBP.frequency.setTargetAtTime((2100 + p.M9 * 2400) * pitchScale, now, 0.09);
    this.jetHiGain.gain.setTargetAtTime(p.flameIntensity > 0.02 ? clamp(0.02 + jetPow * 0.16, 0, 0.28) : 0.0, now, 0.09);

    // Layer 10: Supersonic Mach-Wave Crackle & BBSAN (Peaks in Rear Mach Cone 120-155 deg!)
    const crackleAmt = smoothstep(1.05, 1.95, p.Mj) * (0.12 + 0.36 * abAmt + 0.14 * p.flameIntensity) * metrics.machConeLobe;
    this.crackleBP.frequency.setTargetAtTime((1450 + p.Mj * 780) * pitchScale, now, 0.08);
    this.crackleGain.gain.setTargetAtTime(p.flameIntensity > 0.04 ? clamp(crackleAmt, 0, 0.48) : 0.0, now, 0.08);

    // Layer 11: Pneumatic Starter + Bleed Hiss
    this.starterOsc.frequency.setTargetAtTime((540 + n2f * 2700) * pitchScale, now, 0.06);
    this.starterGain.gain.setTargetAtTime(p.starterActive ? 0.065 : 0.0, now, 0.07);
    this.bleedGain.gain.setTargetAtTime(p.starterActive ? 0.06 : p.bleedDoorOpen * n2f * 0.045, now, 0.08);

    // Layer 12: Clamshell Reverser Deflection Roar + IMAX Shepard Riser
    this.revBP.frequency.setTargetAtTime((260 + n1f * 720) * pitchScale, now, 0.08);
    this.revGain.gain.setTargetAtTime(p.reverserDeploy * (0.16 + n1f * 0.36), now, 0.08);

    const scoreTarget = cinemaScoreActive ? 0.18 : 0.0;
    this.field.scoreBus.gain.setTargetAtTime(scoreTarget, now, 0.24);
    if (scoreTarget > 0.01) {
      this.shepardPhase = (this.shepardPhase + dt * 0.075) % 1.0;
      this.shepOscs.forEach((s, idx) => {
        const ph = (this.shepardPhase + idx / 3.0) % 1.0;
        s.o.frequency.setTargetAtTime(55.0 * Math.pow(2.0, ph * 2.5), now, 0.05);
        s.g.gain.setTargetAtTime(Math.sin(ph * Math.PI) * 0.14 * (0.4 + 0.6 * n2f), now, 0.08);
      });
    }
  }
}
