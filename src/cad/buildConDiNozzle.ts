import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { ExhaustPlumeBundle } from '../shaders/exhaustPlumeShader';
import { createFilletedBoxGeo } from './mathCadKernel';
import { getConDiNozzleRadius } from '../physics/aerodynamics';

export interface ConDiNozzleRig {
  primaryPivots: THREE.Group[];
  secondaryPivots: THREE.Group[];
  turkeyFeathers: THREE.Group[];
  masterActuatorRing: THREE.Mesh;
  secondarySyncRing: THREE.Mesh;
  topBucketPivot: THREE.Group;
  bottomBucketPivot: THREE.Group;
  exhaustVolProxy: THREE.Mesh;
  updateGeometry: (a8Frac: number, a9Frac: number, revDeploy: number) => void;
}

/**
 * SAE AS755 Stations 7-9: High-Density Articulated Variable Con-Di Nozzle (J79 / F100 / Olympus 593 Class)
 * - 18 Primary Convergent Flaps + 18 Interleaved Seals with forged hinge clevises, cam tracks, roller bearings & bellcranks
 * - Heavy Hydraulic Master Sync Ring + 6 Dual-Line Hydraulic Nozzle Actuators + Secondary Area Sync Ring
 * - 18 Secondary Divergent Flaps + 18 External Aerodynamic "Turkey-Feather" Fairings with A-frame pushrods & dog-bone links
 * - Olympus 593 / Concorde Aft Target-Type Clamshell Bucket Thrust Reverser with double-wall ribbed buckets,
 *   cast hinge trunnions, twin hydraulic scissor actuators, chrome piston rods & blast deflection louvers
 */
export function buildConDiNozzle(
  parent: THREE.Group,
  mats: MaterialLibrary,
  exhaustPlume: ExhaustPlumeBundle
): ConDiNozzleRig {
  const N_PETALS = 18;
  const primaryPivots: THREE.Group[] = [];
  const secondaryPivots: THREE.Group[] = [];
  const turkeyFeathers: THREE.Group[] = [];

  // Heavy Hydraulic Master Sync Ring (A8 Throat Control) + Secondary A9 Sync Ring
  const masterActuatorRing = new THREE.Mesh(new THREE.TorusGeometry(0.518, 0.020, 12, 56).rotateY(Math.PI / 2), mats.titaniumDark);
  masterActuatorRing.position.x = 2.74;
  parent.add(masterActuatorRing);

  const secondarySyncRing = new THREE.Mesh(new THREE.TorusGeometry(0.498, 0.013, 10, 56).rotateY(Math.PI / 2), mats.machinedAlum);
  secondarySyncRing.position.x = 3.16;
  parent.add(secondarySyncRing);

  // 6 Heavy Dual-Line Hydraulic Nozzle Actuators (each with cylinder, mounting clevis, chrome piston rod & hydraulic line)
  for (let r = 0; r < 6; r++) {
    const th = (r / 6) * Math.PI * 2;
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    const actGrp = new THREE.Group();
    actGrp.position.set(2.58, cy * 0.548, cz * 0.548);
    actGrp.rotation.x = th;
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.30, 12).rotateZ(Math.PI / 2), mats.anodizedRed));
    actGrp.add(new THREE.Mesh(createFilletedBoxGeo(0.036, 0.034, 0.036, 0.004), mats.titaniumDark).translateX(-0.15));
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.22, 10).rotateZ(Math.PI / 2), mats.chromeRod).translateX(0.18));
    // Hydraulic supply/return jumper manifold
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.24, 6).rotateZ(Math.PI / 2), mats.goldCadmium).translateY(0.022));
    parent.add(actGrp);
  }

  // 18 Primary Convergent Petals + 18 Interleaved Seals + 18 Secondary Divergent Flaps + 18 Turkey Feathers
  const priGeo = createFilletedBoxGeo(0.41, 0.017, 0.142, 0.003);
  const priRibGeo = createFilletedBoxGeo(0.36, 0.014, 0.016, 0.002);
  const priSealGeo = createFilletedBoxGeo(0.39, 0.010, 0.074, 0.002);
  const clevisGeo = createFilletedBoxGeo(0.034, 0.028, 0.038, 0.003);
  const secGeo = createFilletedBoxGeo(0.49, 0.016, 0.146, 0.003);
  const turkeyGeo = createFilletedBoxGeo(0.58, 0.015, 0.158, 0.004);
  const rollerGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.024, 10).rotateX(Math.PI / 2);

  for (let i = 0; i < N_PETALS; i++) {
    const th = (i / N_PETALS) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.x = th;

    // Forged Hinge Clevis anchored to rear augmenter flange
    holder.add(new THREE.Mesh(clevisGeo, mats.titaniumDark).translateX(2.76).translateY(0.456));

    // Primary Convergent Petal pivoting at x = 2.76, r = 0.442
    const priPivot = new THREE.Group();
    priPivot.position.set(2.76, 0.442, 0);
    const priMesh = new THREE.Mesh(priGeo, mats.nozzlePetalTi);
    priMesh.position.set(0.205, 0, 0);
    priMesh.castShadow = true;
    const priRib = new THREE.Mesh(priRibGeo, mats.titaniumDark);
    priRib.position.set(0.20, 0.012, 0);
    const priSeal = new THREE.Mesh(priSealGeo, mats.darkSteel);
    priSeal.position.set(0.195, -0.010, 0.068);
    const roller = new THREE.Mesh(rollerGeo, mats.chromeRod);
    roller.position.set(0.075, 0.020, 0);
    priPivot.add(priMesh, priRib, priSeal, roller);
    holder.add(priPivot);
    primaryPivots.push(priPivot);

    // Secondary Divergent Petal pivoting at throat (x = 3.16, r = r8)
    const secPivot = new THREE.Group();
    secPivot.position.set(3.16, 0.34, 0);
    const secMesh = new THREE.Mesh(secGeo, mats.nozzlePetalTi);
    secMesh.position.set(0.245, 0, 0);
    secMesh.castShadow = true;
    const secInner = new THREE.Mesh(createFilletedBoxGeo(0.46, 0.007, 0.130, 0.002), mats.abVGutterHot);
    secInner.position.set(0.24, -0.010, 0);
    // Trailing-edge hinge bracket & cam ear
    const secBracket = new THREE.Mesh(createFilletedBoxGeo(0.042, 0.026, 0.022, 0.003), mats.machinedAlum);
    secBracket.position.set(0.36, 0.018, 0);
    secPivot.add(secMesh, secInner, secBracket);
    holder.add(secPivot);
    secondaryPivots.push(secPivot);

    // External Aerodynamic "Turkey-Feather" Fairing Flap with Articulated A-Frame Pushrods & Dog-Bone Links
    const tfPivot = new THREE.Group();
    tfPivot.position.set(2.94, 0.494, 0);
    const tfMesh = new THREE.Mesh(turkeyGeo, mats.heatTemperedInconel);
    tfMesh.position.set(0.29, 0, 0);
    tfMesh.castShadow = true;
    const tfRib = new THREE.Mesh(createFilletedBoxGeo(0.50, 0.012, 0.016, 0.002), mats.titaniumDark);
    tfRib.position.set(0.28, 0.012, 0);
    // Twin A-frame pushrod struts linking turkey feather to secondary flap
    [-0.036, 0.036].forEach((zOff) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.15, 6), mats.chromeRod);
      strut.position.set(0.46, -0.055, zOff);
      tfPivot.add(strut);
    });
    tfPivot.add(tfMesh, tfRib);
    holder.add(tfPivot);
    turkeyFeathers.push(tfPivot);

    parent.add(holder);
  }

  // Olympus 593 / Concorde Aft Target-Type Clamshell Bucket Thrust Reverser (Double-Wall Ribbed Buckets + Trunnions + Hydraulic Scissor Actuators)
  const buildBucket = (isTop: boolean): THREE.Group => {
    const sign = isTop ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(3.68, 0, 0);

    // Heavy cast pivot trunnion hubs on both sides
    [-0.50, 0.50].forEach((zSide) => {
      pivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.048, 16).rotateX(Math.PI / 2), mats.titaniumDark).translateZ(zSide));
      pivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.062, 12).rotateX(Math.PI / 2), mats.goldCadmium).translateZ(zSide));
    });

    // Double-wall curved clamshell bucket (outer heat-tempered Inconel + inner hot-gas liner)
    const bucketOuterGeo = new THREE.CylinderGeometry(0.53, 0.53, 0.58, 32, 1, true, isTop ? -Math.PI * 0.42 : Math.PI * 0.58, Math.PI * 0.84);
    bucketOuterGeo.rotateZ(-Math.PI / 2);
    const outerMat = mats.heatTemperedInconel.clone();
    outerMat.side = THREE.DoubleSide;
    const bucketOuter = new THREE.Mesh(bucketOuterGeo, outerMat);
    bucketOuter.position.set(-0.29, sign * 0.04, 0);
    bucketOuter.castShadow = true;
    pivot.add(bucketOuter);

    const bucketInnerGeo = new THREE.CylinderGeometry(0.505, 0.505, 0.54, 28, 1, true, isTop ? -Math.PI * 0.40 : Math.PI * 0.60, Math.PI * 0.80);
    bucketInnerGeo.rotateZ(-Math.PI / 2);
    const innerMat = mats.abScreechLinerHot.clone();
    innerMat.side = THREE.DoubleSide;
    const bucketInner = new THREE.Mesh(bucketInnerGeo, innerMat);
    bucketInner.position.set(-0.29, sign * 0.04, 0);
    pivot.add(bucketInner);

    // 3 External structural stiffening ribs across the clamshell bucket spine
    [-0.46, -0.29, -0.12].forEach((rx) => {
      const ribGeo = new THREE.TorusGeometry(0.536, 0.011, 6, 24, Math.PI * 0.82);
      ribGeo.rotateY(Math.PI / 2);
      ribGeo.rotateX(isTop ? -Math.PI * 0.41 : Math.PI * 0.59);
      const rib = new THREE.Mesh(ribGeo, mats.titaniumDark);
      rib.position.set(rx, sign * 0.04, 0);
      pivot.add(rib);
    });

    // Twin hydraulic scissor arms + red hydraulic actuator cylinders + chrome piston rods
    [-0.48, 0.48].forEach((zSide) => {
      const arm = new THREE.Mesh(createFilletedBoxGeo(0.42, 0.040, 0.020, 0.004), mats.titaniumDark);
      arm.position.set(-0.20, sign * 0.25, zSide);
      arm.rotation.z = sign * -0.45;
      pivot.add(arm);

      const hydCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 12).rotateZ(Math.PI / 2), mats.anodizedRed);
      hydCyl.position.set(-0.28, sign * 0.14, zSide + Math.sign(zSide) * 0.025);
      pivot.add(hydCyl);

      const hydRod = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.20, 8).rotateZ(Math.PI / 2), mats.chromeRod);
      hydRod.position.set(-0.12, sign * 0.14, zSide + Math.sign(zSide) * 0.025);
      pivot.add(hydRod);
    });

    parent.add(pivot);
    return pivot;
  };

  const topBucketPivot = buildBucket(true);
  const bottomBucketPivot = buildBucket(false);

  // Tight Tapered Frustum Proxy for 64-Step Beer-Lambert Supersonic Mach-Diamond Plume (x = 2.76..10.60)
  const exProxyGeo = new THREE.CylinderGeometry(1.02, 0.54, 7.84, 28, 1, false).rotateZ(-Math.PI / 2).translate(6.68, 0, 0);
  const exhaustVolProxy = new THREE.Mesh(exProxyGeo, exhaustPlume.material);
  exhaustVolProxy.renderOrder = 6;
  exhaustVolProxy.userData.excludeFromFit = true;
  parent.add(exhaustVolProxy);

  const updateGeometry = (a8Frac: number, a9Frac: number, revDeploy: number): void => {
    const r7 = getConDiNozzleRadius(2.76, a8Frac, a9Frac);
    const r8 = getConDiNozzleRadius(3.16, a8Frac, a9Frac);
    const r9 = getConDiNozzleRadius(3.64, a8Frac, a9Frac);

    const priTilt = Math.atan2(r8 - r7, 0.40);
    const secTilt = Math.atan2(r9 - r8, 0.48);
    const tfTilt = Math.atan2(r9 + 0.038 - 0.494, 0.70);

    for (let i = 0; i < N_PETALS; i++) {
      primaryPivots[i].rotation.z = priTilt;
      secondaryPivots[i].position.y = r8 + 0.008;
      secondaryPivots[i].rotation.z = secTilt;
      turkeyFeathers[i].rotation.z = tfTilt;
    }

    masterActuatorRing.position.x = 2.74 + a8Frac * 0.068;
    secondarySyncRing.scale.set(1, (r8 + 0.062) / 0.498, (r8 + 0.062) / 0.498);

    const revRad = revDeploy * THREE.MathUtils.degToRad(72);
    topBucketPivot.rotation.z = -revRad;
    bottomBucketPivot.rotation.z = revRad;
  };

  updateGeometry(0.22, 0.28, 0.0);

  return {
    primaryPivots,
    secondaryPivots,
    turkeyFeathers,
    masterActuatorRing,
    secondarySyncRing,
    topBucketPivot,
    bottomBucketPivot,
    exhaustVolProxy,
    updateGeometry,
  };
}
