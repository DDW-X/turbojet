import * as THREE from 'three';
import { EXPLODE_OFFSETS } from '../config/constants';
import { clamp, getConDiNozzleRadius, smoothstep } from '../physics/aerodynamics';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import { createAxialLathe } from '../cad/mathCadKernel';

function getExactTurbojetBounds(x: number, p: TurbojetPhysicsEngine): [number, number] {
  if (x < -3.05) {
    const d = clamp((-3.05 - x) / 1.8, 0, 1);
    return [0.02, 0.47 + d * 0.22];
  }
  if (x < -1.55) {
    // Around translating Mach spike
    const spikeX = x - p.spikePosM;
    let rSpike = 0.02;
    if (spikeX > -3.32 && spikeX < -1.92) {
      const t = clamp((spikeX + 3.32) / 1.02, 0, 1);
      rSpike = Math.min(0.28, 0.28 * t);
    } else if (x >= -1.92) {
      rSpike = 0.19;
    }
    return [rSpike + 0.015, 0.452];
  }
  if (x < -0.72) {
    const u = (x + 1.55) / 0.83;
    return [THREE.MathUtils.lerp(0.195, 0.252, u), THREE.MathUtils.lerp(0.448, 0.398, u)];
  }
  if (x < 0.34) {
    const u = (x + 0.72) / 1.06;
    return [THREE.MathUtils.lerp(0.254, 0.304, u), THREE.MathUtils.lerp(0.398, 0.354, u)];
  }
  if (x < 0.94) return [0.262, 0.392];
  if (x < 1.56) {
    const u = (x - 0.94) / 0.62;
    return [THREE.MathUtils.lerp(0.265, 0.222, u), THREE.MathUtils.lerp(0.405, 0.440, u)];
  }
  if (x < 2.04) {
    const u = (x - 1.56) / 0.48;
    return [THREE.MathUtils.lerp(0.218, 0.02, u), 0.435];
  }
  if (x < 3.64) {
    return [0.02, Math.max(0.08, getConDiNozzleRadius(x, p.a8Frac, p.a9Frac) - 0.015)];
  }
  const ex = clamp((x - 3.64) / 4.2, 0, 1);
  return [0.02, getConDiNozzleRadius(3.64, p.a8Frac, p.a9Frac) + ex * 0.24];
}

export class CfdWindTunnel {
  public enabled = false;
  public thermalMode = false;
  public schlierenEnabled = false;

  private readonly totalRibbons = 96;
  private readonly nodesPerRibbon = 64;
  private readonly positions: Float32Array;
  private readonly ribbons: Array<{ baseAng: number; radialFrac: number; phase: number }> = [];
  private readonly mesh: THREE.Mesh;
  private readonly ribbonUniforms: {
    uTime: { value: number };
    uSpeed: { value: number };
    uThermal: { value: number };
    uOpacity: { value: number };
    uHot: { value: number };
    uAb: { value: number };
  };

  // NASA Optical Schlieren Density-Gradient Shock Shells
  private readonly schlierenGroup: THREE.Group;
  private readonly schlierenUniforms: {
    uTime: { value: number };
    uStrength: { value: number };
    uTurbTex: { value: THREE.DataTexture };
  };
  private readonly obliqueShockCone: THREE.Mesh;
  private readonly normalShockDisc: THREE.Mesh;
  private readonly exhaustShockCells: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene, turbAtlasTex: THREE.DataTexture) {
    const vertsPerRibbon = this.nodesPerRibbon * 2;
    this.positions = new Float32Array(this.totalRibbons * vertsPerRibbon * 3);
    const uvs = new Float32Array(this.totalRibbons * vertsPerRibbon * 2);
    const indices: number[] = [];

    for (let r = 0; r < this.totalRibbons; r++) {
      const baseAng = (r / this.totalRibbons) * Math.PI * 2;
      const radialFrac = 0.14 + (((r * 37) % 100) / 100.0) * 0.76;
      const phase = (r * 0.6180339) % 1.0;
      this.ribbons.push({ baseAng, radialFrac, phase });

      const vBase = r * vertsPerRibbon;
      for (let i = 0; i < this.nodesPerRibbon; i++) {
        const u = i / (this.nodesPerRibbon - 1);
        uvs[(vBase + i * 2) * 2] = u;
        uvs[(vBase + i * 2) * 2 + 1] = 0.0;
        uvs[(vBase + i * 2 + 1) * 2] = u;
        uvs[(vBase + i * 2 + 1) * 2 + 1] = 1.0;
        if (i < this.nodesPerRibbon - 1) {
          const a = vBase + i * 2;
          indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    this.ribbonUniforms = {
      uTime: { value: 0.0 },
      uSpeed: { value: 1.8 },
      uThermal: { value: 0.0 },
      uOpacity: { value: 0.46 },
      uHot: { value: 0.85 },
      uAb: { value: 0.0 },
    };

    const ribbonMat = new THREE.ShaderMaterial({
      uniforms: this.ribbonUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uSpeed; uniform float uThermal; uniform float uOpacity; uniform float uHot; uniform float uAb;
        varying vec2 vUv;
        void main() {
          float edge = exp(-pow((vUv.y - 0.5) * 3.1, 2.0));
          float endFade = smoothstep(0.0, 0.07, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
          float pulse = 0.52 + 0.48 * sin(vUv.x * 30.0 - uTime * (7.0 + uSpeed * 5.0));
          float streak = 0.65 + 0.35 * sin(vUv.x * 64.0 - uTime * (12.0 + uSpeed * 8.0));
          float alpha = edge * endFade * pulse * streak * uOpacity;
          if (alpha < 0.005) discard;

          vec3 smokeCol = mix(vec3(0.76, 0.80, 0.86), vec3(0.95, 0.97, 1.00), streak);
          vec3 cCold = vec3(0.24, 0.66, 0.96);
          vec3 cMid  = vec3(0.95, 0.68, 0.22);
          vec3 cHot  = vec3(1.00, 0.28, 0.12);
          vec3 cReheat = vec3(1.00, 0.88, 0.52);
          float tGrad = clamp(smoothstep(0.32, 0.72, vUv.x) * (0.35 + 0.65 * uHot), 0.0, 1.0);
          vec3 thermCol = tGrad < 0.5 ? mix(cCold, cMid, tGrad * 2.0) : mix(cMid, cHot, (tGrad - 0.5) * 2.0);
          thermCol = mix(thermCol, cReheat, smoothstep(0.58, 0.82, vUv.x) * uAb * 0.85);
          gl_FragColor = vec4(mix(smokeCol, thermCol, uThermal), alpha);
        }`,
    });

    this.mesh = new THREE.Mesh(geo, ribbonMat);
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.excludeFromFit = true;
    scene.add(this.mesh);

    // NASA Optical Schlieren Shock Shells
    this.schlierenGroup = new THREE.Group();
    this.schlierenGroup.visible = false;
    this.schlierenGroup.userData.excludeFromFit = true;
    scene.add(this.schlierenGroup);

    this.schlierenUniforms = {
      uTime: { value: 0 },
      uStrength: { value: 0.0 },
      uTurbTex: { value: turbAtlasTex },
    };

    const schlierenMat = new THREE.ShaderMaterial({
      uniforms: this.schlierenUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        uniform float uTime; uniform float uStrength; uniform sampler2D uTurbTex;
        varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          if (uStrength < 0.02) discard;
          float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.35);
          float grad = sin(vUv.y * 6.28318) * (0.72 + 0.28 * texture2D(uTurbTex, vec2(vUv.x * 2.0, vUv.y * 2.0 - uTime * 3.2)).r);
          vec3 col = grad >= 0.0 ? vec3(0.88, 0.92, 0.98) : vec3(0.16, 0.20, 0.26);
          float a = (0.28 + 0.72 * rim) * abs(grad) * uStrength * 0.62;
          gl_FragColor = vec4(col, clamp(a, 0.0, 0.72));
        }`,
    });

    // Conical Oblique Shock Wave anchored to the translating Mach spike tip
    const obliqueGeo = new THREE.ConeGeometry(0.95, 1.45, 48, 1, true).rotateZ(Math.PI / 2).translate(0.725, 0, 0);
    this.obliqueShockCone = new THREE.Mesh(obliqueGeo, schlierenMat);
    this.schlierenGroup.add(this.obliqueShockCone);

    // Terminal Normal Shock Wave inside intake throat
    this.normalShockDisc = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.455, 48).rotateY(Math.PI / 2), schlierenMat);
    this.normalShockDisc.position.x = -2.42;
    this.schlierenGroup.add(this.normalShockDisc);

    // 10 Supersonic Exhaust Mach-Diamond Density Shells
    for (let k = 0; k < 10; k++) {
      const cell = new THREE.Mesh(
        createAxialLathe(
          [
            [-0.22, 0.06],
            [0.0, 0.36],
            [0.22, 0.06],
          ],
          32
        ),
        schlierenMat
      );
      this.schlierenGroup.add(cell);
      this.exhaustShockCells.push(cell);
    }
  }

  public update(p: TurbojetPhysicsEngine, wallSec: number, explodeCurrent: number): void {
    const activeSmoke = this.enabled && p.n1Pct > 1.0;
    this.mesh.visible = activeSmoke;
    this.schlierenGroup.visible = this.schlierenEnabled && (p.n1Pct > 20.0 || p.flightMach > 0.9);

    if (this.schlierenGroup.visible) {
      this.schlierenUniforms.uTime.value = wallSec;
      this.schlierenUniforms.uStrength.value = clamp(
        smoothstep(0.95, 1.4, p.Mj) * 0.9 + smoothstep(1.0, 2.2, p.flightMach) * 0.85,
        0.25,
        1.0
      );

      // Conical oblique shock scales dynamically with Mach shock angle & follows translating spike!
      const supersonicInlet = p.flightMach > 1.02;
      this.obliqueShockCone.visible = supersonicInlet;
      this.normalShockDisc.visible = supersonicInlet;
      if (supersonicInlet) {
        const tipX = -3.32 + p.spikePosM + EXPLODE_OFFSETS.inlet * explodeCurrent;
        this.obliqueShockCone.position.x = tipX;
        const coneR = Math.tan(p.obliqueShockAngleRad) * 1.45;
        this.obliqueShockCone.scale.set(1.0, clamp(coneR / 0.95, 0.32, 1.45), clamp(coneR / 0.95, 0.32, 1.45));
        this.normalShockDisc.position.x = -2.55 + p.spikePosM * 0.65 + EXPLODE_OFFSETS.inlet * explodeCurrent;
      }

      const Lc = p.shockCellLengthM;
      for (let k = 0; k < this.exhaustShockCells.length; k++) {
        const c = this.exhaustShockCells[k];
        const dec = Math.pow(0.88, k);
        c.position.x = 3.72 + k * Lc * 0.94 + EXPLODE_OFFSETS.nozzle * explodeCurrent;
        c.scale.set((Lc / 0.44) * dec, dec, dec);
        c.visible = p.flameIntensity > 0.08 && p.reverserDeploy < 0.5;
      }
    }

    if (!activeSmoke) return;
    this.ribbonUniforms.uTime.value = wallSec;
    this.ribbonUniforms.uSpeed.value = 0.5 + (p.n1Pct / 100.0) * 2.4 + p.abZoneLevel * 1.2;
    this.ribbonUniforms.uThermal.value = this.thermalMode ? 1.0 : 0.0;
    this.ribbonUniforms.uOpacity.value = this.thermalMode ? 0.56 : 0.44;
    this.ribbonUniforms.uHot.value = p.flameIntensity;
    this.ribbonUniforms.uAb.value = p.abZoneLevel;

    const N = this.nodesPerRibbon;
    const rev = p.reverserDeploy;
    const swirlAmt = p.n1Pct / 100.0;
    let ptr = 0;

    for (let r = 0; r < this.totalRibbons; r++) {
      const rb = this.ribbons[r];
      const wHalf = 0.011;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        let x = THREE.MathUtils.lerp(-4.4, 7.2, u);
        let ang = rb.baseAng + smoothstep(-1.55, 0.34, x) * swirlAmt * 0.58;
        const [rMin, rMax] = getExactTurbojetBounds(x, p);
        let rad = clamp(THREE.MathUtils.lerp(rMin, rMax, rb.radialFrac), rMin + 0.008, rMax - 0.008);

        // Deflect streamlines forward off aft clamshell buckets during reverse thrust!
        if (rev > 0.15 && u > 0.72) {
          const foldU = (u - 0.72) / 0.28;
          const xFold = 3.68 - foldU * 2.15 * rev;
          const rFold = 0.48 + foldU * 1.65 * rev;
          x = THREE.MathUtils.lerp(x, xFold, rev);
          rad = THREE.MathUtils.lerp(rad, rFold, rev);
        }

        const cy = Math.cos(ang);
        const cz = Math.sin(ang);
        const ty = -cz;
        const tz = cy;
        const y = cy * rad;
        const z = cz * rad;
        this.positions[ptr++] = x;
        this.positions[ptr++] = y - ty * wHalf;
        this.positions[ptr++] = z - tz * wHalf;
        this.positions[ptr++] = x;
        this.positions[ptr++] = y + ty * wHalf;
        this.positions[ptr++] = z + tz * wHalf;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
