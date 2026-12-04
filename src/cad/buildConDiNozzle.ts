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
 * SAE AS755 Stations 7-9: Independent A8/A9 Variable Convergent-Divergent (Con-Di) Supersonic Nozzle
 * + External Aerodynamic "Turkey-Feather" Fairing Flaps
 * + Aft Target-Type Clamshell Bucket Thrust Reverser (Olympus 593 / Concorde style, dry-power interlocked)
 * + 64-Step Nozzle-Conformal Supersonic Mach-Diamond Exhaust Plume Proxy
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

  // Hydraulic Master Ring (A8 Throat Control) + 6 Hydraulic Rams
  const masterActuatorRing = new THREE.Mesh(new THREE.TorusGeometry(0.515, 0.018, 12, 56).rotateY(Math.PI / 2), mats.titaniumDark);
  masterActuatorRing.position.x = 2.74;
  parent.add(masterActuatorRing);

  const secondarySyncRing = new THREE.Mesh(new THREE.TorusGeometry(0.495, 0.012, 10, 56).rotateY(Math.PI / 2), mats.machinedAlum);
  secondarySyncRing.position.x = 3.16;
  parent.add(secondarySyncRing);

  for (let r = 0; r < 6; r++) {
    const th = (r / 6) * Math.PI * 2;
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    parent.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.28, 10).rotateZ(Math.PI / 2), mats.anodizedRed)
        .translateX(2.62)
        .translateY(cy * 0.545)
        .translateZ(cz * 0.545)
    );
    parent.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.16, 8).rotateZ(Math.PI / 2), mats.chromeRod)
        .translateX(2.78)
        .translateY(cy * 0.545)
        .translateZ(cz * 0.545)
    );
  }

  // 18 Primary Convergent Petals (x = 2.76..3.16) + 18 Secondary Divergent Petals (x = 3.16..3.64) + 18 Turkey Feathers
  const priGeo = createFilletedBoxGeo(0.41, 0.016, 0.140, 0.003);
  const priSealGeo = createFilletedBoxGeo(0.38, 0.009, 0.072, 0.002);
  const secGeo = createFilletedBoxGeo(0.49, 0.015, 0.144, 0.003);
  const turkeyGeo = createFilletedBoxGeo(0.56, 0.014, 0.156, 0.004);
  const rollerGeo = new THREE.CylinderGeometry(0.010, 0.010, 0.020, 10).rotateX(Math.PI / 2);

  for (let i = 0; i < N_PETALS; i++) {
    const th = (i / N_PETALS) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.x = th;

    // Primary Convergent Petal pivoting at x = 2.76, r = 0.442
    const priPivot = new THREE.Group();
    priPivot.position.set(2.76, 0.442, 0);
    const priMesh = new THREE.Mesh(priGeo, mats.nozzlePetalTi);
    priMesh.position.set(0.205, 0, 0);
    priMesh.castShadow = true;
    const priSeal = new THREE.Mesh(priSealGeo, mats.darkSteel);
    priSeal.position.set(0.19, -0.009, 0.068);
    const roller = new THREE.Mesh(rollerGeo, mats.chromeRod);
    roller.position.set(0.07, 0.016, 0);
    priPivot.add(priMesh, priSeal, roller);
    holder.add(priPivot);
    primaryPivots.push(priPivot);

    // Secondary Divergent Petal pivoting at throat (x = 3.16, r = r8)
    const secPivot = new THREE.Group();
    secPivot.position.set(3.16, 0.34, 0);
    const secMesh = new THREE.Mesh(secGeo, mats.nozzlePetalTi);
    secMesh.position.set(0.245, 0, 0);
    secMesh.castShadow = true;
    const secInner = new THREE.Mesh(createFilletedBoxGeo(0.46, 0.006, 0.128, 0.002), mats.abVGutterHot);
    secInner.position.set(0.24, -0.009, 0);
    secPivot.add(secMesh, secInner);
    holder.add(secPivot);
    secondaryPivots.push(secPivot);

    // External Aerodynamic "Turkey-Feather" Fairing Flap (pivots at x = 2.96, r = 0.492)
    const tfPivot = new THREE.Group();
    tfPivot.position.set(2.96, 0.492, 0);
    const tfMesh = new THREE.Mesh(turkeyGeo, mats.heatTemperedInconel);
    tfMesh.position.set(0.28, 0, 0);
    tfMesh.castShadow = true;
    const linkStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.16, 6), mats.chromeRod);
    linkStrut.position.set(0.44, -0.06, 0);
    tfPivot.add(tfMesh, linkStrut);
    holder.add(tfPivot);
    turkeyFeathers.push(tfPivot);

    parent.add(holder);
  }

  // Aft Target-Type Clamshell Bucket Thrust Reverser (Top & Bottom Contoured Buckets on Twin Scissor Arms)
  const buildBucket = (isTop: boolean): THREE.Group => {
    const sign = isTop ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(3.66, 0, 0);

    // Contoured clamshell bucket curved around nozzle exit
    const bucketArc = new THREE.CylinderGeometry(0.51, 0.51, 0.56, 28, 1, true, isTop ? -Math.PI * 0.42 : Math.PI * 0.58, Math.PI * 0.84);
    bucketArc.rotateZ(-Math.PI / 2);
    const bucketMesh = new THREE.Mesh(bucketArc, mats.heatTemperedInconel);
    bucketMesh.material = mats.heatTemperedInconel.clone();
    bucketMesh.material.side = THREE.DoubleSide;
    bucketMesh.position.set(-0.28, sign * 0.04, 0);
    bucketMesh.castShadow = true;
    pivot.add(bucketMesh);

    // Twin hydraulic scissor arms anchoring bucket to pivot
    [-0.48, 0.48].forEach((zSide) => {
      const arm = new THREE.Mesh(createFilletedBoxGeo(0.38, 0.036, 0.018, 0.004), mats.titaniumDark);
      arm.position.set(-0.18, sign * 0.24, zSide);
      arm.rotation.z = sign * -0.45;
      pivot.add(arm);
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
    const tfTilt = Math.atan2(r9 + 0.035 - 0.492, 0.68);

    for (let i = 0; i < N_PETALS; i++) {
      primaryPivots[i].rotation.z = priTilt;
      secondaryPivots[i].position.y = r8 + 0.008;
      secondaryPivots[i].rotation.z = secTilt;
      turkeyFeathers[i].rotation.z = tfTilt;
    }

    masterActuatorRing.position.x = 2.74 + a8Frac * 0.065;
    secondarySyncRing.scale.set(1, (r8 + 0.06) / 0.495, (r8 + 0.06) / 0.495);

    // Clamshell buckets swing cleanly behind A9 exit when REV is engaged (0 deg stowed -> 72 deg deployed)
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
