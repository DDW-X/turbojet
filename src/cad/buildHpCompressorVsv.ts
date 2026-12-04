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
 * SAE AS755 Stations 2.5-3: High-Density 8-Stage Axial HPC + Live 6-Stage VSV + J58 Bleed-Bypass Manifold
 * - 8 forged rotor discs (Ti-6242 -> Inconel 718) clamped by 12 axial tie-rods, curvic couplings, 3-tooth labyrinth seals
 * - Live-pitching Stages 1-6 VSV stators with unison rings, turnbuckle bellcranks, torque shafts, LVDT feedback & hydraulic manifolds
 * - Authentic J58 4th-stage circumferential bleed collector collar + 6 butterfly bleed-bypass valves with hydraulic actuators
 *   + 6 large-diameter ribbed Inconel bleed-bypass tubes with multi-convolution bellows & V-band clamps running aft to augmenter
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
          [-0.70, 0.246],
          [0.30, 0.296],
          [0.30, 0.118],
        ],
        64
      ),
      mats.titaniumDark
    )
  );

  // 12 Axial HPC Rotor Tie-Rods
  const tieGeo = new THREE.CylinderGeometry(0.0048, 0.0048, 1.02, 8).rotateZ(Math.PI / 2);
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

    rotorGroup.add(createForgedRotorDisc(xR, 0.118, hubR, 0.044, 0.018, 0.038, stageMat, mats, i >= 4));

    if (i === 2 || i === 5) {
      const curvic = new THREE.Mesh(createExactInvoluteGearGeo(46, 0.0076, 0.012, 0.15), mats.goldCadmium);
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
      spanSegs: 6,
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

    if (i < 6) {
      internalStatorRings.push({ cut: sCut, full: sFull, stageWeight: 1.0 - i * 0.12 });
    }
  }

  // Outer HPC Split Casing + Flanges + Torque-Stripe Horizontal Split Flanges
  const hpcPair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-0.72, 0.438],
      [0.34, 0.392],
    ],
    [
      [-0.72, 0.400],
      [0.34, 0.356],
    ],
    96,
    mats.titanium,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, -0.18, 0.378, 0.452, 0.032, 34, mats.titaniumDark, mats);
  addBoltedFlange(parent, cutawayPairs, 0.34, 0.356, 0.440, 0.036, 38, mats.titaniumDark, mats);
  addHorizontalSplitFlange(-0.70, 0.32, 0.438, 0.392, false, hpcPair.cut, mats, true);
  addHorizontalSplitFlange(-0.70, 0.32, 0.438, 0.392, false, hpcPair.full, mats, true);
  addHorizontalSplitFlange(-0.70, 0.32, 0.438, 0.392, true, hpcPair.full, mats, true);

  // Top Threaded Borescope Ports & PS3/T3 Sensor Bosses
  [-0.54, -0.30, -0.06, 0.18].forEach((bx) => {
    const rTop = THREE.MathUtils.lerp(0.436, 0.394, (bx + 0.72) / 1.06);
    addSensorProbe(parent, bx, rTop, THREE.MathUtils.degToRad(-12), mats, 0.02, mats.titaniumDark);
  });
  addSensorProbe(parent, 0.28, 0.396, THREE.MathUtils.degToRad(-38), mats, 0.04, mats.goldCadmium);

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

  // Live Pitching 6-Stage VSV Unison Rings, Clevis Bellcranks, Torque Shafts, Master Linkages & Hydraulic Actuators
  for (let idx = 0; idx < 6; idx++) {
    const vx = -0.60 + idx * 0.122;
    const rCase = THREE.MathUtils.lerp(0.432, 0.404, idx / 5);
    const rRing = rCase + 0.022;
    const ringGrp = new THREE.Group();
    const rPair = addCutawaySolid(
      ringGrp,
      cutawayPairs,
      [
        [vx - 0.008, rRing + 0.008],
        [vx + 0.008, rRing + 0.008],
      ],
      [
        [vx - 0.008, rRing - 0.005],
        [vx + 0.008, rRing - 0.005],
      ],
      76,
      mats.machinedAlum,
      mats.machinedAlum
    );
    const armGeo = createFilletedBoxGeo(0.010, 0.030, 0.008, 0.002);
    const bossGeo = new THREE.CylinderGeometry(0.0065, 0.0075, 0.022, 8);
    const pinGeo = new THREE.CylinderGeometry(0.0032, 0.0032, 0.014, 6);
    const addLevers = (target: THREE.Object3D, cutOnly: boolean): void => {
      for (let k = 0; k < 20; k++) {
        const th = (k / 20) * Math.PI * 2;
        const deg = THREE.MathUtils.radToDeg(th);
        if (cutOnly && deg > 16 && deg < 129) continue;
        const boss = new THREE.Mesh(bossGeo, mats.titaniumDark);
        boss.position.set(vx, Math.cos(th) * (rCase + 0.005), Math.sin(th) * (rCase + 0.005));
        boss.rotation.x = th;
        const arm = new THREE.Mesh(armGeo, mats.goldCadmium);
        arm.position.set(vx + 0.012, Math.cos(th) * (rCase + 0.017), Math.sin(th) * (rCase + 0.017));
        arm.rotation.x = th;
        const pin = new THREE.Mesh(pinGeo, mats.chromeRod);
        pin.position.set(vx + 0.012, Math.cos(th) * (rCase + 0.028), Math.sin(th) * (rCase + 0.028));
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
    const rShaft = 0.460;
    tPivot.position.set(-0.28, Math.cos(flankAngle) * rShaft, Math.sin(flankAngle) * rShaft);
    tPivot.rotation.x = flankAngle;
    tPivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.72, 12).rotateZ(Math.PI / 2), mats.darkSteel));
    // 6 Turnbuckle bellcrank arms welded along each torque shaft
    for (let b = 0; b < 6; b++) {
      tPivot.add(
        new THREE.Mesh(createFilletedBoxGeo(0.012, 0.044, 0.012, 0.002), mats.machinedAlum)
          .translateX(-0.32 + b * 0.122)
          .translateY(-0.022)
      );
    }
    parent.add(tPivot);
    torqueShafts.push({ group: tPivot, baseAngle: flankAngle });

    const actGrp = new THREE.Group();
    actGrp.position.set(0.16, Math.cos(flankAngle) * (rShaft + 0.014), Math.sin(flankAngle) * (rShaft + 0.014));
    actGrp.rotation.x = flankAngle;
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 16).rotateZ(Math.PI / 2), mats.anodizedRed));
    // LVDT feedback sensor rod parallel to actuator
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 8).rotateZ(Math.PI / 2), mats.goldCadmium).translateY(0.028));
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.24, 12).rotateZ(Math.PI / 2), mats.chromeRod);
    rod.position.set(-0.14, 0, 0);
    actGrp.add(rod);
    parent.add(actGrp);
    actuatorPistons.push({ mesh: rod, baseX: -0.14 });
  });

  // Authentic J58 4th-Stage Bleed-Bypass Collector Manifold Collar + 6 Butterfly Valves & 6 Ribbed Bypass Ducts
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-0.27, 0.456],
      [-0.21, 0.456],
    ],
    [
      [-0.27, 0.418],
      [-0.21, 0.418],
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
    valve.position.set(-0.24, cy * 0.468, cz * 0.468);
    valve.rotation.x = th;
    valve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.034, 0.056, 14), mats.titaniumDark));
    valve.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.048, 12).rotateZ(Math.PI / 2), mats.anodizedRed).translateY(0.032));
    bleedBypassDucts.add(valve);

    // Large-diameter ribbed Inconel bleed-bypass duct with corrugated expansion bellows
    addPipeWithFittings(
      bleedBypassDucts,
      [
        [-0.24, cy * 0.470, cz * 0.470],
        [0.12, cy * 0.518, cz * 0.518],
        [0.88, cy * 0.524, cz * 0.524],
        [1.56, cy * 0.514, cz * 0.514],
        [1.82, cy * 0.468, cz * 0.468],
      ],
      0.025,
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
