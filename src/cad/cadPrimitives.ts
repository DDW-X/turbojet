import * as THREE from 'three';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';
import type { MaterialLibrary } from '../materials/materialLibrary';
import {
  applyVertexCavityAO,
  createAxialLathe,
  createExactInvoluteGearGeo,
  createFilletedBoxGeo,
  createSmoothSolidCutawayRevolve,
  type ProfilePoint2D,
} from './mathCadKernel';

export interface CutawayPair {
  cut: THREE.Object3D;
  full: THREE.Object3D;
}

export function addCutawaySolid(
  parent: THREE.Object3D,
  cutawayPairs: CutawayPair[],
  outerPts: ProfilePoint2D[],
  innerPts: ProfilePoint2D[],
  segs: number,
  bodyMat: THREE.Material,
  capMat: THREE.Material,
  innerMat: THREE.Material | null = null
): CutawayPair {
  const s = Math.max(64, segs);
  const cutGrp = createSmoothSolidCutawayRevolve(outerPts, innerPts, CUT_START, CUT_ARC, Math.round(s * 0.72), bodyMat, capMat, innerMat);
  const fullGrp = createSmoothSolidCutawayRevolve(outerPts, innerPts, 0, FULL_ARC, s, bodyMat, capMat, innerMat);
  parent.add(cutGrp, fullGrp);
  const pair: CutawayPair = { cut: cutGrp, full: fullGrp };
  cutawayPairs.push(pair);
  return pair;
}

export function createBladeRing(opts: {
  count: number;
  hubR: number;
  bladeGeo: THREE.BufferGeometry;
  material: THREE.Material;
  xPos?: number;
  cutawayOnly?: boolean;
}): THREE.InstancedMesh {
  const { count, hubR, bladeGeo, material, xPos = 0, cutawayOnly = false } = opts;
  const angles: number[] = [];
  for (let i = 0; i < count; i++) {
    const th = (i / count) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    if (cutawayOnly && deg > 16 && deg < 129) continue;
    angles.push(th);
  }
  const inst = new THREE.InstancedMesh(bladeGeo, material, angles.length);
  inst.castShadow = true;
  inst.receiveShadow = true;
  inst.userData.bladeMeta = { angles, hubR, xPos };
  const dummy = new THREE.Object3D();
  for (let i = 0; i < angles.length; i++) {
    const th = angles[i];
    dummy.position.set(xPos, Math.cos(th) * hubR, Math.sin(th) * hubR);
    dummy.rotation.set(th, 0, 0);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

export function createForgedRotorDisc(
  xCenter: number,
  boreR: number,
  rimR: number,
  hubW: number,
  webW: number,
  rimW: number,
  mat: THREE.Material,
  mats: MaterialLibrary,
  withFirTree = false
): THREE.Mesh {
  const midR1 = THREE.MathUtils.lerp(boreR, rimR, 0.28);
  const midR2 = THREE.MathUtils.lerp(boreR, rimR, 0.78);
  const hw = hubW * 0.5;
  const ww = webW * 0.5;
  const rw = rimW * 0.5;
  const pts: ProfilePoint2D[] = [
    [xCenter - hw, boreR],
    [xCenter - hw, midR1],
    [xCenter - ww, midR1 + 0.012],
    [xCenter - ww, midR2 - 0.012],
    [xCenter - rw, midR2],
    [xCenter - rw, rimR],
    [xCenter + rw, rimR],
    [xCenter + rw, midR2],
    [xCenter + ww, midR2 - 0.012],
    [xCenter + ww, midR1 + 0.012],
    [xCenter + hw, midR1],
    [xCenter + hw, boreR],
    [xCenter - hw, boreR],
  ];
  const geo = createAxialLathe(pts, 56);
  const useMat = mat === mats.titanium ? mats.titaniumAO : mat === mats.heatTemperedInconel ? mats.heatTemperedInconelAO : mat;
  if ((useMat as THREE.MeshPhysicalMaterial).vertexColors) {
    applyVertexCavityAO(geo, (_x, y, z) => {
      const r = Math.hypot(y, z);
      return r > midR1 && r < midR2 ? 0.74 : 0.96;
    });
  }
  const mesh = new THREE.Mesh(geo, useMat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  if (withFirTree) {
    const ftRing = new THREE.Mesh(createExactInvoluteGearGeo(52, (rimR * 2) / 53.5, rimW * 1.06, rimR - 0.016), mats.darkSteel);
    ftRing.position.x = xCenter;
    mesh.add(ftRing);
    const boltR = THREE.MathUtils.lerp(boreR, rimR, 0.54);
    const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0038, 0.0038, webW + 0.012, 6).rotateZ(Math.PI / 2), mats.machinedAlum, 16);
    const bd = new THREE.Object3D();
    for (let b = 0; b < 16; b++) {
      const a = (b / 16) * Math.PI * 2;
      bd.position.set(xCenter, Math.cos(a) * boltR, Math.sin(a) * boltR);
      bd.updateMatrix();
      bolts.setMatrixAt(b, bd.matrix);
    }
    bolts.instanceMatrix.needsUpdate = true;
    mesh.add(bolts);
  }
  return mesh;
}

export function addBoltedFlange(
  parent: THREE.Object3D,
  cutawayPairs: CutawayPair[],
  xPos: number,
  innerR: number,
  outerR: number,
  width: number,
  boltCount: number,
  bodyMat: THREE.Material,
  mats: MaterialLibrary
): void {
  const hw = width * 0.5;
  const pair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [xPos - hw, outerR],
      [xPos + hw, outerR],
    ],
    [
      [xPos - hw, innerR],
      [xPos + hw, innerR],
    ],
    76,
    bodyMat,
    mats.cutCap
  );
  const boltGeo = new THREE.CylinderGeometry(0.0072, 0.0072, width + 0.02, 6).rotateZ(Math.PI / 2);
  const boltR = (innerR + outerR) * 0.5 + 0.003;
  const buildBolts = (cutOnly: boolean): THREE.InstancedMesh => {
    const angs: number[] = [];
    for (let i = 0; i < boltCount; i++) {
      const th = (i / boltCount) * Math.PI * 2;
      const deg = THREE.MathUtils.radToDeg(th);
      if (cutOnly && deg > 14 && deg < 131) continue;
      angs.push(th);
    }
    const inst = new THREE.InstancedMesh(boltGeo, mats.machinedAlum, angs.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < angs.length; i++) {
      const th = angs[i];
      dummy.position.set(xPos, Math.cos(th) * boltR, Math.sin(th) * boltR);
      dummy.rotation.set(th, 0, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    return inst;
  };
  pair.cut.add(buildBolts(true));
  pair.full.add(buildBolts(false));
}

export function addHorizontalSplitFlange(
  x0: number,
  x1: number,
  r0: number,
  r1: number,
  isFrontSide: boolean,
  targetGroup: THREE.Object3D,
  mats: MaterialLibrary,
  withTorqueStripe = false
): void {
  const len = x1 - x0;
  const midX = (x0 + x1) * 0.5;
  const midR = (r0 + r1) * 0.5;
  const slope = Math.atan2(r1 - r0, len);
  const signZ = isFrontSide ? 1 : -1;
  const grp = new THREE.Group();
  const rail = new THREE.Mesh(createFilletedBoxGeo(len, 0.032, 0.042, 0.005), mats.titaniumDark);
  rail.position.set(midX, 0, signZ * (midR + 0.018));
  rail.rotation.y = -signZ * slope;
  rail.castShadow = true;
  grp.add(rail);

  const nBolts = Math.max(4, Math.floor(len / 0.034));
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0058, 0.0058, 0.048, 6), mats.machinedAlum, nBolts);
  const stripes = withTorqueStripe
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.0024, 0.008, 0.012), mats.torqueStripeYellow, nBolts)
    : null;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < nBolts; i++) {
    const f = (i + 0.5) / nBolts;
    const bx = THREE.MathUtils.lerp(x0, x1, f);
    const bz = signZ * (THREE.MathUtils.lerp(r0, r1, f) + 0.022);
    dummy.position.set(bx, 0, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    bolts.setMatrixAt(i, dummy.matrix);
    if (stripes) {
      dummy.position.set(bx, 0.022, bz);
      dummy.updateMatrix();
      stripes.setMatrixAt(i, dummy.matrix);
    }
  }
  bolts.instanceMatrix.needsUpdate = true;
  grp.add(bolts);
  if (stripes) {
    stripes.instanceMatrix.needsUpdate = true;
    grp.add(stripes);
  }
  targetGroup.add(grp);
}

export function addSensorProbe(
  parent: THREE.Object3D,
  x: number,
  rOuter: number,
  angleRad: number,
  mats: MaterialLibrary,
  depth = 0.065,
  headMat: THREE.Material = mats.goldCadmium
): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(x, Math.cos(angleRad) * rOuter, Math.sin(angleRad) * rOuter);
  grp.rotation.x = angleRad;
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.011, 0.013, 6), mats.machinedAlum).translateY(0.007));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.02, 10), headMat).translateY(0.022));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0026, depth, 10), mats.chromeRod).translateY(-depth * 0.5));
  parent.add(grp);
  return grp;
}

export function addPipeWithFittings(
  parent: THREE.Object3D,
  pts: Array<[number, number, number]>,
  r: number,
  mat: THREE.Material,
  mats: MaterialLibrary,
  withBellows = false
): void {
  const vecs = pts.map((p) => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(vecs);
  parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 26, r, 8, false), mat));
  [0.05, 0.5, 0.95].forEach((u, idx) => {
    const p = curve.getPoint(u);
    const tan = curve.getTangent(u);
    const fit = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.48, r * 1.48, r * 2.2, idx === 1 ? 12 : 6),
      idx === 1 ? mats.kevlarBlack : mats.goldCadmium
    );
    fit.position.copy(p);
    fit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
    parent.add(fit);
  });
  if (withBellows) {
    for (let b = 0; b < 5; b++) {
      const u = 0.24 + b * 0.025;
      const p = curve.getPoint(u);
      const tan = curve.getTangent(u);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.24, r * 0.24, 6, 16).rotateX(Math.PI / 2), mats.machinedAlum);
      ring.position.copy(p);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tan);
      parent.add(ring);
    }
  }
}
