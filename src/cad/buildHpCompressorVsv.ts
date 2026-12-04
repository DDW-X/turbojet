import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import {
  addBoltedFlange,
  addCutawaySolid,
  addHorizontalSplitFlange,
  addPipeWithFittings,
  addSensorProbe,
  createBladeRing,
  createForgedRotorDisc,
  type CutawayPair,
} from './cadPrimitives';
import {
  createAxialLathe,
  createExactInvoluteGearGeo,
  createFilletedBoxGeo,
  createParametricAirfoilGeo,
} from './mathCadKernel';

export interface VsvStatorEntry {
  cut: THREE.InstancedMesh;
  full: THREE.InstancedMesh;
  stageWeight: number;
}

export interface HpCompressorVsvRig {
  rotorGroup: THREE.Group;
  unisonRings: THREE.Group[];
  torqueShafts: Array<{ group: THREE.Group; baseAngle: number }>;
  actuatorPistons: Array<{ mesh: THREE.Mesh; baseX: number }>;
  internalStatorRings: VsvStatorEntry[];
  bleedBypassDucts: THREE.Group;
}

/**
 * SAE AS755 Stations 2.5-3: 8-Stage Axial HPC + Live Pitching 6-Stage VSV + J58-Class Bleed-Bypass Tubes
 * - Front Ti-6242 stages transitioning into heat-tinted Inconel 718 rear stages
 * - Curvic couplings, 3-tooth knife-edge labyrinth seals against honeycomb lands
 * - Live-pitching Stages 1-6 VSV stators linked to unison rings, torque shafts & red hydraulic actuators
 * - Horizontal split flanges with yellow torque-stripe witness paint + top borescope ports + pre-diffuser splitters
 * - 6 external high-Mach compressor bleed-bypass tubes with corrugated bellows & V-band clamps running aft to augmenter
 */
export function buildHpCompressorVsv(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): HpCompressorVsvRig {
  const rotorGroup = new THREE.Group();
  parent.add(rotorGroup);

  const unisonRings: THREE.Group[] = [];
  const torqueShafts: Array<{ group: THREE.Group; baseAngle: number }> = [];
  const actuatorPistons: Array<{ mesh: THREE.Mesh; baseX: number }> = [];
  const internalStatorRings: VsvStatorEntry[] = [];

  // HPC Rotor Drum (x = -0.70 to +0.30)
  rotorGroup.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-0.70, 0.118],
          [-0.70, 0.252],
          [0.30, 0.302],
          [0.30, 0.118],
        ],
        64
      ),
      mats.titaniumDark
    )
  );

  // 8 Axial HPC Stages (x = -0.66 to +0.24)
  for (let i = 0; i < 8; i++) {
    const f = i / 7;
    const xR = -0.66 + i * 0.122;
    const xS = xR + 0.058;
    const hubR = THREE.MathUtils.lerp(0.254, 0.302, f);
    const tipR = THREE.MathUtils.lerp(0.398, 0.354, f);
    const span = tipR - hubR;
    const stageMat = i < 4 ? mats.titanium : mats.heatTemperedInconel;

    rotorGroup.add(createForgedRotorDisc(xR, 0.118, hubR, 0.042, 0.017, 0.036, stageMat, mats));

    if (i === 2 || i === 5) {
      const curvic = new THREE.Mesh(createExactInvoluteGearGeo(46, 0.0076, 0.010, 0.15), mats.goldCadmium);
      curvic.position.x = xR + 0.026;
      rotorGroup.add(curvic);
    }

    // 3-Tooth Knife-Edge Labyrinth Seals against Honeycomb Lands
    if (i === 1 || i === 4 || i === 6) {
      for (let kf = 0; kf < 3; kf++) {
        const kx = xS - 0.012 + kf * 0.011;
        rotorGroup.add(
          new THREE.Mesh(
            createAxialLathe(
              [
                [kx - 0.0018, hubR - 0.004],
                [kx, hubR + 0.007],
                [kx + 0.0018, hubR - 0.004],
              ],
              48
            ),
            mats.chromeRod
          )
        );
      }
      addCutawaySolid(
        parent,
        cutawayPairs,
        [
          [xS - 0.016, hubR + 0.013],
          [xS + 0.016, hubR + 0.013],
        ],
        [
          [xS - 0.016, hubR + 0.008],
          [xS + 0.016, hubR + 0.008],
        ],
        64,
        mats.honeycombSeal,
        mats.honeycombSeal
      );
    }

    const rGeo = createParametricAirfoilGeo({
      span,
      chordRoot: THREE.MathUtils.lerp(0.042, 0.028, f),
      chordTip: THREE.MathUtils.lerp(0.038, 0.026, f),
      thicknessRoot: 0.0056,
      thicknessTip: 0.0038,
      twistRoot: 0.45,
      twistTip: 0.72,
      isDcaSupersonic: i < 4,
      endBend: true,
      spanSegs: 5,
      chordSegs: 4,
    });
    rotorGroup.add(
      createBladeRing({
        count: Math.round(THREE.MathUtils.lerp(46, 74, f)),
        hubR: hubR - 0.002,
        bladeGeo: rGeo,
        material: i < 4 ? mats.machinedAlum : mats.heatTemperedInconel,
        xPos: xR,
      })
    );

    const sGeo = createParametricAirfoilGeo({
      span: span - 0.005,
      chordRoot: THREE.MathUtils.lerp(0.038, 0.026, f),
      chordTip: THREE.MathUtils.lerp(0.040, 0.028, f),
      thicknessRoot: 0.005,
      thicknessTip: 0.0045,
      twistRoot: -0.38,
      twistTip: -0.58,
      spanSegs: 5,
      chordSegs: 4,
    });
    const sCut = createBladeRing({
      count: Math.round(THREE.MathUtils.lerp(48, 76, f)),
      hubR: hubR + 0.003,
      bladeGeo: sGeo,
      material: i < 6 ? mats.titanium : mats.darkSteel,
      xPos: xS,
      cutawayOnly: true,
    });
    const sFull = createBladeRing({
      count: Math.round(THREE.MathUtils.lerp(48, 76, f)),
      hubR: hubR + 0.003,
      bladeGeo: sGeo,
      material: i < 6 ? mats.titanium : mats.darkSteel,
      xPos: xS,
      cutawayOnly: false,
    });
    parent.add(sCut, sFull);
    cutawayPairs.push({ cut: sCut, full: sFull });

    // Stages 1-6 are live-pitching VSV rows!
    if (i < 6) {
      internalStatorRings.push({ cut: sCut, full: sFull, stageWeight: 1.0 - i * 0.12 });
    }
  }

  // Outer HPC Casing + Bolted Flanges + Horizontal Split Flanges with Torque-Stripe Witness Paint
  const hpcPair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-0.72, 0.436],
      [0.34, 0.390],
    ],
    [
      [-0.72, 0.400],
      [0.34, 0.356],
    ],
    96,
    mats.titanium,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, -0.18, 0.378, 0.448, 0.030, 32, mats.titaniumDark, mats);
  addBoltedFlange(parent, cutawayPairs, 0.34, 0.356, 0.438, 0.034, 36, mats.titaniumDark, mats);
  addHorizontalSplitFlange(-0.70, 0.32, 0.436, 0.390, false, hpcPair.cut, mats, true);
  addHorizontalSplitFlange(-0.70, 0.32, 0.436, 0.390, false, hpcPair.full, mats, true);
  addHorizontalSplitFlange(-0.70, 0.32, 0.436, 0.390, true, hpcPair.full, mats, true);

  // Top Threaded Borescope Ports & PS3/T3 Sensor Bosses
  [-0.54, -0.30, -0.06, 0.18].forEach((bx) => {
    const rTop = THREE.MathUtils.lerp(0.434, 0.392, (bx + 0.72) / 1.06);
    addSensorProbe(parent, bx, rTop, THREE.MathUtils.degToRad(-12), mats, 0.02, mats.titaniumDark);
  });
  addSensorProbe(parent, 0.28, 0.394, THREE.MathUtils.degToRad(-38), mats, 0.04, mats.goldCadmium);

  // Compressor Discharge Pre-Diffuser Splitters (x = 0.28..0.40)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.28, 0.336],
      [0.40, 0.340],
    ],
    [
      [0.28, 0.326],
      [0.40, 0.330],
    ],
    72,
    mats.titaniumDark,
    mats.cutCap
  );

  // Live Pitching 6-Stage VSV Unison Rings, Bellcranks, Torque Shafts & Red Hydraulic Actuators
  for (let idx = 0; idx < 6; idx++) {
    const vx = -0.60 + idx * 0.122;
    const rCase = THREE.MathUtils.lerp(0.430, 0.402, idx / 5);
    const rRing = rCase + 0.020;
    const ringGrp = new THREE.Group();
    const rPair = addCutawaySolid(
      ringGrp,
      cutawayPairs,
      [
        [vx - 0.007, rRing + 0.007],
        [vx + 0.007, rRing + 0.007],
      ],
      [
        [vx - 0.007, rRing - 0.005],
        [vx + 0.007, rRing - 0.005],
      ],
      72,
      mats.machinedAlum,
      mats.machinedAlum
    );
    const armGeo = createFilletedBoxGeo(0.009, 0.028, 0.007, 0.002);
    const bossGeo = new THREE.CylinderGeometry(0.006, 0.007, 0.020, 8);
    const addLevers = (target: THREE.Object3D, cutOnly: boolean): void => {
      for (let k = 0; k < 18; k++) {
        const th = (k / 18) * Math.PI * 2;
        const deg = THREE.MathUtils.radToDeg(th);
        if (cutOnly && deg > 16 && deg < 129) continue;
        const boss = new THREE.Mesh(bossGeo, mats.titaniumDark);
        boss.position.set(vx, Math.cos(th) * (rCase + 0.005), Math.sin(th) * (rCase + 0.005));
        boss.rotation.x = th;
        const arm = new THREE.Mesh(armGeo, mats.goldCadmium);
        arm.position.set(vx + 0.011, Math.cos(th) * (rCase + 0.016), Math.sin(th) * (rCase + 0.016));
        arm.rotation.x = th;
        target.add(boss, arm);
      }
    };
    addLevers(rPair.cut, true);
    addLevers(rPair.full, false);
    parent.add(ringGrp);
    unisonRings.push(ringGrp);
  }

  [-2.35, -0.78].forEach((flankAngle) => {
    const tPivot = new THREE.Group();
    const rShaft = 0.456;
    tPivot.position.set(-0.28, Math.cos(flankAngle) * rShaft, Math.sin(flankAngle) * rShaft);
    tPivot.rotation.x = flankAngle;
    tPivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.68, 12).rotateZ(Math.PI / 2), mats.darkSteel));
    parent.add(tPivot);
    torqueShafts.push({ group: tPivot, baseAngle: flankAngle });

    const actGrp = new THREE.Group();
    actGrp.position.set(0.14, Math.cos(flankAngle) * (rShaft + 0.012), Math.sin(flankAngle) * (rShaft + 0.012));
    actGrp.rotation.x = flankAngle;
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.20, 16).rotateZ(Math.PI / 2), mats.anodizedRed));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 12).rotateZ(Math.PI / 2), mats.chromeRod);
    rod.position.set(-0.13, 0, 0);
    actGrp.add(rod);
    parent.add(actGrp);
    actuatorPistons.push({ mesh: rod, baseX: -0.13 });
  });

  // 6 External J58-Class High-Mach Compressor Bleed-Bypass Tubes with Bellows (routed on rear/non-cutaway arcs)
  const bleedBypassDucts = new THREE.Group();
  const bleedAnglesDeg = [148, 182, 218, 255, 298, 340];
  bleedAnglesDeg.forEach((deg) => {
    const th = THREE.MathUtils.degToRad(deg);
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    addPipeWithFittings(
      bleedBypassDucts,
      [
        [-0.24, cy * 0.425, cz * 0.425],
        [0.10, cy * 0.505, cz * 0.505],
        [0.85, cy * 0.515, cz * 0.515],
        [1.58, cy * 0.505, cz * 0.505],
        [1.82, cy * 0.455, cz * 0.455],
      ],
      0.022,
      mats.heatTemperedInconel,
      mats,
      true
    );
  });
  parent.add(bleedBypassDucts);

  return {
    rotorGroup,
    unisonRings,
    torqueShafts,
    actuatorPistons,
    internalStatorRings,
    bleedBypassDucts,
  };
}
