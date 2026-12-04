/**
 * Supersonic Aerodynamics, ISO 2533 / U.S. Standard Atmosphere (0-25 km),
 * MIL-E-5008B Shock Recovery, Oblique/Normal Shock Relations & Con-Di Nozzle Geometry.
 */

export const R_AIR = 287.05287;
export const G0 = 9.80665;
export const GAMMA_COLD = 1.4;
export const CP_COLD = 1005.0;
export const GAMMA_HOT = 1.33;
export const CP_HOT = 1150.0;
export const GAMMA_AB = 1.29;
export const CP_AB = 1280.0;

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / Math.max(1e-6, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function safeNum(x: number, fallback = 0): number {
  return Number.isFinite(x) ? x : fallback;
}

export interface IsaAtmosphereState {
  altitudeM: number;
  T0_K: number;
  P0_Pa: number;
  rho0: number;
  a0: number;
}

/**
 * ISO 2533 / U.S. Standard Atmosphere 1976 from 0 m to 25,000 m (82,020 ft)
 * with hot/cold day deviation dT_ISA (-25 C to +35 C).
 */
export function computeIsaAtmosphere(altitudeM: number, dT_ISA = 0): IsaAtmosphereState {
  const h = clamp(altitudeM, 0, 25000);
  const T_sl = 288.15;
  const P_sl = 101325.0;
  const L1 = -0.0065; // 0 to 11,000 m
  const T11 = T_sl + L1 * 11000.0; // 216.65 K
  const P11 = P_sl * Math.pow(T11 / T_sl, -G0 / (L1 * R_AIR));
  const P20 = P11 * Math.exp((-G0 * (20000.0 - 11000.0)) / (R_AIR * T11));

  let T_isa: number;
  let P0_Pa: number;

  if (h <= 11000.0) {
    T_isa = T_sl + L1 * h;
    P0_Pa = P_sl * Math.pow(T_isa / T_sl, -G0 / (L1 * R_AIR));
  } else if (h <= 20000.0) {
    T_isa = T11;
    P0_Pa = P11 * Math.exp((-G0 * (h - 11000.0)) / (R_AIR * T11));
  } else {
    const L3 = 0.001; // 20,000 to 25,000 m stratosphere inversion
    T_isa = T11 + L3 * (h - 20000.0);
    P0_Pa = P20 * Math.pow(T_isa / T11, -G0 / (L3 * R_AIR));
  }

  const T0_K = Math.max(175.0, T_isa + clamp(dT_ISA, -25, 35));
  const rho0 = P0_Pa / (R_AIR * T0_K);
  const a0 = Math.sqrt(GAMMA_COLD * R_AIR * T0_K);

  return { altitudeM: h, T0_K, P0_Pa, rho0, a0 };
}

/**
 * MIL-E-5008B Supersonic Inlet Total Pressure Recovery eta_r(M0)
 */
export function computeMilE5008BRecovery(mach: number): number {
  const M0 = clamp(mach, 0.0, 3.5);
  if (M0 <= 1.0) {
    return 0.992 - 0.008 * M0 * M0;
  }
  return clamp(1.0 - 0.075 * Math.pow(M0 - 1.0, 1.35), 0.52, 0.99);
}

/**
 * Translating Axisymmetric Mach Shock Spike Axial Position (0.00 m to 0.52 m aft)
 * Held forward below M = 1.25; retracts aft continuously up to M = 3.20 (J58-class schedule).
 */
export function computeSpikeTranslationM(mach: number): number {
  const M0 = clamp(mach, 0.0, 3.2);
  if (M0 <= 1.25) return 0.0;
  return 0.52 * smoothstep(1.25, 3.2, M0);
}

/**
 * Conical Oblique Shock Half-Angle (radians) off the 18-deg half-angle axisymmetric Mach spike.
 */
export function computeObliqueShockAngleRad(mach: number): number {
  const M0 = Math.max(1.05, mach);
  const machAngle = Math.asin(clamp(1.0 / M0, 0.25, 0.98));
  const coneHalfAngle = (18.0 * Math.PI) / 180.0;
  return clamp(machAngle + coneHalfAngle * 0.48, coneHalfAngle + 0.04, 1.38);
}

/**
 * Normal Shock Downstream Mach Number M_2n
 */
export function computeNormalShockMach(upstreamMach: number, gamma = GAMMA_COLD): number {
  const M1 = Math.max(1.0, upstreamMach);
  const m2 = M1 * M1;
  const num = (gamma - 1.0) * m2 + 2.0;
  const den = 2.0 * gamma * m2 - (gamma - 1.0);
  return Math.sqrt(Math.max(0.1, num / Math.max(1e-6, den)));
}

/**
 * Supersonic Area-Mach Relation A / A* for isentropic expansion
 */
export function isentropicAreaRatio(mach: number, gamma: number): number {
  const M = Math.max(0.05, mach);
  const gp1 = gamma + 1.0;
  const gm1 = gamma - 1.0;
  const term = (2.0 / gp1) * (1.0 + 0.5 * gm1 * M * M);
  return (1.0 / M) * Math.pow(term, gp1 / (2.0 * gm1));
}

/**
 * Solves supersonic exit Mach M9 (> 1) for a given divergent nozzle area ratio A9/A8 >= 1.
 */
export function solveSupersonicExitMach(areaRatio: number, gamma: number): number {
  const target = Math.max(1.0, areaRatio);
  if (target <= 1.001) return 1.0;
  let lo = 1.0;
  let hi = 4.2;
  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (lo + hi);
    if (isentropicAreaRatio(mid, gamma) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Prandtl-Meyer Standing Supersonic Shock Cell Wavelength Lc (meters)
 * Lc ≈ 1.306 * D9 * sqrt(max(0.05, Mj^2 - 1))
 */
export function computeShockCellLength(exitDiameterM: number, Mj: number): number {
  return clamp(1.306 * exitDiameterM * Math.sqrt(Math.max(0.05, Mj * Mj - 1.0)), 0.24, 1.35);
}

/**
 * Shared exact Con-Di nozzle wall inner radius profile (meters)
 * Matches CAD petal kinematics and GLSL3 volumetric exhaust plume clipping 1-to-1.
 * Primary convergent petals: x = 2.76 .. 3.16 (throat at x = 3.16, radius r8)
 * Secondary divergent flaps: x = 3.16 .. 3.64 (exit at x = 3.64, radius r9)
 */
export function getConDiNozzleRadius(x: number, a8Frac: number, a9Frac: number): number {
  const r7 = 0.435;
  // Throat radius r8 expands from 0.305 m (dry closed) to 0.405 m (max AB open)
  const r8 = 0.305 + clamp(a8Frac, 0, 1) * 0.100;
  // Exit radius r9 expands from 0.320 m (subsonic closed) to 0.475 m (high-NPR supersonic)
  const r9 = Math.max(r8 * 1.02, 0.320 + clamp(a9Frac, 0, 1) * 0.155);

  if (x <= 2.76) return r7;
  if (x <= 3.16) {
    const u = (x - 2.76) / 0.40;
    return r7 + (r8 - r7) * u;
  }
  if (x <= 3.64) {
    const u = (x - 3.16) / 0.48;
    return r8 + (r9 - r8) * u;
  }
  return r9;
}
