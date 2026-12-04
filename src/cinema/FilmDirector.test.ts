import { describe, expect, it } from 'vitest';
import { buildDirectorShots } from './FilmDirector';

describe('STJ-593X APEX — 120s 30-Shot IMAX FilmDirector Continuity', () => {
  it('contains exactly 30 shots covering 0.0s to 120.0s continuously with zero gaps or overlaps', () => {
    const shots = buildDirectorShots();
    expect(shots.length).toBe(30);
    expect(shots[0].tStart).toBe(0.0);
    expect(shots[shots.length - 1].tEnd).toBe(120.0);

    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      expect(s.tEnd).toBeGreaterThan(s.tStart);
      if (i > 0) {
        expect(s.tStart).toBeCloseTo(shots[i - 1].tEnd, 6);
      }
      // Verify finite camera positions, look targets, FOVs, and time-scales across u in {0, 0.5, 1}
      for (const u of [0, 0.5, 1]) {
        const p = s.pos(u);
        const l = s.look(u);
        const f = s.fov(u);
        const ts = s.ts(u);
        expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true);
        expect(Number.isFinite(l.x) && Number.isFinite(l.y) && Number.isFinite(l.z)).toBe(true);
        expect(f).toBeGreaterThanOrEqual(15);
        expect(f).toBeLessThanOrEqual(75);
        expect(ts).toBeGreaterThanOrEqual(0.03);
        expect(ts).toBeLessThanOrEqual(1.0);
      }
    }
  });
});
