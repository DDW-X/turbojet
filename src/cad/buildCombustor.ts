import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { CombustorFireBundle } from '../shaders/combustorFireShader';
import type { FuelSprayShaderSet } from '../shaders/fuelSprayShader';
import { createSparkIgniterAssembly, type SparkArcEntry } from '../effects/SparkPlasmaRig';
import { addBoltedFlange, addCutawaySolid, type CutawayPair } from './cadPrimitives';
import { createAxialLathe, createFilletedBoxGeo, createSmoothSolidCutawayRevolve } from './mathCadKernel';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';

export interface CombustorRig {
  volCut: THREE.Group;
  volFull: THREE.Group;
}

/**
 * SAE AS755 Stations 3-4: Heavy Thick-Wall Annular TBC Supersonic Combustor
 * - Thick-walled pre-diffuser dump gap + aerodynamic inner/outer dome snout cowls
 * - 5-band louvered & effusion-cooled YSZ ceramic-coated inner/outer flame liners (14mm solid wall)
 * - 24 plunged primary & dilution air scoop grommets + 24 axial liner mounting pins
 * - 24 multi-part CNC dual-orifice airblast fuel atomizers with SOLID turned thick-wall shrouds & splash cups (zero paper-thin cones)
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
  // 1. Heavy Thick-Walled Outer Plenum & Inner Core Combustor Casings (x = 0.34 to 0.94)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.34, 0.398],
      [0.44, 0.476],
      [0.94, 0.476],
    ],
    [
      [0.34, 0.358],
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
      [0.34, 0.236],
      [0.44, 0.216],
      [0.94, 0.226],
    ],
    [
      [0.34, 0.210],
      [0.44, 0.192],
      [0.94, 0.202],
    ],
    76,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 0.94, 0.436, 0.526, 0.040, 40, mats.heatTemperedInconel, mats);

  // Thick-Walled Aerodynamic Inner & Outer Dome Snout Cowls (Pre-Diffuser Dump Gap, x = 0.36..0.42)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.37, 0.356],
      [0.415, 0.398],
    ],
    [
      [0.37, 0.342],
      [0.415, 0.384],
    ],
    80,
    mats.flameLinerOuter,
    mats.cutCap
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.37, 0.314],
      [0.415, 0.286],
    ],
    [
      [0.37, 0.300],
      [0.415, 0.272],
    ],
    80,
    mats.flameLinerOuter,
    mats.cutCap
  );

  // 2. 5-Band Louvered & Effusion-Cooled YSZ-TBC Inner & Outer Flame Liners (14mm thick solid walls)
  for (let r = 0; r < 5; r++) {
    const x0 = 0.415 + r * 0.098;
    const x1 = x0 + 0.106;
    const rOutBase = THREE.MathUtils.lerp(0.398, 0.410, Math.sin((r / 4) * Math.PI * 0.75));
    const rInBase = THREE.MathUtils.lerp(0.276, 0.246, Math.sin((r / 4) * Math.PI * 0.75));
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [x0, rOutBase - 0.004],
        [x1, rOutBase + 0.006],
      ],
      [
        [x0, rOutBase - 0.018],
        [x1, rOutBase - 0.008],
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
        [x0, rInBase + 0.018],
        [x1, rInBase + 0.008],
      ],
      [
        [x0, rInBase + 0.004],
        [x1, rInBase - 0.006],
      ],
      84,
      mats.flameLinerTBC,
      mats.cutCap,
      mats.flameLinerOuter
    );
  }
  // Thick Combustor Dome Bulkhead
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.406, 0.386],
      [0.424, 0.386],
    ],
    [
      [0.406, 0.284],
      [0.424, 0.284],
    ],
    84,
    mats.flameLinerOuter,
    mats.cutCap
  );

  // 24 Plunged Dilution Air Scoop Grommets (x = 0.68) + 24 Liner Mounting Pins (x = 0.56)
  const gromGeo = new THREE.TorusGeometry(0.014, 0.0042, 8, 16).rotateX(Math.PI / 2);
  const pinGeo = new THREE.CylinderGeometry(0.0042, 0.0042, 0.052, 8);
  const gromCut = new THREE.Group();
  const gromFull = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const th = (i / 24) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    const gM = new THREE.Mesh(gromGeo, mats.flameLinerOuter);
    gM.position.set(0.68, cy * 0.408, cz * 0.408);
    gM.rotation.x = th;
    const pM = new THREE.Mesh(pinGeo, mats.titaniumDark);
    pM.position.set(0.56, cy * 0.426, cz * 0.426);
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
        [mx - 0.011, 0.514],
        [mx + 0.011, 0.514],
      ],
      [
        [mx - 0.011, 0.492],
        [mx + 0.011, 0.492],
      ],
      76,
      idx === 0 ? mats.braidedStainless : mats.goldCadmium,
      mats.cutCap
    )
  );

  // 4. 24 Multi-Part CNC Dual-Orifice Airblast Fuel Atomizers with Solid Thick-Walled Turned Sleeves & Splash Cups
  const nozzleCut = new THREE.Group();
  const nozzleFull = new THREE.Group();
  const diamondShape = new THREE.Shape();
  diamondShape.moveTo(0, -0.024);
  diamondShape.lineTo(0.016, 0);
  diamondShape.lineTo(0, 0.024);
  diamondShape.lineTo(-0.016, 0);
  diamondShape.closePath();
  const flangeGeo = new THREE.ExtrudeGeometry(diamondShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.0012,
    bevelSegments: 1,
  });
  flangeGeo.rotateX(Math.PI / 2);
  const boltGeo = new THREE.CylinderGeometry(0.0034, 0.0034, 0.014, 6);
  const feedArmGeo = createFilletedBoxGeo(0.020, 0.136, 0.010, 0.002);
  const atomBodyGeo = new THREE.CylinderGeometry(0.015, 0.018, 0.034, 14).rotateZ(Math.PI / 2);
  // Solid thick-walled turned outer shroud sleeve & flared splash cup (zero paper-thin surfaces!)
  const outerShroudGeo = createAxialLathe(
    [
      [-0.012, 0.016],
      [-0.012, 0.024],
      [0.014, 0.021],
      [0.014, 0.015],
      [-0.012, 0.016],
    ],
    18
  );
  const flareCupGeo = createAxialLathe(
    [
      [-0.010, 0.009],
      [-0.010, 0.014],
      [0.010, 0.024],
      [0.010, 0.019],
      [-0.010, 0.009],
    ],
    18
  );
  const tipGeo = new THREE.CylinderGeometry(0.0055, 0.0085, 0.015, 10).rotateZ(Math.PI / 2);
  const vaneGeo = new THREE.BoxGeometry(0.013, 0.012, 0.0024);
  const unionGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.012, 6);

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
    st.position.set(0.428, cy * 0.476, cz * 0.476);
    st.rotation.x = th;
    st.add(new THREE.Mesh(flangeGeo, mats.titaniumDark).translateY(0.005));
    st.add(new THREE.Mesh(boltGeo, mats.machinedAlum).translateZ(-0.015).translateY(0.008));
    st.add(new THREE.Mesh(boltGeo, mats.machinedAlum).translateZ(0.015).translateY(0.008));
    st.add(new THREE.Mesh(feedArmGeo, mats.machinedAlum).translateY(-0.074));
    st.add(new THREE.Mesh(unionGeo, mats.goldCadmium).translateX(-0.007).translateY(0.016));

    const head = new THREE.Group();
    head.position.set(0.008, -0.148, 0);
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
      new THREE.Vector3(0.37, cy * 0.504, cz * 0.504),
      new THREE.Vector3(0.40, Math.cos(thMid) * 0.518, Math.sin(thMid) * 0.518),
      new THREE.Vector3(0.426, cy * 0.488, cz * 0.488),
    ]);
    u.add(new THREE.Mesh(new THREE.TubeGeometry(jCurve, 10, 0.0046, 6, false), mats.braidedStainless));
    u.add(st);

    nozzleFull.add(u);
    if (!(deg > 16 && deg < 129)) nozzleCut.add(u.clone());
  }
  mistInst.instanceMatrix.needsUpdate = true;
  swirlInst.instanceMatrix.needsUpdate = true;

  // Pressurizing & Fuel Flow Divider Valve (x = 0.37)
  const distGrp = new THREE.Group();
  distGrp.position.set(0.37, -0.542, -0.12);
  distGrp.rotation.x = -0.24;
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.092, 16), mats.machinedAlum));
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 6), mats.anodizedBlue).translateY(0.048));
  distGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.026, 6), mats.goldCadmium).translateY(-0.054));
  parent.add(distGrp, mistInst, swirlInst, nozzleCut, nozzleFull);
  cutawayPairs.push({ cut: nozzleCut, full: nozzleFull });

  // 5. 4x 7-Part CNC High-Energy 20,000V Spark Igniters
  createSparkIgniterAssembly(0.56, THREE.MathUtils.degToRad(136), 0.476, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.56, THREE.MathUtils.degToRad(8), 0.476, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.58, THREE.MathUtils.degToRad(215), 0.476, parent, mats, sparkRigs, false);
  createSparkIgniterAssembly(0.58, THREE.MathUtils.degToRad(305), 0.476, parent, mats, sparkRigs, false);

  // Red Fire-Extinguisher Spray Ring & White Ceramic Fire-Detection Loop
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.48, 0.512],
      [0.495, 0.512],
    ],
    [
      [0.48, 0.498],
      [0.495, 0.498],
    ],
    72,
    mats.fireSprayRed,
    mats.fireSprayRed
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.84, 0.502],
      [0.852, 0.502],
    ],
    [
      [0.84, 0.492],
      [0.852, 0.492],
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
