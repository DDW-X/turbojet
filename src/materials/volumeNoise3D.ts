import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';

/**
 * Generates a seamless tileable 64^3 RGBA 3D Perlin + Worley cellular noise texture
 * for GLSL3 volumetric plasma raymarching (Combustor, Afterburner, and Mach-Diamond Exhaust).
 */
export function createVolumeNoise3D(size = 64): THREE.Data3DTexture {
  const N = size;
  const data = new Uint8Array(N * N * N * 4);
  let s = 48271;
  const rand = (): number => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const perm = new Uint8Array(512);
  const val = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    perm[i] = i;
    val[i] = rand();
  }
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  const hash3 = (x: number, y: number, z: number, period: number): number => {
    const xm = ((x % period) + period) % period;
    const ym = ((y % period) + period) % period;
    const zm = ((z % period) + period) % period;
    return val[perm[(perm[(perm[xm & 255] + ym) & 255] + zm) & 255]];
  };

  const vNoise3 = (u: number, v: number, w: number, period: number): number => {
    const fx = u * period;
    const fy = v * period;
    const fz = w * period;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const z0 = Math.floor(fz);
    const tx = fx - x0;
    const ty = fy - y0;
    const tz = fz - z0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const sz = tz * tz * (3 - 2 * tz);

    const c000 = hash3(x0, y0, z0, period);
    const c100 = hash3(x0 + 1, y0, z0, period);
    const c010 = hash3(x0, y0 + 1, z0, period);
    const c110 = hash3(x0 + 1, y0 + 1, z0, period);
    const c001 = hash3(x0, y0, z0 + 1, period);
    const c101 = hash3(x0 + 1, y0, z0 + 1, period);
    const c011 = hash3(x0, y0 + 1, z0 + 1, period);
    const c111 = hash3(x0 + 1, y0 + 1, z0 + 1, period);

    const c00 = c000 + (c100 - c000) * sx;
    const c10 = c010 + (c110 - c010) * sx;
    const c01 = c001 + (c101 - c001) * sx;
    const c11 = c011 + (c111 - c011) * sx;
    const c0 = c00 + (c10 - c00) * sy;
    const c1 = c01 + (c11 - c01) * sy;
    return c0 + (c1 - c0) * sz;
  };

  const WC = 4;
  const WN = 32;
  const ptsX = new Float32Array(WC * WC * WC);
  const ptsY = new Float32Array(WC * WC * WC);
  const ptsZ = new Float32Array(WC * WC * WC);
  for (let i = 0; i < WC * WC * WC; i++) {
    ptsX[i] = rand();
    ptsY[i] = rand();
    ptsZ[i] = rand();
  }

  const worley32 = new Float32Array(WN * WN * WN);
  for (let z = 0; z < WN; z++) {
    const wz = (z / WN) * WC;
    const cz = Math.floor(wz);
    for (let y = 0; y < WN; y++) {
      const wy = (y / WN) * WC;
      const cy = Math.floor(wy);
      for (let x = 0; x < WN; x++) {
        const wx = (x / WN) * WC;
        const cx = Math.floor(wx);
        let minD2 = 9.0;
        for (let dz = -1; dz <= 1; dz++) {
          const nz = (((cz + dz) % WC) + WC) % WC;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = (((cy + dy) % WC) + WC) % WC;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = (((cx + dx) % WC) + WC) % WC;
              const idx = (nz * WC + ny) * WC + nx;
              const px = cz + dz + ptsZ[idx] - wz;
              const py = cy + dy + ptsY[idx] - wy;
              const pz = cx + dx + ptsX[idx] - wx;
              const d2 = px * px + py * py + pz * pz;
              if (d2 < minD2) minD2 = d2;
            }
          }
        }
        worley32[(z * WN + y) * WN + x] = clamp(1.0 - Math.sqrt(minD2) * 1.12, 0, 1);
      }
    }
  }

  const sampleWorley = (u: number, v: number, w: number): number => {
    const fx = (((u * WN) % WN) + WN) % WN;
    const fy = (((v * WN) % WN) + WN) % WN;
    const fz = (((w * WN) % WN) + WN) % WN;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const z0 = Math.floor(fz);
    const x1 = (x0 + 1) & 31;
    const y1 = (y0 + 1) & 31;
    const z1 = (z0 + 1) & 31;
    const tx = fx - x0;
    const ty = fy - y0;
    const tz = fz - z0;
    const g = (ix: number, iy: number, iz: number): number => worley32[(iz * WN + iy) * WN + ix];
    const c00 = g(x0, y0, z0) * (1 - tx) + g(x1, y0, z0) * tx;
    const c10 = g(x0, y1, z0) * (1 - tx) + g(x1, y1, z0) * tx;
    const c01 = g(x0, y0, z1) * (1 - tx) + g(x1, y0, z1) * tx;
    const c11 = g(x0, y1, z1) * (1 - tx) + g(x1, y1, z1) * tx;
    return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
  };

  let ptr = 0;
  for (let z = 0; z < N; z++) {
    const w = z / N;
    for (let y = 0; y < N; y++) {
      const v = y / N;
      for (let x = 0; x < N; x++) {
        const u = x / N;
        const n4 = vNoise3(u, v, w, 4);
        const n8 = vNoise3(u, v, w, 8);
        const n16 = vNoise3(u, v, w, 16);
        const w1 = sampleWorley(u, v, w);
        const w2 = sampleWorley(u * 2.0, v * 2.0, w * 2.0);
        data[ptr++] = Math.round(clamp(n4 * 0.48 + n8 * 0.28 + w1 * 0.24, 0, 1) * 255);
        data[ptr++] = Math.round(clamp(w1 * 0.62 + w2 * 0.38, 0, 1) * 255);
        data[ptr++] = Math.round(clamp(0.5 + 0.5 * Math.sin(n4 * 6.283 + n8 * 3.1415 + (u + v - w) * 6.283), 0, 1) * 255);
        data[ptr++] = Math.round(clamp(n8 * 0.4 + n16 * 0.6, 0, 1) * 255);
      }
    }
  }

  const tex3d = new THREE.Data3DTexture(data, N, N, N);
  tex3d.format = THREE.RGBAFormat;
  tex3d.type = THREE.UnsignedByteType;
  tex3d.minFilter = THREE.LinearFilter;
  tex3d.magFilter = THREE.LinearFilter;
  tex3d.wrapS = tex3d.wrapT = tex3d.wrapR = THREE.RepeatWrapping;
  tex3d.unpackAlignment = 1;
  tex3d.needsUpdate = true;
  return tex3d;
}
