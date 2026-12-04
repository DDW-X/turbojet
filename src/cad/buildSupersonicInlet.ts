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
 * SAE AS755 Stations 0-2: High-Density Axisymmetric Translating-Spike Supersonic Inlet (J58 / Mirage Class)
 * - Double-wall conical Mach 3.2 shock spike with internal hydraulic ballscrew actuator & acme threads
 * - Shock-trap porous bleed bands + internal bleed plenum + external circumferential bleed dump louvers
 * - Sharp supersonic Ti/Inconel cowl lip + heated anti-ice piccolo ring + 6 hollow anti-ice radial struts
 * - 8 Forward shock-control bypass doors + 8 Aft tertiary suck-in doors with hinges & hydraulic pushrods
 * - External structural stiffening rings (4), axial stringer ribs (12), dual pitot/Mach rakes,
 *   and Variable IGV unison actuation ring with 28 crank arms & pivot bosses
 */
export function buildSupersonicInlet(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): SupersonicInletRig {
  // 1. Sharp Supersonic Axisymmetric Cowl Lip & Double-Wall Diffuser Duct (x = -3.05 to -1.55)
  const lipOuter = resampleProfileSpline(
    [
      [-3.05, 0.482],
      [-2.94, 0.508],
      [-2.62, 0.536],
      [-2.10, 0.530],
      [-1.55, 0.500],
    ],
    56
  );
  const lipInner = resampleProfileSpline(
    [
      [-3.05, 0.476],
      [-2.90, 0.464],
      [-2.54, 0.454],
      [-2.10, 0.462],
      [-1.55, 0.452],
    ],
    56
  );
  const cowlPair = addCutawaySolid(parent, cutawayPairs, lipOuter, lipInner, 116, mats.intakeLip, mats.cutCap, mats.titanium);

  // 4 External Circumferential Structural Stiffening Rings on Inlet Casing
  [-2.78, -2.42, -2.02, -1.72].forEach((rx) => {
    const rBase = THREE.MathUtils.lerp(0.514, 0.512, (rx + 2.78) / 1.06);
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [rx - 0.014, rBase + 0.024],
        [rx + 0.014, rBase + 0.024],
      ],
      [
        [rx - 0.014, rBase],
        [rx + 0.014, rBase],
      ],
      84,
      mats.titaniumDark,
      mats.cutCap
    );
  });

  // 12 Axial External Stiffening Stringer Ribs
  const ribGeo = createFilletedBoxGeo(1.18, 0.018, 0.014, 0.003);
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * Math.PI * 2 + 0.12;
    const deg = THREE.MathUtils.radToDeg(th);
    const ribFull = new THREE.Mesh(ribGeo, mats.titaniumDark);
    ribFull.position.set(-2.22, Math.cos(th) * 0.535, Math.sin(th) * 0.535);
    ribFull.rotation.x = th;
    cowlPair.full.add(ribFull);
    if (!(deg > 16 && deg < 129)) cowlPair.cut.add(ribFull.clone());
  }

  // Heated Anti-Ice Piccolo Ring inside hollow leading edge (x = -2.86) + Anti-Ice Supply Line
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [-2.88, 0.494],
      [-2.84, 0.494],
    ],
    [
      [-2.88, 0.472],
      [-2.84, 0.472],
    ],
    76,
    mats.machinedAlum,
    mats.goldCadmium
  );
  addPipeWithFittings(
    parent,
    [
      [-1.60, 0.48, -0.22],
      [-2.15, 0.52, -0.24],
      [-2.84, 0.48, -0.20],
    ],
    0.014,
    mats.dimpledBlanket,
    mats,
    true
  );

  // Bolted Interface Flange to LPC (x = -1.55, 48 hex bolts)
  addBoltedFlange(parent, cutawayPairs, -1.55, 0.452, 0.546, 0.038, 48, mats.titaniumDark, mats);

  // 2. Central Hydraulic Ballscrew Translation Rail + Acme Screw Threads + Fixed Centerbody Support Cylinder
  const screwX0 = -2.72;
  const screwLen = 1.18;
  parent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, screwLen, 18).rotateZ(Math.PI / 2), mats.chromeRod).translateX(
      screwX0 + screwLen * 0.5
    )
  );
  // Machined ballscrew acme thread collars along the translation rail
  const threadInst = new THREE.InstancedMesh(new THREE.TorusGeometry(0.027, 0.0032, 6, 18).rotateY(Math.PI / 2), mats.darkSteel, 28);
  const td = new THREE.Object3D();
  for (let i = 0; i < 28; i++) {
    td.position.set(-2.66 + i * 0.034, 0, 0);
    td.updateMatrix();
    threadInst.setMatrixAt(i, td.matrix);
  }
  threadInst.instanceMatrix.needsUpdate = true;
  parent.add(threadInst);

  // Fixed Centerbody Support Housing & Hydraulic Spike Actuator Cylinder (x = -2.14 to -1.55)
  parent.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [-2.14, 0.034],
          [-2.14, 0.118],
          [-2.04, 0.175],
          [-1.55, 0.192],
          [-1.55, 0.034],
        ],
        64
      ),
      mats.titaniumDark
    )
  );
  // Red hydraulic actuator barrel inside centerbody
  parent.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.34, 20).rotateZ(Math.PI / 2), mats.anodizedRed).translateX(-1.82)
  );
  parent.add(
    new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.008, 8, 24).rotateY(Math.PI / 2), mats.bearingBronze).translateX(-2.00)
  );

  // 3. Double-Wall Axisymmetric Translating Mach Shock Spike / Centerbody (x_tip = -3.32 at M=0, +0.52m aft at M=3.2)
  const spikeGroup = new THREE.Group();
  const spikeOuter = resampleProfileSpline(
    [
      [-3.32, 0.004],
      [-3.02, 0.104],
      [-2.62, 0.232],
      [-2.30, 0.280],
      [-2.06, 0.258],
      [-1.92, 0.194],
    ],
    56
  );
  const spikeInner = resampleProfileSpline(
    [
      [-3.22, 0.003],
      [-2.96, 0.088],
      [-2.60, 0.208],
      [-2.30, 0.254],
      [-2.06, 0.232],
      [-1.92, 0.170],
    ],
    56
  );
  // Thick-walled cutaway spike so you can see the internal ballscrew, bleed plenum & structural bulkheads!
  addCutawaySolid(spikeGroup, cutawayPairs, spikeOuter, spikeInner, 88, mats.titanium, mats.cutCap, mats.titaniumDark);

  // Solid Heat-Tempered Inconel 718 Thermal Nose Cone Tip (stagnation temp ~650 K at Mach 3.2)
  const tipPts = resampleProfileSpline(
    [
      [-3.32, 0.003],
      [-3.18, 0.049],
      [-3.02, 0.104],
    ],
    24
  );
  spikeGroup.add(new THREE.Mesh(createAxialLathe(tipPts, 64), mats.heatTemperedInconel));

  // Internal spike structural bulkhead rings + ballscrew nut carrier
  [-2.68, -2.32, -2.02].forEach((bx, idx) => {
    const rBulk = [0.202, 0.250, 0.222][idx];
    spikeGroup.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [bx - 0.012, 0.036],
            [bx - 0.012, rBulk],
            [bx + 0.012, rBulk],
            [bx + 0.012, 0.036],
          ],
          48
        ),
        mats.machinedAlum
      )
    );
  });
  spikeGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.09, 16).rotateZ(Math.PI / 2), mats.goldCadmium).translateX(-2.32));

  // 7 Boundary-Layer Porous Shock-Trap Bleed Rings on Spike Shoulder (x = -2.52..-2.18)
  for (let r = 0; r < 7; r++) {
    const bx = -2.52 + r * 0.052;
    const br = THREE.MathUtils.lerp(0.244, 0.281, Math.sin((r / 6) * Math.PI * 0.72));
    const bleedBand = new THREE.Mesh(new THREE.TorusGeometry(br, 0.0038, 6, 48).rotateY(Math.PI / 2), mats.carbonSeal);
    bleedBand.position.x = bx;
    spikeGroup.add(bleedBand);
  }
  parent.add(spikeGroup);

  // 4. 8 Forward Shock-Control Bypass Doors (x = -2.56) + 8 Aft Tertiary Suck-In Doors (x = -2.06) with Hinges & Pushrods
  const fwdBypassDoors: THREE.Group[] = [];
  const auxDoors: THREE.Group[] = [];
  const fwdDoorGeo = createFilletedBoxGeo(0.18, 0.014, 0.135, 0.003);
  const aftDoorGeo = createFilletedBoxGeo(0.22, 0.014, 0.145, 0.003);
  const hingeGeo = createFilletedBoxGeo(0.026, 0.022, 0.016, 0.003);
  const pushrodGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.12, 8).rotateZ(0.45);

  for (let d = 0; d < 8; d++) {
    const th = (d / 8) * Math.PI * 2 + 0.2;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 18 && deg < 128) continue;

    // Forward bypass louver door
    const fHolder = new THREE.Group();
    fHolder.rotation.x = th;
    fHolder.add(new THREE.Mesh(hingeGeo, mats.titaniumDark).translateX(-2.64).translateY(0.542));
    const fPivot = new THREE.Group();
    fPivot.position.set(-2.64, 0.532, 0);
    fPivot.add(new THREE.Mesh(fwdDoorGeo, mats.titanium).translateX(0.09));
    fHolder.add(fPivot);
    parent.add(fHolder);
    fwdBypassDoors.push(fPivot);

    // Aft tertiary suck-in door with hydraulic bellcrank & pushrod
    const aHolder = new THREE.Group();
    aHolder.rotation.x = th;
    aHolder.add(new THREE.Mesh(hingeGeo, mats.titaniumDark).translateX(-2.18).translateY(0.538));
    aHolder.add(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.09, 10).rotateZ(Math.PI / 2), mats.anodizedBlue).translateX(-2.26).translateY(0.548));
    const aPivot = new THREE.Group();
    aPivot.position.set(-2.18, 0.520, 0);
    aPivot.add(new THREE.Mesh(aftDoorGeo, mats.machinedAlum).translateX(0.11));
    aPivot.add(new THREE.Mesh(pushrodGeo, mats.chromeRod).translateX(0.05).translateY(0.032));
    aHolder.add(aPivot);
    parent.add(aHolder);
    auxDoors.push(aPivot);
  }

  // 5. 6 Hollow Airfoil Front-Frame Radial Support Struts with Anti-Ice Passages (x = -1.78)
  const strutGeo = createParametricAirfoilGeo({
    span: 0.270,
    chordRoot: 0.165,
    chordTip: 0.155,
    thicknessRoot: 0.022,
    thicknessTip: 0.018,
    twistRoot: 0,
    twistTip: 0,
    isDcaSupersonic: true,
    spanSegs: 6,
    chordSegs: 6,
  });
  const strutCut = createBladeRing({ count: 6, hubR: 0.186, bladeGeo: strutGeo, material: mats.titaniumDark, xPos: -1.78, cutawayOnly: true });
  const strutFull = createBladeRing({ count: 6, hubR: 0.186, bladeGeo: strutGeo, material: mats.titaniumDark, xPos: -1.78, cutawayOnly: false });
  parent.add(strutCut, strutFull);
  cutawayPairs.push({ cut: strutCut, full: strutFull });

  // 6. Dual Pitot-Static / Mach-Rake & T1/P1 TAT Probes at 11 o'clock & 1 o'clock
  addSensorProbe(parent, -2.54, 0.535, THREE.MathUtils.degToRad(-24), mats, 0.10, mats.chromeRod);
  addSensorProbe(parent, -2.40, 0.535, THREE.MathUtils.degToRad(-12), mats, 0.09, mats.goldCadmium);
  addSensorProbe(parent, -1.90, 0.525, THREE.MathUtils.degToRad(-32), mats, 0.08, mats.anodizedBlue);

  // 7. Variable Inlet Guide Vanes (IGV, x = -1.60) + External IGV Unison Actuation Ring & 28 Crank Arms
  const igvGeo = createParametricAirfoilGeo({
    span: 0.258,
    chordRoot: 0.068,
    chordTip: 0.064,
    thicknessRoot: 0.0085,
    thicknessTip: 0.0062,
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

  const igvUnisonRing = new THREE.Mesh(new THREE.TorusGeometry(0.528, 0.009, 8, 56).rotateY(Math.PI / 2), mats.machinedAlum);
  igvUnisonRing.position.x = -1.60;
  parent.add(igvUnisonRing);

  const armGeo = createFilletedBoxGeo(0.012, 0.030, 0.008, 0.002);
  for (let k = 0; k < 28; k++) {
    const th = (k / 28) * Math.PI * 2;
    const deg = THREE.MathUtils.radToDeg(th);
    if (deg > 18 && deg < 128) continue;
    const arm = new THREE.Mesh(armGeo, mats.goldCadmium);
    arm.position.set(-1.60, Math.cos(th) * 0.514, Math.sin(th) * 0.514);
    arm.rotation.x = th;
    parent.add(arm);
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
