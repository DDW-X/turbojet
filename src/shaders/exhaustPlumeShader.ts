import * as THREE from 'three';

export interface ExhaustPlumeBundle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uVol3D: { value: THREE.Data3DTexture };
    uCamLocal: { value: THREE.Vector3 };
    uTime: { value: number };
    uJitter: { value: number };
    uIntensity: { value: number };
    uAbLevel: { value: number };
    uMach: { value: number };
    uMj: { value: number };
    uLc: { value: number };
    uJetSpeed: { value: number };
    uA8Frac: { value: number };
    uA9Frac: { value: number };
    uSteps: { value: number };
  };
}

/**
 * 64-Step BackSide Con-Di Nozzle-Conformal Beer-Lambert Supersonic Exhaust Plume Raymarcher
 * Renders 10-12 razor-sharp Prandtl-Meyer standing Mach shock diamonds (violet-blue oblique cones
 * + incandescent white-gold Mach discs) mathematically clipped inside the exact live A8/A9 petal walls.
 */
export function createExhaustPlumeShader(volNoise3D: THREE.Data3DTexture): ExhaustPlumeBundle {
  const uniforms = {
    uVol3D: { value: volNoise3D },
    uCamLocal: { value: new THREE.Vector3() },
    uTime: { value: 0.0 },
    uJitter: { value: 0.0 },
    uIntensity: { value: 0.85 },
    uAbLevel: { value: 0.0 },
    uMach: { value: 1.4 },
    uMj: { value: 1.44 },
    uLc: { value: 0.56 },
    uJetSpeed: { value: 3.0 },
    uA8Frac: { value: 0.22 },
    uA9Frac: { value: 0.28 },
    uSteps: { value: 64 },
  };

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `
      out vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp sampler3D;
      uniform sampler3D uVol3D;
      uniform vec3 uCamLocal;
      uniform float uTime;
      uniform float uJitter;
      uniform float uIntensity;
      uniform float uAbLevel;
      uniform float uMach;
      uniform float uMj;
      uniform float uLc;
      uniform float uJetSpeed;
      uniform float uA8Frac;
      uniform float uA9Frac;
      uniform int uSteps;
      in vec3 vLocalPos;
      out vec4 fragColor;

      // Matches getConDiNozzleRadius() in src/physics/aerodynamics.ts 1-to-1
      float getConDiWallR(float x, float a8F, float a9F) {
        float r7 = 0.435;
        float r8 = 0.305 + clamp(a8F, 0.0, 1.0) * 0.100;
        float r9 = max(r8 * 1.02, 0.320 + clamp(a9F, 0.0, 1.0) * 0.155);
        if (x <= 2.76) return r7;
        if (x <= 3.16) return mix(r7, r8, (x - 2.76) / 0.40);
        if (x <= 3.64) return mix(r8, r9, (x - 3.16) / 0.48);
        return r9;
      }

      vec3 blackbodySupersonic(float T) {
        float k = clamp((T - 900.0) / 2500.0, 0.0, 1.0);
        vec3 cSoot   = vec3(0.42, 0.04, 0.01);
        vec3 cAmber  = vec3(1.85, 0.48, 0.04);
        vec3 cGold   = vec3(3.45, 2.15, 0.72);
        vec3 cViolet = vec3(1.65, 2.35, 4.35);
        if (k < 0.28) return mix(cSoot, cAmber, k / 0.28);
        if (k < 0.68) return mix(cAmber, cGold, (k - 0.28) / 0.40);
        return mix(cGold, cViolet, (k - 0.68) / 0.32);
      }

      void main() {
        float power = max(uIntensity * 0.48, uAbLevel);
        if (power < 0.015) discard;

        vec3 bMin = vec3(2.76, -1.05, -1.05);
        vec3 bMax = vec3(10.60, 1.05,  1.05);
        vec3 ro = uCamLocal;
        vec3 rd = normalize(vLocalPos - ro);
        vec3 invD = 1.0 / (rd + vec3(1e-7));
        vec3 t0s = (bMin - ro) * invD;
        vec3 t1s = (bMax - ro) * invD;
        vec3 tsm = min(t0s, t1s);
        vec3 tsM = max(t0s, t1s);
        float tNear = max(max(tsm.x, tsm.y), max(tsm.z, 0.0));
        float tFar  = min(min(tsM.x, tsM.y), tsM.z);
        if (tFar <= tNear) discard;

        int steps = clamp(uSteps, 28, 64);
        float dt = (tFar - tNear) / float(steps);
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(uJitter, uJitter * 1.37), vec2(0.06711056, 0.00583715))));
        float t = tNear + ign * dt;

        float plumeLen = 2.60 + 4.20 * uAbLevel + 0.90 * smoothstep(1.0, 2.4, uMj);
        float rExit = getConDiWallR(3.64, uA8Frac, uA9Frac);
        float shockVis = smoothstep(0.95, 1.35, uMj) * (0.35 + 0.65 * uAbLevel);

        vec3 accumLight = vec3(0.0);
        float trans = 1.0;

        for (int i = 0; i < 64; i++) {
          if (i >= steps) break;
          vec3 p = ro + rd * t;
          float dx = p.x - 2.76;
          if (dx > 0.0 && dx < plumeLen + 0.95) {
            float u = clamp(dx / plumeLen, 0.0, 1.0);
            float r = length(p.yz);

            // Strictly clipped inside live Con-Di nozzle petals for x <= 3.64
            float petalWallR = p.x <= 3.64 ? (getConDiWallR(p.x, uA8Frac, uA9Frac) - 0.010) : 9.0;

            if (r < petalWallR) {
              float dxExit = max(0.0, p.x - 3.64);
              float cellLen = max(0.28, uLc);
              float cellPhase = (6.2831853 * dxExit) / cellLen;
              float pinch = 1.0 - 0.19 * sin(cellPhase) * exp(-u * 1.55) * shockVis;
              float rCoreBase = (p.x <= 3.64)
                ? petalWallR
                : (rExit * (1.0 - 0.46 * u + 0.10 * sin(u * 3.14159)) * (1.0 + 0.14 * uAbLevel));
              float rJet = max(0.05, rCoreBase * pinch);

              float shearExpand = smoothstep(3.60, 3.92, p.x);
              float maxR = rJet * mix(1.0, 1.72, shearExpand);

              if (r < maxR) {
                float ang = atan(p.z, p.y);
                float twist = ang + dx * 0.42 - uTime * 1.35;
                vec3 uvw1 = vec3(dx * 0.34 - uTime * uJetSpeed * 0.92, p.y * 0.78 + sin(twist) * 0.06, p.z * 0.78 + cos(twist) * 0.06);
                vec4 n1 = texture(uVol3D, uvw1);
                vec3 warp = (n1.rgb - 0.5) * (0.22 + 0.36 * u * shearExpand);
                vec3 uvw2 = vec3(dx * 0.84 - uTime * uJetSpeed * 1.68, p.y * 1.65, p.z * 1.65) + warp;
                vec4 n2 = texture(uVol3D, uvw2);

                float turbDensity = n1.r * 0.54 + n2.g * 0.46;
                float rNorm = r / rJet;
                float coreProfile = exp(-rNorm * rNorm * 2.25);
                float outerShell = smoothstep(1.65, 0.45, rNorm) * turbDensity * n2.a * shearExpand;
                float axialFade = smoothstep(0.0, 0.05, u) * pow(1.0 - u, 1.18);

                // 10-12 Prandtl-Meyer Standing Supersonic Mach Shock Diamonds
                float cellIdx = floor(dxExit / cellLen);
                float cellLocal = fract(dxExit / cellLen);
                float cellDecay = exp(-cellIdx * 0.21) * step(cellIdx, 11.5) * shockVis * shearExpand;
                float coneR = abs(cellLocal - 0.50) * 2.0 * rJet * 0.84;
                float obliqueShock = exp(-pow((r - coneR) / 0.036, 2.0)) * smoothstep(0.04, 0.48, cellLocal) * (1.0 - smoothstep(0.52, 0.96, cellLocal));
                float machDisc = exp(-pow((cellLocal - 0.50) / 0.072, 2.0)) * exp(-pow(r / (rJet * 0.36), 2.0));
                float shockEnergy = (obliqueShock * 0.86 + machDisc * 2.25) * cellDecay;

                float density = (coreProfile * (0.52 + 0.56 * n2.g) + outerShell * 0.72) * axialFade * power;
                density += shockEnergy * 0.78 * (0.4 + 0.6 * power);

                if (density > 0.004) {
                  float tempK = 1050.0
                    + 1350.0 * coreProfile * (1.0 - 0.42 * u) * (0.72 + 0.42 * n2.g)
                    + 620.0 * uAbLevel * (1.0 - u * 0.48)
                    + 1120.0 * shockEnergy;

                  vec3 emitCol = blackbodySupersonic(tempK);
                  // Violet-blue oblique shock cones + incandescent white-gold Mach discs
                  emitCol = mix(emitCol, vec3(0.52, 0.74, 4.40), clamp(obliqueShock * cellDecay * 0.90, 0.0, 0.92));
                  emitCol = mix(emitCol, vec3(4.30, 3.85, 2.95), clamp(machDisc * cellDecay * 0.95, 0.0, 0.96));

                  float sigmaT = density * (1.65 + 1.20 * (1.0 - coreProfile));
                  float stepTrans = exp(-sigmaT * dt);
                  float emitStrength = density * (2.5 + 1.9 * uAbLevel);
                  accumLight += trans * emitCol * emitStrength * dt;
                  trans *= stepTrans;
                  if (trans < 0.015) break;
                }
              }
            }
          }
          t += dt;
        }

        float alpha = clamp(1.0 - trans, 0.0, 0.985);
        if (alpha < 0.003) discard;
        fragColor = vec4(accumLight, alpha);
      }
    `,
  });

  return { material, uniforms };
}
