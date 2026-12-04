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
 * SAE AS755 Stations 2-2.5: 6-Stage Axial Low-Pressure Compressor (Zero Bypass)
 * - Slim high-speed Ti-6Al-4V forged rotor discs/blisks
 * - Double-Circular-Arc (DCA) transonic twisted airfoils
 * - Interlocking stator shroud rings + animated inter-stage surge bleed manifold & doors
 */
export function buildLpCompressor(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): LpCompressorRig {
  const rotorGroup = new THREE.Group();
  parent.add(rotorGroup);

  // Forged Titanium LPC Rotor Drum (x = -1.52 to -0.74)
  rotorGroup.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-1.52, 0.068],
          [-1.52, 0.190],
          [-0.74, 0.252],
          [-0.74, 0.068],
        ],
        64
      ),
      mats.titaniumDark
    )
  );

  // 6 Axial LPC Stages (x = -1.48 to -0.82)
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const xR = -1.48 + i * 0.130;
    const xS = xR + 0.062;
    const hubR = THREE.MathUtils.lerp(0.192, 0.248, f);
    const tipR = THREE.MathUtils.lerp(0.448, 0.398, f);
    const span = tipR - hubR;

    rotorGroup.add(createForgedRotorDisc(xR, 0.068, hubR, 0.048, 0.020, 0.042, mats.titanium, mats));

    const rGeo = createParametricAirfoilGeo({
      span,
      chordRoot: THREE.MathUtils.lerp(0.062, 0.044, f),
      chordTip: THREE.MathUtils.lerp(0.056, 0.040, f),
      thicknessRoot: 0.0072,
      thicknessTip: 0.0044,
      twistRoot: 0.44,
      twistTip: 0.76,
      isDcaSupersonic: true,
      endBend: true,
      spanSegs: 6,
      chordSegs: 5,
    });
    rotorGroup.add(
      createBladeRing({
        count: Math.round(THREE.MathUtils.lerp(28, 44, f)),
        hubR: hubR - 0.002,
        bladeGeo: rGeo,
        material: mats.machinedAlum,
        xPos: xR,
      })
    );

    const sGeo = createParametricAirfoilGeo({
      span: span - 0.005,
      chordRoot: THREE.MathUtils.lerp(0.052, 0.040, f),
      chordTip: THREE.MathUtils.lerp(0.054, 0.042, f),
      thicknessRoot: 0.0064,
      thicknessTip: 0.0054,
      twistRoot: -0.36,
      twistTip: -0.56,
      isDcaSupersonic: true,
      spanSegs: 5,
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

    // Interlocking stator shroud ring
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xS - 0.016, hubR + 0.007],
        [xS + 0.016, hubR + 0.007],
      ],
      [
        [xS - 0.016, hubR + 0.002],
        [xS + 0.016, hubR + 0.002],
      ],
      64,
      mats.titaniumDark,
      mats.cutCap
    );
  }

  // Outer LPC Casing + Horizontal Split Flanges + Inter-Stage Bleed Flange
  const lpcPair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-1.55, 0.492],
      [-0.72, 0.440],
    ],
    [
      [-1.55, 0.452],
      [-0.72, 0.400],
    ],
    96,
    mats.titanium,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, -0.72, 0.400, 0.484, 0.034, 34, mats.titaniumDark, mats);
  addHorizontalSplitFlange(-1.52, -0.74, 0.490, 0.440, false, lpcPair.cut, mats, true);
  addHorizontalSplitFlange(-1.52, -0.74, 0.490, 0.440, false, lpcPair.full, mats, true);
  addHorizontalSplitFlange(-1.52, -0.74, 0.490, 0.440, true, lpcPair.full, mats, true);

  // Inter-Stage Surge Bleed Manifold Ring & 8 Animated Bleed Doors (x = -0.78)
  const bleedRing = new THREE.Mesh(new THREE.TorusGeometry(0.456, 0.012, 8, 48).rotateY(Math.PI / 2), mats.anodizedBlue);
  bleedRing.position.x = -0.78;
  parent.add(bleedRing);

  const bleedDoors: THREE.Group[] = [];
  const bDoorGeo = createFilletedBoxGeo(0.08, 0.01, 0.068, 0.002);
  for (let d = 0; d < 8; d++) {
    const th = (d / 8) * Math.PI * 2 + 0.18;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 20 && deg < 126) continue;
    const holder = new THREE.Group();
    holder.rotation.x = th;
    const pivot = new THREE.Group();
    pivot.position.set(-0.82, 0.446, 0);
    pivot.add(new THREE.Mesh(bDoorGeo, mats.machinedAlum).translateX(0.04));
    holder.add(pivot);
    parent.add(holder);
    bleedDoors.push(pivot);
  }

  return { rotorGroup, bleedDoors, bleedRing };
}
