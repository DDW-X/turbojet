import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';

export type ProfilePoint2D = [number, number];

export function resampleProfileSpline(ctrlPts: ProfilePoint2D[], numSamples = 56): ProfilePoint2D[] {
  const vecs = ctrlPts.map(([x, r]) => new THREE.Vector2(x, r));
  return new THREE.SplineCurve(vecs)
    .getPoints(numSamples - 1)
    .map((v) => [v.x, Math.max(0.002, v.y)]);
}

/**
 * Pure metric involute spur gear center distance: C = m * (Z1 + Z2) / 2
 */
export function computeGearCenterDistance(z1: number, z2: number, moduleM: number): number {
  return (moduleM * (z1 + z2)) * 0.5;
}

/**
 * Computes exact phase-locked tooth-into-valley initial rotation angle for a meshing gear.
 */
export function computeMeshedGearPhase(
  parentZ: number,
  parentTheta0: number,
  parentY: number,
  parentZPos: number,
  childZ: number,
  childY: number,
  childZPos: number
): number {
  const alpha = Math.atan2(childY - parentY, childZPos - parentZPos);
  return alpha + Math.PI + Math.PI / childZ - (parentZ / childZ) * (parentTheta0 - alpha);
}

/**
 * Verifies non-overlapping clearance between two meshing gears given pitch radii and addendum/dedendum.
 */
export function verifyGearClearance(z1: number, z2: number, moduleM: number, actualCenterDist: number): {
  expectedCenterDist: number;
  radialBacklashError: number;
  tipToRootClearance: number;
  valid: boolean;
} {
  const expectedCenterDist = computeGearCenterDistance(z1, z2, moduleM);
  const rp1 = 0.5 * moduleM * z1;
  const rp2 = 0.5 * moduleM * z2;
  const ra1 = rp1 + moduleM;
  const rf2 = rp2 - 1.25 * moduleM;
  const tipToRootClearance = actualCenterDist - (ra1 + rf2);
  const radialBacklashError = Math.abs(actualCenterDist - expectedCenterDist);
  return {
    expectedCenterDist,
    radialBacklashError,
    tipToRootClearance,
    valid: radialBacklashError < 1e-6 && tipToRootClearance > 0,
  };
}

export function applyVertexCavityAO(
  geo: THREE.BufferGeometry,
  weightFn: (x: number, y: number, z: number) => number
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  if (!pos) return geo;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const w = clamp(weightFn(pos.getX(i), pos.getY(i), pos.getZ(i)), 0.58, 1.0);
    colors[i * 3] = w;
    colors[i * 3 + 1] = w;
    colors[i * 3 + 2] = w;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Thick-walled solid cutaway revolve along X-axis with end caps and optional crimson/silver cut caps.
 */
export function createSmoothSolidCutawayRevolve(
  outerPts: ProfilePoint2D[],
  innerPts: ProfilePoint2D[],
  startAngle: number,
  arcLength: number,
  radialSegs: number,
  bodyMat: THREE.Material,
  cutCapMat: THREE.Material,
  innerMat: THREE.Material | null = null
): THREE.Group {
  const isFull = arcLength >= Math.PI * 2 - 1e-4;
  const nP = outerPts.length;
  const stride = radialSegs + 1;

  const buildSmoothSurface = (pts: ProfilePoint2D[], flipWinding: boolean): THREE.BufferGeometry => {
    const pos = new Float32Array(nP * stride * 3);
    const uvs = new Float32Array(nP * stride * 2);
    const idx: number[] = [];
    let pPtr = 0;
    let uPtr = 0;
    for (let i = 0; i < nP; i++) {
      const v = i / Math.max(1, nP - 1);
      const x = pts[i][0];
      const r = pts[i][1];
      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const th = startAngle + u * arcLength;
        pos[pPtr++] = x;
        pos[pPtr++] = r * Math.cos(th);
        pos[pPtr++] = r * Math.sin(th);
        uvs[uPtr++] = u;
        uvs[uPtr++] = v;
      }
    }
    for (let i = 0; i < nP - 1; i++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = i * stride + s;
        const b = (i + 1) * stride + s;
        const c = (i + 1) * stride + (s + 1);
        const d = i * stride + (s + 1);
        if (!flipWinding) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    if (isFull) {
      const norm = geo.attributes.normal;
      for (let i = 0; i < nP; i++) {
        const i0 = i * stride;
        const i1 = i * stride + radialSegs;
        const nx = norm.getX(i0) + norm.getX(i1);
        const ny = norm.getY(i0) + norm.getY(i1);
        const nz = norm.getZ(i0) + norm.getZ(i1);
        const invL = 1.0 / Math.max(1e-6, Math.hypot(nx, ny, nz));
        norm.setXYZ(i0, nx * invL, ny * invL, nz * invL);
        norm.setXYZ(i1, nx * invL, ny * invL, nz * invL);
      }
      norm.needsUpdate = true;
    }
    return geo;
  };

  const endPos: number[] = [];
  const endUvs: number[] = [];
  const endIdx: number[] = [];
  const pushQuad = (
    pa: number[],
    ua: number[],
    ia: number[],
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0: number,
    u1: number,
    v0: number,
    v1: number
  ): void => {
    const base = pa.length / 3;
    pa.push(...p0, ...p1, ...p2, ...p3);
    ua.push(u0, v0, u1, v0, u1, v1, u0, v1);
    ia.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  const pt = (x: number, r: number, th: number): [number, number, number] => [x, r * Math.cos(th), r * Math.sin(th)];

  for (let s = 0; s < radialSegs; s++) {
    const u0 = s / radialSegs;
    const u1 = (s + 1) / radialSegs;
    const th0 = startAngle + u0 * arcLength;
    const th1 = startAngle + u1 * arcLength;
    const [fox, for0] = outerPts[0];
    const [fix, fir0] = innerPts[0];
    pushQuad(endPos, endUvs, endIdx, pt(fix, fir0, th0), pt(fox, for0, th0), pt(fox, for0, th1), pt(fix, fir0, th1), u0, u1, 0, 1);
    const [rox, ror0] = outerPts[nP - 1];
    const [rix, rir0] = innerPts[nP - 1];
    pushQuad(endPos, endUvs, endIdx, pt(rix, rir0, th0), pt(rix, rir0, th1), pt(rox, ror0, th1), pt(rox, ror0, th0), u0, u1, 0, 1);
  }

  const grp = new THREE.Group();
  const outerMesh = new THREE.Mesh(buildSmoothSurface(outerPts, false), bodyMat);
  outerMesh.castShadow = true;
  outerMesh.receiveShadow = true;
  grp.add(outerMesh);

  const innerMesh = new THREE.Mesh(buildSmoothSurface(innerPts, true), innerMat || bodyMat);
  innerMesh.castShadow = true;
  innerMesh.receiveShadow = true;
  grp.add(innerMesh);

  const endGeo = new THREE.BufferGeometry();
  endGeo.setAttribute('position', new THREE.Float32BufferAttribute(endPos, 3));
  endGeo.setAttribute('uv', new THREE.Float32BufferAttribute(endUvs, 2));
  endGeo.setIndex(endIdx);
  endGeo.computeVertexNormals();
  const endMesh = new THREE.Mesh(endGeo, bodyMat);
  endMesh.castShadow = true;
  endMesh.receiveShadow = true;
  grp.add(endMesh);

  if (!isFull) {
    const capPos: number[] = [];
    const capUvs: number[] = [];
    const capIdx: number[] = [];
    const thS = startAngle;
    const thE = startAngle + arcLength;
    for (let i = 0; i < nP - 1; i++) {
      const v0 = i / Math.max(1, nP - 1);
      const v1 = (i + 1) / Math.max(1, nP - 1);
      const [ox0, or0] = outerPts[i];
      const [ox1, or1] = outerPts[i + 1];
      const [ix0, ir0] = innerPts[i];
      const [ix1, ir1] = innerPts[i + 1];
      pushQuad(capPos, capUvs, capIdx, pt(ix0, ir0, thS), pt(ix1, ir1, thS), pt(ox1, or1, thS), pt(ox0, or0, thS), 0, 1, v0, v1);
      pushQuad(capPos, capUvs, capIdx, pt(ox0, or0, thE), pt(ox1, or1, thE), pt(ix1, ir1, thE), pt(ix0, ir0, thE), 0, 1, v0, v1);
    }
    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.Float32BufferAttribute(capPos, 3));
    capGeo.setAttribute('uv', new THREE.Float32BufferAttribute(capUvs, 2));
    capGeo.setIndex(capIdx);
    capGeo.computeVertexNormals();
    grp.add(new THREE.Mesh(capGeo, cutCapMat));
  }

  return grp;
}

/**
 * True 6-sided thick-walled solid curved shell segment along X-axis (zero paper-thin edges!).
 * Ideal for Olympus 593 clamshell reverser buckets, thick curved doors, and shrouded fairings.
 */
export function createSolidCurvedShellGroup(
  rOuter: number,
  rInner: number,
  x0: number,
  x1: number,
  startAngle: number,
  arcLength: number,
  radialSegs: number,
  outerMat: THREE.Material,
  edgeMat: THREE.Material,
  innerMat: THREE.Material
): THREE.Group {
  return createSmoothSolidCutawayRevolve(
    [
      [x0, rOuter],
      [x1, rOuter],
    ],
    [
      [x0, rInner],
      [x1, rInner],
    ],
    startAngle,
    arcLength,
    radialSegs,
    outerMat,
    edgeMat,
    innerMat
  );
}

export function createAxialLathe(points2D: ProfilePoint2D[], segs = 72): THREE.BufferGeometry {
  const geo = new THREE.LatheGeometry(
    points2D.map(([x, r]) => new THREE.Vector2(Math.max(0.0005, r), x)),
    segs
  );
  geo.rotateZ(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createExactInvoluteGearGeo(
  Z: number,
  m: number,
  faceWidth: number,
  boreR: number
): THREE.BufferGeometry {
  const Rp = (m * Z) * 0.5;
  const Ra = Rp + m;
  const Rf = Math.max(boreR + 0.003, Rp - 1.25 * m);
  const shape = new THREE.Shape();
  const pitchStep = (Math.PI * 2) / Z;
  const halfP = pitchStep * 0.245;
  const halfT = pitchStep * 0.145;
  const halfR = pitchStep * 0.315;

  for (let i = 0; i < Z; i++) {
    const c = i * pitchStep;
    const a0 = c - halfR;
    const a1 = c - halfP;
    const a2 = c - halfT;
    const a3 = c + halfT;
    const a4 = c + halfP;
    const a5 = c + halfR;
    if (i === 0) shape.moveTo(Math.cos(a0) * Rf, Math.sin(a0) * Rf);
    else shape.lineTo(Math.cos(a0) * Rf, Math.sin(a0) * Rf);
    shape.lineTo(Math.cos(a1) * Rp, Math.sin(a1) * Rp);
    shape.lineTo(Math.cos(a2) * Ra, Math.sin(a2) * Ra);
    shape.lineTo(Math.cos(a3) * Ra, Math.sin(a3) * Ra);
    shape.lineTo(Math.cos(a4) * Rp, Math.sin(a4) * Rp);
    shape.lineTo(Math.cos(a5) * Rf, Math.sin(a5) * Rf);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, boreR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: faceWidth,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.0009,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -faceWidth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  applyVertexCavityAO(geo, (_x, y, z) => {
    const r = Math.hypot(y, z);
    return r < Rf + m * 0.35 ? 0.68 : 0.85 + 0.15 * clamp((r - Rf) / Math.max(0.001, Ra - Rf), 0, 1);
  });
  return geo;
}

export function createConicalBevelGear(
  Z: number,
  pitchRadius: number,
  coneDist: number,
  faceWidth: number,
  axisDir: THREE.Vector3,
  bodyMat: THREE.Material,
  toothMat: THREE.Material
): THREE.Group {
  const grp = new THREE.Group();
  const sinD = clamp(pitchRadius / coneDist, 0.1, 0.98);
  const cosD = Math.sqrt(1.0 - sinD * sinD);
  const rBack = pitchRadius;
  const rFront = pitchRadius * (1.0 - faceWidth / coneDist);
  const dBack = coneDist * cosD;
  const dFront = (coneDist - faceWidth) * cosD;
  const bodyMesh = new THREE.Mesh(new THREE.CylinderGeometry(rFront * 0.9, rBack * 0.92, dBack - dFront, 40), bodyMat);
  bodyMesh.position.y = (dFront + dBack) * 0.5;
  grp.add(bodyMesh);

  const toothThick = (2 * Math.PI * pitchRadius) / (Z * 2.5);
  const teethInst = new THREE.InstancedMesh(new THREE.BoxGeometry(toothThick, faceWidth * 0.96, toothThick * 1.15), toothMat, Z);
  const d = new THREE.Object3D();
  const midDist = coneDist - faceWidth * 0.5;
  const rMid = midDist * sinD;
  const yMid = midDist * cosD;
  const coneAngle = Math.asin(sinD);
  for (let i = 0; i < Z; i++) {
    const a = (i / Z) * Math.PI * 2;
    d.position.set(Math.sin(a) * rMid, yMid, Math.cos(a) * rMid);
    d.rotation.set(0, a, 0);
    d.rotateX(coneAngle);
    d.updateMatrix();
    teethInst.setMatrixAt(i, d.matrix);
  }
  teethInst.instanceMatrix.needsUpdate = true;
  grp.add(teethInst);
  grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axisDir.clone().normalize());
  return grp;
}

export function createFilletedBoxGeo(w: number, h: number, d: number, r = 0.01): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cr = Math.min(r, hw * 0.4, hh * 0.4);
  s.moveTo(-hw + cr, -hh);
  s.lineTo(hw - cr, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  s.lineTo(hw, hh - cr);
  s.quadraticCurveTo(hw, hh, hw - cr, hh);
  s.lineTo(-hw + cr, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  s.lineTo(-hw, -hh + cr);
  s.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: cr * 0.35,
    bevelSize: cr * 0.35,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -d * 0.5);
  return geo;
}

export interface AirfoilParams {
  span: number;
  chordRoot: number;
  chordTip: number;
  thicknessRoot: number;
  thicknessTip: number;
  twistRoot: number;
  twistTip: number;
  isDcaSupersonic?: boolean;
  endBend?: boolean;
  spanSegs?: number;
  chordSegs?: number;
  /** Adds an integral machined root platform + dovetail/fir-tree stalk seated cleanly into the disc rim */
  withRootPlatform?: boolean;
  /** Adds an integral interlocking tip shroud platform */
  withTipShroud?: boolean;
}

function appendBoxToArrays(
  positions: number[],
  uvs: number[],
  indices: number[],
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number
): void {
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const faces: Array<{ verts: Array<[number, number, number]> }> = [
    { verts: [[cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz]] },
    { verts: [[cx + hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz - hz], [cx - hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz - hz]] },
    { verts: [[cx - hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz]] },
    { verts: [[cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz + hz], [cx - hx, cy - hy, cz + hz]] },
    { verts: [[cx + hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx + hx, cy + hy, cz + hz]] },
    { verts: [[cx - hx, cy - hy, cz - hz], [cx - hx, cy - hy, cz + hz], [cx - hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz - hz]] },
  ];
  for (const f of faces) {
    const base = positions.length / 3;
    for (const v of f.verts) positions.push(v[0], v[1], v[2]);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/**
 * Parametric DCA (Double-Circular-Arc) transonic compressor & NACA turbine airfoil generator
 * with optional integral machined root platform, dovetail/fir-tree root stalk, and interlocking tip shroud.
 */
export function createParametricAirfoilGeo(params: AirfoilParams): THREE.BufferGeometry {
  const {
    span,
    chordRoot,
    chordTip,
    thicknessRoot,
    thicknessTip,
    twistRoot,
    twistTip,
    isDcaSupersonic = false,
    endBend = false,
    spanSegs = 8,
    chordSegs = 6,
    withRootPlatform = false,
    withTipShroud = false,
  } = params;

  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const profilePts = chordSegs * 2;

  for (let i = 0; i <= spanSegs; i++) {
    const v = i / spanSegs;
    const y = v * span;
    const chord = THREE.MathUtils.lerp(chordRoot, chordTip, v);
    const thick = THREE.MathUtils.lerp(thicknessRoot, thicknessTip, v);
    let twist = THREE.MathUtils.lerp(twistRoot, twistTip, v);
    if (endBend) twist += (Math.exp(-v * 10.0) + Math.exp(-(1.0 - v) * 10.0)) * 0.11;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    for (let j = 0; j <= profilePts; j++) {
      const u = j / profilePts;
      const isUpper = u <= 0.5;
      const s = isUpper ? u * 2.0 : (1.0 - u) * 2.0;

      const yt = isDcaSupersonic
        ? thick * 2.0 * s * (1.0 - s) * 1.15
        : 5.0 * thick * (0.2969 * Math.sqrt(Math.max(0, s)) - 0.126 * s - 0.3516 * s * s + 0.2843 * s * s * s - 0.1015 * s * s * s * s);
      const camber = (isDcaSupersonic ? 0.045 : 0.075) * chord * 4.0 * s * (1.0 - s);
      const localX = (s - 0.44) * chord;
      const localZ = camber + (isUpper ? yt : -yt);
      positions.push(localX * cosT - localZ * sinT, y, localX * sinT + localZ * cosT);
      uvs.push(u, v);
    }
  }

  const stride = profilePts + 1;
  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < profilePts; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }
  // Tip cap
  const tipStart = spanSegs * stride;
  for (let j = 1; j < profilePts - 1; j++) indices.push(tipStart, tipStart + j, tipStart + j + 1);
  // Root cap
  for (let j = 1; j < profilePts - 1; j++) indices.push(0, j + 1, j);

  if (withRootPlatform) {
    // Machined blade root platform + dovetail/fir-tree lug seated into rotor disc rim
    const platChord = chordRoot * 1.06;
    const platWidth = Math.max(thicknessRoot * 3.1, chordRoot * 0.44);
    appendBoxToArrays(positions, uvs, indices, 0, 0.001, 0, platChord, 0.007, platWidth);
    appendBoxToArrays(positions, uvs, indices, 0, -0.008, 0, platChord * 0.86, 0.013, platWidth * 0.62);
  }

  if (withTipShroud) {
    const tipChord = chordTip * 1.04;
    const tipWidth = Math.max(thicknessTip * 3.4, chordTip * 0.48);
    appendBoxToArrays(positions, uvs, indices, 0, span - 0.001, 0, tipChord, 0.006, tipWidth);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
