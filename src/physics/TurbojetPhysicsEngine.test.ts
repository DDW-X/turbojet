import { describe, expect, it } from 'vitest';
import {
  computeIsaAtmosphere,
  computeMilE5008BRecovery,
  computeSpikeTranslationM,
} from './aerodynamics';
import { TurbojetPhysicsEngine } from './TurbojetPhysicsEngine';

describe('STJ-593X APEX — Supersonic Afterburning Turbojet Physics', () => {
  it('enforces BPR === 0.00 across all operating regimes', () => {
    const engine = new TurbojetPhysicsEngine();
    expect(engine.bypassRatio).toBe(0.0);

    const regimes: Array<{ mode: 'OFF' | 'DRY' | 'COMBUSTION'; throttle: number; mach: number; alt: number }> = [
      { mode: 'OFF', throttle: 0.0, mach: 0.0, alt: 0 },
      { mode: 'DRY', throttle: 0.5, mach: 0.0, alt: 0 },
      { mode: 'COMBUSTION', throttle: 1.0, mach: 0.0, alt: 0 },
      { mode: 'COMBUSTION', throttle: 1.5, mach: 2.0, alt: 16000 },
      { mode: 'COMBUSTION', throttle: 1.5, mach: 3.2, alt: 24000 },
    ];

    for (const r of regimes) {
      engine.mode = r.mode;
      engine.throttleCmd = r.throttle;
      engine.flightMach = r.mach;
      engine.altitudeM = r.alt;
      for (let i = 0; i < 40; i++) engine.step(0.05);
      expect(engine.bypassRatio).toBe(0.0);
    }
  });

  it('produces positive thrust increase and A8/A9 nozzle expansion across AB-1 through AB-5', () => {
    const engine = new TurbojetPhysicsEngine();
    engine.mode = 'COMBUSTION';
    engine.altitudeM = 0;
    engine.flightMach = 0;

    // Settle at MIL (100% Dry)
    engine.throttleCmd = 1.0;
    for (let i = 0; i < 120; i++) engine.step(0.05);
    const dryThrust = engine.netThrustKn;
    const dryA8 = engine.a8AreaM2;
    const dryT7 = engine.Tt7_K;
    expect(engine.abZone).toBe(0);
    expect(dryThrust).toBeGreaterThan(100);

    // Step through AB-1 to AB-5
    let prevThrust = dryThrust;
    let prevA8 = dryA8;
    for (let z = 1; z <= 5; z++) {
      engine.throttleCmd = 1.0 + z * 0.1;
      for (let i = 0; i < 80; i++) engine.step(0.05);
      expect(engine.abZone).toBe(z);
      expect(engine.netThrustKn).toBeGreaterThan(prevThrust);
      expect(engine.a8AreaM2).toBeGreaterThan(prevA8);
      prevThrust = engine.netThrustKn;
      prevA8 = engine.a8AreaM2;
    }

    expect(engine.Tt7_K).toBeGreaterThan(dryT7 + 700);
    expect(engine.netThrustKn).toBeGreaterThan(dryThrust * 1.35);
    expect(engine.a9AreaM2).toBeGreaterThan(engine.a8AreaM2);
  });

  it('translates the inlet Mach shock spike and follows MIL-E-5008B pressure recovery from M0 = 0.0 to 3.2', () => {
    expect(computeSpikeTranslationM(0.0)).toBe(0.0);
    expect(computeSpikeTranslationM(1.0)).toBe(0.0);
    expect(computeSpikeTranslationM(2.2)).toBeGreaterThan(0.15);
    expect(computeSpikeTranslationM(3.2)).toBeCloseTo(0.52, 2);

    expect(computeMilE5008BRecovery(0.0)).toBeCloseTo(0.992, 3);
    expect(computeMilE5008BRecovery(1.6)).toBeCloseTo(0.962, 2);
    expect(computeMilE5008BRecovery(3.2)).toBeCloseTo(0.7615, 2);

    const engine = new TurbojetPhysicsEngine();
    engine.mode = 'COMBUSTION';
    engine.throttleCmd = 1.5;
    engine.altitudeM = 24000;
    engine.flightMach = 3.2;
    for (let i = 0; i < 120; i++) engine.step(0.05);

    expect(engine.spikePosM).toBeGreaterThan(0.48);
    expect(engine.inletRecovery).toBeCloseTo(0.7615, 2);
    expect(engine.highMachBleedFrac).toBeGreaterThan(0.15);
    expect(engine.M9).toBeGreaterThan(1.5);
  });

  it('accurately models ISO 2533 ISA atmosphere up to 25,000 m', () => {
    const sl = computeIsaAtmosphere(0);
    const tp = computeIsaAtmosphere(11000);
    const hi = computeIsaAtmosphere(24000);
    expect(sl.T0_K).toBeCloseTo(288.15, 2);
    expect(sl.P0_Pa).toBeCloseTo(101325, 0);
    expect(tp.T0_K).toBeCloseTo(216.65, 2);
    expect(hi.T0_K).toBeCloseTo(220.65, 2);
    expect(hi.P0_Pa).toBeLessThan(3500);
  });
});
