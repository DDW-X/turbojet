import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';
import type { MaterialLibrary } from '../materials/materialLibrary';

export interface SparkArcEntry {
  coreInst: THREE.InstancedMesh;
  coronaInst: THREE.InstancedMesh;
  coronaSprite: THREE.Sprite;
  totalSegs: number;
  isAfterburnerTorch: boolean;
}

const _arcUp = new THREE.Vector3(0, 1, 0);
const _arcDir = new THREE.Vector3();
const _arcMid = new THREE.Vector3();
const _arcQ = new THREE.Quaternion();
const _arcS = new THREE.Vector3();
const _arcM = new THREE.Matrix4();

/**
 * 7-Part CNC High-Energy 20,000V Spark Igniter Assembly with Real 3D Tubular Branching Plasma Lightning Arcs
 */
export function createSparkIgniterAssembly(
  xPos: number,
  angleRad: number,
  rPlenum: number,
  parent: THREE.Object3D,
  mats: MaterialLibrary,
  sparkRigs: SparkArcEntry[],
  isAfterburnerTorch = false
): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(xPos, Math.cos(angleRad) * rPlenum, Math.sin(angleRad) * rPlenum);
  grp.rotation.x = angleRad; // +Y radially OUTWARD

  // 1. Oval 2-bolt flange + copper crush gasket + 2 hex bolts
  const ovalShape = new THREE.Shape();
  ovalShape.absellipse(0, 0, 0.030, 0.017, 0, Math.PI * 2, false, 0);
  const flangeGeo = new THREE.ExtrudeGeometry(ovalShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.0012,
    bevelSegments: 2,
  });
  flangeGeo.rotateX(Math.PI / 2);
  grp.add(new THREE.Mesh(flangeGeo, mats.machinedAlum).translateY(0.006));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.003, 18), mats.copperGasket).translateY(-0.001));
  [-0.021, 0.021].forEach((bx) =>
    grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.014, 6), mats.titanium).translateX(bx).translateY(0.009))
  );

  // 2. Finned hex barrel
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.018, 6), mats.titaniumDark).translateY(0.016));
  for (let f = 0; f < 4; f++) {
    grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.0024, 18), mats.machinedAlum).translateY(0.028 + f * 0.0052));
  }
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.025, 16), mats.darkSteel).translateY(0.036));

  // 3. Clearcoated white ribbed alumina-ceramic insulator
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0105, 0.030, 16), mats.ceramicWhite).translateY(0.062));
  for (let r = 0; r < 3; r++) {
    grp.add(new THREE.Mesh(new THREE.TorusGeometry(0.0108, 0.0017, 8, 18).rotateX(Math.PI / 2), mats.ceramicWhite).translateY(0.052 + r * 0.0085));
  }

  // 4. 90-deg armored braided HV elbow + gold hex B-nut
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 6), mats.goldCadmium).translateY(0.082));
  const elbowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.086, 0),
    new THREE.Vector3(-0.014, 0.108, 0.005),
    new THREE.Vector3(-0.050, 0.114, 0.015),
    new THREE.Vector3(-0.115, 0.106, 0.022),
  ]);
  grp.add(new THREE.Mesh(new THREE.TubeGeometry(elbowCurve, 14, 0.0052, 8, false), mats.braidedStainless));

  // 5. Slotted Inconel barrel reaching into flame zone
  const reach = isAfterburnerTorch ? 0.085 : 0.112;
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.0105, reach * 0.62, 16), mats.heatTemperedInconel).translateY(-reach * 0.31));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.009, reach * 0.38, 16), mats.darkSteel).translateY(-reach * 0.81));

  // 6. Dark SiC Semiconductor Pellet + tungsten ground shell + central electrode pin
  const tipY = -reach;
  grp.add(new THREE.Mesh(new THREE.TorusGeometry(0.0084, 0.0018, 8, 18).rotateX(Math.PI / 2), mats.titaniumDark).translateY(tipY));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.004, 16), mats.siliconCarbide).translateY(tipY + 0.001));
  grp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0019, 0.012, 12), mats.chromeRod).translateY(tipY - 0.003));

  // 7. Real 3D Tubular Branching 20,000V Plasma Lightning Arcs (4 fractal branches x 6 segs = 24 segments)
  const totalSegs = 24;
  const coreInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0014, 0.0014, 1.0, 6), mats.sparkCoreMat, totalSegs);
  const coronaInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0029, 0.0029, 1.0, 6), mats.sparkCoronaTubeMat, totalSegs);
  coreInst.position.set(0, tipY - 0.003, 0);
  coronaInst.position.set(0, tipY - 0.003, 0);
  coreInst.userData.excludeFromFit = true;
  coronaInst.userData.excludeFromFit = true;
  grp.add(coronaInst, coreInst);

  const coronaSprite = new THREE.Sprite(mats.sparkCoronaSpriteMat);
  coronaSprite.scale.set(0.046, 0.046, 1.0);
  coronaSprite.position.set(0, tipY - 0.008, 0);
  grp.add(coronaSprite);

  sparkRigs.push({ coreInst, coronaInst, coronaSprite, totalSegs, isAfterburnerTorch });
  parent.add(grp);
  return grp;
}

export function updateSparkPlasmaArcs(
  sparkRigs: SparkArcEntry[],
  mats: MaterialLibrary,
  coreFlash: number,
  abTorchFlash: number
): void {
  const maxFlash = Math.max(coreFlash, abTorchFlash);
  mats.sparkCoreMat.opacity = maxFlash > 0.04 ? clamp(maxFlash * 1.15, 0, 1) : 0.0;
  mats.sparkCoronaTubeMat.opacity = maxFlash > 0.04 ? clamp(maxFlash * 0.68, 0, 0.74) : 0.0;
  mats.sparkCoronaSpriteMat.opacity = maxFlash > 0.04 ? clamp(maxFlash * 0.88, 0, 0.88) : 0.0;

  for (let r = 0; r < sparkRigs.length; r++) {
    const rig = sparkRigs[r];
    const flash = rig.isAfterburnerTorch ? abTorchFlash : coreFlash;
    const on = flash > 0.04;
    rig.coreInst.visible = on;
    rig.coronaInst.visible = on;
    rig.coronaSprite.visible = on;
    if (!on) continue;

    let idx = 0;
    for (let b = 0; b < 4; b++) {
      const baseAng = (b / 4) * Math.PI * 2 + Math.random() * 1.4;
      let p0 = new THREE.Vector3(0, 0, 0);
      const segs = 6;
      for (let s = 1; s <= segs; s++) {
        const f = s / segs;
        const rad = f * (b < 2 ? 0.012 : 0.017);
        const ang = baseAng + (Math.random() - 0.5) * 0.78 * (1.0 - f * 0.35);
        const p1 = new THREE.Vector3(
          Math.cos(ang) * rad + (Math.random() - 0.5) * 0.0034,
          -0.020 * f - 0.004 * Math.sin(f * Math.PI) + (Math.random() - 0.5) * 0.0028,
          Math.sin(ang) * rad + (Math.random() - 0.5) * 0.0034
        );
        _arcDir.subVectors(p1, p0);
        const len = Math.max(0.001, _arcDir.length());
        _arcMid.addVectors(p0, p1).multiplyScalar(0.5);
        _arcQ.setFromUnitVectors(_arcUp, _arcDir.normalize());
        const taper = 1.1 - f * 0.45;
        _arcS.set(taper, len, taper);
        _arcM.compose(_arcMid, _arcQ, _arcS);
        rig.coreInst.setMatrixAt(idx, _arcM);
        rig.coronaInst.setMatrixAt(idx, _arcM);
        idx++;
        p0 = p1;
      }
    }
    rig.coreInst.instanceMatrix.needsUpdate = true;
    rig.coronaInst.instanceMatrix.needsUpdate = true;
    rig.coronaSprite.scale.setScalar(0.028 + flash * 0.032);
  }
}
