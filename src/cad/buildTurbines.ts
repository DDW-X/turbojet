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
 * SAE AS755 Stations 4-5: 2-Stage Film-Cooled CMSX-4 HPT + TCF + 2-Stage Z-Shroud LPT + 12 EGT Probes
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
          [0.98, 0.264],
          [1.20, 0.264],
          [1.20, 0.228],
        ],
        64
      ),
      mats.heatTemperedInconel
    )
  );

  // 18-Nozzle Pre-Swirl Disc Cooling Ring (x = 0.96)
  const preSwirlInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0075, 0.0095, 0.030, 10).rotateZ(Math.PI / 2), mats.machinedAlum, 18);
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
      span: st.tip - st.hub,
      chordRoot: 0.046,
      chordTip: 0.050,
      thicknessRoot: 0.0105,
      thicknessTip: 0.0095,
      twistRoot: -0.52,
      twistTip: -0.68,
      spanSegs: 6,
      chordSegs: 5,
    });
    const vCut = createBladeRing({ count: st.vN, hubR: st.hub, bladeGeo: ngvGeo, material: mats.hptFilmCooledHot, xPos: st.xNgv, cutawayOnly: true });
    const vFull = createBladeRing({ count: st.vN, hubR: st.hub, bladeGeo: ngvGeo, material: mats.hptFilmCooledHot, xPos: st.xNgv, cutawayOnly: false });
    parent.add(vCut, vFull);
    cutawayPairs.push({ cut: vCut, full: vFull });

    // Exposed Internal Hollow NGV Cooling Impingement Tube at Cutaway Edge
    if (stIdx === 0) {
      const impTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, st.tip - st.hub - 0.012, 10), mats.machinedAlum);
      const edgeAng = THREE.MathUtils.degToRad(131);
      impTube.position.set(st.xNgv, Math.cos(edgeAng) * ((st.hub + st.tip) * 0.5), Math.sin(edgeAng) * ((st.hub + st.tip) * 0.5));
      impTube.rotation.x = edgeAng;
      vCut.add(impTube);
    }

    hptRotor.add(createForgedRotorDisc(st.xRot, 0.118, st.hub, 0.048, 0.022, 0.042, mats.heatTemperedInconel, mats, true));
    const bGeo = createParametricAirfoilGeo({
      span: st.tip - st.hub,
      chordRoot: 0.042,
      chordTip: 0.038,
      thicknessRoot: 0.0095,
      thicknessTip: 0.0058,
      twistRoot: 0.48,
      twistTip: 0.78,
      spanSegs: 6,
      chordSegs: 5,
    });
    hptRotor.add(createBladeRing({ count: st.bN, hubR: st.hub - 0.002, bladeGeo: bGeo, material: mats.hptFilmCooledHot, xPos: st.xRot }));
  });

  // HPT Casing + TCF Load Struts (x = 1.24)
  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [0.94, 0.452],
      [1.24, 0.462],
    ],
    [
      [0.94, 0.412],
      [1.24, 0.422],
    ],
    92,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 1.24, 0.422, 0.506, 0.034, 36, mats.heatTemperedInconel, mats);

  const tcfStrutGeo = createParametricAirfoilGeo({
    span: 0.175,
    chordRoot: 0.052,
    chordTip: 0.056,
    thicknessRoot: 0.013,
    thicknessTip: 0.011,
    twistRoot: -0.18,
    twistTip: -0.08,
    spanSegs: 4,
    chordSegs: 4,
  });
  const tcfCut = createBladeRing({ count: 8, hubR: 0.246, bladeGeo: tcfStrutGeo, material: mats.heatTemperedInconel, xPos: 1.24, cutawayOnly: true });
  const tcfFull = createBladeRing({ count: 8, hubR: 0.246, bladeGeo: tcfStrutGeo, material: mats.heatTemperedInconel, xPos: 1.24, cutawayOnly: false });
  parent.add(tcfCut, tcfFull);
  cutawayPairs.push({ cut: tcfCut, full: tcfFull });

  // --- 2-STAGE Z-SHROUDED LPT (N1 Spool, x = 1.26 to 1.56) ---
  const lptRotor = new THREE.Group();
  parent.add(lptRotor);

  lptRotor.add(
    new THREE.Mesh(
      createAxialLathe(
        [
          [1.30, 0.236],
          [1.54, 0.218],
          [1.54, 0.068],
          [1.48, 0.068],
          [1.30, 0.208],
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
      span,
      chordRoot: 0.042,
      chordTip: 0.046,
      thicknessRoot: 0.0085,
      thicknessTip: 0.0075,
      twistRoot: -0.45,
      twistTip: -0.65,
      spanSegs: 6,
      chordSegs: 5,
    });
    const vCut = createBladeRing({ count: 48 + i * 4, hubR, bladeGeo: ngvGeo, material: mats.turbineBladeHot, xPos: xNgv, cutawayOnly: true });
    const vFull = createBladeRing({ count: 48 + i * 4, hubR, bladeGeo: ngvGeo, material: mats.turbineBladeHot, xPos: xNgv, cutawayOnly: false });
    parent.add(vCut, vFull);
    cutawayPairs.push({ cut: vCut, full: vFull });

    lptRotor.add(createForgedRotorDisc(xRot, hubR - 0.048, hubR, 0.042, 0.018, 0.036, mats.heatTemperedInconel, mats, true));
    const bGeo = createParametricAirfoilGeo({
      span,
      chordRoot: 0.040,
      chordTip: 0.036,
      thicknessRoot: 0.0075,
      thicknessTip: 0.005,
      twistRoot: 0.44,
      twistTip: 0.76,
      spanSegs: 6,
      chordSegs: 5,
    });
    lptRotor.add(createBladeRing({ count: 58 + i * 4, hubR: hubR - 0.002, bladeGeo: bGeo, material: mats.turbineBladeHot, xPos: xRot }));

    // Z-Shroud Double Knife-Edge Tip Seals
    lptRotor.add(
      new THREE.Mesh(
        createAxialLathe(
          [
            [xRot - 0.018, tipR - 0.004],
            [xRot - 0.018, tipR + 0.004],
            [xRot - 0.009, tipR + 0.011],
            [xRot - 0.005, tipR + 0.004],
            [xRot + 0.005, tipR + 0.004],
            [xRot + 0.009, tipR + 0.011],
            [xRot + 0.018, tipR + 0.004],
            [xRot + 0.018, tipR - 0.004],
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
      [1.24, 0.464],
      [1.56, 0.482],
    ],
    [
      [1.24, 0.424],
      [1.56, 0.442],
    ],
    92,
    mats.heatTemperedInconel,
    mats.cutCap
  );
  addBoltedFlange(parent, cutawayPairs, 1.56, 0.442, 0.528, 0.036, 38, mats.heatTemperedInconel, mats);
  addHorizontalSplitFlange(1.26, 1.54, 0.464, 0.480, false, lptPair.cut, mats, true);
  addHorizontalSplitFlange(1.26, 1.54, 0.464, 0.480, false, lptPair.full, mats, true);
  addHorizontalSplitFlange(1.26, 1.54, 0.464, 0.480, true, lptPair.full, mats, true);

  // HPTACC & LPTACC Active Clearance Control Spray Manifolds
  [1.00, 1.12, 1.34, 1.46].forEach((ax, idx) => {
    const rAcc = THREE.MathUtils.lerp(0.478, 0.502, idx / 3);
    addCutawaySolid(
      parent,
      cutawayPairs,
      [
        [ax - 0.008, rAcc + 0.009],
        [ax + 0.008, rAcc + 0.009],
      ],
      [
        [ax - 0.008, rAcc - 0.007],
        [ax + 0.008, rAcc - 0.007],
      ],
      72,
      mats.machinedAlum,
      mats.cutCap
    );
  });
  addPipeWithFittings(
    parent,
    [
      [0.32, 0.44, -0.22],
      [1.02, 0.49, -0.24],
      [1.48, 0.51, -0.26],
    ],
    0.016,
    mats.machinedAlum,
    mats
  );

  // 12 Radial Chromel-Alumel EGT (T5) Thermocouple Probes + Circumferential Harness & Junction Box
  const egtCut = new THREE.Group();
  const egtFull = new THREE.Group();
  for (let i = 0; i < 12; i++) {
    const th = (i / 12) * Math.PI * 2 + 0.14;
    const deg = THREE.MathUtils.radToDeg(th);
    addSensorProbe(egtFull, 1.52, 0.482, th, mats, 0.068, mats.ceramicWhite);
    if (!(deg > 16 && deg < 129)) addSensorProbe(egtCut, 1.52, 0.482, th, mats, 0.068, mats.ceramicWhite);
  }
  parent.add(egtCut, egtFull);
  cutawayPairs.push({ cut: egtCut, full: egtFull });

  addCutawaySolid(
    parent,
    cutawayPairs,
    [
      [1.515, 0.516],
      [1.525, 0.516],
    ],
    [
      [1.515, 0.508],
      [1.525, 0.508],
    ],
    72,
    mats.braidedStainless,
    mats.braidedStainless
  );
  parent.add(
    new THREE.Mesh(createFilletedBoxGeo(0.072, 0.052, 0.040, 0.006), mats.titaniumDark)
      .translateX(1.52)
      .translateY(-0.52)
      .translateZ(-0.16)
  );

  return { hptRotor, lptRotor };
}
