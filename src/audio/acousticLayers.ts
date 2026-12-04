import { clamp, smoothstep } from '../physics/aerodynamics';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import type { SpatialAcousticField, SpatialAcousticMetrics } from './SpatialAcousticField';

function createNoiseBuffer(
  ctx: AudioContext,
  seconds = 4,
  color: 'white' | 'pink' | 'brown' | 'crackle' = 'white'
): AudioBuffer {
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
        // Asymmetric Ffowcs-Williams supersonic N-wave Mach-wave crackle
        const u = Math.random();
        const impulse = u > 0.962 ? Math.pow((u - 0.962) / 0.038, 1.9) * 1.75 : (Math.random() - 0.53) * 0.45;
        data[i] = clamp(impulse, -1, 1);
      } else {
        data[i] = w * 0.82;
      }
    }
  }
  return buf;
}

/**
 * 14-Layer Physics-Coupled Real Supersonic Afterburning Turbojet Acoustic Engine
 * Models the authentic J79 / Olympus 593 / J58 acoustic signature directly from component kinematics:
 * - Multi-stage axial compressor BPF choir (LPC Stg 1/3 + HPC Stg 1/5 piercing metallic whine)
 * - Authentic J79 "Starfighter/Phantom Banshee Howl" (nozzle lip + shock-cone cavity edge-tone resonance)
 * - Hydraulic Con-Di A8/A9 actuator servo whine
 * - Violent 5-zone afterburner concussion + screech-lined reheat thunder + Ffowcs-Williams Mach crackle
 */
export class TurbojetAcousticLayers {
  private readonly ctx: AudioContext;
  private readonly field: SpatialAcousticField;
  private readonly whiteBuf: AudioBuffer;

  // 1. Supersonic Inlet Shock Buzz & Spike Cavity Resonance
  private readonly inletBuzzOsc: OscillatorNode;
  private readonly inletBuzzBP: BiquadFilterNode;
  private readonly inletBuzzGain: GainNode;

  // 2. LPC 6-Stage Metallic Blade-Passing Choir (28-blade Stg 1 + 36-blade Stg 3)
  private readonly lpcBpf1: OscillatorNode;
  private readonly lpcBpf2: OscillatorNode;
  private readonly lpcBP: BiquadFilterNode;
  private readonly lpcGain: GainNode;

  // 3. HPC Razor-Sharp Piercing Turbojet Compressor Scream (46-blade Stg 1 + 62-blade Stg 5)
  private readonly hpcWhistleA: OscillatorNode;
  private readonly hpcWhistleB: OscillatorNode;
  private readonly hpcWhistleC: OscillatorNode;
  private readonly hpcWhistleBP: BiquadFilterNode;
  private readonly hpcWhistleGain: GainNode;

  // 4. Authentic J79 / Olympus 593 "Banshee Howl" (Nozzle-Lip + Intake Edge-Tone Cavity Resonance!)
  private readonly howlOscA: OscillatorNode;
  private readonly howlOscB: OscillatorNode;
  private readonly howlBP: BiquadFilterNode;
  private readonly howlGain: GainNode;

  // 5. AGB Involute Gear Mesh & Bearing Whir
  private readonly agbOsc: OscillatorNode;
  private readonly agbGain: GainNode;

  // 6. Core Combustor Helmholtz Rumble (95-220 Hz)
  private readonly combBP: BiquadFilterNode;
  private readonly combGain: GainNode;

  // 7. Afterburner Screech-Lined Continuous Reheat Thunder
  private readonly abSubLP: BiquadFilterNode;
  private readonly abSubGain: GainNode;
  private readonly abMidBP: BiquadFilterNode;
  private readonly abMidGain: GainNode;

  // 8. High-Velocity Supersonic Jet Mixing Roar (Lighthill V9^8 scaling)
  private readonly jetSubLP: BiquadFilterNode;
  private readonly jetSubGain: GainNode;
  private readonly jetMidBP: BiquadFilterNode;
  private readonly jetMidGain: GainNode;
  private readonly jetHiBP: BiquadFilterNode;
  private readonly jetHiGain: GainNode;

  // 9. Supersonic Mach-Wave Crackle & BBSAN (ripping/tearing Mach 2+ jet)
  private readonly crackleBP: BiquadFilterNode;
  private readonly crackleGain: GainNode;

  // 10. Pneumatic Starter + Inter-Stage Bleed Hiss
  private readonly starterOsc: OscillatorNode;
  private readonly starterGain: GainNode;
  private readonly bleedHP: BiquadFilterNode;
  private readonly bleedGain: GainNode;

  // 11. Con-Di Nozzle Hydraulic Servo Whine + Clamshell Bucket Reverser Roar
  private readonly servoOsc: OscillatorNode;
  private readonly servoGain: GainNode;
  private readonly revBP: BiquadFilterNode;
  private readonly revGain: GainNode;
  private readonly shepOscs: Array<{ o: OscillatorNode; g: GainNode }>;

  private sparkAccum = 0;
  private shepardPhase = 0;
  private prevA8Frac = 0.22;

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

    // 2. LPC 6-Stage Metallic BPF Choir
    this.lpcBpf1 = ctx.createOscillator();
    this.lpcBpf1.type = 'triangle';
    this.lpcBpf2 = ctx.createOscillator();
    this.lpcBpf2.type = 'sawtooth';
    this.lpcBP = ctx.createBiquadFilter();
    this.lpcBP.type = 'bandpass';
    this.lpcBP.frequency.value = 1650;
    this.lpcBP.Q.value = 3.6;
    this.lpcGain = ctx.createGain();
    this.lpcGain.gain.value = 0;
    this.lpcBpf1.connect(this.lpcBP);
    this.lpcBpf2.connect(this.lpcBP);
    this.lpcBP.connect(this.lpcGain).connect(field.inletBus);
    this.lpcBpf1.start();
    this.lpcBpf2.start();

    // 3. HPC Razor-Sharp Piercing Turbojet Compressor Scream (3 harmonically locked stages!)
    this.hpcWhistleA = ctx.createOscillator();
    this.hpcWhistleA.type = 'sine';
    this.hpcWhistleB = ctx.createOscillator();
    this.hpcWhistleB.type = 'triangle';
    this.hpcWhistleC = ctx.createOscillator();
    this.hpcWhistleC.type = 'sine';
    this.hpcWhistleBP = ctx.createBiquadFilter();
    this.hpcWhistleBP.type = 'bandpass';
    this.hpcWhistleBP.frequency.value = 2900;
    this.hpcWhistleBP.Q.value = 6.2;
    this.hpcWhistleGain = ctx.createGain();
    this.hpcWhistleGain.gain.value = 0;
    this.hpcWhistleA.connect(this.hpcWhistleBP);
    this.hpcWhistleB.connect(this.hpcWhistleBP);
    this.hpcWhistleC.connect(this.hpcWhistleBP);
    this.hpcWhistleBP.connect(this.hpcWhistleGain).connect(field.inletBus);
    this.hpcWhistleA.start();
    this.hpcWhistleB.start();
    this.hpcWhistleC.start();

    // 4. Signature J79 / Olympus 593 "Banshee Howl" (Nozzle-Lip + Intake Edge-Tone Cavity Resonance)
    this.howlOscA = ctx.createOscillator();
    this.howlOscA.type = 'sine';
    this.howlOscB = ctx.createOscillator();
    this.howlOscB.type = 'triangle';
    this.howlBP = ctx.createBiquadFilter();
    this.howlBP.type = 'bandpass';
    this.howlBP.frequency.value = 780;
    this.howlBP.Q.value = 9.5;
    this.howlGain = ctx.createGain();
    this.howlGain.gain.value = 0;
    this.howlOscA.connect(this.howlBP);
    this.howlOscB.connect(this.howlBP);
    this.howlBP.connect(this.howlGain).connect(field.exhaustBus);
    this.howlOscA.start();
    this.howlOscB.start();

    // 5. AGB Gear Mesh & Bearing Mechanical Whir
    this.agbOsc = ctx.createOscillator();
    this.agbOsc.type = 'triangle';
    this.agbGain = ctx.createGain();
    this.agbGain.gain.value = 0;
    this.agbOsc.connect(this.agbGain).connect(field.coreBus);
    this.agbOsc.start();

    // 6. Core Combustor Helmholtz Rumble
    this.combBP = ctx.createBiquadFilter();
    this.combBP.type = 'bandpass';
    this.combBP.frequency.value = 148;
    this.combBP.Q.value = 2.1;
    this.combGain = ctx.createGain();
    this.combGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.combBP).connect(this.combGain).connect(field.reheatBus);

    // 7. Afterburner Screech-Lined Continuous Reheat Thunder
    this.abSubLP = ctx.createBiquadFilter();
    this.abSubLP.type = 'lowpass';
    this.abSubLP.frequency.value = 88;
    this.abSubLP.Q.value = 1.8;
    this.abSubGain = ctx.createGain();
    this.abSubGain.gain.value = 0;
    mkLoop(brownBuf).connect(this.abSubLP).connect(this.abSubGain).connect(field.reheatBus);

    this.abMidBP = ctx.createBiquadFilter();
    this.abMidBP.type = 'bandpass';
    this.abMidBP.frequency.value = 250;
    this.abMidBP.Q.value = 0.82;
    this.abMidGain = ctx.createGain();
    this.abMidGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.abMidBP).connect(this.abMidGain).connect(field.reheatBus);

    // 8. Supersonic Jet Mixing Roar (Sub / Mid / High)
    this.jetSubLP = ctx.createBiquadFilter();
    this.jetSubLP.type = 'lowpass';
    this.jetSubLP.frequency.value = 82;
    this.jetSubGain = ctx.createGain();
    this.jetSubGain.gain.value = 0;
    mkLoop(brownBuf).connect(this.jetSubLP).connect(this.jetSubGain).connect(field.exhaustBus);

    this.jetMidBP = ctx.createBiquadFilter();
    this.jetMidBP.type = 'bandpass';
    this.jetMidBP.frequency.value = 520;
    this.jetMidBP.Q.value = 0.65;
    this.jetMidGain = ctx.createGain();
    this.jetMidGain.gain.value = 0;
    mkLoop(pinkBuf).connect(this.jetMidBP).connect(this.jetMidGain).connect(field.exhaustBus);

    this.jetHiBP = ctx.createBiquadFilter();
    this.jetHiBP.type = 'bandpass';
    this.jetHiBP.frequency.value = 3600;
    this.jetHiBP.Q.value = 0.85;
    this.jetHiGain = ctx.createGain();
    this.jetHiGain.gain.value = 0;
    mkLoop(this.whiteBuf).connect(this.jetHiBP).connect(this.jetHiGain).connect(field.exhaustBus);

    // 9. Supersonic Mach-Wave Crackle & BBSAN
    this.crackleBP = ctx.createBiquadFilter();
    this.crackleBP.type = 'bandpass';
    this.crackleBP.frequency.value = 1950;
    this.crackleBP.Q.value = 0.72;
    this.crackleGain = ctx.createGain();
    this.crackleGain.gain.value = 0;
    mkLoop(crackleBuf).connect(this.crackleBP).connect(this.crackleGain).connect(field.exhaustBus);

    // 10. Pneumatic Starter + Bleed Hiss
    this.starterOsc = ctx.createOscillator();
    this.starterOsc.type = 'triangle';
    this.starterGain = ctx.createGain();
    this.starterGain.gain.value = 0;
    this.starterOsc.connect(this.starterGain).connect(field.coreBus);
    this.starterOsc.start();

    this.bleedHP = ctx.createBiquadFilter();
    this.bleedHP.type = 'highpass';
    this.bleedHP.frequency.value = 2200;
    this.bleedGain = ctx.createGain();
    this.bleedGain.gain.value = 0;
    mkLoop(this.whiteBuf).connect(this.bleedHP).connect(this.bleedGain).connect(field.coreBus);

    // 11. Con-Di Hydraulic Actuator Servo Whine + Clamshell Bucket Reverser Roar
    this.servoOsc = ctx.createOscillator();
    this.servoOsc.type = 'sawtooth';
    const servoBP = ctx.createBiquadFilter();
    servoBP.type = 'bandpass';
    servoBP.frequency.value = 920;
    servoBP.Q.value = 4.0;
    this.servoGain = ctx.createGain();
    this.servoGain.gain.value = 0;
    this.servoOsc.connect(servoBP).connect(this.servoGain).connect(field.reheatBus);
    this.servoOsc.start();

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

  public triggerAfterburnerConcussion(zone: number): void {
    const now = this.ctx.currentTime;
    const intensity = clamp(0.48 + zone * 0.12, 0.48, 1.0);

    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(72, now);
    subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.68);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.62 * intensity, now + 0.03);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.98);
    subOsc.connect(subG).connect(this.field.reheatBus);
    subOsc.start(now);
    subOsc.stop(now + 1.02);

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(640, now);
    lp.frequency.exponentialRampToValueAtTime(88, now + 0.88);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55 * intensity, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(lp).connect(g).connect(this.field.reheatBus);
    src.start(now, 0, 0.98);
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
    const pitchScale = (0.34 + 0.66 * p.timeScale) * metrics.dopplerFactor;

    // 1. Inlet Shock Buzz
    const buzzAmt = smoothstep(0.82, 2.2, p.flightMach) * 0.16 * n1f;
    this.inletBuzzOsc.frequency.setTargetAtTime((92 + p.flightMach * 48) * pitchScale, now, 0.06);
    this.inletBuzzBP.frequency.setTargetAtTime((220 + p.flightMach * 200) * pitchScale, now, 0.06);
    this.inletBuzzGain.gain.setTargetAtTime(buzzAmt, now, 0.08);

    // 2. LPC 6-Stage Metallic Blade-Passing Choir (28-blade Stg 1 & 36-blade Stg 3)
    const n1Hz = Math.max(12, n1f * (p.N1_MAX_RPM / 60.0)) * pitchScale;
    const lpc1Hz = clamp(28.0 * n1Hz * 0.45, 90, 4200);
    const lpc3Hz = clamp(36.0 * n1Hz * 0.45, 120, 5200);
    this.lpcBpf1.frequency.setTargetAtTime(lpc1Hz, now, 0.04);
    this.lpcBpf2.frequency.setTargetAtTime(lpc3Hz, now, 0.04);
    this.lpcBP.frequency.setTargetAtTime((lpc1Hz + lpc3Hz) * 0.5, now, 0.05);
    this.lpcGain.gain.setTargetAtTime(n1f > 0.03 ? (0.028 + n1f * 0.088) * metrics.forwardLobe : 0.0, now, 0.06);

    // 3. HPC Razor-Sharp Piercing Turbojet Compressor Scream (46-blade Stg 1 + 62-blade Stg 5)
    const n2Hz = Math.max(18, n2f * (p.N2_MAX_RPM / 60.0)) * pitchScale;
    const hpc1Hz = clamp(46.0 * n2Hz * 0.28, 380, 4800);
    const hpc5Hz = clamp(62.0 * n2Hz * 0.28, 520, 6200);
    this.hpcWhistleA.frequency.setTargetAtTime(hpc1Hz, now, 0.04);
    this.hpcWhistleB.frequency.setTargetAtTime(hpc1Hz * 1.006, now, 0.04);
    this.hpcWhistleC.frequency.setTargetAtTime(hpc5Hz, now, 0.04);
    this.hpcWhistleBP.frequency.setTargetAtTime(hpc1Hz * 1.12, now, 0.05);
    // Unmasked piercing turbojet compressor whistle — loud & glassy even at ground idle!
    this.hpcWhistleGain.gain.setTargetAtTime(
      n2f > 0.04 ? (0.042 + n2f * 0.115) * (0.45 + 0.55 * metrics.forwardLobe) : 0.0,
      now,
      0.06
    );

    // 4. Authentic J79 / Olympus 593 "Banshee Howl" (Nozzle-Lip + Cavity Resonance peaking at 50%-88% dry power!)
    const howlBell =
      p.mode === 'COMBUSTION' && p.abZone === 0
        ? Math.exp(-Math.pow((p.throttleCmd - 0.72) / 0.22, 2.0)) * (1.0 - p.reverserDeploy)
        : 0.0;
    const howlFreq = (520 + p.throttleCmd * 460 + (1.0 - p.a8Frac) * 140) * pitchScale;
    this.howlOscA.frequency.setTargetAtTime(howlFreq, now, 0.05);
    this.howlOscB.frequency.setTargetAtTime(howlFreq * 1.498, now, 0.05); // eerie fifth harmonic
    this.howlBP.frequency.setTargetAtTime(howlFreq * 1.12, now, 0.06);
    this.howlGain.gain.setTargetAtTime(howlBell * 0.088 * (0.5 + 0.5 * metrics.lateralLobe), now, 0.07);

    // 5. AGB Involute Gear Mesh & Bearing Whir
    this.agbOsc.frequency.setTargetAtTime((320 + n2f * 1520) * pitchScale, now, 0.06);
    this.agbGain.gain.setTargetAtTime(n2f > 0.04 ? 0.025 * n2f * metrics.lateralLobe : 0.0, now, 0.08);

    // 6. Core Combustor Helmholtz Rumble
    this.combBP.frequency.setTargetAtTime((108 + p.flameIntensity * 115) * pitchScale, now, 0.07);
    this.combGain.gain.setTargetAtTime(p.flameIntensity * 0.19, now, 0.08);

    // Sparks, Light-Off, AB Concussion & Surge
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

    // 7. Afterburner Screech-Lined Continuous Reheat Thunder
    const abAmt = p.abZoneLevel;
    this.abSubLP.frequency.setTargetAtTime((48 + abAmt * 58) * pitchScale, now, 0.08);
    this.abSubGain.gain.setTargetAtTime(abAmt > 0.01 ? 0.16 + abAmt * 0.46 : 0.0, now, 0.08);
    this.abMidBP.frequency.setTargetAtTime((185 + abAmt * 220) * pitchScale, now, 0.08);
    this.abMidGain.gain.setTargetAtTime(abAmt > 0.01 ? 0.12 + abAmt * 0.36 : 0.0, now, 0.08);

    // 8. Supersonic Jet Mixing Roar (Lighthill V9^8 acoustic power scaling)
    const vNorm = clamp(p.V9 / 900.0, 0, 1.55);
    const jetPow = Math.pow(vNorm, 2.35);
    this.jetSubLP.frequency.setTargetAtTime((46 + vNorm * 74) * pitchScale, now, 0.09);
    this.jetSubGain.gain.setTargetAtTime(
      p.flameIntensity > 0.02 ? clamp((0.06 + jetPow * 0.36) * metrics.aftSubLobe, 0, 0.50) : 0.0,
      now,
      0.09
    );

    this.jetMidBP.frequency.setTargetAtTime((240 + p.M9 * 380) * pitchScale, now, 0.09);
    this.jetMidGain.gain.setTargetAtTime(
      p.flameIntensity > 0.02 ? clamp(0.04 + jetPow * 0.32, 0, 0.46) : n1f * 0.04,
      now,
      0.09
    );

    this.jetHiBP.frequency.setTargetAtTime((2200 + p.M9 * 2500) * pitchScale, now, 0.09);
    this.jetHiGain.gain.setTargetAtTime(
      p.flameIntensity > 0.02 ? clamp(0.02 + jetPow * 0.18, 0, 0.30) : 0.0,
      now,
      0.09
    );

    // 9. Supersonic Mach-Wave Crackle & BBSAN (Peaks in Rear Mach Cone 120-155 deg)
    const crackleAmt =
      smoothstep(1.02, 1.95, p.Mj) * (0.14 + 0.38 * abAmt + 0.16 * p.flameIntensity) * metrics.machConeLobe;
    this.crackleBP.frequency.setTargetAtTime((1520 + p.Mj * 820) * pitchScale, now, 0.08);
    this.crackleGain.gain.setTargetAtTime(p.flameIntensity > 0.04 ? clamp(crackleAmt, 0, 0.52) : 0.0, now, 0.08);

    // 10. Pneumatic Starter + Bleed Hiss
    this.starterOsc.frequency.setTargetAtTime((540 + n2f * 2700) * pitchScale, now, 0.06);
    this.starterGain.gain.setTargetAtTime(p.starterActive ? 0.065 : 0.0, now, 0.07);
    this.bleedGain.gain.setTargetAtTime(p.starterActive ? 0.06 : p.bleedDoorOpen * n2f * 0.05, now, 0.08);

    // 11. Con-Di Nozzle Hydraulic Actuator Servo Whine + Clamshell Bucket Reverser Roar
    const a8Vel = Math.abs(p.a8Frac - this.prevA8Frac) / Math.max(0.005, dt);
    this.prevA8Frac = p.a8Frac;
    this.servoOsc.frequency.setTargetAtTime((780 + clamp(a8Vel * 260, 0, 480)) * pitchScale, now, 0.04);
    this.servoGain.gain.setTargetAtTime(clamp(a8Vel * 0.05, 0, 0.048), now, 0.05);

    this.revBP.frequency.setTargetAtTime((260 + n1f * 720) * pitchScale, now, 0.08);
    this.revGain.gain.setTargetAtTime(p.reverserDeploy * (0.16 + n1f * 0.38), now, 0.08);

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
