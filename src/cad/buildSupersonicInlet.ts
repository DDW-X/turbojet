import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import {
  addBoltedFlange,
  addCutawaySolid,
  addSensorProbe,
  createBladeRing,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAxialLathe,
  createFilletedBoxGeo,
  createParametricAirfoilGeo,
  resampleProfileSpline,
} from './mathCadKernel';

export interface SupersonicInletRig {
  spikeGroup: THREE.Group;
  auxDoors: THREE.Group[];
  igvCut: THREE.InstancedMesh;
  igvFull: THREE.InstancedMesh;
  surgeFlashCone: THREE.Mesh;
}

/**
 * SAE AS755 Stations 0-2: Axisymmetric Translating-Spike Supersonic Inlet
 * - Conical Mach 3.2 Shock Spike translating axially up to 0.52 m along a central screw-jack rail
 * - Boundary-layer bleed perforations on the spike
 * - Sharp supersonic titanium cowl lip + heated anti-ice piccolo ring
 * - 8 hinged auxiliary suck-in/bypass doors (open at static/low speed, flush-closed at supersonic speed)
 * - T1/P1 pitot-static & TAT probes, radial support struts, and variable Inlet Guide Vanes (IGVs)
 */
export function buildSupersonicInlet(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): SupersonicInletRig {
  // 1. Sharp Supersonic Axisymmetric Cowl Lip & Inlet Diffuser Duct (x = -3.05 to -1.55)
  const lipOuter = resampleProfileSpline(
    [
      [-3.05, 0.482],
      [-2.96, 0.506],
      [-2.65, 0.532],
      [-2.10, 0.528],
      [-1.55, 0.500],
    ],
    48
  );
  const lipInner = resampleProfileSpline(
    [
      [-3.05, 0.476],
      [-2.92, 0.464],
      [-2.55, 0.456],
      [-2.10, 0.462],
      [-1.55, 0.452],
    ],
    48
  );
  addCutawaySolid(parent, cutawayPairs, lipOuter, lipInner, 112, mats.intakeLip, mats.cutCap, mats.titanium);

  // Heated Anti-Ice Piccolo Ring inside leading edge (x = -2.86)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-2.88, 0.492],
      [-2.84, 0.492],
    ],
    [
      [-2.88, 0.472],
      [-2.84, 0.472],
    ],
    72,
    mats.machinedAlum,
    mats.goldCadmium
  );

  // Bolted Interface Flange to LPC (x = -1.55)
  addBoltedFlange(parent, cutawayPairs, -1.55, 0.452, 0.542, 0.036, 36, mats.titaniumDark, mats);

  // 2. Central Screw-Jack Translation Rail & Fixed Centerbody Support Cylinder (x = -2.45 to -1.55)
  parent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.05, 16).rotateZ(Math.PI / 2), mats.chromeRod).translateX(-2.15)
  );
  parent.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-2.08, 0.034],
          [-2.08, 0.175],
          [-1.55, 0.190],
          [-1.55, 0.034],
        ],
        56
      ),
      mats.titaniumDark
    )
  );

  // 3. Axisymmetric Translating Mach Shock Spike / Centerbody (x_tip = -3.32 at M=0, translates +0.52m aft at M=3.2)
  const spikeGroup = new THREE.Group();
  const spikePts = resampleProfileSpline(
    [
      [-3.32, 0.003],
      [-3.00, 0.105],
      [-2.62, 0.228],
      [-2.30, 0.278],
      [-2.06, 0.256],
      [-1.92, 0.192],
    ],
    56
  );
  const spikeMesh = new THREE.Mesh(createAxialLathe(spikePts, 88), mats.titanium);
  spikeMesh.castShadow = true;
  spikeMesh.receiveShadow = true;
  spikeGroup.add(spikeMesh);

  // Inconel 718 thermal nose cone tip (high Mach stagnation heating)
  const tipPts = resampleProfileSpline(
    [
      [-3.32, 0.003],
      [-3.18, 0.048],
      [-3.04, 0.094],
    ],
    20
  );
  spikeGroup.add(new THREE.Mesh(createAxialLathe(tipPts, 64), mats.heatTemperedInconel));

  // Boundary-layer porous bleed rings on spike shoulder (x = -2.46..-2.24)
  for (let r = 0; r < 5; r++) {
    const bx = -2.46 + r * 0.052;
    const br = THREE.MathUtils.lerp(0.252, 0.279, r / 4);
    const bleedBand = new THREE.Mesh(new THREE.TorusGeometry(br, 0.0035, 6, 48).rotateY(Math.PI / 2), mats.carbonSeal);
    bleedBand.position.x = bx;
    spikeGroup.add(bleedBand);
  }
  parent.add(spikeGroup);

  // 4. 8 Hinged Auxiliary Suck-In / Bypass Doors (x = -2.08)
  const auxDoors: THREE.Group[] = [];
  const doorGeo = createFilletedBoxGeo(0.22, 0.014, 0.145, 0.003);
  for (let d = 0; d < 8; d++) {
    const th = (d / 8) * Math.PI * 2 + 0.2;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 20 && deg < 126) continue; // Keep cutaway window clear
    const holder = new THREE.Group();
    holder.rotation.x = th;
    const pivot = new THREE.Group();
    pivot.position.set(-2.18, 0.515, 0);
    pivot.add(new THREE.Mesh(doorGeo, mats.machinedAlum).translateX(0.11));
    holder.add(pivot);
    parent.add(holder);
    auxDoors.push(pivot);
  }

  // 5. 6 Radial Supersonic Inlet Support Struts (x = -1.78)
  const strutGeo = createParametricAirfoilGeo({
    span: 0.272,
    chordRoot: 0.16,
    chordTip: 0.15,
    thicknessRoot: 0.018,
    thicknessTip: 0.016,
    twistRoot: 0,
    twistTip: 0,
    isDcaSupersonic: true,
    spanSegs: 6,
    chordSegs: 5,
  });
  const strutCut = createBladeRing({ count: 6, hubR: 0.184, bladeGeo: strutGeo, material: mats.titaniumDark, xPos: -1.78, cutawayOnly: true });
  const strutFull = createBladeRing({ count: 6, hubR: 0.184, bladeGeo: strutGeo, material: mats.titaniumDark, xPos: -1.78, cutawayOnly: false });
  parent.add(strutCut, strutFull);
  cutawayPairs.push({ cut: strutCut, full: strutFull });

  // 6. T1/P1 Pitot-Static & TAT Probes at 11 o'clock
  addSensorProbe(parent, -2.52, 0.53, THREE.MathUtils.degToRad(-24), mats, 0.09, mats.chromeRod);
  addSensorProbe(parent, -2.38, 0.53, THREE.MathUtils.degToRad(-12), mats, 0.08, mats.goldCadmium);

  // 7. Variable Inlet Guide Vanes (IGV, x = -1.60)
  const igvGeo = createParametricAirfoilGeo({
    span: 0.258,
    chordRoot: 0.068,
    chordTip: 0.064,
    thicknessRoot: 0.008,
    thicknessTip: 0.006,
    twistRoot: -0.22,
    twistTip: -0.34,
    isDcaSupersonic: true,
    spanSegs: 6,
    chordSegs: 5,
  });
  const igvCut = createBladeRing({ count: 28, hubR: 0.190, bladeGeo: igvGeo, material: mats.machinedAlum, xPos: -1.60, cutawayOnly: true });
  const igvFull = createBladeRing({ count: 28, hubR: 0.190, bladeGeo: igvGeo, material: mats.machinedAlum, xPos: -1.60, cutawayOnly: false });
  parent.add(igvCut, igvFull);
  cutawayPairs.push({ cut: igvCut, full: igvFull });

  // 8. Compressor Surge Back-Flash Cone
  const surgeGeo = new THREE.ConeGeometry(0.46, 1.65, 24, 1, true).rotateZ(Math.PI / 2).translate(-2.95, 0, 0);
  const surgeFlashCone = new THREE.Mesh(
    surgeGeo,
    new THREE.MeshBasicMaterial({
      color: 0xff7b22,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  surgeFlashCone.userData.excludeFromFit = true;
  parent.add(surgeFlashCone);

  return { spikeGroup, auxDoors, igvCut, igvFull, surgeFlashCone };
}
