import * as THREE from 'three';
import { EXPLODE_OFFSETS, RATIO_AGB1_TO_N2, RATIO_TOWER_TO_N2, type ModuleKey } from '../config/constants';
import type { ViewMode } from '../config/state';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import { createCombustorFireShader, type CombustorFireBundle } from '../shaders/combustorFireShader';
import { createAfterburnerFireShader, type AfterburnerFireBundle } from '../shaders/afterburnerFireShader';
import { createExhaustPlumeShader, type ExhaustPlumeBundle } from '../shaders/exhaustPlumeShader';
import { createFuelSprayShaders, type FuelSprayShaderSet } from '../shaders/fuelSprayShader';
import { updateSparkPlasmaArcs, type SparkArcEntry } from '../effects/SparkPlasmaRig';
import type { CutawayPair } from './cadPrimitives';
import { buildSupersonicInlet, type SupersonicInletRig } from './buildSupersonicInlet';
import { buildLpCompressor, type LpCompressorRig } from './buildLpCompressor';
import { buildHpCompressorVsv, type HpCompressorVsvRig } from './buildHpCompressorVsv';
import { buildCombustor, type CombustorRig } from './buildCombustor';
import { buildTurbines, type TurbinesRig } from './buildTurbines';
import { buildAfterburner, type AfterburnerRig } from './buildAfterburner';
import { buildConDiNozzle, type ConDiNozzleRig } from './buildConDiNozzle';
import { buildShaftsBearings, type ShaftsBearingsRig } from './buildShaftsBearings';
import { buildAgbDressings, type AgbDressingsRig } from './buildAgbDressings';

export interface AssembledTurbojet {
  root: THREE.Group;
  modules: Record<ModuleKey, THREE.Group>;
  cutawayPairs: CutawayPair[];
  sparkRigs: SparkArcEntry[];
  combustorFire: CombustorFireBundle;
  afterburnerFire: AfterburnerFireBundle;
  exhaustPlume: ExhaustPlumeBundle;
  fuelSpray: FuelSprayShaderSet;
  inletRig: SupersonicInletRig;
  lpcRig: LpCompressorRig;
  hpcRig: HpCompressorVsvRig;
  combustorRig: CombustorRig;
  turbinesRig: TurbinesRig;
  afterburnerRig: AfterburnerRig;
  nozzleRig: ConDiNozzleRig;
  shaftsRig: ShaftsBearingsRig;
  agbRig: AgbDressingsRig;
  applyViewMode: (mode: ViewMode) => void;
  updateKinematics: (
    physics: TurbojetPhysicsEngine,
    camera: THREE.Camera,
    dt: number,
    simClock: number,
    jitterVal: number,
    explodeCurrent: number,
    viewMode: ViewMode,
    flirEnabled: boolean
  ) => void;
}

/**
 * Master Modular Assembly for STJ-593X "APEX" Supersonic Afterburning Turbojet
 */
export function assembleTurbojetEngine(
  mats: MaterialLibrary,
  volNoise3D: THREE.Data3DTexture
): AssembledTurbojet {
  const root = new THREE.Group();
  const modules: Record<ModuleKey, THREE.Group> = {
    inlet: new THREE.Group(),
    lpc: new THREE.Group(),
    hpc: new THREE.Group(),
    combustor: new THREE.Group(),
    turbines: new THREE.Group(),
    afterburner: new THREE.Group(),
    nozzle: new THREE.Group(),
    shafts: new THREE.Group(),
    agb: new THREE.Group(),
    shroud: new THREE.Group(),
  };

  (Object.entries(modules) as Array<[ModuleKey, THREE.Group]>).forEach(([key, grp]) => {
    grp.userData.moduleKey = key;
    root.add(grp);
  });

  const cutawayPairs: CutawayPair[] = [];
  const sparkRigs: SparkArcEntry[] = [];

  const combustorFire = createCombustorFireShader(volNoise3D);
  const afterburnerFire = createAfterburnerFireShader(volNoise3D);
  const exhaustPlume = createExhaustPlumeShader(volNoise3D);
  const fuelSpray = createFuelSprayShaders();

  const inletRig = buildSupersonicInlet(modules.inlet, mats, cutawayPairs);
  const lpcRig = buildLpCompressor(modules.lpc, mats, cutawayPairs);
  const hpcRig = buildHpCompressorVsv(modules.hpc, mats, cutawayPairs);
  const combustorRig = buildCombustor(modules.combustor, mats, cutawayPairs, combustorFire, fuelSpray, sparkRigs);
  const turbinesRig = buildTurbines(modules.turbines, mats, cutawayPairs);
  const afterburnerRig = buildAfterburner(modules.afterburner, mats, cutawayPairs, afterburnerFire, fuelSpray, sparkRigs);
  const nozzleRig = buildConDiNozzle(modules.nozzle, mats, exhaustPlume);
  const shaftsRig = buildShaftsBearings(modules.shafts, mats, cutawayPairs);
  const agbRig = buildAgbDressings(modules.agb, modules.shroud, mats);

  let panelAngleCurrent = 0.0;
  let panelAngleTarget = 0.0;
  let lastVsvPitchDeg = -999;
  const vsvDummy = new THREE.Object3D();
  const tmpCamLocal = new THREE.Vector3();

  const applyViewMode = (mode: ViewMode): void => {
    const showCutaway = mode === 'cutaway';
    const showShroud = mode === 'shroud' || mode === 'panels' || mode === 'xray';
    const isXray = mode === 'xray';

    cutawayPairs.forEach((p) => {
      p.cut.visible = showCutaway;
      p.full.visible = !showCutaway;
    });
    combustorFire.uniforms.uCutaway.value = showCutaway ? 1.0 : 0.0;
    afterburnerFire.uniforms.uCutaway.value = showCutaway ? 1.0 : 0.0;
    modules.shroud.visible = showShroud;
    panelAngleTarget = mode === 'panels' ? THREE.MathUtils.degToRad(58) : 0.0;

    mats.shroudSkin.transparent = isXray;
    mats.shroudSkin.opacity = isXray ? 0.22 : 1.0;
    mats.shroudSkin.depthWrite = !isXray;
    mats.shroudSkin.needsUpdate = true;
  };

  const updateKinematics = (
    physics: TurbojetPhysicsEngine,
    camera: THREE.Camera,
    dt: number,
    simClock: number,
    jitterVal: number,
    explodeCurrent: number,
    viewMode: ViewMode,
    flirEnabled: boolean
  ): void => {
    // 1. Coaxial Rotors (N1 = LPC + LPT + N1 Shaft; N2 = HPC + HPT + N2 Shaft)
    lpcRig.rotorGroup.rotation.x = physics.n1Angle;
    turbinesRig.lptRotor.rotation.x = physics.n1Angle;
    shaftsRig.n1Shaft.rotation.x = physics.n1Angle;

    hpcRig.rotorGroup.rotation.x = physics.n2Angle;
    turbinesRig.hptRotor.rotation.x = physics.n2Angle;
    shaftsRig.n2Shaft.rotation.x = physics.n2Angle;

    // 2. Bevel Tower + Exact m=4.0mm Phase-Locked AGB Gears + 6 Windowed Bronze Bearings
    agbRig.towerShaftSpinner.rotation.y = physics.n2Angle * RATIO_TOWER_TO_N2;
    agbRig.agbInputShaftSpinner.rotation.x = -physics.n2Angle * RATIO_AGB1_TO_N2;
    for (let i = 0; i < agbRig.agbExactGears.length; i++) {
      const g = agbRig.agbExactGears[i];
      g.mesh.rotation.x = -(g.theta0 + physics.n2Angle * g.ratioToN2);
    }
    for (let i = 0; i < shaftsRig.epicyclicBearings.length; i++) {
      const eb = shaftsRig.epicyclicBearings[i];
      if (eb.shaft === 'n1') eb.group.rotation.x = 0.5 * physics.n1Angle;
      else if (eb.shaft === 'n2') eb.group.rotation.x = 0.5 * physics.n2Angle;
      else eb.group.rotation.x = (eb.rIn * physics.n1Angle + eb.rOut * physics.n2Angle) / (eb.rIn + eb.rOut);
    }

    // 3. Supersonic Inlet Translating Shock Spike, Forward Shock-Control Doors & Aft Tertiary Suck-In Doors
    inletRig.spikeGroup.position.x = physics.spikePosM;
    const auxAngle = -physics.auxDoorOpen * THREE.MathUtils.degToRad(26);
    for (let i = 0; i < inletRig.auxDoors.length; i++) inletRig.auxDoors[i].rotation.z = auxAngle;
    const fwdBypassAngle = physics.flightMach > 1.3 ? Math.min(1, (physics.flightMach - 1.3) / 1.8) * THREE.MathUtils.degToRad(18) : 0;
    for (let i = 0; i < inletRig.fwdBypassDoors.length; i++) inletRig.fwdBypassDoors[i].rotation.z = fwdBypassAngle;
    inletRig.igvUnisonRing.rotation.x = (physics.vsvAngleDeg / 38.0) * 0.16;
    (inletRig.surgeFlashCone.material as THREE.MeshBasicMaterial).opacity = physics.surgeFlash * 0.85;

    // 4. Inter-Stage LPC Surge Bleed Doors & Live Pitching IGV + 6-Stage HPC VSV
    const bleedAngle = -physics.bleedDoorOpen * THREE.MathUtils.degToRad(32);
    for (let i = 0; i < lpcRig.bleedDoors.length; i++) lpcRig.bleedDoors[i].rotation.z = bleedAngle;
    lpcRig.bleedRing.rotation.x = physics.bleedDoorOpen * 0.14;

    const vsvNorm = physics.vsvAngleDeg / 38.0;
    for (let i = 0; i < hpcRig.unisonRings.length; i++) hpcRig.unisonRings[i].rotation.x = vsvNorm * 0.18;
    for (let i = 0; i < hpcRig.torqueShafts.length; i++) {
      hpcRig.torqueShafts[i].group.rotation.x = hpcRig.torqueShafts[i].baseAngle + vsvNorm * 0.44;
    }
    for (let i = 0; i < hpcRig.actuatorPistons.length; i++) {
      hpcRig.actuatorPistons[i].mesh.position.x = hpcRig.actuatorPistons[i].baseX - vsvNorm * 0.075;
    }

    if (Math.abs(physics.vsvAngleDeg - lastVsvPitchDeg) > 0.18) {
      lastVsvPitchDeg = physics.vsvAngleDeg;
      const basePitchRad = THREE.MathUtils.degToRad(physics.vsvAngleDeg);
      const pitchRing = (inst: THREE.InstancedMesh, weight: number): void => {
        const meta = inst.userData.bladeMeta as { angles: number[]; hubR: number; xPos: number };
        for (let k = 0; k < meta.angles.length; k++) {
          const th = meta.angles[k];
          vsvDummy.position.set(meta.xPos, Math.cos(th) * meta.hubR, Math.sin(th) * meta.hubR);
          vsvDummy.rotation.set(th, 0, 0);
          vsvDummy.rotateY(basePitchRad * weight);
          vsvDummy.updateMatrix();
          inst.setMatrixAt(k, vsvDummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      };
      pitchRing(viewMode === 'cutaway' ? inletRig.igvCut : inletRig.igvFull, 1.0);
      for (let r = 0; r < hpcRig.internalStatorRings.length; r++) {
        const entry = hpcRig.internalStatorRings[r];
        pitchRing(viewMode === 'cutaway' ? entry.cut : entry.full, entry.stageWeight);
      }
    }

    // 5. Independent A8/A9 Con-Di Nozzle Petals + Turkey Feathers + Aft Clamshell Bucket Reverser
    nozzleRig.updateGeometry(physics.a8Frac, physics.a9Frac, physics.reverserDeploy);

    // 6. Service Panels & Exploded Axial Teardown
    panelAngleCurrent += (panelAngleTarget - panelAngleCurrent) * Math.min(1, dt * 6.0);
    agbRig.rightServicePanel.rotation.x = -panelAngleCurrent;
    agbRig.leftServicePanel.rotation.x = panelAngleCurrent;

    (Object.keys(EXPLODE_OFFSETS) as ModuleKey[]).forEach((k) => {
      modules[k].position.x = EXPLODE_OFFSETS[k] * explodeCurrent;
    });
    modules.agb.position.y = -0.28 * explodeCurrent;

    // 7. Synchronized 3-Stage Volumetric Plasma Shaders + Fuel Sprays + 20kV Spark Arcs
    root.updateMatrixWorld(true);
    mats.thermalUniforms.uCoreTempC.value = physics.thermalMetalC;
    mats.thermalUniforms.uAbTempC.value = physics.abMetalC;

    const combOn = (physics.flameIntensity + physics.lightOffPulse) > 0.015 && physics.igniteWave > 0.005 && !flirEnabled;
    combustorRig.volCut.visible = combOn && viewMode === 'cutaway';
    combustorRig.volFull.visible = combOn && viewMode !== 'cutaway';
    if (combOn) {
      const targetVol = viewMode === 'cutaway' ? combustorRig.volCut : combustorRig.volFull;
      targetVol.worldToLocal(tmpCamLocal.copy(camera.position));
      combustorFire.uniforms.uCamLocal.value.copy(tmpCamLocal);
      combustorFire.uniforms.uTime.value = simClock;
      combustorFire.uniforms.uJitter.value = jitterVal;
      combustorFire.uniforms.uIntensity.value = physics.flameIntensity;
      combustorFire.uniforms.uFuelFlow.value = physics.mdotCoreFuel;
      combustorFire.uniforms.uPulse.value = physics.lightOffPulse;
      combustorFire.uniforms.uIgniteWave.value = physics.igniteWave;
    }

    const abOn = (physics.abZoneLevel + physics.abConcussionPulse * 0.3) > 0.015 && !flirEnabled;
    afterburnerRig.volCut.visible = abOn && viewMode === 'cutaway';
    afterburnerRig.volFull.visible = abOn && viewMode !== 'cutaway';
    if (abOn) {
      const targetVol = viewMode === 'cutaway' ? afterburnerRig.volCut : afterburnerRig.volFull;
      targetVol.worldToLocal(tmpCamLocal.copy(camera.position));
      afterburnerFire.uniforms.uCamLocal.value.copy(tmpCamLocal);
      afterburnerFire.uniforms.uTime.value = simClock;
      afterburnerFire.uniforms.uJitter.value = jitterVal;
      afterburnerFire.uniforms.uAbLevel.value = physics.abZoneLevel;
      afterburnerFire.uniforms.uAbZone.value = physics.abZone;
      afterburnerFire.uniforms.uPulse.value = physics.abConcussionPulse;
    }

    const plumeOn = (physics.flameIntensity > 0.02 || physics.abZoneLevel > 0.01) && !flirEnabled && physics.reverserDeploy < 0.7;
    nozzleRig.exhaustVolProxy.visible = plumeOn;
    if (plumeOn) {
      nozzleRig.exhaustVolProxy.worldToLocal(tmpCamLocal.copy(camera.position));
      exhaustPlume.uniforms.uCamLocal.value.copy(tmpCamLocal);
      exhaustPlume.uniforms.uTime.value = simClock;
      exhaustPlume.uniforms.uJitter.value = jitterVal;
      exhaustPlume.uniforms.uIntensity.value = physics.flameIntensity;
      exhaustPlume.uniforms.uAbLevel.value = physics.abZoneLevel;
      exhaustPlume.uniforms.uMach.value = physics.M9;
      exhaustPlume.uniforms.uMj.value = physics.Mj;
      exhaustPlume.uniforms.uLc.value = physics.shockCellLengthM;
      exhaustPlume.uniforms.uJetSpeed.value = 1.0 + physics.V9 / 340.0;
      exhaustPlume.uniforms.uA8Frac.value = physics.a8Frac;
      exhaustPlume.uniforms.uA9Frac.value = physics.a9Frac;
    }

    fuelSpray.mistUniforms.uTime.value = simClock;
    fuelSpray.mistUniforms.uMist.value = physics.fuelMistIntensity;
    fuelSpray.swirlUniforms.uTime.value = simClock;
    fuelSpray.swirlUniforms.uInt.value = flirEnabled ? 0.0 : physics.flameIntensity;
    fuelSpray.swirlUniforms.uWave.value = physics.igniteWave;
    fuelSpray.abSprayUniforms.uTime.value = simClock;
    fuelSpray.abSprayUniforms.uAbLevel.value = flirEnabled ? 0.0 : physics.abZoneLevel;

    const abTorchFlash = physics.abTorchActive ? Math.max(0.75, physics.sparkFlash) : 0.0;
    updateSparkPlasmaArcs(sparkRigs, mats, physics.sparkFlash, abTorchFlash);
  };

  return {
    root,
    modules,
    cutawayPairs,
    sparkRigs,
    combustorFire,
    afterburnerFire,
    exhaustPlume,
    fuelSpray,
    inletRig,
    lpcRig,
    hpcRig,
    combustorRig,
    turbinesRig,
    afterburnerRig,
    nozzleRig,
    shaftsRig,
    agbRig,
    applyViewMode,
    updateKinematics,
  };
}
