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
function createVGutterRingGeo(xApex: number, rCenter: number, depth: number, halfSpan: number, wallT = 0.0085): THREE.BufferGeometry {
  const pts: ProfilePoint2D[] = [
    [xApex, rCenter],
    [xApex + depth, rCenter + halfSpan],
    [xApex + depth, rCenter + halfSpan - wallT],
    [xApex + wallT * 1.65, rCenter],
    [xApex + depth, rCenter - halfSpan + wallT],
    [xApex + depth, rCenter - halfSpan],
    [xApex, rCenter],
  ];
  return createAxialLathe(pts, 72);
}

/**
 * SAE AS755 Stations 5-7: Heavy Thick-Wall 5-Zone Screech-Lined Afterburner / Reheat Augmenter
 * - TRUE thick-walled cutaway solid exhaust diffuser tailcone with 3 internal acoustic baffle bulkheads & cooling duct
 * - 8 heat-shielded deswirl load struts seated cleanly into inner & outer rings
 * - 3 TRUE thick-walled (8.5mm) V-channel concentric flameholder rings + 6 radial V-channel gutters + bolted gussets
 * - 18 multi-part radial fuel spraybars (bolted flange, check valve, hex B-nut, braided pigtail) + 3 zone manifold rings + ABFCU
 * - Thick double-wall perforated corrugated acoustic screech liner (18mm wall) on 24 radial cooling-air standoff clips
 */
export function buildAfterburner(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[],
  abFire: AfterburnerFireBundle,
  fuelSpray: FuelSprayShaderSet,
  sparkRigs: SparkArcEntry[]
): AfterburnerRig {
  // 1. Thick-Walled Cutaway Solid Exhaust Diffuser Tailcone (x = 1.56 to 2.04) with Internal Acoustic Baffle Bulkheads!
  const coneOuter = resampleProfileSpline(
    [
      [1.56, 0.222],
      [1.72, 0.196],
      [1.88, 0.124],
      [1.98, 0.054],
      [2.04, 0.012],
    ],
    44
  );
  const coneInner = resampleProfileSpline(
    [
      [1.56, 0.198],
      [1.72, 0.172],
      [1.88, 0.102],
      [1.98, 0.034],
      [2.04, 0.004],
    ],
    44
  );
  addCutawaySolid(parent, cutawayPairs, coneOuter, coneInner, 76, mats.abScreechLinerHot, mats.cutCap, mats.titaniumDark);

  // 3 Internal Structural Acoustic Baffle Bulkheads + Central Cooling-Air Supply Duct inside Tailcone
  [
    { x: 1.64, r: 0.184 },
    { x: 1.78, r: 0.146 },
    { x: 1.90, r: 0.092 },
  ].forEach((b) => {
    parent.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [b.x - 0.008, 0.022],
            [b.x - 0.008, b.r],
            [b.x + 0.008, b.r],
            [b.x + 0.008, 0.022],
            [b.x - 0.008, 0.022],
          ],
          44
        ),
        mats.titaniumDark
      )
    );
  });
  parent.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.016, 0.42, 16).rotateZ(Math.PI / 2), mats.machinedAlum).translateX(1.77));

  // Diffuser bullet stiffening ring
  parent.add(new THREE.Mesh(new THREE.TorusGeometry(0.198, 0.009, 8, 48).rotateY(Math.PI / 2), mats.heatTemperedInconel).translateX(1.72));

  // 8 Heat-Shielded Deswirl Load Struts Seated Cleanly Between Tailcone & Outer Duct
  const strutGeo = createParametricAirfoilGeo({
    span: 0.244,
    chordRoot: 0.140,
    chordTip: 0.146,
    thicknessRoot: 0.026,
    thicknessTip: 0.022,
    twistRoot: -0.18,
    twistTip: -0.06,
    withRootPlatform: true,
    withTipShroud: true,
    spanSegs: 6,
    chordSegs: 5,
  });
  const sCut = createBladeRing({ count: 8, hubR: 0.210, bladeGeo: strutGeo, material: mats.heatTemperedInconel, xPos: 1.66, cutawayOnly: true });
  const sFull = createBladeRing({ count: 8, hubR: 0.210, bladeGeo: strutGeo, material: mats.heatTemperedInconel, xPos: 1.66, cutawayOnly: false });
  parent.add(sCut, sFull);
  cutawayPairs.push({ cut: sCut, full: sFull });

  // 2. Heavy Thick-Walled Outer Augmenter Duct (36mm wall) + Dimpled Thermal Blanket + 4 Stiffening Rings + Thick Screech Liner
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.56, 0.492],
      [2.76, 0.492],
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
      [1.64, 0.502],
      [2.68, 0.502],
    ],
    [
      [1.64, 0.492],
      [2.68, 0.492],
    ],
    88,
    mats.dimpledBlanket,
    mats.cutCap
  );
  // 4 Heavy External Structural Stiffening Rings along Augmenter Duct
  [1.72, 2.04, 2.36, 2.64].forEach((rx) => {
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [rx - 0.016, 0.524],
        [rx + 0.016, 0.524],
      ],
      [
        [rx - 0.016, 0.500],
        [rx + 0.016, 0.500],
      ],
      80,
      mats.titaniumDark,
      mats.cutCap
    );
  });

  // Thick Floating Perforated Corrugated Acoustic Screech Liner (18mm wall, cooling annulus between r=0.446 and r=0.456)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.76, 0.446],
      [2.74, 0.446],
    ],
    [
      [1.76, 0.428],
      [2.74, 0.428],
    ],
    92,
    mats.abScreechLinerHot,
    mats.cutCap
  );
  // 24 Radial Cooling-Air Standoff Clips supporting the screech liner inside the outer duct
  const clipGeo = createFilletedBoxGeo(0.036, 0.020, 0.016, 0.002);
  [1.92, 2.28, 2.60].forEach((cx) => {
    for (let i = 0; i < 8; i++) {
      const th = (i / 8) * Math.PI * 2;
      const deg = THREE.MathUtils.radToDeg(th);
      if (deg > 18 && deg < 128) continue;
      const clip = new THREE.Mesh(clipGeo, mats.machinedAlum);
      clip.position.set(cx, Math.cos(th) * 0.452, Math.sin(th) * 0.452);
      clip.rotation.x = th;
      parent.add(clip);
    }
  });

  addBoltedFlange(parent, cutawayPairs, 2.76, 0.428, 0.538, 0.042, 42, mats.heatTemperedInconel, mats);

  // 3. Three TRUE Thick-Walled (8.5mm) V-Channel Concentric Flameholder Rings + 6 Radial V-Gutters + Expansion Collars
  const vGutterGrp = new THREE.Group();
  [
    { r: 0.155, x: 1.98, depth: 0.048, halfSpan: 0.024 },
    { r: 0.268, x: 1.95, depth: 0.056, halfSpan: 0.028 },
    { r: 0.370, x: 1.92, depth: 0.060, halfSpan: 0.030 },
  ].forEach((ring) => {
    vGutterGrp.add(new THREE.Mesh(createVGutterRingGeo(ring.x, ring.r, ring.depth, ring.halfSpan, 0.0085), mats.abVGutterHot));
  });

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const radGutter = new THREE.Mesh(createFilletedBoxGeo(0.056, 0.31, 0.026, 0.004), mats.abVGutterHot);
    radGutter.position.set(1.96, Math.cos(a) * 0.285, Math.sin(a) * 0.285);
    radGutter.rotation.x = a;
    vGutterGrp.add(radGutter);

    // Thermal expansion mounting collar on outer liner wall
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.020, 0.038, 12), mats.titaniumDark);
    collar.position.set(1.96, Math.cos(a) * 0.436, Math.sin(a) * 0.436);
    collar.rotation.x = a;
    vGutterGrp.add(collar);
  }
  parent.add(vGutterGrp);

  // 4. 18 Multi-Part Radial Fuel Spraybars (Flange, Check Valve, Hex B-Nut, Braided Pigtail) + 3 High-Pressure Manifold Rings
  const sprayBarGeo = new THREE.CylinderGeometry(0.0072, 0.0052, 0.32, 10);
  const sprayFlangeGeo = createFilletedBoxGeo(0.032, 0.014, 0.040, 0.003);
  const checkValveGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.030, 6);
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
      unit.position.set(1.84, cy * 0.494, cz * 0.494);
      unit.rotation.x = th;
      unit.add(new THREE.Mesh(sprayBarGeo, mats.machinedAlum).translateY(-0.185));
      unit.add(new THREE.Mesh(sprayFlangeGeo, mats.titaniumDark).translateY(0.008));
      unit.add(new THREE.Mesh(checkValveGeo, mats.goldCadmium).translateY(0.028));
      parent.add(unit);

      const pCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(zoneRingX, cy * 0.534, cz * 0.534),
        new THREE.Vector3((zoneRingX + 1.84) * 0.5, cy * 0.550, cz * 0.550),
        new THREE.Vector3(1.84, cy * 0.522, cz * 0.522),
      ]);
      parent.add(new THREE.Mesh(new THREE.TubeGeometry(pCurve, 8, 0.0048, 6, false), mats.braidedStainless));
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
        [mx - 0.013, 0.538],
        [mx + 0.013, 0.538],
      ],
      [
        [mx - 0.013, 0.514],
        [mx + 0.013, 0.514],
      ],
      80,
      idx === 1 ? mats.goldCadmium : mats.braidedStainless,
      mats.cutCap
    );
  });

  // Afterburner Fuel Control Unit (ABFCU) + Pressurizing & Dump Valve Block + Feeder Pipes
  const abValve = new THREE.Group();
  abValve.position.set(1.84, -0.575, -0.15);
  abValve.add(new THREE.Mesh(createFilletedBoxGeo(0.26, 0.105, 0.14, 0.012), mats.titaniumDark));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.080, 14), mats.anodizedRed).translateX(-0.070).translateY(-0.060));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.075, 14), mats.anodizedBlue).translateX(0.0).translateY(-0.060));
  abValve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.070, 14), mats.goldCadmium).translateX(0.070).translateY(-0.060));
  parent.add(abValve);

  addPipeWithFittings(
    parent,
    [
      [1.84, -0.57, -0.10],
      [1.84, -0.54, -0.02],
      [1.76, -0.53, 0.04],
    ],
    0.011,
    mats.braidedStainless,
    mats
  );

  // 5. Dedicated Afterburner Catalytic / Spark Torch Igniter (x = 1.92, 136 deg hero cutaway edge)
  createSparkIgniterAssembly(1.92, THREE.MathUtils.degToRad(136), 0.492, parent, mats, sparkRigs, true);

  // 6. 40-Step Volumetric Multi-Zone Reheat Flame Proxy Volume (x = 1.96..2.84)
  const volOut: Array<[number, number]> = [
    [1.96, 0.422],
    [2.84, 0.422],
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
