import { describe, expect, it } from 'vitest';
import { AGB_GEAR_MODULE_M } from '../config/constants';
import {
  computeGearCenterDistance,
  computeMeshedGearPhase,
  createExactInvoluteGearGeo,
  createParametricAirfoilGeo,
  resampleProfileSpline,
  verifyGearClearance,
} from './mathCadKernel';

describe('STJ-593X APEX — Parametric CAD Kernel & AGB Involute Gear Invariants', () => {
  it('computes exact m=4.0mm involute gear center distances with zero tooth overlap', () => {
    const m = AGB_GEAR_MODULE_M;
    expect(m).toBe(0.004);

    // 6-gear slim AGB train tooth counts
    const pairs: Array<[number, number]> = [
      [22, 18],
      [18, 20],
      [22, 18],
      [18, 24],
      [18, 14],
    ];

    for (const [z1, z2] of pairs) {
      const c = computeGearCenterDistance(z1, z2, m);
      expect(c).toBeCloseTo(m * (z1 + z2) * 0.5, 8);
      const check = verifyGearClearance(z1, z2, m, c);
      expect(check.valid).toBe(true);
      expect(check.tipToRootClearance).toBeCloseTo(0.25 * m, 6);
      expect(check.radialBacklashError).toBeLessThan(1e-8);
    }
  });

  it('computes deterministic phase-locked tooth-into-valley angles', () => {
    const c = computeGearCenterDistance(22, 18, AGB_GEAR_MODULE_M);
    const phase = computeMeshedGearPhase(22, 0.0, -0.62, 0.0, 18, -0.62, c);
    expect(Number.isFinite(phase)).toBe(true);
    // For horizontal mesh (alpha = 0, parentTheta0 = 0), child phase = pi + pi/18
    expect(phase).toBeCloseTo(Math.PI + Math.PI / 18, 6);
  });

  it('generates valid manifold geometries for involute gears, DCA airfoils, and spline profiles', () => {
    const gearGeo = createExactInvoluteGearGeo(20, AGB_GEAR_MODULE_M, 0.02, 0.01);
    expect(gearGeo.attributes.position.count).toBeGreaterThan(100);

    const dcaBlade = createParametricAirfoilGeo({
      span: 0.22,
      chordRoot: 0.055,
      chordTip: 0.048,
      thicknessRoot: 0.006,
      thicknessTip: 0.004,
      twistRoot: 0.45,
      twistTip: 0.72,
      isDcaSupersonic: true,
    });
    expect(dcaBlade.attributes.position.count).toBeGreaterThan(80);
    expect(dcaBlade.index && dcaBlade.index.count).toBeGreaterThan(100);

    const spline = resampleProfileSpline(
      [
        [-3.0, 0.48],
        [-2.2, 0.52],
        [-1.55, 0.46],
      ],
      32
    );
    expect(spline.length).toBe(32);
    expect(spline[0][0]).toBeCloseTo(-3.0, 4);
    expect(spline[31][0]).toBeCloseTo(-1.55, 4);
  });
});
