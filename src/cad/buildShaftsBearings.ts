import * as THREE from 'three';
import { IGB_APEX_X, Z_IGB_N2 } from '../config/constants';
import type { MaterialLibrary } from '../materials/materialLibrary';
import {
  addCutawaySolid,
  addSensorProbe,
  createForgedRotorDisc,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAxialLathe,
  createConicalBevelGear,
  createExactInvoluteGearGeo,
} from './mathCadKernel';

export interface EpicyclicBearingEntry {
  group: THREE.Group;
  shaft: 'n1' | 'n2' | 'inter';
  rIn: number;
  rOut: number;
}

export interface ShaftsBearingsRig {
  n1Shaft: THREE.Group;
  n2Shaft: THREE.Group;
  epicyclicBearings: EpicyclicBearingEntry[];
}

/**
 * Coaxial N1 (Maraging-300) & N2 (Inconel 718) Shafts, Axial Thrust Balance Piston,
 * Phonic Speed Wheels with Magnetic Pickups, and 6 Precision Windowed-Bronze Epicyclic Bearings.
 */
export function buildShaftsBearings(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): ShaftsBearingsRig {
  const epicyclicBearings: EpicyclicBearingEntry[] = [];

  // 1. Inner Coaxial N1 Low-Pressure Shaft (Maraging-300, x = -1.62 to +1.64)
  const n1Shaft = new THREE.Group();
  n1Shaft.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-1.62, 0.001],
          [-1.62, 0.068],
          [-1.44, 0.068],
          [-1.40, 0.060],
          [1.28, 0.060],
          [1.32, 0.068],
          [1.64, 0.068],
          [1.64, 0.001],
        ],
        48
      ),
      mats.n1ShaftSteel
    )
  );
  // Splined couplings
  [-1.45, 1.38].forEach((sx) =>
    n1Shaft.add(new THREE.Mesh(createExactInvoluteGearGeo(24, 0.0052, 0.038, 0.050), mats.machinedAlumAO).translateX(sx))
  );
  parent.add(n1Shaft);

  // 2. Outer Hollow Coaxial N2 High-Pressure Shaft (Inconel 718, x = -0.76 to +1.22)
  const n2Shaft = new THREE.Group();
  n2Shaft.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-0.76, 0.084],
          [-0.76, 0.122],
          [-0.64, 0.122],
          [-0.60, 0.116],
          [0.26, 0.116],
          [0.30, 0.124],
          [0.92, 0.124],
          [0.96, 0.118],
          [1.22, 0.118],
          [1.22, 0.084],
          [-0.76, 0.084],
        ],
        56
      ),
      mats.n2ShaftInconel
    )
  );
  // Axial Thrust Balance-Piston Seal Disc on N2 shaft
  n2Shaft.add(createForgedRotorDisc(0.28, 0.118, 0.205, 0.024, 0.012, 0.022, mats.titanium, mats));

  // Phonic Speed Wheel + Magnetic N1/N2 Speed Pickups
  n2Shaft.add(new THREE.Mesh(createExactInvoluteGearGeo(28, 0.0096, 0.018, 0.116), mats.machinedAlumAO).translateX(-0.66));
  addSensorProbe(parent, -0.66, 0.175, THREE.MathUtils.degToRad(-25), mats, 0.024, mats.anodizedBlue);
  addSensorProbe(parent, -1.46, 0.125, THREE.MathUtils.degToRad(-30), mats, 0.024, mats.anodizedBlue);

  // Conical Bevel Drive Gear driving AGB Radial Tower Shaft at IGB_APEX_X (-0.74)
  const R_igb1 = 0.140;
  const R_igb2 = 0.105;
  const L_igb = Math.hypot(R_igb1, R_igb2);
  const n2Bevel = createConicalBevelGear(Z_IGB_N2, R_igb1, L_igb, 0.038, new THREE.Vector3(-1, 0, 0), mats.darkSteel, mats.machinedAlum);
  n2Bevel.position.set(IGB_APEX_X, 0, 0);
  n2Shaft.add(n2Bevel);
  parent.add(n2Shaft);

  // 3. All 6 Precision Aerospace Windowed-Bronze Epicyclic Bearings
  const bearingsCfg: Array<{
    x: number;
    rIn: number;
    rOut: number;
    type: 'ball' | 'roller';
    count: number;
    shaft: 'n1' | 'n2' | 'inter';
    carbon?: boolean;
    damper?: boolean;
  }> = [
    { x: -1.54, rIn: 0.068, rOut: 0.132, type: 'ball', count: 14, shaft: 'n1' },
    { x: -0.74, rIn: 0.122, rOut: 0.186, type: 'roller', count: 18, shaft: 'n2' },
    { x: 0.32, rIn: 0.124, rOut: 0.188, type: 'ball', count: 18, shaft: 'n2', carbon: true },
    { x: 0.92, rIn: 0.124, rOut: 0.184, type: 'roller', count: 18, shaft: 'n2', damper: true },
    { x: 1.24, rIn: 0.064, rOut: 0.112, type: 'roller', count: 14, shaft: 'inter' },
    { x: 1.58, rIn: 0.068, rOut: 0.142, type: 'roller', count: 16, shaft: 'n1', damper: true },
  ];

  bearingsCfg.forEach((cfg) => {
    const { x, rIn, rOut, type, count, shaft, carbon, damper } = cfg;
    const rMid = (rIn + rOut) * 0.5;
    const elemR = (rOut - rIn) * 0.34;
    const halfW = 0.024;

    // Inner raceway + locknut
    parent.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [x - halfW, rIn],
            [x - halfW, rIn + 0.011],
            [x - elemR * 0.85, rIn + 0.011],
            [x, rIn + 0.006],
            [x + elemR * 0.85, rIn + 0.011],
            [x + halfW, rIn + 0.011],
            [x + halfW, rIn],
            [x - halfW, rIn],
          ],
          52
        ),
        mats.bearingJournal
      )
    );

    // Outer raceway (cutaway-paired)
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [x - halfW, rOut],
        [x, rOut],
        [x + halfW, rOut],
      ],
      [
        [x - halfW, rOut - 0.010],
        [x, rOut - 0.006],
        [x + halfW, rOut - 0.010],
      ],
      68,
      mats.bearingJournal,
      mats.cutCap
    );

    // True Windowed Bronze Epicyclic Cage + Rolling Elements
    const cageGroup = new THREE.Group();
    cageGroup.position.set(x, 0, 0);
    const railOffset = elemR * 0.96;
    const railW = 0.0044;
    const railPts: Array<[number, number]> = [
      [-railW * 0.5, rMid - elemR * 0.42],
      [-railW * 0.5, rMid + elemR * 0.42],
      [railW * 0.5, rMid + elemR * 0.42],
      [railW * 0.5, rMid - elemR * 0.42],
      [-railW * 0.5, rMid - elemR * 0.42],
    ];
    const railGeo = createAxialLathe(railPts, 44);
    cageGroup.add(new THREE.Mesh(railGeo, mats.bearingBronze).translateX(-railOffset));
    cageGroup.add(new THREE.Mesh(railGeo, mats.bearingBronze).translateX(railOffset));

    const barLen = railOffset * 2.0 - railW * 0.5;
    const barsInst = new THREE.InstancedMesh(new THREE.BoxGeometry(barLen, elemR * 0.5, elemR * 0.28), mats.bearingBronze, count);
    const bd = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const midAng = ((i + 0.5) / count) * Math.PI * 2;
      bd.position.set(0, Math.cos(midAng) * rMid, Math.sin(midAng) * rMid);
      bd.rotation.set(midAng, 0, 0);
      bd.updateMatrix();
      barsInst.setMatrixAt(i, bd.matrix);
    }
    barsInst.instanceMatrix.needsUpdate = true;
    cageGroup.add(barsInst);

    const eGeo =
      type === 'ball'
        ? new THREE.SphereGeometry(elemR * 0.88, 12, 12)
        : new THREE.CylinderGeometry(elemR * 0.78, elemR * 0.78, barLen * 0.88, 12).rotateZ(Math.PI / 2);
    const elemsInst = new THREE.InstancedMesh(eGeo, mats.chromeRod, count);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      bd.position.set(0, Math.cos(a) * rMid, Math.sin(a) * rMid);
      bd.rotation.set(a, 0, 0);
      bd.updateMatrix();
      elemsInst.setMatrixAt(i, bd.matrix);
    }
    elemsInst.instanceMatrix.needsUpdate = true;
    cageGroup.add(elemsInst);
    parent.add(cageGroup);
    epicyclicBearings.push({ group: cageGroup, shaft, rIn, rOut });

    // Oil-jet delivery nozzle
    const jetTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0032, 0.04, 8).rotateZ(0.45), mats.goldCadmium);
    jetTube.position.set(x - halfW - 0.016, -(rMid + 0.011), 0);
    parent.add(jetTube);

    if (carbon) {
      addCutawaySolid(
        parent,
        cutawayPairs,
        [
          [x - 0.042, rIn + 0.034],
          [x - 0.028, rIn + 0.034],
        ],
        [
          [x - 0.042, rIn + 0.004],
          [x - 0.028, rIn + 0.004],
        ],
        64,
        mats.carbonSeal,
        mats.carbonSeal
      );
    }
    if (damper) {
      addCutawaySolid(
        parent,
        cutawayPairs,
        [
          [x - 0.026, rOut + 0.014],
          [x + 0.026, rOut + 0.014],
        ],
        [
          [x - 0.026, rOut + 0.004],
          [x + 0.026, rOut + 0.004],
        ],
        64,
        mats.goldCadmium,
        mats.cutCap
      );
    }
  });

  return { n1Shaft, n2Shaft, epicyclicBearings };
}
