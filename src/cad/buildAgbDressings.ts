import * as THREE from 'three';
import {
  AGB_GEAR_MODULE_M,
  IGB_APEX_X,
  RATIO_AGB1_TO_N2,
  Z_IGB_TOWER,
  Z_TGB_AGB,
  Z_TGB_TOWER,
} from '../config/constants';
import type { MaterialLibrary } from '../materials/materialLibrary';
import { addPipeWithFittings } from './cadPrimitives';
import {
  computeGearCenterDistance,
  computeMeshedGearPhase,
  createAxialLathe,
  createConicalBevelGear,
  createExactInvoluteGearGeo,
  createFilletedBoxGeo,
  createSmoothSolidCutawayRevolve,
  resampleProfileSpline,
} from './mathCadKernel';

export interface AgbGearEntry {
  mesh: THREE.Mesh;
  theta0: number;
  ratioToN2: number;
}

export interface AgbDressingsRig {
  towerShaftSpinner: THREE.Group;
  agbInputShaftSpinner: THREE.Group;
  agbExactGears: AgbGearEntry[];
  leftServicePanel: THREE.Group;
  rightServicePanel: THREE.Group;
}

/**
 * Conformal Slim Bottom-Mounted Cast-Magnesium AGB + Exact m=4.0mm Phase-Locked Involute Spur Train
 * + 6 Accessories (ATS, Main HMU, High-Flow AB Fuel Pump, Finned IDG, Lube/Scavenge Pump, Hydraulic Pump)
 * + Finned Dual-Channel FADEC/DEEC with 4 Mil-Spec Cannon Connectors & Braided Avionics Harness Matrix
 * + Hydraulic Supply/Return Loops to Con-Di Nozzle Actuators + High-Pressure Fuel & Oil Plumbing
 * + Sleek Supersonic Outer Shroud & Hinged Service Panels (ZERO bulky subsonic fan nacelle!)
 */
export function buildAgbDressings(
  agbParent: THREE.Group,
  shroudParent: THREE.Group,
  mats: MaterialLibrary
): AgbDressingsRig {
  const AGB_GEAR_X = -0.92;
  const m = AGB_GEAR_MODULE_M;
  const TGB_APEX_Y = -0.62;
  const R_igb1 = 0.140;
  const R_igb2 = 0.105;
  const L_igb = Math.hypot(R_igb1, R_igb2);
  const R_tgb1 = 0.046;
  const R_tgb2 = 0.063;
  const L_tgb = Math.hypot(R_tgb1, R_tgb2);

  // Radial Tower Shaft Housing & Bevel Gear Drive from N2
  agbParent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.040, 0.44, 20), mats.titaniumDark)
      .translateX(IGB_APEX_X)
      .translateY(-0.38)
  );
  const towerShaftSpinner = new THREE.Group();
  towerShaftSpinner.position.set(IGB_APEX_X, 0, 0);
  towerShaftSpinner.add(
    createConicalBevelGear(Z_IGB_TOWER, R_igb2, L_igb, 0.036, new THREE.Vector3(0, -1, 0), mats.darkSteel, mats.machinedAlum)
  );
  const tShaftLen = Math.abs(TGB_APEX_Y) - R_igb1 - R_tgb2 + 0.04;
  towerShaftSpinner.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, tShaftLen, 16), mats.n2ShaftInconel).translateY(
      -(R_igb1 + tShaftLen * 0.5) + 0.02
    )
  );
  const lowerPinion = createConicalBevelGear(Z_TGB_TOWER, R_tgb1, L_tgb, 0.024, new THREE.Vector3(0, 1, 0), mats.darkSteel, mats.machinedAlum);
  lowerPinion.position.set(0, TGB_APEX_Y, 0);
  towerShaftSpinner.add(lowerPinion);
  agbParent.add(towerShaftSpinner);

  // Transfer Gearbox (TGB) Housing & AGB Input Shaft
  agbParent.add(new THREE.Mesh(createFilletedBoxGeo(0.14, 0.12, 0.13, 0.016), mats.castMagAgb).translateX(IGB_APEX_X - 0.04).translateY(TGB_APEX_Y));
  const agbInputShaftSpinner = new THREE.Group();
  agbInputShaftSpinner.position.set(IGB_APEX_X, TGB_APEX_Y, 0);
  agbInputShaftSpinner.add(
    createConicalBevelGear(Z_TGB_AGB, R_tgb2, L_tgb, 0.024, new THREE.Vector3(-1, 0, 0), mats.darkSteel, mats.machinedAlum)
  );
  const inShaftLen = Math.abs(AGB_GEAR_X - IGB_APEX_X);
  agbInputShaftSpinner.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, inShaftLen, 14).rotateZ(Math.PI / 2), mats.n1ShaftSteel).translateX(-inShaftLen * 0.5)
  );
  agbParent.add(agbInputShaftSpinner);

  // Slim Conformal Cast-Magnesium AGB Crescent Housing
  const crescent = new THREE.Shape();
  const rIn = 0.50;
  const rOut = 0.72;
  const a0 = -Math.PI * 0.74;
  const a1 = -Math.PI * 0.26;
  for (let i = 0; i <= 32; i++) {
    const a = THREE.MathUtils.lerp(a0, a1, i / 32);
    if (i === 0) crescent.moveTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
    else crescent.lineTo(Math.cos(a) * rOut, Math.sin(a) * rOut);
  }
  for (let i = 32; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(a0, a1, i / 32);
    crescent.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
  }
  crescent.closePath();
  const agbGeo = new THREE.ExtrudeGeometry(crescent, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  agbGeo.translate(0, 0, -0.09);
  agbGeo.rotateY(Math.PI / 2);
  agbParent.add(new THREE.Mesh(agbGeo, mats.castMagAgb).translateX(-1.02));
  agbParent.add(new THREE.Mesh(createFilletedBoxGeo(0.022, 0.18, 0.36, 0.020), mats.cutCap).translateX(AGB_GEAR_X - 0.014).translateY(TGB_APEX_Y));

  // Exact m = 4.0 mm 6-Gear Phase-Locked Involute Spur Train
  interface GearNode {
    id: number;
    Z: number;
    y: number;
    z: number;
    theta0: number;
    ratioToN2: number;
  }
  const gears: GearNode[] = [];
  const agbExactGears: AgbGearEntry[] = [];

  const addGear = (id: number, Z: number, y: number, z: number, parentIdx: number | null): GearNode => {
    let theta0 = 0.0;
    let ratioToN2 = RATIO_AGB1_TO_N2;
    if (parentIdx !== null) {
      const p = gears[parentIdx];
      theta0 = computeMeshedGearPhase(p.Z, p.theta0, p.y, p.z, Z, y, z);
      ratioToN2 = -(p.Z / Z) * p.ratioToN2;
    }
    const gObj: GearNode = { id, Z, y, z, theta0, ratioToN2 };
    gears.push(gObj);
    const gMesh = new THREE.Mesh(
      createExactInvoluteGearGeo(Z, m, 0.020, 0.010),
      id === 1 ? mats.goldCadmium : mats.machinedAlumAO
    );
    gMesh.position.set(AGB_GEAR_X, y, z);
    gMesh.rotation.x = -theta0;
    agbParent.add(gMesh);
    agbExactGears.push({ mesh: gMesh, theta0, ratioToN2 });
    agbParent.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.10, 12).rotateZ(Math.PI / 2), mats.n1ShaftSteel)
        .translateX(AGB_GEAR_X - 0.036)
        .translateY(y)
        .translateZ(z)
    );
    return gObj;
  };

  const g1 = addGear(1, 22, TGB_APEX_Y, 0.0, null);
  const C12 = computeGearCenterDistance(22, 18, m);
  const g2 = addGear(2, 18, g1.y + C12 * Math.sin(0.24), g1.z - C12 * Math.cos(0.24), 0);
  const C23 = computeGearCenterDistance(18, 20, m);
  const g3 = addGear(3, 20, g2.y + C23 * Math.sin(0.45), g2.z - C23 * Math.cos(0.45), 1);
  const g4 = addGear(4, 18, g1.y + C12 * Math.sin(0.24), g1.z + C12 * Math.cos(0.24), 0);
  const C45 = computeGearCenterDistance(18, 24, m);
  const g5 = addGear(5, 24, g4.y + C45 * Math.sin(0.45), g4.z + C45 * Math.cos(0.45), 3);
  const C46 = computeGearCenterDistance(18, 14, m);
  const g6 = addGear(6, 14, g4.y - C46, g4.z, 3);

  // All 6 AGB Accessories:
  // (1) Pneumatic Air Turbine Starter (ATS) with sculpted volute (g3)
  const atsGrp = new THREE.Group();
  atsGrp.position.set(AGB_GEAR_X - 0.22, g3.y, g3.z);
  atsGrp.add(new THREE.Mesh(createAxialLathe([[-0.12, 0.042], [-0.09, 0.066], [0.05, 0.070], [0.10, 0.048], [-0.12, 0.042]], 24), mats.machinedAlum));
  atsGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.018, 12, 24).rotateY(Math.PI / 2), mats.titaniumDark).translateX(-0.03));
  agbParent.add(atsGrp);

  // (2) Main Hydro-Mechanical Unit (HMU) (g2)
  agbParent.add(new THREE.Mesh(createFilletedBoxGeo(0.16, 0.095, 0.095, 0.010), mats.machinedAlum).translateX(AGB_GEAR_X - 0.20).translateY(g2.y).translateZ(g2.z));

  // (3) High-Flow Afterburner Fuel Pump (g6)
  const abPump = new THREE.Group();
  abPump.position.set(AGB_GEAR_X - 0.19, g6.y, g6.z);
  abPump.add(new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.14, 18).rotateZ(Math.PI / 2), mats.anodizedRed));
  abPump.add(new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.005, 8, 18).rotateY(Math.PI / 2), mats.goldCadmium).translateX(-0.03));
  agbParent.add(abPump);

  // (4) Finned Integrated Drive Generator (IDG) (g5)
  const idgGrp = new THREE.Group();
  idgGrp.position.set(AGB_GEAR_X - 0.22, g5.y, g5.z);
  idgGrp.add(new THREE.Mesh(createAxialLathe([[-0.11, 0.052], [-0.08, 0.068], [0.08, 0.068], [0.10, 0.050], [-0.11, 0.052]], 24), mats.darkSteel));
  for (let f = -0.06; f <= 0.06; f += 0.020) {
    idgGrp.add(new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.0035, 6, 18).rotateY(Math.PI / 2), mats.titaniumDark).translateX(f));
  }
  agbParent.add(idgGrp);

  // (5) Lube & Scavenge Pump (g1 aft)
  agbParent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.12, 16).rotateZ(Math.PI / 2), mats.castMagAgb)
      .translateX(AGB_GEAR_X + 0.12)
      .translateY(g1.y - 0.04)
      .translateZ(g1.z)
  );

  // (6) Engine-Driven Hydraulic Pump (EDP) for Con-Di A8/A9 Nozzle (g4)
  agbParent.add(
    new THREE.Mesh(createAxialLathe([[-0.09, 0.038], [-0.07, 0.048], [0.08, 0.048], [0.10, 0.036], [-0.09, 0.038]], 20), mats.anodizedBlue)
      .translateX(AGB_GEAR_X - 0.20)
      .translateY(g4.y)
      .translateZ(g4.z)
  );

  // Welded Aluminum Oil Tank with Translucent Amber Sight Glass & Spin-On Filter
  const tankGrp = new THREE.Group();
  tankGrp.position.set(-1.18, -0.52, -0.34);
  tankGrp.rotation.x = 0.48;
  tankGrp.add(new THREE.Mesh(createAxialLathe([[-0.14, 0.036], [-0.12, 0.082], [0.11, 0.085], [0.15, 0.054], [-0.14, 0.036]], 24).rotateZ(Math.PI / 2), mats.machinedAlum));
  tankGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.032, 12), mats.anodizedRed).translateY(0.15));
  tankGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.095, 10), mats.sightGlass).translateX(0.085).translateZ(0.018));
  tankGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.062, 8), mats.oilFluid).translateX(0.085).translateY(-0.014).translateZ(0.018));
  tankGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.082, 16), mats.anodizedBlue).translateX(-0.095).translateY(-0.05));
  agbParent.add(tankGrp);

  // Finned FOHE / FCOC Cooler + 3 Bayonet Magnetic Chip Detectors (MCDs)
  const fohe = new THREE.Group();
  fohe.position.set(-0.56, -0.56, -0.30);
  fohe.add(new THREE.Mesh(createFilletedBoxGeo(0.18, 0.08, 0.09, 0.008), mats.titaniumDark));
  for (let f = -0.06; f <= 0.06; f += 0.016) fohe.add(new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.088, 0.096), mats.machinedAlum).translateX(f));
  agbParent.add(fohe);

  [
    [-0.74, -0.44, -0.22],
    [1.46, -0.46, -0.28],
    [-0.92, -0.74, -0.18],
  ].forEach(([mx, my, mz]) => {
    agbParent.add(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.026, 6), mats.goldCadmium).translateX(mx).translateY(my).translateZ(mz));
  });

  // Dual-Channel FADEC / DEEC with Heatsink Cooling Fins & 4 Mil-Spec Circular Cannon Plugs
  const fadec = new THREE.Group();
  fadec.position.set(-1.34, -0.24, -0.54);
  fadec.rotation.x = 0.36;
  fadec.add(new THREE.Mesh(createFilletedBoxGeo(0.32, 0.25, 0.090, 0.010), mats.titaniumDark));
  for (let fin = -0.12; fin <= 0.12; fin += 0.024) {
    fadec.add(new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.22, 0.016), mats.machinedAlum).translateX(fin).translateZ(-0.052));
  }
  [-0.09, -0.03, 0.03, 0.09].forEach((cx, idx) => {
    fadec.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.048, 12), idx % 2 === 0 ? mats.anodizedBlue : mats.anodizedRed).translateX(cx).translateY(-0.145));
    fadec.add(new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.012, 8), mats.goldCadmium).translateX(cx).translateY(-0.126));
  });
  agbParent.add(fadec);

  // Twin Finned "DANGER 20,000V" Ignition Exciter Boxes
  [-0.14, 0.10].forEach((zOff) => {
    const exc = new THREE.Group();
    exc.position.set(-0.42, -0.54, zOff - 0.28);
    exc.rotation.x = 0.42;
    exc.add(new THREE.Mesh(createFilletedBoxGeo(0.19, 0.095, 0.075, 0.006), mats.darkSteel));
    exc.add(new THREE.Mesh(new THREE.PlaneGeometry(0.175, 0.082), mats.exciterPlate).translateZ(0.040));
    agbParent.add(exc);
  });

  // Safety-Wired Engraved Titanium "NASA GLENN // STJ-593X APEX" Data Plate (Front Lower Inlet/LPC Flank)
  const plateGrp = new THREE.Group();
  plateGrp.position.set(-1.95, -0.18, 0.535);
  plateGrp.rotation.x = -0.32;
  plateGrp.add(new THREE.Mesh(createFilletedBoxGeo(0.28, 0.14, 0.012, 0.003), mats.titaniumDark));
  plateGrp.add(new THREE.Mesh(new THREE.PlaneGeometry(0.265, 0.128), mats.nasaPlate).translateZ(0.008));
  const wireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.12, 0.052, 0.011),
    new THREE.Vector3(0, 0.058, 0.012),
    new THREE.Vector3(0.12, 0.052, 0.011),
  ]);
  plateGrp.add(new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 12, 0.0014, 5, false), mats.chromeRod));
  agbParent.add(plateGrp);

  // High-Pressure Fuel, Oil, Hydraulic & Braided FADEC Avionics Harness Matrix
  addPipeWithFittings(agbParent, [[-0.92, -0.58, -0.10], [-0.20, -0.44, -0.34], [0.36, -0.46, -0.22]], 0.012, mats.anodizedRed, mats);
  addPipeWithFittings(agbParent, [[-0.92, -0.66, 0.08], [0.45, -0.50, -0.24], [1.84, -0.53, -0.14]], 0.014, mats.braidedStainless, mats, true);
  // Blue Hydraulic Supply Loop from EDP to Aft Con-Di Nozzle Actuators
  addPipeWithFittings(agbParent, [[-1.08, -0.54, 0.14], [0.20, -0.49, 0.24], [1.45, -0.52, 0.24], [2.46, -0.51, 0.18]], 0.010, mats.anodizedBlue, mats);
  // Braided FADEC Avionics Harness routed to VSV Actuators & EGT Junction Box
  addPipeWithFittings(agbParent, [[-1.34, -0.36, -0.52], [-0.45, -0.36, -0.48], [0.45, -0.38, -0.44], [1.48, -0.50, -0.22]], 0.008, mats.goldCadmium, mats);

  // Sleek Thick-Walled Supersonic Outer Shroud & Hinged Service Panels (High-Fineness-Ratio Turbojet Pod)
  const shroudOuter = resampleProfileSpline(
    [
      [-1.55, 0.556],
      [-0.40, 0.576],
      [1.10, 0.572],
      [2.65, 0.556],
    ],
    44
  );
  const shroudInner = resampleProfileSpline(
    [
      [-1.55, 0.532],
      [-0.40, 0.552],
      [1.10, 0.548],
      [2.65, 0.532],
    ],
    44
  );

  const rightServicePanel = new THREE.Group();
  rightServicePanel.position.set(0, 0.56, 0.03);
  const rShell = createSmoothSolidCutawayRevolve(
    shroudOuter,
    shroudInner,
    THREE.MathUtils.degToRad(4),
    THREE.MathUtils.degToRad(172),
    60,
    mats.shroudSkin,
    mats.titaniumDark
  );
  rShell.position.set(0, -0.56, -0.03);
  rightServicePanel.add(rShell);

  const leftServicePanel = new THREE.Group();
  leftServicePanel.position.set(0, 0.56, -0.03);
  const lShell = createSmoothSolidCutawayRevolve(
    shroudOuter,
    shroudInner,
    THREE.MathUtils.degToRad(184),
    THREE.MathUtils.degToRad(172),
    60,
    mats.shroudSkin,
    mats.titaniumDark
  );
  lShell.position.set(0, -0.56, 0.03);
  leftServicePanel.add(lShell);

  shroudParent.add(rightServicePanel, leftServicePanel);

  return {
    towerShaftSpinner,
    agbInputShaftSpinner,
    agbExactGears,
    leftServicePanel,
    rightServicePanel,
  };
}
