import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import {
  addBoltedFlange,
  addCutawaySolid,
  addHorizontalSplitFlange,
  createBladeRing,
  createForgedRotorDisc,
  type CutawayPair,
} from './cadPrimitives';
import { createAxialLathe, createFilletedBoxGeo, createParametricAirfoilGeo } from './mathCadKernel';

export interface LpCompressorRig {
  rotorGroup: THREE.Group;
  bleedDoors: THREE.Group[];
  bleedRing: THREE.Mesh;
}

/**
 * SAE AS755 Stations 2-2.5: High-Density 6-Stage Axial Low-Pressure Compressor (Zero Bypass)
 * - Forged Ti-6Al-4V disc stack clamped by 12 axial through-bolts (tie-rods) & inter-stage spacer rings
 * - DCA transonic twisted blades with dovetail root platforms + abradable casing rub-strip bands
 * - Interlocking stator shroud hooks + double-wall split casing with 6 circumferential stiffening ribs
 * - Inter-stage surge bleed manifold collar with 8 articulated bleed doors, bellcranks & twin hydraulic actuators
 */
export function buildLpCompressor(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): LpCompressorRig {
  const rotorGroup = new THREE.Group();
  parent.add(rotorGroup);

  // Forged Titanium LPC Rotor Drum Core (x = -1.52 to -0.74)
  rotorGroup.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-1.52, 0.068],
          [-1.52, 0.184],
          [-0.74, 0.246],
          [-0.74, 0.068],
        ],
        64
      ),
      mats.titaniumDark
    )
  );

  // 12 Axial Rotor Tie-Rods (Through-Bolts clamping all 6 LPC discs together!)
  const tieRodGeo = new THREE.CylinderGeometry(0.0055, 0.0055, 0.80, 8).rotateZ(Math.PI / 2);
  const tieNutGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.016, 6).rotateZ(Math.PI / 2);
  const tieRods = new THREE.InstancedMesh(tieRodGeo, mats.chromeRod, 12);
  const tieNuts = new THREE.InstancedMesh(tieNutGeo, mats.goldCadmium, 24);
  const td = new THREE.Object3D();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rBolt = 0.142;
    td.position.set(-1.13, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
    td.rotation.set(0, 0, 0);
    td.updateMatrix();
    tieRods.setMatrixAt(i, td.matrix);
    td.position.set(-1.53, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
    td.updateMatrix();
    tieNuts.setMatrixAt(i * 2, td.matrix);
    td.position.set(-0.73, Math.cos(a) * rBolt, Math.sin(a) * rBolt);
    td.updateMatrix();
    tieNuts.setMatrixAt(i * 2 + 1, td.matrix);
  }
  tieRods.instanceMatrix.needsUpdate = true;
  tieNuts.instanceMatrix.needsUpdate = true;
  rotorGroup.add(tieRods, tieNuts);

  // 6 Axial LPC Stages (x = -1.48 to -0.82)
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const xR = -1.48 + i * 0.130;
    const xS = xR + 0.062;
    const hubR = THREE.MathUtils.lerp(0.192, 0.248, f);
    const tipR = THREE.MathUtils.lerp(0.448, 0.398, f);
    const span = tipR - hubR;
    const bladeCount = Math.round(THREE.MathUtils.lerp(28, 44, f));

    // Forged tri-web rotor disc with dovetail rim collar
    rotorGroup.add(createForgedRotorDisc(xR, 0.068, hubR, 0.052, 0.022, 0.044, mats.titanium, mats, i < 3));

    // Inter-stage knife-edge spacer ring between discs
    rotorGroup.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [xS - 0.022, hubR - 0.008],
            [xS - 0.008, hubR + 0.003],
            [xS + 0.008, hubR + 0.003],
            [xS + 0.022, hubR - 0.008],
          ],
          56
        ),
        mats.chromeRod
      )
    );

    // DCA Supersonic-Tip Twisted Blades + Individual Root Platforms
    const rGeo = createParametricAirfoilGeo({
      span,
      chordRoot: THREE.MathUtils.lerp(0.062, 0.044, f),
      chordTip: THREE.MathUtils.lerp(0.056, 0.040, f),
      thicknessRoot: 0.0074,
      thicknessTip: 0.0044,
      twistRoot: 0.44,
      twistTip: 0.76,
      isDcaSupersonic: true,
      endBend: true,
      spanSegs: 7,
      chordSegs: 5,
    });
    rotorGroup.add(
      createBladeRing({
        count: bladeCount,
        hubR: hubR - 0.002,
        bladeGeo: rGeo,
        material: mats.machinedAlum,
        xPos: xR,
      })
    );

    // Abradable Rub-Strip Liner Band inside outer casing at rotor plane
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xR - 0.024, tipR + 0.006],
        [xR + 0.024, tipR + 0.006],
      ],
      [
        [xR - 0.024, tipR + 0.001],
        [xR + 0.024, tipR + 0.001],
      ],
      72,
      mats.carbonSeal,
      mats.carbonSeal
    );

    // Stator Vanes + Inner Interlocking Shroud Ring + Outer Hook Retention Ring
    const sGeo = createParametricAirfoilGeo({
      span: span - 0.005,
      chordRoot: THREE.MathUtils.lerp(0.052, 0.040, f),
      chordTip: THREE.MathUtils.lerp(0.054, 0.042, f),
      thicknessRoot: 0.0064,
      thicknessTip: 0.0054,
      twistRoot: -0.36,
      twistTip: -0.56,
      isDcaSupersonic: true,
      spanSegs: 6,
      chordSegs: 4,
    });
    const sCut = createBladeRing({
      count: Math.round(THREE.MathUtils.lerp(34, 48, f)),
      hubR: hubR + 0.004,
      bladeGeo: sGeo,
      material: mats.darkSteel,
      xPos: xS,
      cutawayOnly: true,
    });
    const sFull = createBladeRing({
      count: Math.round(THREE.MathUtils.lerp(34, 48, f)),
      hubR: hubR + 0.004,
      bladeGeo: sGeo,
      material: mats.darkSteel,
      xPos: xS,
      cutawayOnly: false,
    });
    parent.add(sCut, sFull);
    cutawayPairs.push({ cut: sCut, full: sFull });

    // Inner & outer stator retention rings
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xS - 0.018, hubR + 0.008],
        [xS + 0.018, hubR + 0.008],
      ],
      [
        [xS - 0.018, hubR + 0.002],
        [xS + 0.018, hubR + 0.002],
      ],
      68,
      mats.titaniumDark,
      mats.cutCap
    );

    // External circumferential casing stiffening rib at each stator stage
    const rCaseOuter = THREE.MathUtils.lerp(0.490, 0.444, f);
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xS - 0.010, rCaseOuter + 0.018],
        [xS + 0.010, rCaseOuter + 0.018],
      ],
      [
        [xS - 0.010, rCaseOuter],
        [xS + 0.010, rCaseOuter],
      ],
      76,
      mats.titaniumDark,
      mats.cutCap
    );
  }

  // Thick-Walled Outer LPC Split Casing + Torque-Stripe Horizontal Split Flanges + Aft Bolted Flange
  const lpcPair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-1.55, 0.494],
      [-0.72, 0.442],
    ],
    [
      [-1.55, 0.452],
      [-0.72, 0.400],
    ],
    96,
    mats.titanium,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, -0.72, 0.400, 0.488, 0.036, 36, mats.titaniumDark, mats);
  addHorizontalSplitFlange(-1.52, -0.74, 0.492, 0.442, false, lpcPair.cut, mats, true);
  addHorizontalSplitFlange(-1.52, -0.74, 0.492, 0.442, false, lpcPair.full, mats, true);
  addHorizontalSplitFlange(-1.52, -0.74, 0.492, 0.442, true, lpcPair.full, mats, true);

  // Inter-Stage Surge Bleed Collector Manifold + 8 Articulated Bleed Doors + Twin Hydraulic Actuators (x = -0.78)
  const bleedRing = new THREE.Mesh(new THREE.TorusGeometry(0.460, 0.013, 10, 56).rotateY(Math.PI / 2), mats.anodizedBlue);
  bleedRing.position.x = -0.78;
  parent.add(bleedRing);

  const bleedDoors: THREE.Group[] = [];
  const bDoorGeo = createFilletedBoxGeo(0.088, 0.012, 0.072, 0.002);
  const bBellcrankGeo = createFilletedBoxGeo(0.014, 0.030, 0.010, 0.002);
  for (let d = 0; d < 8; d++) {
    const th = (d / 8) * Math.PI * 2 + 0.18;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 20 && deg < 126) continue;
    const holder = new THREE.Group();
    holder.rotation.x = th;
    holder.add(new THREE.Mesh(bBellcrankGeo, mats.goldCadmium).translateX(-0.77).translateY(0.466));
    const pivot = new THREE.Group();
    pivot.position.set(-0.82, 0.448, 0);
    pivot.add(new THREE.Mesh(bDoorGeo, mats.machinedAlum).translateX(0.044));
    holder.add(pivot);
    parent.add(holder);
    bleedDoors.push(pivot);
  }

  // Twin Hydraulic Surge Bleed Actuators at 4 o'clock & 8 o'clock
  [-2.15, -1.0].forEach((ang) => {
    const act = new THREE.Group();
    act.position.set(-0.84, Math.cos(ang) * 0.495, Math.sin(ang) * 0.495);
    act.rotation.x = ang;
    act.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.14, 12).rotateZ(Math.PI / 2), mats.anodizedRed));
    act.add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.09, 8).rotateZ(Math.PI / 2), mats.chromeRod).translateX(0.08));
    parent.add(act);
  });

  return { rotorGroup, bleedDoors, bleedRing };
}
