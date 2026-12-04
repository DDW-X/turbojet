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
 * SAE AS755 Stations 2.5-3: Heavy Thick-Wall 8-Stage Axial HPC + Live 6-Stage VSV + J58 Bleed-Bypass Manifold
 * - 8 forged rotor discs (ALL with dovetail/fir-tree rims & front/aft lock rings) clamped by 12 axial tie-rods, curvic couplings, 3-tooth labyrinth seals
 * - Integral blade root platforms + gap-free inner & outer stator shroud rings + trunnion pivot pins through casing wall
 * - Live-pitching Stages 1-6 VSV stators with unison rings, turnbuckle bellcranks, torque shafts, LVDT feedback & hydraulic manifolds
 * - Authentic J58 4th-stage circumferential bleed collector collar + 6 butterfly bleed-bypass valves with hydraulic actuators
 *   + 6 large-diameter ribbed Inconel bleed-bypass tubes with bolted V-band clamps, expansion bellows & aft augmenter injector bosses
 * - 7th-stage customer/airframe bleed-air offtake manifold with pneumatic butterfly valve & finned pre-cooler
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

  // Forged HPC Rotor Drum Core (x = -0.70 to +0.30)
  rotorGroup.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-0.70, 0.118],
          [-0.70, 0.248],
          [0.30, 0.298],
          [0.30, 0.118],
          [-0.70, 0.118],
        ],
        64
      ),
      mats.titaniumDark
    )
  );

  // 12 Axial HPC Rotor Tie-Rods
  const tieGeo = new THREE.CylinderGeometry(0.0054, 0.0054, 1.02, 8).rotateZ(Math.PI / 2);
  const tieInst = new THREE.InstancedMesh(tieGeo, mats.chromeRod, 12);
  const td = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    td.position.set(-0.20, Math.cos(a) * 0.192, Math.sin(a) * 0.192);
    td.updateMatrix();
    tieInst.setMatrixAt(i, td.matrix);
  }
  tieInst.instanceMatrix.needsUpdate = true;
  rotorGroup.add(tieInst);

  // 8 Axial HPC Stages (x = -0.66 to +0.24)
  for (let i = 0; i < 8; i++) {
    const f = i / 7;
    const xR = -0.66 + i * 0.122;
    const xS = xR + 0.058;
    const hubR = THREE.MathUtils.lerp(0.254, 0.302, f);
    const tipR = THREE.MathUtils.lerp(0.398, 0.354, f);
    const span = tipR - hubR;
    const stageMat = i < 4 ? mats.titanium : mats.heatTemperedInconel;

    // Every single HPC disc gets broached dovetail rim & retention bolts
    rotorGroup.add(createForgedRotorDisc(xR, 0.118, hubR, 0.046, 0.020, 0.040, stageMat, mats, true));

    if (i === 2 || i === 5) {
      const curvic = new THREE.Mesh(createExactInvoluteGearGeo(46, 0.0076, 0.014, 0.15), mats.goldCadmium);
      curvic.position.x = xR + 0.026;
      rotorGroup.add(curvic);
    }

    // 3-Tooth Knife-Edge Labyrinth Seals against Honeycomb Stator Lands
    if (i === 1 || i === 4 || i === 6) {
      for (let kf = 0; kf < 3; kf++) {
        const kx = xS - 0.012 + kf * 0.011;
        rotorGroup.add(
          new THREE.Mesh(
            createAxialLathe(
              [
                [kx - 0.002, hubR - 0.004],
                [kx, hubR + 0.007],
                [kx + 0.002, hubR - 0.004],
                [kx - 0.002, hubR - 0.004],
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
          [xS - 0.016, hubR + 0.014],
          [xS + 0.016, hubR + 0.014],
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

    // Satin Ti-6242 / Inconel 718 HPC Rotor Blades with Integral Root Platforms
    const rGeo = createParametricAirfoilGeo({
      span,
      chordRoot: THREE.MathUtils.lerp(0.042, 0.028, f),
      chordTip: THREE.MathUtils.lerp(0.038, 0.026, f),
      thicknessRoot: 0.0058,
      thicknessTip: 0.0040,
      twistRoot: 0.45,
      twistTip: 0.72,
      isDcaSupersonic: i < 4,
      endBend: true,
      withRootPlatform: true,
      spanSegs: 6,
      chordSegs: 4,
    });
    rotorGroup.add(
      createBladeRing({
        count: Math.round(THREE.MathUtils.lerp(46, 74, f)),
        hubR: hubR - 0.001,
        bladeGeo: rGeo,
        material: i < 4 ? mats.compressorBladeTi : mats.heatTemperedInconel,
        xPos: xR,
      })
    );

    // Stator Vanes cleanly seated into BOTH Inner Shroud Ring AND Outer Casing Ring (zero gaps!)
    const sGeo = createParametricAirfoilGeo({
      span: span + 0.004,
      chordRoot: THREE.MathUtils.lerp(0.038, 0.026, f),
      chordTip: THREE.MathUtils.lerp(0.040, 0.028, f),
      thicknessRoot: 0.0052,
      thicknessTip: 0.0046,
      twistRoot: -0.38,
      twistTip: -0.58,
      withRootPlatform: true,
      withTipShroud: true,
      spanSegs: 5,
      chordSegs: 4,
    });
    const sCut = createBladeRing({
      count: Math.round(THREE.MathUtils.lerp(48, 76, f)),
      hubR: hubR + 0.001,
      bladeGeo: sGeo,
      material: i < 6 ? mats.titanium : mats.darkSteel,
      xPos: xS,
      cutawayOnly: true,
    });
    const sFull = createBladeRing({
      count: Math.round(THREE.MathUtils.lerp(48, 76, f)),
      hubR: hubR + 0.001,
      bladeGeo: sGeo,
      material: i < 6 ? mats.titanium : mats.darkSteel,
      xPos: xS,
      cutawayOnly: false,
    });
    parent.add(sCut, sFull);
    cutawayPairs.push({ cut: sCut, full: sFull });

    // Thick Inner & Outer Stator Shroud Rings on every single HPC stage
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xS - 0.017, hubR + 0.010],
        [xS + 0.017, hubR + 0.010],
      ],
      [
        [xS - 0.017, hubR + 0.001],
        [xS + 0.017, hubR + 0.001],
      ],
      68,
      mats.titaniumDark,
      mats.cutCap
    );
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xS - 0.017, tipR + 0.010],
        [xS + 0.017, tipR + 0.010],
      ],
      [
        [xS - 0.017, tipR - 0.002],
        [xS + 0.017, tipR - 0.002],
      ],
      68,
      mats.titaniumDark,
      mats.cutCap
    );

    if (i < 6) {
      internalStatorRings.push({ cut: sCut, full: sFull, stageWeight: 1.0 - i * 0.12 });
    }
  }

  // Heavy Thick-Walled Outer HPC Split Casing (42mm wall) + Flanges + Torque-Stripe Horizontal Split Flanges
  const hpcPair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-0.72, 0.444],
      [0.34, 0.398],
    ],
    [
      [-0.72, 0.400],
      [0.34, 0.356],
    ],
    96,
    mats.titanium,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, -0.18, 0.378, 0.460, 0.036, 36, mats.titaniumDark, mats);
  addBoltedFlange(parent, cutawayPairs, 0.34, 0.356, 0.448, 0.040, 40, mats.titaniumDark, mats);
  addHorizontalSplitFlange(-0.70, 0.32, 0.444, 0.398, false, hpcPair.cut, mats, true);
  addHorizontalSplitFlange(-0.70, 0.32, 0.444, 0.398, false, hpcPair.full, mats, true);
  addHorizontalSplitFlange(-0.70, 0.32, 0.444, 0.398, true, hpcPair.full, mats, true);

  // Top Threaded Borescope Ports & PS3/T3 Sensor Bosses
  [-0.54, -0.30, -0.06, 0.18].forEach((bx) => {
    const rTop = THREE.MathUtils.lerp(0.442, 0.400, (bx + 0.72) / 1.06);
    addSensorProbe(parent, bx, rTop, THREE.MathUtils.degToRad(-12), mats, 0.024, mats.titaniumDark);
  });
  addSensorProbe(parent, 0.28, 0.402, THREE.MathUtils.degToRad(-38), mats, 0.04, mats.goldCadmium);

  // Compressor Discharge Pre-Diffuser Splitters (x = 0.28..0.40)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.28, 0.338],
      [0.40, 0.342],
    ],
    [
      [0.28, 0.324],
      [0.40, 0.328],
    ],
    72,
    mats.titaniumDark,
    mats.cutCap
  );

  // Live Pitching 6-Stage VSV Unison Rings, Through-Wall Trunnion Spindles, Clevis Bellcranks, Torque Shafts & Hydraulic Actuators
  for (let idx = 0; idx < 6; idx++) {
    const vx = -0.60 + idx * 0.122;
    const rCase = THREE.MathUtils.lerp(0.438, 0.410, idx / 5);
    const rRing = rCase + 0.024;
    const ringGrp = new THREE.Group();
    const rPair = addCutawaySolid(
      ringGrp,
      cutawayPairs,
      [
        [vx - 0.009, rRing + 0.009],
        [vx + 0.009, rRing + 0.009],
      ],
      [
        [vx - 0.009, rRing - 0.006],
        [vx + 0.009, rRing - 0.006],
      ],
      76,
      mats.machinedAlum,
      mats.machinedAlum
    );
    const armGeo = createFilletedBoxGeo(0.012, 0.032, 0.009, 0.002);
    const bossGeo = new THREE.CylinderGeometry(0.0072, 0.0082, 0.044, 8);
    const pinGeo = new THREE.CylinderGeometry(0.0036, 0.0036, 0.016, 6);
    const addLevers = (target: THREE.Object3D, cutOnly: boolean): void => {
      for (let k = 0; k < 22; k++) {
        const th = (k / 22) * Math.PI * 2;
        const deg = THREE.MathUtils.radToDeg(th);
        if (cutOnly && deg > 16 && deg < 129) continue;
        // Through-wall trunnion bushing & spindle pin visually connecting stator to external lever arm
        const boss = new THREE.Mesh(bossGeo, mats.titaniumDark);
        boss.position.set(vx, Math.cos(th) * (rCase - 0.004), Math.sin(th) * (rCase - 0.004));
        boss.rotation.x = th;
        const arm = new THREE.Mesh(armGeo, mats.goldCadmium);
        arm.position.set(vx + 0.013, Math.cos(th) * (rCase + 0.018), Math.sin(th) * (rCase + 0.018));
        arm.rotation.x = th;
        const pin = new THREE.Mesh(pinGeo, mats.chromeRod);
        pin.position.set(vx + 0.013, Math.cos(th) * (rCase + 0.030), Math.sin(th) * (rCase + 0.030));
        pin.rotation.x = th;
        target.add(boss, arm, pin);
      }
    };
    addLevers(rPair.cut, true);
    addLevers(rPair.full, false);
    parent.add(ringGrp);
    unisonRings.push(ringGrp);
  }

  [-2.35, -0.78].forEach((flankAngle) => {
    const tPivot = new THREE.Group();
    const rShaft = 0.468;
    tPivot.position.set(-0.28, Math.cos(flankAngle) * rShaft, Math.sin(flankAngle) * rShaft);
    tPivot.rotation.x = flankAngle;
    tPivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.74, 12).rotateZ(Math.PI / 2), mats.darkSteel));
    // 6 Turnbuckle bellcrank arms welded along each torque shaft + bronze pillow-block bearings
    for (let b = 0; b < 6; b++) {
      tPivot.add(
        new THREE.Mesh(createFilletedBoxGeo(0.014, 0.048, 0.014, 0.002), mats.machinedAlum)
          .translateX(-0.32 + b * 0.122)
          .translateY(-0.024)
      );
    }
    [-0.34, 0.0, 0.34].forEach((bx) => {
      tPivot.add(new THREE.Mesh(createFilletedBoxGeo(0.022, 0.032, 0.032, 0.004), mats.bearingBronze).translateX(bx));
    });
    parent.add(tPivot);
    torqueShafts.push({ group: tPivot, baseAngle: flankAngle });

    const actGrp = new THREE.Group();
    actGrp.position.set(0.16, Math.cos(flankAngle) * (rShaft + 0.016), Math.sin(flankAngle) * (rShaft + 0.016));
    actGrp.rotation.x = flankAngle;
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 16).rotateZ(Math.PI / 2), mats.anodizedRed));
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.26, 8).rotateZ(Math.PI / 2), mats.goldCadmium).translateY(0.030));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.26, 12).rotateZ(Math.PI / 2), mats.chromeRod);
    rod.position.set(-0.15, 0, 0);
    actGrp.add(rod);
    parent.add(actGrp);
    actuatorPistons.push({ mesh: rod, baseX: -0.15 });
  });

  // Authentic J58 4th-Stage Bleed-Bypass Collector Manifold Collar + 6 Butterfly Valves + 6 Ribbed Bypass Ducts + Aft Injector Bosses
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-0.28, 0.464],
      [-0.20, 0.464],
    ],
    [
      [-0.28, 0.422],
      [-0.20, 0.422],
    ],
    80,
    mats.heatTemperedInconel,
    mats.cutCap
  );

  const bleedBypassDucts = new THREE.Group();
  const bleedAnglesDeg = [148, 182, 218, 255, 298, 340];
  bleedAnglesDeg.forEach((deg) => {
    const th = THREE.MathUtils.degToRad(deg);
    const cy = Math.cos(th);
    const cz = Math.sin(th);

    // Individual Butterfly Bleed-Bypass Valve Housing + Red Hydraulic Actuator at x = -0.24
    const valve = new THREE.Group();
    valve.position.set(-0.24, cy * 0.474, cz * 0.474);
    valve.rotation.x = th;
    valve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.037, 0.060, 14), mats.titaniumDark));
    valve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.052, 12).rotateZ(Math.PI / 2), mats.anodizedRed).translateY(0.036));
    bleedBypassDucts.add(valve);

    // Aft Augmenter Collector Injector Boss at x = 1.82
    const aftBoss = new THREE.Group();
    aftBoss.position.set(1.82, cy * 0.486, cz * 0.486);
    aftBoss.rotation.x = th;
    aftBoss.add(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.058, 12), mats.heatTemperedInconel));
    bleedBypassDucts.add(aftBoss);

    // Large-diameter ribbed Inconel bleed-bypass duct with corrugated expansion bellows
    addPipeWithFittings(
      bleedBypassDucts,
      [
        [-0.24, cy * 0.476, cz * 0.476],
        [0.12, cy * 0.526, cz * 0.526],
        [0.88, cy * 0.532, cz * 0.532],
        [1.56, cy * 0.522, cz * 0.522],
        [1.82, cy * 0.486, cz * 0.486],
      ],
      0.027,
      mats.heatTemperedInconel,
      mats,
      true
    );
  });
  parent.add(bleedBypassDucts);

  // 7th-Stage Customer/Airframe Bleed-Air Offtake Manifold + Pneumatic Valve + Finned Pre-Cooler (top-left, x = 0.16)
  const precooler = new THREE.Group();
  precooler.position.set(0.16, 0.468, -0.18);
  precooler.rotation.x = -0.36;
  precooler.add(new THREE.Mesh(createFilletedBoxGeo(0.16, 0.072, 0.095, 0.008), mats.titaniumDark));
  for (let pf = -0.055; pf <= 0.055; pf += 0.014) {
    precooler.add(new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.080, 0.102), mats.machinedAlum).translateX(pf));
  }
  precooler.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.056, 12), mats.anodizedBlue).translateX(-0.09).translateY(0.02));
  parent.add(precooler);

  return {
    rotorGroup,
    unisonRings,
    torqueShafts,
    actuatorPistons,
    internalStatorRings,
    bleedBypassDucts,
  };
}
