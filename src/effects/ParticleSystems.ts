import * as THREE from 'three';
import { EXPLODE_OFFSETS } from '../config/constants';
import { clamp, smoothstep } from '../physics/aerodynamics';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';

export interface ParticleSystemsRig {
  update: (p: TurbojetPhysicsEngine, dtSim: number, explodeCurrent: number, flirEnabled: boolean) => void;
}

/**
 * 400 Glowing Supersonic Ember Streaks + Inlet Shock Condensation Vapor + AGB Oil Mist
 */
export function createParticleSystems(
  scene: THREE.Scene,
  inletGroup: THREE.Group,
  agbGroup: THREE.Group,
  softSpriteTex: THREE.CanvasTexture
): ParticleSystemsRig {
  // 1. Inlet Shock Condensation Vapor (160 sprites)
  const VAPOR_COUNT = 160;
  const vaporGeo = new THREE.BufferGeometry();
  const vaporPos = new Float32Array(VAPOR_COUNT * 3);
  const vaporData = Array.from({ length: VAPOR_COUNT }, () => ({
    x: -3.0 + Math.random() * 1.1,
    r: 0.24 + Math.random() * 0.24,
    ang: Math.random() * Math.PI * 2,
    spd: 2.5 + Math.random() * 2.5,
  }));
  vaporGeo.setAttribute('position', new THREE.BufferAttribute(vaporPos, 3));
  const vaporMat = new THREE.PointsMaterial({
    size: 0.26,
    map: softSpriteTex,
    color: 0xe6f0fa,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const vaporPts = new THREE.Points(vaporGeo, vaporMat);
  vaporPts.userData.excludeFromFit = true;
  inletGroup.add(vaporPts);

  // 2. AGB Gear-Mesh Oil Mist (64 droplets)
  const OIL_N = 64;
  const oilGeo = new THREE.BufferGeometry();
  const oilPos = new Float32Array(OIL_N * 3);
  const oilData = Array.from({ length: OIL_N }, () => ({
    t: Math.random(),
    zOff: (Math.random() - 0.5) * 0.14,
    yOff: -0.62 + (Math.random() - 0.5) * 0.08,
  }));
  oilGeo.setAttribute('position', new THREE.BufferAttribute(oilPos, 3));
  const oilMat = new THREE.PointsMaterial({
    size: 0.016,
    map: softSpriteTex,
    color: 0xd99b42,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const oilPts = new THREE.Points(oilGeo, oilMat);
  oilPts.userData.excludeFromFit = true;
  agbGroup.add(oilPts);

  // 3. 400 Glowing Supersonic Exhaust Ember Streaks
  const EMBER_COUNT = 400;
  const emberGeo = new THREE.BufferGeometry();
  const emberPos = new Float32Array(EMBER_COUNT * 6);
  const emberCol = new Float32Array(EMBER_COUNT * 6);
  const emberData = Array.from({ length: EMBER_COUNT }, () => ({
    t: Math.random(),
    angle: Math.random() * Math.PI * 2,
    r0: 0.04 + Math.random() * 0.32,
    spd: 0.72 + Math.random() * 0.98,
    driftY: (Math.random() - 0.42) * 0.42,
    driftZ: (Math.random() - 0.5) * 0.42,
  }));
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  emberGeo.setAttribute('color', new THREE.BufferAttribute(emberCol, 3));
  const emberStreaks = new THREE.LineSegments(
    emberGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  emberStreaks.userData.excludeFromFit = true;
  scene.add(emberStreaks);

  const update = (p: TurbojetPhysicsEngine, dtSim: number, explodeCurrent: number, flirEnabled: boolean): void => {
    const condStrength =
      smoothstep(78, 98, p.n1Pct) * (1.0 - smoothstep(2000, 6000, p.altitudeM)) * (1.0 + 0.5 * smoothstep(0.85, 1.15, p.flightMach));
    vaporPts.visible = condStrength > 0.03;
    if (vaporPts.visible) {
      vaporMat.opacity = clamp(condStrength * 0.22, 0, 0.28);
      for (let i = 0; i < VAPOR_COUNT; i++) {
        const vd = vaporData[i];
        vd.ang += vd.spd * dtSim;
        vd.x += 1.2 * dtSim;
        if (vd.x > -1.65) vd.x = -3.05;
        vaporPos[i * 3] = vd.x;
        vaporPos[i * 3 + 1] = Math.cos(vd.ang) * vd.r;
        vaporPos[i * 3 + 2] = Math.sin(vd.ang) * vd.r;
      }
      vaporGeo.attributes.position.needsUpdate = true;
    }

    oilPts.visible = p.n2Pct > 5.0;
    if (oilPts.visible) {
      oilMat.opacity = clamp((p.n2Pct / 100) * 0.34, 0, 0.34);
      for (let i = 0; i < OIL_N; i++) {
        const od = oilData[i];
        od.t = (od.t + dtSim * 3.5) % 1.0;
        oilPos[i * 3] = -0.92 + (Math.random() - 0.5) * 0.014;
        oilPos[i * 3 + 1] = od.yOff - od.t * 0.032;
        oilPos[i * 3 + 2] = od.zOff + Math.sin(od.t * 6.28) * 0.01;
      }
      oilGeo.attributes.position.needsUpdate = true;
    }

    const embInt = clamp(p.flameIntensity * 0.55 + p.abZoneLevel * 1.05 + p.lightOffPulse * 0.8 + p.surgeFlash, 0, 1.5);
    emberStreaks.visible = embInt > 0.08 && !flirEnabled && p.reverserDeploy < 0.65;
    if (emberStreaks.visible) {
      const nozOff = EXPLODE_OFFSETS.nozzle * explodeCurrent;
      const spMul = (2.1 + (p.V9 / 320.0) * 1.9) * dtSim;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const e = emberData[i];
        e.t = (e.t + spMul * e.spd) % 1.0;
        const x = 3.64 + nozOff + e.t * (4.4 + 2.6 * p.abZoneLevel);
        const r = e.r0 * (1.0 - 0.25 * e.t) + e.t * 0.28;
        const y = Math.cos(e.angle) * r + e.t * e.t * (0.20 + e.driftY);
        const z = Math.sin(e.angle) * r + e.t * e.driftZ;
        const streakL = 0.14 + 0.22 * (p.V9 / 750.0);
        const p6 = i * 6;
        emberPos[p6] = x - streakL;
        emberPos[p6 + 1] = y;
        emberPos[p6 + 2] = z;
        emberPos[p6 + 3] = x;
        emberPos[p6 + 4] = y;
        emberPos[p6 + 5] = z;
        const fade = (1.0 - e.t) * embInt;
        const rc = Math.min(1, fade * 1.45);
        const gc = Math.min(1, fade * (1.05 - e.t * 0.82));
        const bc = Math.min(1, fade * Math.max(0, 0.55 - e.t * 1.15));
        emberCol[p6] = rc * 0.25;
        emberCol[p6 + 1] = gc * 0.25;
        emberCol[p6 + 2] = bc * 0.25;
        emberCol[p6 + 3] = rc;
        emberCol[p6 + 4] = gc;
        emberCol[p6 + 5] = bc;
      }
      emberGeo.attributes.position.needsUpdate = true;
      emberGeo.attributes.color.needsUpdate = true;
    }
  };

  return { update };
}
