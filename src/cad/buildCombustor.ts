import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { CombustorFireBundle } from '../shaders/combustorFireShader';
import type { FuelSprayShaderSet } from '../shaders/fuelSprayShader';
import { createSparkIgniterAssembly, type SparkArcEntry } from '../effects/SparkPlasmaRig';
import { addBoltedFlange, addCutawaySolid, type CutawayPair } from './cadPrimitives';
import { createFilletedBoxGeo, createSmoothSolidCutawayRevolve } from './mathCadKernel';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';

export interface CombustorRig {
  volCut: THREE.Group;
  volFull: THREE.Group;
}

/**
 * SAE AS755 Stations 3-4: High-Intensity Annular TBC Combustor
 * - Louvered & effusion-cooled YSZ ceramic-coated inner/outer flame liners
 * - 24 multi-part CNC dual-orifice airblast fuel atomizers + braided stainless J-tubes + distributor valve
 * - 4x 7-part CNC 20,000V spark igniters (two hero front cutaway plugs at 136 deg & 8 deg)
 * - Red fire-extinguisher spray ring & white ceramic fire-detection sensing loop
 * - FrontSide 32-step conformal annular volumetric fire volume
 */
export function buildCombustor(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[],
  combustorFire: CombustorFireBundle,
  fuelSpray: FuelSprayShaderSet,
  sparkRigs: SparkArcEntry[]
): CombustorRig {
  // Outer Plenum & Inner Core Combustor Casings (x = 0.34 to 0.94)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.34, 0.392],
      [0.44, 0.468],
      [0.94, 0.468],
    ],
    [
      [0.34, 0.362],
      [0.44, 0.436],
      [0.94, 0.436],
    ],
    96,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.34, 0.232],
      [0.44, 0.214],
      [0.94, 0.224],
    ],
    [
      [0.34, 0.212],
      [0.44, 0.196],
      [0.94, 0.206],
    ],
    76,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 0.94, 0.436, 0.515, 0.036, 36, mats.heatTemperedInconel, mats);

  // 5-Band Louvered & Effusion-Cooled YSZ-TBC Inner & Outer Flame Liners
  for (let r = 0; r < 5; r++) {
    const x0 = 0.415 + r * 0.098;
    const x1 = x0 + 0.106;
    const rOutBase = THREE.MathUtils.lerp(0.396, 0.408, Math.sin((r / 4) * Math.PI * 0.75));
    const rInBase = THREE.MathUtils.lerp(0.278, 0.248, Math.sin((r / 4) * Math.PI * 0.75));
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [x0, rOutBase - 0.005],
        [x1, rOutBase + 0.005],
      ],
      [
        [x0, rOutBase - 0.015],
        [x1, rOutBase - 0.005],
      ],
      84,
      mats.flameLinerOuter,
      mats.cutCap,
      mats.flameLinerTBC
    );
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [x0, rInBase + 0.015],
        [x1, rInBase + 0.005],
      ],
      [
        [x0, rInBase + 0.005],
        [x1, rInBase - 0.005],
      ],
      84,
      mats.flameLinerTBC,
      mats.cutCap,
      mats.flameLinerOuter
    );
  }
  // Combustor Dome Bulkhead
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.408, 0.386],
      [0.422, 0.386],
    ],
    [
      [0.408, 0.284],
      [0.422, 0.284],
    ],
    84,
    mats.flameLinerOuter,
    mats.cutCap
  );

  // Dual Fuel Manifolds (x = 0.36 & 0.39)
  [0.36, 0.39].forEach((mx, idx) =>
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [mx - 0.010, 0.506],
        [mx + 0.010, 0.506],
      ],
      [
        [mx - 0.010, 0.486],
        [mx + 0.010, 0.486],
      ],
      76,
      idx === 0 ? mats.braidedStainless : mats.goldCadmium,
      mats.cutCap
    )
  );

  // 24 Multi-Part CNC Dual-Orifice Airblast Fuel Atomizers + Braided J-Tubes + Mist & Swirl Flamelets
  const nozzleCut = new THREE.Group();
  const nozzleFull = new THREE.Group();
  const feedArmGeo = createFilletedBoxGeo(0.018, 0.132, 0.008, 0.002);
  const atomBodyGeo = new THREE.CylinderGeometry(0.014, 0.017, 0.032, 12).rotateZ(Math.PI / 2);
  const flareCupGeo = new THREE.ConeGeometry(0.022, 0.020, 14, 1, true).rotateZ(-Math.PI / 2);

  const mistConeGeo = new THREE.ConeGeometry(0.040, 0.125, 14, 1, true).rotateZ(-Math.PI / 2).translate(0.064, 0, 0);
  const mistInst = new THREE.InstancedMesh(mistConeGeo, fuelSpray.fuelMistMat, 24);
  const swirlGeo = new THREE.ConeGeometry(0.028, 0.085, 12, 1, true).rotateZ(-Math.PI / 2).translate(0.044, 0, 0);
  const swirlInst = new THREE.InstancedMesh(swirlGeo, fuelSpray.swirlFlameMat, 24);
  mistInst.userData.excludeFromFit = true;
  swirlInst.userData.excludeFromFit = true;
  const md = new THREE.Object3D();

  for (let i = 0; i < 24; i++) {
    const th = (i / 24) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    const cy = Math.cos(th);
    const cz = Math.sin(th);

    md.position.set(0.435, cy * 0.326, cz * 0.326);
    md.rotation.set(0, 0, 0);
    md.updateMatrix();
    mistInst.setMatrixAt(i, md.matrix);
    swirlInst.setMatrixAt(i, md.matrix);

    const u = new THREE.Group();
    const st = new THREE.Group();
    st.position.set(0.428, cy * 0.468, cz * 0.468);
    st.rotation.x = th;
    st.add(new THREE.Mesh(feedArmGeo, mats.machinedAlum).translateY(-0.072));
    const head = new THREE.Group();
    head.position.set(0.008, -0.142, 0);
    head.add(new THREE.Mesh(atomBodyGeo, mats.titanium));
    head.add(new THREE.Mesh(flareCupGeo, mats.goldCadmium).translateX(0.024));
    st.add(head);

    const thMid = th + 0.08;
    const jCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.37, cy * 0.496, cz * 0.496),
      new THREE.Vector3(0.40, Math.cos(thMid) * 0.510, Math.sin(thMid) * 0.510),
      new THREE.Vector3(0.426, cy * 0.480, cz * 0.480),
    ]);
    u.add(new THREE.Mesh(new THREE.TubeGeometry(jCurve, 10, 0.004, 6, false), mats.braidedStainless));
    u.add(st);

    nozzleFull.add(u);
    if (!(deg > 16 && deg < 129)) nozzleCut.add(u.clone());
  }
  mistInst.instanceMatrix.needsUpdate = true;
  swirlInst.instanceMatrix.needsUpdate = true;

  // Fuel Flow Distributor Valve
  const distGrp = new THREE.Group();
  distGrp.position.set(0.37, -0.53, -0.12);
  distGrp.rotation.x = -0.24;
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.084, 16), mats.machinedAlum));
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.012, 6), mats.anodizedBlue).translateY(0.044));
  parent.add(distGrp, mistInst, swirlInst, nozzleCut, nozzleFull);
  cutawayPairs.push({ cut: nozzleCut, full: nozzleFull });

  // 4x 7-Part CNC High-Energy 20,000V Spark Igniters (Two Hero Front Plugs at 136 deg & 8 deg)
  createSparkIgniterAssembly(0.56, THREE.MathUtils.degToRad(136), 0.468, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.56, THREE.MathUtils.degToRad(8), 0.468, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.58, THREE.MathUtils.degToRad(215), 0.468, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.58, THREE.MathUtils.degToRad(305), 0.468, parent, mats, sparkRigs, false);

  // Red Fire-Extinguisher Spray Ring & White Ceramic Fire-Detection Loop
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.48, 0.504],
      [0.494, 0.504],
    ],
    [
      [0.48, 0.492],
      [0.494, 0.492],
    ],
    72,
    mats.fireSprayRed,
    mats.fireSprayRed
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.84, 0.494],
      [0.850, 0.494],
    ],
    [
      [0.84, 0.486],
      [0.850, 0.486],
    ],
    72,
    mats.ceramicWhite,
    mats.ceramicWhite
  );

  // Conformal FrontSide Annular Combustor Volumetric Fire Volume (x = 0.42..0.92)
  const volOut: Array<[number, number]> = [
    [0.42, 0.390],
    [0.92, 0.390],
  ];
  const volIn: Array<[number, number]> = [
    [0.42, 0.260],
    [0.92, 0.260],
  ];
  const volCut = createSmoothSolidCutawayRevolve(volOut, volIn, CUT_START, CUT_ARC, 60, combustorFire.material, combustorFire.material, combustorFire.material);
  const volFull = createSmoothSolidCutawayRevolve(volOut, volIn, 0, FULL_ARC, 68, combustorFire.material, combustorFire.material, combustorFire.material);
  [volCut, volFull].forEach((v) =>
    v.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.renderOrder = 4;
        o.castShadow = false;
        o.receiveShadow = false;
        o.userData.excludeFromFit = true;
      }
    })
  );
  parent.add(volCut, volFull);
  cutawayPairs.push({ cut: volCut, full: volFull });

  return { volCut, volFull };
}
