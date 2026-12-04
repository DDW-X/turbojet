import * as THREE from 'three';
import { CUT_ARC, CUT_START, FULL_ARC } from '../config/constants';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { AfterburnerFireBundle } from '../shaders/afterburnerFireShader';
import type { FuelSprayShaderSet } from '../shaders/fuelSprayShader';
import { createSparkIgniterAssembly, type SparkArcEntry } from '../effects/SparkPlasmaRig';
import {
  addBoltedFlange,
  addCutawaySolid,
  addPipeWithFittings,
  createBladeRing,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAxialLathe,
  createFilletedBoxGeo,
  createParametricAirfoilGeo,
  createSmoothSolidCutawayRevolve,
  resampleProfileSpline,
  type ProfilePoint2D,
} from './mathCadKernel';

export interface AfterburnerRig {
  volCut: THREE.Group;
  volFull: THREE.Group;
  spraySheetInst: THREE.InstancedMesh;
}

/**
 * Generates a true thick-walled aerodynamic V-Channel flameholder cross-section
 * (apex facing upstream -X, open V-cavity facing downstream +X to stabilize recirculation flames).
 */
function createVGutterRingGeo(xApex: number, rCenter: number, depth: number, halfSpan: number, wallT = 0.005): THREE.BufferGeometry {
  const pts: ProfilePoint2D[] = [
    [xApex, rCenter],
    [xApex + depth, rCenter + halfSpan],
    [xApex + depth, rCenter + halfSpan - wallT],
    [xApex + wallT * 1.6, rCenter],
    [xApex + depth, rCenter - halfSpan + wallT],
    [xApex + depth, rCenter - halfSpan],
    [xApex, rCenter],
  ];
  return createAxialLathe(pts, 72);
}

/**
 * SAE AS755 Stations 5-7: High-Density 5-Zone Screech-Lined Afterburner / Reheat Augmenter (J79 / J58 / Olympus 593 Class)
 * - Perforated acoustic exhaust diffuser tailcone & 8 heat-shielded deswirl load struts
 * - 3 TRUE thick-walled V-channel cross-section concentric flameholder rings + 6 radial V-channel gutters + 6 support struts
 * - 18 multi-part radial fuel spraybars (bolted flange, check valve, hex B-nut, braided pigtail)
 * - 3 external circumferential high-pressure reheat fuel manifold rings (Pilot, Main-1, Main-2) + ABFCU & dump valve
 * - Double-wall perforated corrugated acoustic screech liner on 24 radial cooling-air standoff clips
 * - 4 external structural stiffening rings on thermal-blanket-wrapped augmenter duct + AB torch igniter
 */
export function buildAfterburner(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[],
  abFire: AfterburnerFireBundle,
  fuelSpray: FuelSprayShaderSet,
  sparkRigs: SparkArcEntry[]
): AfterburnerRig {
  // 1. Perforated Acoustic Exhaust Diffuser Tailcone (x = 1.56 to 2.04) & 8 Heat-Shielded Deswirl Struts
  const conePts = resampleProfileSpline(
    [
      [1.56, 0.218],
      [1.72, 0.192],
      [1.88, 0.120],
      [1.98, 0.048],
      [2.04, 0.008],
    ],
    44
  );
  parent.add(new THREE.Mesh(createAxialLathe(conePts, 72), mats.abScreechLinerHot));
  // Diffuser bullet stiffening ring
  parent.add(new THREE.Mesh(new THREE.TorusGeometry(0.192, 0.008, 8, 48).rotateY(Math.PI / 2), mats.heatTemperedInconel).translateX(1.72));

  const strutGeo = createParametricAirfoilGeo({
    span: 0.226,
    chordRoot: 0.135,
    chordTip: 0.140,
    thicknessRoot: 0.024,
    thicknessTip: 0.020,
    twistRoot: -0.18,
    twistTip: -0.06,
    spanSegs: 6,
    chordSegs: 5,
  });
  const sCut = createBladeRing({ count: 8, hubR: 0.212, bladeGeo: strutGeo, material: mats.heatTemperedInconel, xPos: 1.66, cutawayOnly: true });
  const sFull = createBladeRing({ count: 8, hubR: 0.212, bladeGeo: strutGeo, material: mats.heatTemperedInconel, xPos: 1.66, cutawayOnly: false });
  parent.add(sCut, sFull);
  cutawayPairs.push({ cut: sCut, full: sFull });

  // 2. Thick-Walled Outer Augmenter Duct + Dimpled Thermal Blanket + 4 Stiffening Rings + Double-Wall Screech Liner
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.56, 0.486],
      [2.76, 0.486],
    ],
    [
      [1.56, 0.456],
      [2.76, 0.456],
    ],
    96,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.64, 0.494],
      [2.68, 0.494],
    ],
    [
      [1.64, 0.486],
      [2.68, 0.486],
    ],
    88,
    mats.dimpledBlanket,
    mats.cutCap
  );
  // 4 External Structural Stiffening Rings along Augmenter Duct
  [1.72, 2.04, 2.36, 2.64].forEach((rx) => {
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [rx - 0.014, 0.514],
        [rx + 0.014, 0.514],
      ],
      [
        [rx - 0.014, 0.492],
        [rx + 0.014, 0.492],
      ],
      80,
      mats.titaniumDark,
      mats.cutCap
    );
  });

  // Floating Perforated Corrugated Acoustic Screech Liner (cooling annulus between r=0.444 and r=0.456)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.76, 0.444],
      [2.74, 0.444],
    ],
    [
      [1.76, 0.434],
      [2.74, 0.434],
    ],
    92,
    mats.abScreechLinerHot,
    mats.cutCap
  );
  // 24 Radial Cooling-Air Standoff Clips supporting the screech liner inside the outer duct
  const clipGeo = createFilletedBoxGeo(0.032, 0.016, 0.014, 0.002);
  [1.92, 2.28, 2.60].forEach((cx) => {
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * Math.PI * 2;
      const deg = THREE.MathUtils.radToDeg(th);
      if (deg > 18 && deg < 128) continue;
      const clip = new THREE.Mesh(clipGeo, mats.machinedAlum);
      clip.position.set(cx, Math.cos(th) * 0.450, Math.sin(th) * 0.450);
      clip.rotation.x = th;
      parent.add(clip);
    }
  });

  addBoltedFlange(parent, cutawayPairs, 2.76, 0.434, 0.530, 0.038, 40, mats.heatTemperedInconel, mats);

  // 3. Three TRUE V-Channel Cross-Section Concentric Flameholder Rings + 6 Radial V-Gutters + 6 Support Struts
  const vGutterGrp = new THREE.Group();
  [
    { r: 0.155, x: 1.98, depth: 0.044, halfSpan: 0.022 },
    { r: 0.268, x: 1.95, depth: 0.052, halfSpan: 0.026 },
    { r: 0.372, x: 1.92, depth: 0.056, halfSpan: 0.028 },
  ].forEach((ring) => {
    vGutterGrp.add(new THREE.Mesh(createVGutterRingGeo(ring.x, ring.r, ring.depth, ring.halfSpan, 0.0055), mats.abVGutterHot));
  });

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const radGutter = new THREE.Mesh(createFilletedBoxGeo(0.050, 0.30, 0.022, 0.003), mats.abVGutterHot);
    radGutter.position.set(1.96, Math.cos(a) * 0.285, Math.sin(a) * 0.285);
    radGutter.rotation.x = a;
    vGutterGrp.add(radGutter);

    // Thermal expansion mounting collar on outer liner wall
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.032, 10), mats.titaniumDark);
    collar.position.set(1.96, Math.cos(a) * 0.436, Math.sin(a) * 0.436);
    collar.rotation.x = a;
    vGutterGrp.add(collar);
  }
  parent.add(vGutterGrp);

  // 4. 18 Multi-Part Radial Fuel Spraybars (Flange, Check Valve, Hex B-Nut, Braided Pigtail) + 3 High-Pressure Manifold Rings
  const sprayBarGeo = new THREE.CylinderGeometry(0.0062, 0.0046, 0.31, 10);
  const sprayFlangeGeo = createFilletedBoxGeo(0.028, 0.010, 0.036, 0.003);
  const checkValveGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.026, 6);
  const spraySheetGeo = new THREE.PlaneGeometry(0.15, 0.28).translate(0.075, 0, 0);
  const spraySheetInst = new THREE.InstancedMesh(spraySheetGeo, fuelSpray.abSpraySheetMat, 18);
  spraySheetInst.userData.excludeFromFit = true;
  const sd = new THREE.Object3D();

  for (let i = 0; i < 18; i++) {
    const th = (i / 18) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    const zoneRingX = i % 3 === 0 ? 1.76 : i % 3 === 1 ? 1.84 : 1.92;

    if (!(deg > 20 && deg < 126)) {
      const unit = new THREE.Group();
      unit.position.set(1.84, cy * 0.486, cz * 0.486);
      unit.rotation.x = th;
      unit.add(new THREE.Mesh(sprayBarGeo, mats.machinedAlum).translateY(-0.18));
      unit.add(new THREE.Mesh(sprayFlangeGeo, mats.titaniumDark).translateY(0.006));
      unit.add(new THREE.Mesh(checkValveGeo, mats.goldCadmium).translateY(0.024));
      parent.add(unit);

      // Braided stainless pigtail connecting check valve to its assigned zone manifold ring
      const pCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(zoneRingX, cy * 0.526, cz * 0.526),
        new THREE.Vector3((zoneRingX + 1.84) * 0.5, cy * 0.542, cz * 0.542),
        new THREE.Vector3(1.84, cy * 0.514, cz * 0.514),
      ]);
      parent.add(new THREE.Mesh(new THREE.TubeGeometry(pCurve, 8, 0.0042, 6, false), mats.braidedStainless));
    }

    sd.position.set(1.85, cy * 0.28, cz * 0.28);
    sd.rotation.set(th, 0, 0);
    sd.updateMatrix();
    spraySheetInst.setMatrixAt(i, sd.matrix);
  }
  spraySheetInst.instanceMatrix.needsUpdate = true;
  parent.add(spraySheetInst);

  // 3 External Circumferential Reheat Fuel Manifold Rings (Pilot, Main-1, Main-2)
  [1.76, 1.84, 1.92].forEach((mx, idx) => {
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [mx - 0.012, 0.530],
        [mx + 0.012, 0.530],
      ],
      [
        [mx - 0.012, 0.508],
        [mx + 0.012, 0.508],
      ],
      80,
      idx === 1 ? mats.goldCadmium : mats.braidedStainless,
      mats.cutCap
    );
  });

  // Afterburner Fuel Control Unit (ABFCU) + Pressurizing & Dump Valve Block + Feeder Pipes
  const abValve = new THREE.Group();
  abValve.position.set(1.84, -0.565, -0.15);
  abValve.add(new THREE.Mesh(createFilletedBoxGeo(0.24, 0.095, 0.13, 0.012), mats.titaniumDark));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.075, 14), mats.anodizedRed).translateX(-0.065).translateY(-0.055));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.070, 14), mats.anodizedBlue).translateX(0.0).translateY(-0.055));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.065, 14), mats.goldCadmium).translateX(0.065).translateY(-0.055));
  parent.add(abValve);

  addPipeWithFittings(
    parent,
    [
      [1.84, -0.56, -0.10],
      [1.84, -0.53, -0.02],
      [1.76, -0.52, 0.04],
    ],
    0.010,
    mats.braidedStainless,
    mats
  );

  // 5. Dedicated Afterburner Catalytic / Spark Torch Igniter (x = 1.92, 136 deg hero cutaway edge)
  createSparkIgniterAssembly(1.92, THREE.MathUtils.degToRad(136), 0.486, parent, mats, sparkRigs, true);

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
