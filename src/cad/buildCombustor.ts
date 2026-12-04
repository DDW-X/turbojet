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
 * SAE AS755 Stations 3-4: High-Density Annular TBC Supersonic Combustor
 * - Pre-diffuser dump gap + aerodynamic inner/outer dome snout cowls
 * - 5-band louvered & effusion-cooled YSZ ceramic-coated inner/outer flame liners
 * - 24 plunged primary & dilution air scoop grommets + 24 axial liner mounting pins
 * - 24 multi-part CNC dual-orifice airblast fuel atomizers (diamond flange, 2 bolts, 8-vane radial swirler,
 *   outer air shroud, splash cup, swivel hex B-nut & braided stainless pigtail)
 * - Dual primary/secondary circumferential fuel manifolds + pressurizing & flow-divider valve
 * - 4x 7-part CNC 20,000V spark igniters + red fire-extinguisher ring + white ceramic fire-detection loop
 */
export function buildCombustor(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[],
  combustorFire: CombustorFireBundle,
  fuelSpray: FuelSprayShaderSet,
  sparkRigs: SparkArcEntry[]
): CombustorRig {
  // 1. Thick-Walled Outer Plenum & Inner Core Combustor Casings (x = 0.34 to 0.94)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.34, 0.394],
      [0.44, 0.470],
      [0.94, 0.470],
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
      [0.34, 0.234],
      [0.44, 0.214],
      [0.94, 0.224],
    ],
    [
      [0.34, 0.212],
      [0.44, 0.194],
      [0.94, 0.204],
    ],
    76,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 0.94, 0.436, 0.518, 0.038, 38, mats.heatTemperedInconel, mats);

  // Aerodynamic Inner & Outer Dome Snout Cowls (Pre-Diffuser Dump Gap, x = 0.36..0.42)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.37, 0.352],
      [0.415, 0.394],
    ],
    [
      [0.37, 0.344],
      [0.415, 0.386],
    ],
    80,
    mats.flameLinerOuter,
    mats.cutCap
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.37, 0.312],
      [0.415, 0.284],
    ],
    [
      [0.37, 0.304],
      [0.415, 0.276],
    ],
    80,
    mats.flameLinerOuter,
    mats.cutCap
  );

  // 2. 5-Band Louvered & Effusion-Cooled YSZ-TBC Inner & Outer Flame Liners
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

  // 24 Plunged Dilution Air Scoop Grommets (x = 0.68) + 24 Liner Mounting Pins (x = 0.56)
  const gromGeo = new THREE.TorusGeometry(0.013, 0.0036, 8, 16).rotateX(Math.PI / 2);
  const pinGeo = new THREE.CylinderGeometry(0.0034, 0.0034, 0.048, 8);
  const gromCut = new THREE.Group();
  const gromFull = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const th = (i / 24) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    const gM = new THREE.Mesh(gromGeo, mats.flameLinerOuter);
    gM.position.set(0.68, cy * 0.406, cz * 0.406);
    gM.rotation.x = th;
    const pM = new THREE.Mesh(pinGeo, mats.titaniumDark);
    pM.position.set(0.56, cy * 0.425, cz * 0.425);
    pM.rotation.x = th;
    gromFull.add(gM, pM);
    if (!(deg > 16 && deg < 129)) gromCut.add(gM.clone(), pM.clone());
  }
  parent.add(gromCut, gromFull);
  cutawayPairs.push({ cut: gromCut, full: gromFull });

  // 3. Dual Primary/Secondary Fuel Manifolds (x = 0.36 & 0.39)
  [0.36, 0.39].forEach((mx, idx) =>
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [mx - 0.010, 0.508],
        [mx + 0.010, 0.508],
      ],
      [
        [mx - 0.010, 0.488],
        [mx + 0.010, 0.488],
      ],
      76,
      idx === 0 ? mats.braidedStainless : mats.goldCadmium,
      mats.cutCap
    )
  );

  // 4. 24 Multi-Part CNC Dual-Orifice Airblast Fuel Atomizers (Diamond Flange, 2 Bolts, 8-Vane Swirler, Shroud, Splash Cup, B-Nut & Braided J-Tube)
  const nozzleCut = new THREE.Group();
  const nozzleFull = new THREE.Group();
  const diamondShape = new THREE.Shape();
  diamondShape.moveTo(0, -0.022);
  diamondShape.lineTo(0.014, 0);
  diamondShape.lineTo(0, 0.022);
  diamondShape.lineTo(-0.014, 0);
  diamondShape.closePath();
  const flangeGeo = new THREE.ExtrudeGeometry(diamondShape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 1,
  });
  flangeGeo.rotateX(Math.PI / 2);
  const boltGeo = new THREE.CylinderGeometry(0.003, 0.003, 0.012, 6);
  const feedArmGeo = createFilletedBoxGeo(0.018, 0.132, 0.008, 0.002);
  const atomBodyGeo = new THREE.CylinderGeometry(0.014, 0.017, 0.032, 14).rotateZ(Math.PI / 2);
  const outerShroudGeo = new THREE.CylinderGeometry(0.023, 0.020, 0.024, 14, 1, true).rotateZ(Math.PI / 2);
  const flareCupGeo = new THREE.ConeGeometry(0.022, 0.020, 14, 1, true).rotateZ(-Math.PI / 2);
  const tipGeo = new THREE.CylinderGeometry(0.005, 0.008, 0.014, 10).rotateZ(Math.PI / 2);
  const vaneGeo = new THREE.BoxGeometry(0.012, 0.011, 0.0018);
  const unionGeo = new THREE.CylinderGeometry(0.0078, 0.0078, 0.010, 6);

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
    st.position.set(0.428, cy * 0.470, cz * 0.470);
    st.rotation.x = th;
    st.add(new THREE.Mesh(flangeGeo, mats.titaniumDark).translateY(0.004));
    st.add(new THREE.Mesh(boltGeo, mats.machinedAlum).translateZ(-0.014).translateY(0.007));
    st.add(new THREE.Mesh(boltGeo, mats.machinedAlum).translateZ(0.014).translateY(0.007));
    st.add(new THREE.Mesh(feedArmGeo, mats.machinedAlum).translateY(-0.072));
    st.add(new THREE.Mesh(unionGeo, mats.goldCadmium).translateX(-0.007).translateY(0.015));

    const head = new THREE.Group();
    head.position.set(0.008, -0.144, 0);
    head.add(new THREE.Mesh(atomBodyGeo, mats.titanium));
    for (let v = 0; v < 8; v++) {
      const va = (v / 8) * Math.PI * 2;
      const vane = new THREE.Mesh(vaneGeo, mats.goldCadmium);
      vane.position.set(0.012, Math.cos(va) * 0.014, Math.sin(va) * 0.014);
      vane.rotation.x = va;
      vane.rotation.y = 0.56;
      head.add(vane);
    }
    head.add(new THREE.Mesh(outerShroudGeo, mats.heatTemperedInconel).translateX(0.014));
    head.add(new THREE.Mesh(flareCupGeo, mats.goldCadmium).translateX(0.025));
    head.add(new THREE.Mesh(tipGeo, mats.chromeRod).translateX(0.020));
    st.add(head);

    const thMid = th + 0.08;
    const jCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.37, cy * 0.498, cz * 0.498),
      new THREE.Vector3(0.40, Math.cos(thMid) * 0.512, Math.sin(thMid) * 0.512),
      new THREE.Vector3(0.426, cy * 0.482, cz * 0.482),
    ]);
    u.add(new THREE.Mesh(new THREE.TubeGeometry(jCurve, 10, 0.0042, 6, false), mats.braidedStainless));
    u.add(st);

    nozzleFull.add(u);
    if (!(deg > 16 && deg < 129)) nozzleCut.add(u.clone());
  }
  mistInst.instanceMatrix.needsUpdate = true;
  swirlInst.instanceMatrix.needsUpdate = true;

  // Pressurizing & Fuel Flow Divider Valve (x = 0.37)
  const distGrp = new THREE.Group();
  distGrp.position.set(0.37, -0.535, -0.12);
  distGrp.rotation.x = -0.24;
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.088, 16), mats.machinedAlum));
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.040, 0.014, 6), mats.anodizedBlue).translateY(0.046));
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.024, 6), mats.goldCadmium).translateY(-0.052));
  parent.add(distGrp, mistInst, swirlInst, nozzleCut, nozzleFull);
  cutawayPairs.push({ cut: nozzleCut, full: nozzleFull });

  // 5. 4x 7-Part CNC High-Energy 20,000V Spark Igniters
  createSparkIgniterAssembly(0.56, THREE.MathUtils.degToRad(136), 0.470, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.56, THREE.MathUtils.degToRad(8), 0.470, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.58, THREE.MathUtils.degToRad(215), 0.470, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.58, THREE.MathUtils.degToRad(305), 0.470, parent, mats, sparkRigs, false);

  // Red Fire-Extinguisher Spray Ring & White Ceramic Fire-Detection Loop
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.48, 0.506],
      [0.494, 0.506],
    ],
    [
      [0.48, 0.494],
      [0.494, 0.494],
    ],
    72,
    mats.fireSprayRed,
    mats.fireSprayRed
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.84, 0.496],
      [0.850, 0.496],
    ],
    [
      [0.84, 0.488],
      [0.850, 0.488],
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
