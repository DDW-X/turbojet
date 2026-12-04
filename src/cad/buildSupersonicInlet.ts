import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import {
  addBoltedFlange,
  addCutawaySolid,
  addPipeWithFittings,
  addSensorProbe,
  createBladeRing,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAxialLathe,
  createExactInvoluteGearGeo,
  createFilletedBoxGeo,
  createParametricAirfoilGeo,
  resampleProfileSpline,
} from './mathCadKernel';

export interface SupersonicInletRig {
  spikeGroup: THREE.Group;
  auxDoors: THREE.Group[];
  fwdBypassDoors: THREE.Group[];
  igvCut: THREE.InstancedMesh;
  igvFull: THREE.InstancedMesh;
  igvUnisonRing: THREE.Mesh;
  surgeFlashCone: THREE.Mesh;
}

/**
 * SAE AS755 Stations 0-2: Heavy Thick-Wall Axisymmetric Translating-Spike Supersonic Inlet (J58 / Mirage Class)
 * - Heavy double-wall cowl lip & diffuser duct (24-68mm solid wall thickness, zero paper-thin edges)
 * - Solid double-wall conical Mach 3.2 shock spike with internal drive gearbox, twin hydraulic screwjacks, acme threads & LVDTs
 * - 7 porous shock-trap bleed bands + internal bleed plenum + 8 forward bypass doors (with external sync torque ring)
 * - 8 aft tertiary suck-in doors with recessed frames, hinges & hydraulic pushrods
 * - 4 external stiffening rings, 12 axial stringers, forged top forward airframe mounting yoke saddle,
 *   and 28 Variable IGV vanes cleanly seated into inner & outer retention rings with external trunnion pins & unison ring
 */
export function buildSupersonicInlet(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): SupersonicInletRig {
  // 1. Heavy Thick-Walled Supersonic Axisymmetric Cowl Lip & Diffuser Duct (x = -3.05 to -1.55)
  const lipOuter = resampleProfileSpline(
    [
      [-3.05, 0.494],
      [-2.92, 0.520],
      [-2.62, 0.546],
      [-2.10, 0.538],
      [-1.55, 0.504],
    ],
    56
  );
  const lipInner = resampleProfileSpline(
    [
      [-3.05, 0.474],
      [-2.90, 0.464],
      [-2.54, 0.454],
      [-2.10, 0.462],
      [-1.55, 0.452],
    ],
    56
  );
  const cowlPair = addCutawaySolid(parent, cutawayPairs, lipOuter, lipInner, 116, mats.intakeLip, mats.cutCap, mats.titanium);

  // 4 Heavy External Circumferential Structural Stiffening Rings on Inlet Casing
  [-2.80, -2.44, -2.04, -1.72].forEach((rx) => {
    const rBase = THREE.MathUtils.lerp(0.526, 0.518, (rx + 2.80) / 1.08);
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [rx - 0.016, rBase + 0.028],
        [rx + 0.016, rBase + 0.028],
      ],
      [
        [rx - 0.016, rBase],
        [rx + 0.016, rBase],
      ],
      84,
      mats.titaniumDark,
      mats.cutCap
    );
  });

  // 12 Axial External Stiffening Stringer Ribs
  const ribGeo = createFilletedBoxGeo(1.22, 0.022, 0.018, 0.004);
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * Math.PI * 2 + 0.12;
    const deg = THREE.MathUtils.radToDeg(th);
    const ribFull = new THREE.Mesh(ribGeo, mats.titaniumDark);
    ribFull.position.set(-2.22, Math.cos(th) * 0.544, Math.sin(th) * 0.544);
    ribFull.rotation.x = th;
    cowlPair.full.add(ribFull);
    if (!(deg > 16 && deg < 129)) cowlPair.cut.add(ribFull.clone());
  }

  // Forward Forged Titanium Airframe Thrust-Mount Yoke Saddle on top of Inlet Casing (12 o'clock, x = -1.72)
  const mountYoke = new THREE.Group();
  mountYoke.position.set(-1.72, 0.568, 0);
  mountYoke.add(new THREE.Mesh(createFilletedBoxGeo(0.14, 0.068, 0.18, 0.010), mats.titaniumDark));
  [-0.056, 0.056].forEach((zEar) => {
    mountYoke.add(new THREE.Mesh(createFilletedBoxGeo(0.088, 0.072, 0.026, 0.006), mats.titanium).translateY(0.044).translateZ(zEar));
  });
  mountYoke.add(new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.16, 14).rotateX(Math.PI / 2), mats.goldCadmium).translateY(0.052));
  parent.add(mountYoke);

  // Heated Anti-Ice Piccolo Ring inside hollow leading edge (x = -2.88) + Anti-Ice Supply Line
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-2.90, 0.502],
      [-2.85, 0.502],
    ],
    [
      [-2.90, 0.474],
      [-2.85, 0.474],
    ],
    76,
    mats.machinedAlum,
    mats.goldCadmium
  );
  addPipeWithFittings(
    parent,
    [
      [-1.58, 0.49, -0.22],
      [-2.15, 0.54, -0.25],
      [-2.86, 0.49, -0.21],
    ],
    0.016,
    mats.dimpledBlanket,
    mats,
    true
  );

  // Heavy Bolted Interface Flange to LPC (x = -1.55, 48 hex bolts)
  addBoltedFlange(parent, cutawayPairs, -1.55, 0.452, 0.556, 0.042, 48, mats.titaniumDark, mats);

  // 2. Central Hydraulic Ballscrew Translation Rail + Acme Threads + Spike Drive Gearbox & Dual Screwjacks
  const screwX0 = -2.74;
  const screwLen = 1.20;
  parent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, screwLen, 18).rotateZ(Math.PI / 2), mats.chromeRod).translateX(
      screwX0 + screwLen * 0.5
    )
  );
  const threadInst = new THREE.InstancedMesh(new THREE.TorusGeometry(0.030, 0.0036, 6, 18).rotateY(Math.PI / 2), mats.darkSteel, 28);
  const td = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    td.position.set(-2.68 + i * 0.034, 0, 0);
    td.updateMatrix();
    threadInst.setMatrixAt(i, td.matrix);
  }
  threadInst.instanceMatrix.needsUpdate = true;
  parent.add(threadInst);

  // Fixed Centerbody Support Housing (thick-walled cutaway so internal gearbox & hydraulic actuators are visible!)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-2.16, 0.140],
      [-2.04, 0.184],
      [-1.55, 0.194],
    ],
    [
      [-2.16, 0.118],
      [-2.04, 0.160],
      [-1.55, 0.168],
    ],
    76,
    mats.titaniumDark,
    mats.cutCap,
    mats.darkSteel
  );
  // Internal Spike Hydraulic Drive Motor, Spur Reduction Gear & Twin Feedback LVDTs
  parent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.34, 22).rotateZ(Math.PI / 2), mats.anodizedRed).translateX(-1.82)
  );
  parent.add(new THREE.Mesh(createExactInvoluteGearGeo(24, 0.0052, 0.028, 0.030), mats.goldCadmium).translateX(-2.01));
  parent.add(new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.010, 8, 24).rotateY(Math.PI / 2), mats.bearingBronze).translateX(-1.66));
  [-0.085, 0.085].forEach((yOff) => {
    parent.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 10).rotateZ(Math.PI / 2), mats.anodizedBlue)
        .translateX(-1.84)
        .translateY(yOff)
    );
    parent.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.42, 8).rotateZ(Math.PI / 2), mats.chromeRod)
        .translateX(-2.12)
        .translateY(yOff)
    );
  });

  // 3. Heavy Double-Wall Axisymmetric Translating Mach Shock Spike (28mm thick cutaway shell!)
  const spikeGroup = new THREE.Group();
  const spikeOuter = resampleProfileSpline(
    [
      [-3.32, 0.006],
      [-3.02, 0.106],
      [-2.62, 0.236],
      [-2.30, 0.282],
      [-2.06, 0.260],
      [-1.92, 0.196],
    ],
    56
  );
  const spikeInner = resampleProfileSpline(
    [
      [-3.16, 0.004],
      [-2.94, 0.078],
      [-2.60, 0.204],
      [-2.30, 0.250],
      [-2.06, 0.228],
      [-1.92, 0.168],
    ],
    56
  );
  addCutawaySolid(spikeGroup, cutawayPairs, spikeOuter, spikeInner, 88, mats.titanium, mats.cutCap, mats.titaniumDark);

  // Solid Closed Heat-Tempered Inconel 718 Thermal Nose Cone Tip
  const tipPts: Array<[number, number]> = [
    [-3.32, 0.001],
    [-3.18, 0.052],
    [-3.02, 0.108],
    [-3.02, 0.001],
  ];
  spikeGroup.add(new THREE.Mesh(createAxialLathe(tipPts, 64), mats.heatTemperedInconel));

  // Internal spike structural bulkhead rings + bronze ballscrew nut carrier + 6 internal axial stiffener ribs
  [-2.70, -2.34, -2.02].forEach((bx, idx) => {
    const rBulk = [0.196, 0.246, 0.220][idx];
    spikeGroup.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [bx - 0.015, 0.036],
            [bx - 0.015, rBulk],
            [bx + 0.015, rBulk],
            [bx + 0.015, 0.036],
            [bx - 0.015, 0.036],
          ],
          48
        ),
        mats.machinedAlum
      )
    );
  });
  spikeGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.11, 18).rotateZ(Math.PI / 2), mats.goldCadmium).translateX(-2.34));

  // 7 Boundary-Layer Porous Shock-Trap Bleed Rings on Spike Shoulder
  for (let r = 0; r < 7; r++) {
    const bx = -2.52 + r * 0.052;
    const br = THREE.MathUtils.lerp(0.248, 0.283, Math.sin((r / 6) * Math.PI * 0.72));
    const bleedBand = new THREE.Mesh(new THREE.TorusGeometry(br, 0.0044, 6, 48).rotateY(Math.PI / 2), mats.carbonSeal);
    bleedBand.position.x = bx;
    spikeGroup.add(bleedBand);
  }
  parent.add(spikeGroup);

  // 4. 8 Forward Shock-Control Bypass Doors + External Sync Ring + 8 Aft Tertiary Suck-In Doors with Thick Frames
  const fwdBypassDoors: THREE.Group[] = [];
  const auxDoors: THREE.Group[] = [];
  const fwdDoorGeo = createFilletedBoxGeo(0.19, 0.020, 0.140, 0.004);
  const aftDoorGeo = createFilletedBoxGeo(0.23, 0.020, 0.150, 0.004);
  const hingeGeo = createFilletedBoxGeo(0.032, 0.026, 0.022, 0.004);
  const pushrodGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.13, 8).rotateZ(0.45);

  // Circumferential Forward Bypass Sync Torque Ring
  parent.add(new THREE.Mesh(new THREE.TorusGeometry(0.562, 0.011, 8, 56).rotateY(Math.PI / 2), mats.anodizedBlue).translateX(-2.66));

  for (let d = 0; d < 8; d++) {
    const th = (d / 8) * Math.PI * 2 + 0.2;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 18 && deg < 128) continue;

    // Forward bypass louver door with forged hinge & bellcrank
    const fHolder = new THREE.Group();
    fHolder.rotation.x = th;
    fHolder.add(new THREE.Mesh(hingeGeo, mats.titaniumDark).translateX(-2.64).translateY(0.550));
    fHolder.add(new THREE.Mesh(createFilletedBoxGeo(0.016, 0.034, 0.014, 0.002), mats.goldCadmium).translateX(-2.66).translateY(0.556));
    const fPivot = new THREE.Group();
    fPivot.position.set(-2.64, 0.540, 0);
    fPivot.add(new THREE.Mesh(fwdDoorGeo, mats.titanium).translateX(0.095));
    fHolder.add(fPivot);
    parent.add(fHolder);
    fwdBypassDoors.push(fPivot);

    // Aft tertiary suck-in door with hydraulic actuator & pushrod
    const aHolder = new THREE.Group();
    aHolder.rotation.x = th;
    aHolder.add(new THREE.Mesh(hingeGeo, mats.titaniumDark).translateX(-2.18).translateY(0.546));
    aHolder.add(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.10, 12).rotateZ(Math.PI / 2), mats.anodizedBlue).translateX(-2.27).translateY(0.556));
    const aPivot = new THREE.Group();
    aPivot.position.set(-2.18, 0.528, 0);
    aPivot.add(new THREE.Mesh(aftDoorGeo, mats.machinedAlum).translateX(0.115));
    aPivot.add(new THREE.Mesh(pushrodGeo, mats.chromeRod).translateX(0.055).translateY(0.034));
    aHolder.add(aPivot);
    parent.add(aHolder);
    auxDoors.push(aPivot);
  }

  // 5. 6 Hollow Airfoil Front-Frame Radial Support Struts Seated Cleanly Between Hub & Outer Casing (x = -1.78)
  const strutGeo = createParametricAirfoilGeo({
    span: 0.278,
    chordRoot: 0.172,
    chordTip: 0.162,
    thicknessRoot: 0.026,
    thicknessTip: 0.022,
    twistRoot: 0,
    twistTip: 0,
    isDcaSupersonic: true,
    withRootPlatform: true,
    withTipShroud: true,
    spanSegs: 6,
    chordSegs: 6,
  });
  const strutCut = createBladeRing({ count: 6, hubR: 0.184, bladeGeo: strutGeo, material: mats.titaniumDark, xPos: -1.78, cutawayOnly: true });
  const strutFull = createBladeRing({ count: 6, hubR: 0.184, bladeGeo: strutGeo, material: mats.titaniumDark, xPos: -1.78, cutawayOnly: false });
  parent.add(strutCut, strutFull);
  cutawayPairs.push({ cut: strutCut, full: strutFull });

  // 6. Dual Pitot-Static / Mach-Rake & T1/P1 TAT Probes
  addSensorProbe(parent, -2.54, 0.546, THREE.MathUtils.degToRad(-24), mats, 0.10, mats.chromeRod);
  addSensorProbe(parent, -2.40, 0.546, THREE.MathUtils.degToRad(-12), mats, 0.09, mats.goldCadmium);
  addSensorProbe(parent, -1.90, 0.534, THREE.MathUtils.degToRad(-32), mats, 0.08, mats.anodizedBlue);

  // 7. Variable Inlet Guide Vanes (IGV, x = -1.60) Cleanly Seated into Inner Hub Ring & Outer Casing Ring + External Trunnion Pins & Unison Ring
  const igvGeo = createParametricAirfoilGeo({
    span: 0.268,
    chordRoot: 0.070,
    chordTip: 0.066,
    thicknessRoot: 0.009,
    thicknessTip: 0.0068,
    twistRoot: -0.22,
    twistTip: -0.34,
    isDcaSupersonic: true,
    withRootPlatform: true,
    withTipShroud: true,
    spanSegs: 6,
    chordSegs: 5,
  });
  const igvCut = createBladeRing({ count: 28, hubR: 0.188, bladeGeo: igvGeo, material: mats.compressorBladeTi, xPos: -1.60, cutawayOnly: true });
  const igvFull = createBladeRing({ count: 28, hubR: 0.188, bladeGeo: igvGeo, material: mats.compressorBladeTi, xPos: -1.60, cutawayOnly: false });
  parent.add(igvCut, igvFull);
  cutawayPairs.push({ cut: igvCut, full: igvFull });

  // Solid Inner & Outer IGV Shroud Retention Rings (zero floating gaps!)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-1.632, 0.194],
      [-1.568, 0.194],
    ],
    [
      [-1.632, 0.178],
      [-1.568, 0.178],
    ],
    76,
    mats.titaniumDark,
    mats.cutCap
  );
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-1.632, 0.464],
      [-1.568, 0.464],
    ],
    [
      [-1.632, 0.448],
      [-1.568, 0.448],
    ],
    84,
    mats.titaniumDark,
    mats.cutCap
  );

  const igvUnisonRing = new THREE.Mesh(new THREE.TorusGeometry(0.536, 0.011, 10, 60).rotateY(Math.PI / 2), mats.machinedAlum);
  igvUnisonRing.position.x = -1.60;
  parent.add(igvUnisonRing);

  const armGeo = createFilletedBoxGeo(0.014, 0.036, 0.010, 0.002);
  const trunnionGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.048, 8);
  for (let k = 0; k < 28; k++) {
    const th = (k / 28) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 18 && deg < 128) continue;
    const trun = new THREE.Mesh(trunnionGeo, mats.chromeRod);
    trun.position.set(-1.60, Math.cos(th) * 0.495, Math.sin(th) * 0.495);
    trun.rotation.x = th;
    const arm = new THREE.Mesh(armGeo, mats.goldCadmium);
    arm.position.set(-1.60, Math.cos(th) * 0.520, Math.sin(th) * 0.520);
    arm.rotation.x = th;
    parent.add(trun, arm);
  }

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

  return { spikeGroup, auxDoors, fwdBypassDoors, igvCut, igvFull, igvUnisonRing, surgeFlashCone };
}
