import * as THREE from 'three';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { AfterburnerFireBundle } from '../shaders/afterburnerFireShader';
import type { FuelSprayShaderSet } from '../shaders/fuelSprayShader';
import { createSparkIgniterAssembly, type SparkArcEntry } from '../effects/SparkPlasmaRig';
import {
  addBoltedFlange,
  addCutawaySolid,
  createBladeRing,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAxialLathe,
  createFilletedBoxGeo,
  createParametricAirfoilGeo,
  createSmoothSolidCutawayRevolve,
  resampleProfileSpline,
} from './mathCadKernel';

export interface AfterburnerRig {
  volCut: THREE.Group;
  volFull: THREE.Group;
  spraySheetInst: THREE.InstancedMesh;
}

/**
 * SAE AS755 Stations 5-7: Full-Length 5-Zone Screech-Lined Afterburner / Reheat Augmenter
 * - Central exhaust diffuser tailcone & 8 deswirl load struts
 * - 3 concentric V-gutter flameholder rings + radial V-gutter stabilizers (Planck incandescence)
 * - 18 radial multi-zone fuel spraybars fed by 3 external circumferential high-pressure manifold rings
 * - Dedicated Afterburner Torch Spark Igniter firing 3D plasma sparks into Zone 1
 * - Perforated corrugated Acoustic Screech Liner inside dimpled thermal-blanket-wrapped Ti/Inconel duct
 * - 40-step volumetric multi-zone reheat flame proxy
 */
export function buildAfterburner(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[],
  abFire: AfterburnerFireBundle,
  fuelSpray: FuelSprayShaderSet,
  sparkRigs: SparkArcEntry[]
): AfterburnerRig {
  // 1. Central Exhaust Diffuser Tailcone (x = 1.56 to 2.02) & 8 Deswirl Load Struts
  const conePts = resampleProfileSpline(
    [
      [1.56, 0.218],
      [1.72, 0.190],
      [1.88, 0.118],
      [1.98, 0.045],
      [2.04, 0.008],
    ],
    40
  );
  parent.add(new THREE.Mesh(createAxialLathe(conePts, 72), mats.abVGutterHot));

  const strutGeo = createParametricAirfoilGeo({
    span: 0.224,
    chordRoot: 0.13,
    chordTip: 0.135,
    thicknessRoot: 0.022,
    thicknessTip: 0.018,
    twistRoot: -0.18,
    twistTip: -0.06,
    spanSegs: 5,
    chordSegs: 5,
  });
  const sCut = createBladeRing({ count: 8, hubR: 0.212, bladeGeo: strutGeo, material: mats.heatTemperedInconel, xPos: 1.66, cutawayOnly: true });
  const sFull = createBladeRing({ count: 8, hubR: 0.212, bladeGeo: strutGeo, material: mats.heatTemperedInconel, xPos: 1.66, cutawayOnly: false });
  parent.add(sCut, sFull);
  cutawayPairs.push({ cut: sCut, full: sFull });

  // 2. Outer Augmenter Duct + Dimpled Thermal Blanket + Inner Perforated Acoustic Screech Liner (x = 1.56 to 2.76)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.56, 0.484],
      [2.76, 0.484],
    ],
    [
      [1.56, 0.456],
      [2.76, 0.456],
    ],
    96,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  // External dimpled thermal insulation blanket wrap
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.64, 0.492],
      [2.68, 0.492],
    ],
    [
      [1.64, 0.484],
      [2.68, 0.484],
    ],
    88,
    mats.dimpledBlanket,
    mats.cutCap
  );
  // Inner perforated corrugated acoustic screech liner (floating cooling annulus)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.76, 0.444],
      [2.74, 0.444],
    ],
    [
      [1.76, 0.435],
      [2.74, 0.435],
    ],
    92,
    mats.abScreechLinerHot,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 2.76, 0.435, 0.526, 0.036, 38, mats.heatTemperedInconel, mats);

  // 3. Three Concentric V-Gutter Flameholder Rings (r = 0.16, 0.27, 0.37 at x = 1.96) + 6 Radial V-Gutter Stabilizers
  const vGutterGrp = new THREE.Group();
  [
    { r: 0.16, x: 1.98, tube: 0.015 },
    { r: 0.27, x: 1.96, tube: 0.018 },
    { r: 0.37, x: 1.94, tube: 0.020 },
  ].forEach((ring) => {
    // Triangular V-profile torus (3 radial segments creates an authentic V-gutter cross-section!)
    const vRing = new THREE.Mesh(
      new THREE.TorusGeometry(ring.r, ring.tube, 3, 48).rotateY(Math.PI / 2),
      mats.abVGutterHot
    );
    vRing.position.x = ring.x;
    vGutterGrp.add(vRing);
  });

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const radGutter = new THREE.Mesh(createFilletedBoxGeo(0.036, 0.28, 0.018, 0.003), mats.abVGutterHot);
    radGutter.position.set(1.96, Math.cos(a) * 0.29, Math.sin(a) * 0.29);
    radGutter.rotation.x = a;
    vGutterGrp.add(radGutter);
  }
  parent.add(vGutterGrp);

  // 4. 18 Radial Multi-Zone Reheat Fuel Spraybars (x = 1.84) + 3 External High-Pressure Manifold Rings + Fuel Valves
  const sprayBarGeo = new THREE.CylinderGeometry(0.0055, 0.0045, 0.29, 8);
  const spraySheetGeo = new THREE.PlaneGeometry(0.14, 0.26).translate(0.07, 0, 0);
  const spraySheetInst = new THREE.InstancedMesh(spraySheetGeo, fuelSpray.abSpraySheetMat, 18);
  spraySheetInst.userData.excludeFromFit = true;
  const sd = new THREE.Object3D();

  for (let i = 0; i < 18; i++) {
    const th = (i / 18) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    if (!(deg > 22 && deg < 124)) {
      const bar = new THREE.Mesh(sprayBarGeo, mats.machinedAlum);
      bar.position.set(1.84, cy * 0.30, cz * 0.30);
      bar.rotation.x = th;
      parent.add(bar);
    }
    sd.position.set(1.85, cy * 0.28, cz * 0.28);
    sd.rotation.set(th, 0, 0);
    sd.updateMatrix();
    spraySheetInst.setMatrixAt(i, sd.matrix);
  }
  spraySheetInst.instanceMatrix.needsUpdate = true;
  parent.add(spraySheetInst);

  // 3 External Circumferential Reheat Fuel Manifold Rings (Zones 1-2, 3-4, 5)
  [1.76, 1.84, 1.92].forEach((mx, idx) => {
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [mx - 0.011, 0.526],
        [mx + 0.011, 0.526],
      ],
      [
        [mx - 0.011, 0.506],
        [mx + 0.011, 0.506],
      ],
      76,
      idx === 1 ? mats.goldCadmium : mats.braidedStainless,
      mats.cutCap
    );
  });

  // Modulating Augmenter Fuel Control Valve Block (bottom-rear)
  const abValve = new THREE.Group();
  abValve.position.set(1.84, -0.545, -0.14);
  abValve.add(new THREE.Mesh(createFilletedBoxGeo(0.20, 0.085, 0.11, 0.010), mats.titaniumDark));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 12), mats.anodizedRed).translateX(-0.05).translateY(-0.05));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 12), mats.anodizedBlue).translateX(0.05).translateY(-0.05));
  parent.add(abValve);

  // 5. Dedicated Afterburner Torch / Catalytic Spark Igniter (x = 1.92, 136 deg hero cutaway edge)
  createSparkIgniterAssembly(1.92, THREE.MathUtils.degToRad(136), 0.484, parent, mats, sparkRigs, true);

  // 6. 40-Step Volumetric Multi-Zone Reheat Flame Proxy Volume (x = 1.96..2.84)
  const volOut: Array<[number, number]> = [
    [1.96, 0.426],
    [2.84, 0.426],
  ];
  const volIn: Array<[number, number]> = [
    [1.96, 0.012],
    [2.84, 0.012],
  ];
  const volCut = createSmoothSolidCutawayRevolve(volOut, volIn, CUT_START, CUT_ARC, 60, abFire.material, abFire.material, abFire.material);
  const volFull = createSmoothSolidCutawayRevolve(volOut, volIn, 0, FULL_ARC, 68, abFire.material, abFire.material, abFire.material);
  [volCut, volFull].forEach((v) =>
    v.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.renderOrder = 5;
        o.castShadow = false;
        o.receiveShadow = false;
        o.userData.excludeFromFit = true;
      }
    })
  );
  parent.add(volCut, volFull);
  cutawayPairs.push({ cut: volCut, full: volFull });

  return { volCut, volFull, spraySheetInst };
}
