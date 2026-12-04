import * as THREE from 'three';
import type { MaterialLibrary } from '../materials/materialLibrary';
import type { ExhaustPlumeBundle } from '../shaders/exhaustPlumeShader';
import { createFilletedBoxGeo, createSolidCurvedShellGroup } from './mathCadKernel';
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
 * SAE AS755 Stations 7-9: Heavy Solid-Wall Articulated Variable Con-Di Nozzle (J79 / F100 / Olympus 593 Class)
 * - 18 Thick Primary Convergent Flaps + 18 Interleaved Seals with forged double-ear hinge clevises, cam tracks, roller bearings & dog-bone pushrods
 * - Heavy Hydraulic Master Sync Ring + 6 Dual-Line Hydraulic Nozzle Actuators with bolted trunnion blocks + Secondary Area Sync Ring
 * - 18 Thick Secondary Divergent Flaps + 18 Ribbed External "Turkey-Feather" Fairings with twin A-frame pushrods & hydraulic balance links
 * - Olympus 593 / Concorde Aft Target-Type Clamshell Bucket Thrust Reverser built as TRUE 28mm-thick 6-sided solid curved shells
 *   (zero paper-thin sheets!) with internal waffle stiffening ribs, machined lip stiffeners, cast trunnions & twin hydraulic scissor actuators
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

  // Heavy Hydraulic Master Sync Ring (A8 Throat Control) + Secondary A9 Sync Ring + Outer Support Shroud Ring
  const masterActuatorRing = new THREE.Mesh(new THREE.TorusGeometry(0.522, 0.024, 14, 64).rotateY(Math.PI / 2), mats.titaniumDark);
  masterActuatorRing.position.x = 2.74;
  parent.add(masterActuatorRing);

  const secondarySyncRing = new THREE.Mesh(new THREE.TorusGeometry(0.502, 0.016, 12, 64).rotateY(Math.PI / 2), mats.machinedAlum);
  secondarySyncRing.position.x = 3.16;
  parent.add(secondarySyncRing);

  // Aft Nozzle Hinge Support Ring bolted to augmenter exit flange
  parent.add(new THREE.Mesh(new THREE.TorusGeometry(0.464, 0.020, 12, 64).rotateY(Math.PI / 2), mats.heatTemperedInconel).translateX(2.76));

  // 6 Heavy Dual-Line Hydraulic Nozzle Actuators (cylinder, forged mounting clevis, chrome piston rod, supply/return lines, manifold block)
  for (let r = 0; r < 6; r++) {
    const th = (r / 6) * Math.PI * 2;
    const cy = Math.cos(th);
    const cz = Math.sin(th);
    const actGrp = new THREE.Group();
    actGrp.position.set(2.58, cy * 0.554, cz * 0.554);
    actGrp.rotation.x = th;
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.32, 14).rotateZ(Math.PI / 2), mats.anodizedRed));
    actGrp.add(new THREE.Mesh(createFilletedBoxGeo(0.044, 0.042, 0.044, 0.005), mats.titaniumDark).translateX(-0.16));
    actGrp.add(new THREE.Mesh(createFilletedBoxGeo(0.036, 0.036, 0.038, 0.004), mats.titaniumDark).translateX(0.14));
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.24, 12).rotateZ(Math.PI / 2), mats.chromeRod).translateX(0.19));
    // Dual hydraulic supply/return jumper lines + pressure fitting
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.26, 8).rotateZ(Math.PI / 2), mats.goldCadmium).translateY(0.026).translateZ(0.008));
    actGrp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.26, 8).rotateZ(Math.PI / 2), mats.anodizedBlue).translateY(0.026).translateZ(-0.008));
    parent.add(actGrp);
  }

  // 18 Thick Solid Primary Convergent Petals + 18 Interleaved Seals + 18 Secondary Divergent Flaps + 18 Turkey Feathers
  const priGeo = createFilletedBoxGeo(0.42, 0.024, 0.146, 0.004);
  const priRibGeo = createFilletedBoxGeo(0.38, 0.018, 0.020, 0.003);
  const priSealGeo = createFilletedBoxGeo(0.40, 0.014, 0.076, 0.003);
  const clevisGeo = createFilletedBoxGeo(0.042, 0.036, 0.046, 0.004);
  const hingePinGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.062, 10).rotateX(Math.PI / 2);
  const secGeo = createFilletedBoxGeo(0.50, 0.022, 0.150, 0.004);
  const turkeyGeo = createFilletedBoxGeo(0.60, 0.020, 0.162, 0.004);
  const rollerGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.028, 12).rotateX(Math.PI / 2);

  for (let i = 0; i < N_PETALS; i++) {
    const th = (i / N_PETALS) * Math.PI * 2;
    const holder = new THREE.Group();
    holder.rotation.x = th;

    // Forged Double-Ear Hinge Clevis & Titanium Hinge Pin anchored to rear augmenter flange
    holder.add(new THREE.Mesh(clevisGeo, mats.titaniumDark).translateX(2.76).translateY(0.460));
    holder.add(new THREE.Mesh(hingePinGeo, mats.goldCadmium).translateX(2.76).translateY(0.456));

    // Primary Convergent Petal pivoting at x = 2.76, r = 0.442
    const priPivot = new THREE.Group();
    priPivot.position.set(2.76, 0.442, 0);
    const priMesh = new THREE.Mesh(priGeo, mats.nozzlePetalTi);
    priMesh.position.set(0.21, 0, 0);
    priMesh.castShadow = true;
    const priRib = new THREE.Mesh(priRibGeo, mats.titaniumDark);
    priRib.position.set(0.205, 0.018, 0);
    const priSeal = new THREE.Mesh(priSealGeo, mats.darkSteel);
    priSeal.position.set(0.20, -0.014, 0.070);
    const roller = new THREE.Mesh(rollerGeo, mats.chromeRod);
    roller.position.set(0.078, 0.026, 0);
    // Dog-bone actuation link from sync ring to primary cam track
    const dogBone = new THREE.Mesh(createFilletedBoxGeo(0.11, 0.012, 0.014, 0.002), mats.machinedAlum);
    dogBone.position.set(0.03, 0.048, 0);
    dogBone.rotation.z = -0.35;
    priPivot.add(priMesh, priRib, priSeal, roller, dogBone);
    holder.add(priPivot);
    primaryPivots.push(priPivot);

    // Secondary Divergent Petal pivoting at throat (x = 3.16, r = r8)
    const secPivot = new THREE.Group();
    secPivot.position.set(3.16, 0.34, 0);
    const secMesh = new THREE.Mesh(secGeo, mats.nozzlePetalTi);
    secMesh.position.set(0.25, 0, 0);
    secMesh.castShadow = true;
    const secInner = new THREE.Mesh(createFilletedBoxGeo(0.47, 0.011, 0.134, 0.002), mats.abVGutterHot);
    secInner.position.set(0.245, -0.014, 0);
    const secSpine = new THREE.Mesh(createFilletedBoxGeo(0.44, 0.014, 0.018, 0.002), mats.titaniumDark);
    secSpine.position.set(0.24, 0.016, 0);
    // Trailing-edge hinge bracket & cam ear
    const secBracket = new THREE.Mesh(createFilletedBoxGeo(0.048, 0.030, 0.026, 0.003), mats.machinedAlum);
    secBracket.position.set(0.37, 0.022, 0);
    secPivot.add(secMesh, secInner, secSpine, secBracket);
    holder.add(secPivot);
    secondaryPivots.push(secPivot);

    // External Aerodynamic "Turkey-Feather" Fairing Flap with Articulated Twin A-Frame Pushrods
    const tfPivot = new THREE.Group();
    tfPivot.position.set(2.94, 0.498, 0);
    const tfMesh = new THREE.Mesh(turkeyGeo, mats.heatTemperedInconel);
    tfMesh.position.set(0.30, 0, 0);
    tfMesh.castShadow = true;
    const tfRib = new THREE.Mesh(createFilletedBoxGeo(0.52, 0.016, 0.020, 0.003), mats.titaniumDark);
    tfRib.position.set(0.29, 0.016, 0);
    [-0.038, 0.038].forEach((zOff) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.16, 8), mats.chromeRod);
      strut.position.set(0.47, -0.056, zOff);
      tfPivot.add(strut);
      const knuckle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.014, 8).rotateX(Math.PI / 2), mats.goldCadmium);
      knuckle.position.set(0.47, -0.014, zOff);
      tfPivot.add(knuckle);
    });
    tfPivot.add(tfMesh, tfRib);
    holder.add(tfPivot);
    turkeyFeathers.push(tfPivot);

    parent.add(holder);
  }

  // Olympus 593 / Concorde Aft Target-Type Clamshell Bucket Thrust Reverser:
  // TRUE 28mm-thick 6-sided closed solid curved shells (ZERO paper-thin geometry!)
  const buildBucket = (isTop: boolean): THREE.Group => {
    const sign = isTop ? 1 : -1;
    const pivot = new THREE.Group();
    pivot.position.set(3.68, 0, 0);

    // Heavy cast pivot trunnion hubs & locking caps on both sides
    [-0.515, 0.515].forEach((zSide) => {
      pivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.056, 18).rotateX(Math.PI / 2), mats.titaniumDark).translateZ(zSide));
      pivot.add(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.072, 12).rotateX(Math.PI / 2), mats.goldCadmium).translateZ(zSide));
    });

    // Solid 28mm-thick curved clamshell bucket shell (outer heat-tempered Inconel, dark machined edges, hot inner blast liner)
    const startAng = isTop ? -Math.PI * 0.42 : Math.PI * 0.58;
    const arcLen = Math.PI * 0.84;
    const solidBucket = createSolidCurvedShellGroup(
      0.542,
      0.514,
      -0.58,
      0.0,
      startAng,
      arcLen,
      36,
      mats.heatTemperedInconel,
      mats.titaniumDark,
      mats.abScreechLinerHot
    );
    solidBucket.position.set(0, sign * 0.036, 0);
    pivot.add(solidBucket);

    // 4 External heavy structural stiffening arch ribs + 5 axial spine stringers
    [-0.55, -0.39, -0.22, -0.04].forEach((rx) => {
      const arch = createSolidCurvedShellGroup(
        0.556,
        0.540,
        rx - 0.012,
        rx + 0.012,
        startAng + 0.04,
        arcLen - 0.08,
        28,
        mats.titaniumDark,
        mats.machinedAlum,
        mats.titaniumDark
      );
      arch.position.set(0, sign * 0.036, 0);
      pivot.add(arch);
    });

    for (let s = 0; s < 5; s++) {
      const a = startAng + 0.14 + (s / 4) * (arcLen - 0.28);
      const stringer = new THREE.Mesh(createFilletedBoxGeo(0.54, 0.016, 0.016, 0.003), mats.titaniumDark);
      stringer.position.set(-0.29, sign * 0.036 + Math.cos(a) * 0.548, Math.sin(a) * 0.548);
      stringer.rotation.x = a;
      pivot.add(stringer);
    }

    // Twin forged hydraulic scissor arms + red hydraulic actuator cylinders + chrome piston rods + lock-hook
    [-0.495, 0.495].forEach((zSide) => {
      const arm = new THREE.Mesh(createFilletedBoxGeo(0.46, 0.048, 0.026, 0.005), mats.titaniumDark);
      arm.position.set(-0.21, sign * 0.25, zSide);
      arm.rotation.z = sign * -0.45;
      pivot.add(arm);

      const hydCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.26, 14).rotateZ(Math.PI / 2), mats.anodizedRed);
      hydCyl.position.set(-0.29, sign * 0.14, zSide + Math.sign(zSide) * 0.028);
      pivot.add(hydCyl);

      const hydRod = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.22, 10).rotateZ(Math.PI / 2), mats.chromeRod);
      hydRod.position.set(-0.12, sign * 0.14, zSide + Math.sign(zSide) * 0.028);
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
    const tfTilt = Math.atan2(r9 + 0.042 - 0.498, 0.70);

    for (let i = 0; i < N_PETALS; i++) {
      primaryPivots[i].rotation.z = priTilt;
      secondaryPivots[i].position.y = r8 + 0.008;
      secondaryPivots[i].rotation.z = secTilt;
      turkeyFeathers[i].rotation.z = tfTilt;
    }

    masterActuatorRing.position.x = 2.74 + a8Frac * 0.068;
    secondarySyncRing.scale.set(1, (r8 + 0.064) / 0.502, (r8 + 0.064) / 0.502);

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
