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
import { createAxialLathe, createFilletedBoxGeo, createParametricAirfoilGeo } from './mathCadKernel';

export interface TurbinesRig {
  hptRotor: THREE.Group;
  lptRotor: THREE.Group;
}

/**
 * SAE AS755 Stations 4-5: Heavy Thick-Wall 2-Stage Film-Cooled CMSX-4 HPT + TCF + 2-Stage Z-Shroud LPT
 * - Integral fir-tree blade root platforms & interlocking tip shrouds seated cleanly with zero gaps
 * - Thick inner & outer NGV shroud retention bands + HPT disc cooling cover plates & inter-stage seal drums
 * - Aft Forged Titanium Airframe Shear-Pin Thrust Mount + HPTACC/LPTACC cooling manifolds + 12 EGT probes & Mil-Spec harness
 */
export function buildTurbines(
  parent: THREE.Group,
  mats: MaterialLibrary,
  cutawayPairs: CutawayPair[]
): TurbinesRig {
  // --- 2-STAGE FILM-COOLED HPT (N2 Spool, x = 0.94 to 1.24) ---
  const hptRotor = new THREE.Group();
  parent.add(hptRotor);

  hptRotor.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [0.98, 0.228],
          [0.98, 0.266],
          [1.20, 0.266],
          [1.20, 0.228],
          [0.98, 0.228],
        ],
        64
      ),
      mats.heatTemperedInconel
    )
  );

  // HPT Forward Cooling Air Cover Plate with 12 Balance Bolt Bosses (x = 0.995)
  hptRotor.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [0.992, 0.145],
          [0.992, 0.246],
          [1.004, 0.246],
          [1.004, 0.145],
          [0.992, 0.145],
        ],
        56
      ),
      mats.titaniumDark
    )
  );

  // 18-Nozzle Pre-Swirl Disc Cooling Ring (x = 0.96)
  const preSwirlInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.010, 0.032, 10).rotateZ(Math.PI / 2), mats.machinedAlum, 18);
  const psd = new THREE.Object3D();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    psd.position.set(0.96, Math.cos(a) * 0.215, Math.sin(a) * 0.215);
    psd.rotation.set(a, 0.42, 0);
    psd.updateMatrix();
    preSwirlInst.setMatrixAt(i, psd.matrix);
  }
  preSwirlInst.instanceMatrix.needsUpdate = true;
  parent.add(preSwirlInst);

  [
    { xNgv: 0.97, xRot: 1.03, hub: 0.265, tip: 0.402, vN: 42, bN: 58 },
    { xNgv: 1.10, xRot: 1.16, hub: 0.262, tip: 0.418, vN: 46, bN: 62 },
  ].forEach((st, stIdx) => {
    const ngvGeo = createParametricAirfoilGeo({
      span: st.tip - st.hub + 0.006,
      chordRoot: 0.048,
      chordTip: 0.052,
      thicknessRoot: 0.011,
      thicknessTip: 0.010,
      twistRoot: -0.52,
      twistTip: -0.68,
      withRootPlatform: true,
      withTipShroud: true,
      spanSegs: 6,
      chordSegs: 5,
    });
    const vCut = createBladeRing({ count: st.vN, hubR: st.hub - 0.002, bladeGeo: ngvGeo, material: mats.hptFilmCooledHot, xPos: st.xNgv, cutawayOnly: true });
    const vFull = createBladeRing({ count: st.vN, hubR: st.hub - 0.002, bladeGeo: ngvGeo, material: mats.hptFilmCooledHot, xPos: st.xNgv, cutawayOnly: false });
    parent.add(vCut, vFull);
    cutawayPairs.push({ cut: vCut, full: vFull });

    // Thick Inner & Outer HPT NGV Shroud Retention Bands (zero floating gaps!)
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [st.xNgv - 0.024, st.hub + 0.009],
        [st.xNgv + 0.024, st.hub + 0.009],
      ],
      [
        [st.xNgv - 0.024, st.hub - 0.005],
        [st.xNgv + 0.024, st.hub - 0.005],
      ],
      72,
      mats.heatTemperedInconel,
      mats.cutCap
    );
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [st.xNgv - 0.024, st.tip + 0.014],
        [st.xNgv + 0.024, st.tip + 0.014],
      ],
      [
        [st.xNgv - 0.024, st.tip - 0.002],
        [st.xNgv + 0.024, st.tip - 0.002],
      ],
      72,
      mats.heatTemperedInconel,
      mats.cutCap
    );

    // Exposed Internal Hollow NGV Cooling Impingement Tube at Cutaway Edge
    if (stIdx === 0) {
      const impTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0056, 0.0056, st.tip - st.hub - 0.010, 10), mats.machinedAlum);
      const edgeAng = THREE.MathUtils.degToRad(131);
      impTube.position.set(st.xNgv, Math.cos(edgeAng) * ((st.hub + st.tip) * 0.5), Math.sin(edgeAng) * ((st.hub + st.tip) * 0.5));
      impTube.rotation.x = edgeAng;
      vCut.add(impTube);
    }

    hptRotor.add(createForgedRotorDisc(st.xRot, 0.118, st.hub, 0.050, 0.024, 0.044, mats.heatTemperedInconel, mats, true));
    const bGeo = createParametricAirfoilGeo({
      span: st.tip - st.hub,
      chordRoot: 0.044,
      chordTip: 0.040,
      thicknessRoot: 0.010,
      thicknessTip: 0.0062,
      twistRoot: 0.48,
      twistTip: 0.78,
      withRootPlatform: true,
      spanSegs: 6,
      chordSegs: 5,
    });
    hptRotor.add(createBladeRing({ count: st.bN, hubR: st.hub - 0.001, bladeGeo: bGeo, material: mats.hptFilmCooledHot, xPos: st.xRot }));
  });

  // Heavy Thick-Walled HPT Casing + TCF Load Struts (x = 1.24) + Aft Airframe Thrust Mount
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.94, 0.458],
      [1.24, 0.468],
    ],
    [
      [0.94, 0.412],
      [1.24, 0.422],
    ],
    92,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 1.24, 0.422, 0.514, 0.038, 38, mats.heatTemperedInconel, mats);

  // Forged Titanium Aft Airframe Shear-Pin Thrust Mount on top of TCF (12 o'clock, x = 1.24)
  const aftMount = new THREE.Group();
  aftMount.position.set(1.24, 0.542, 0);
  aftMount.add(new THREE.Mesh(createFilletedBoxGeo(0.12, 0.062, 0.16, 0.008), mats.titaniumDark));
  aftMount.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 14).rotateX(Math.PI / 2), mats.goldCadmium).translateY(0.038));
  parent.add(aftMount);

  const tcfStrutGeo = createParametricAirfoilGeo({
    span: 0.184,
    chordRoot: 0.056,
    chordTip: 0.060,
    thicknessRoot: 0.014,
    thicknessTip: 0.012,
    twistRoot: -0.18,
    twistTip: -0.08,
    withRootPlatform: true,
    withTipShroud: true,
    spanSegs: 4,
    chordSegs: 4,
  });
  const tcfCut = createBladeRing({ count: 8, hubR: 0.244, bladeGeo: tcfStrutGeo, material: mats.heatTemperedInconel, xPos: 1.24, cutawayOnly: true });
  const tcfFull = createBladeRing({ count: 8, hubR: 0.244, bladeGeo: tcfStrutGeo, material: mats.heatTemperedInconel, xPos: 1.24, cutawayOnly: false });
  parent.add(tcfCut, tcfFull);
  cutawayPairs.push({ cut: tcfCut, full: tcfFull });

  // --- 2-STAGE Z-SHROUDED LPT (N1 Spool, x = 1.26 to 1.56) ---
  const lptRotor = new THREE.Group();
  parent.add(lptRotor);

  lptRotor.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [1.30, 0.238],
          [1.54, 0.220],
          [1.54, 0.068],
          [1.48, 0.068],
          [1.30, 0.208],
          [1.30, 0.238],
        ],
        64
      ),
      mats.heatTemperedInconel
    )
  );

  for (let i = 0; i < 2; i++) {
    const f = i;
    const xNgv = 1.29 + i * 0.125;
    const xRot = xNgv + 0.060;
    const hubR = THREE.MathUtils.lerp(0.242, 0.222, f);
    const tipR = THREE.MathUtils.lerp(0.428, 0.440, f);
    const span = tipR - hubR;

    const ngvGeo = createParametricAirfoilGeo({
      span: span + 0.006,
      chordRoot: 0.044,
      chordTip: 0.048,
      thicknessRoot: 0.009,
      thicknessTip: 0.008,
      twistRoot: -0.45,
      twistTip: -0.65,
      withRootPlatform: true,
      withTipShroud: true,
      spanSegs: 6,
      chordSegs: 5,
    });
    const vCut = createBladeRing({ count: 48 + i * 4, hubR: hubR - 0.002, bladeGeo: ngvGeo, material: mats.turbineBladeHot, xPos: xNgv, cutawayOnly: true });
    const vFull = createBladeRing({ count: 48 + i * 4, hubR: hubR - 0.002, bladeGeo: ngvGeo, material: mats.turbineBladeHot, xPos: xNgv, cutawayOnly: false });
    parent.add(vCut, vFull);
    cutawayPairs.push({ cut: vCut, full: vFull });

    // Thick Inner & Outer LPT NGV Shroud Rings
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xNgv - 0.020, hubR + 0.008],
        [xNgv + 0.020, hubR + 0.008],
      ],
      [
        [xNgv - 0.020, hubR - 0.005],
        [xNgv + 0.020, hubR - 0.005],
      ],
      72,
      mats.heatTemperedInconel,
      mats.cutCap
    );
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [xNgv - 0.020, tipR + 0.012],
        [xNgv + 0.020, tipR + 0.012],
      ],
      [
        [xNgv - 0.020, tipR - 0.002],
        [xNgv + 0.020, tipR - 0.002],
      ],
      72,
      mats.heatTemperedInconel,
      mats.cutCap
    );

    lptRotor.add(createForgedRotorDisc(xRot, hubR - 0.048, hubR, 0.044, 0.020, 0.038, mats.heatTemperedInconel, mats, true));
    const bGeo = createParametricAirfoilGeo({
      span,
      chordRoot: 0.042,
      chordTip: 0.038,
      thicknessRoot: 0.008,
      thicknessTip: 0.0054,
      twistRoot: 0.44,
      twistTip: 0.76,
      withRootPlatform: true,
      withTipShroud: true,
      spanSegs: 6,
      chordSegs: 5,
    });
    lptRotor.add(createBladeRing({ count: 58 + i * 4, hubR: hubR - 0.001, bladeGeo: bGeo, material: mats.turbineBladeHot, xPos: xRot }));

    // Z-Shroud Double Knife-Edge Tip Seals
    lptRotor.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [xRot - 0.020, tipR - 0.005],
            [xRot - 0.020, tipR + 0.005],
            [xRot - 0.010, tipR + 0.012],
            [xRot - 0.005, tipR + 0.005],
            [xRot + 0.005, tipR + 0.005],
            [xRot + 0.010, tipR + 0.012],
            [xRot + 0.020, tipR + 0.005],
            [xRot + 0.020, tipR - 0.005],
            [xRot - 0.020, tipR - 0.005],
          ],
          68
        ),
        mats.turbineBladeHot
      )
    );
  }

  const lptPair = addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.24, 0.470],
      [1.56, 0.488],
    ],
    [
      [1.24, 0.424],
      [1.56, 0.442],
    ],
    92,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 1.56, 0.442, 0.536, 0.040, 40, mats.heatTemperedInconel, mats);
  addHorizontalSplitFlange(1.26, 1.54, 0.470, 0.486, false, lptPair.cut, mats, true);
  addHorizontalSplitFlange(1.26, 1.54, 0.470, 0.486, false, lptPair.full, mats, true);
  addHorizontalSplitFlange(1.26, 1.54, 0.470, 0.486, true, lptPair.full, mats, true);

  // HPTACC & LPTACC Active Clearance Control Spray Manifolds
  [1.00, 1.12, 1.34, 1.46].forEach((ax, idx) => {
    const rAcc = THREE.MathUtils.lerp(0.484, 0.508, idx / 3);
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [ax - 0.009, rAcc + 0.010],
        [ax + 0.009, rAcc + 0.010],
      ],
      [
        [ax - 0.009, rAcc - 0.008],
        [ax + 0.009, rAcc - 0.008],
      ],
      72,
      mats.machinedAlum,
      mats.cutCap
    );
  });
  addPipeWithFittings(
    parent,
    [
      [0.32, 0.45, -0.22],
      [1.02, 0.50, -0.24],
      [1.48, 0.52, -0.26],
    ],
    0.017,
    mats.machinedAlum,
    mats
  );

  // 12 Radial Chromel-Alumel EGT (T5) Thermocouple Probes + Braided Circumferential Harness & Mil-Spec Cannon Plug Box
  const egtCut = new THREE.Group();
  const egtFull = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * Math.PI * 2 + 0.14;
    const deg = THREE.MathUtils.radToDeg(th);
    addSensorProbe(egtFull, 1.52, 0.488, th, mats, 0.068, mats.ceramicWhite);
    if (!(deg > 16 && deg < 129)) addSensorProbe(egtCut, 1.52, 0.488, th, mats, 0.068, mats.ceramicWhite);
  }
  parent.add(egtCut, egtFull);
  cutawayPairs.push({ cut: egtCut, full: egtFull });

  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.512, 0.524],
      [1.528, 0.524],
    ],
    [
      [1.512, 0.510],
      [1.528, 0.510],
    ],
    72,
    mats.braidedStainless,
    mats.braidedStainless
  );
  const egtBox = new THREE.Group();
  egtBox.position.set(1.52, -0.528, -0.16);
  egtBox.add(new THREE.Mesh(createFilletedBoxGeo(0.082, 0.058, 0.048, 0.006), mats.titaniumDark));
  egtBox.add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.036, 12).rotateZ(Math.PI / 2), mats.goldCadmium).translateX(-0.052));
  parent.add(egtBox);

  return { hptRotor, lptRotor };
}
