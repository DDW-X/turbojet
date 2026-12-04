import * as THREE from 'three';

export interface CombustorFireBundle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uVol3D: { value: THREE.Data3DTexture };
    uCamLocal: { value: THREE.Vector3 };
    uTime: { value: number };
    uJitter: { value: number };
    uIntensity: { value: number };
    uFuelFlow: { value: number };
    uPulse: { value: number };
    uCutaway: { value: number };
    uIgniteWave: { value: number };
  };
}

/**
 * 32-Step FrontSide Conformal Annular Combustor Raymarcher (Stn 3 -> 4, x = 0.42..0.92)
 * Renders 24 swirling stoichiometric primary flamelets, toroidal recirculation,
 * dilution-air jet indentations, and live 360-deg circumferential light-off propagation.
 */
export function createCombustorFireShader(volNoise3D: THREE.Data3DTexture): CombustorFireBundle {
  const uniforms = {
    uVol3D: { value: volNoise3D },
    uCamLocal: { value: new THREE.Vector3() },
    uTime: { value: 0.0 },
    uJitter: { value: 0.0 },
    uIntensity: { value: 0.86 },
    uFuelFlow: { value: 2.65 },
    uPulse: { value: 0.0 },
    uCutaway: { value: 1.0 },
    uIgniteWave: { value: 1.0 },
  };

  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    side: THREE.FrontSide,
    transparent: true,
    depthTest: true,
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
      uniform float uFuelFlow;
      uniform float uPulse;
      uniform float uCutaway;
      uniform float uIgniteWave;
      in vec3 vLocalPos;
      out vec4 fragColor;

      void main() {
        float totalInt = clamp(uIntensity + uPulse * 0.72, 0.0, 1.6);
        if (totalInt < 0.015 || uIgniteWave < 0.005) discard;

        vec3 ro = vLocalPos;
        vec3 rd = normalize(vLocalPos - uCamLocal);
        const int STEPS = 32;
        float dt = 0.52 / float(STEPS);
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(uJitter * 1.13, uJitter), vec2(0.06711056, 0.00583715))));
        float t = ign * dt;

        vec3 accumLight = vec3(0.0);
        float trans = 1.0;

        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * t;
          float r = length(p.yz);
          if (p.x >= 0.42 && p.x <= 0.92 && r >= 0.258 && r <= 0.392) {
            float ang = atan(p.z, p.y);
            float angDeg = degrees(ang < 0.0 ? ang + 6.2831853 : ang);
            bool inCutGap = (uCutaway > 0.5) && (angDeg > 16.5 && angDeg < 128.5);
            if (!inCutGap) {
              // 360-deg circumferential light-off wave propagating from Hero Plug #1 (136 deg)
              float dAng = abs(angDeg - 136.0);
              dAng = min(dAng, 360.0 - dAng) / 180.0;
              float waveMask = smoothstep(dAng - 0.08, dAng + 0.04, uIgniteWave);
              if (waveMask > 0.01) {
                float axial = clamp((p.x - 0.42) / 0.50, 0.0, 1.0);
                float dr = (r - 0.325) / 0.067;
                float radEnv = max(0.0, 1.0 - dr * dr);

                // 24 Swirling Stoichiometric Primary Flamelets
                float cupWave = 0.5 + 0.5 * cos(24.0 * ang + sin(axial * 12.0 - uTime * 7.8) * 0.38);
                float primaryZone = smoothstep(0.0, 0.09, axial) * (1.0 - smoothstep(0.24, 0.54, axial));
                float swirlLobe = mix(1.0, 0.26 + 0.96 * pow(cupWave, 1.5), primaryZone);

                // Toroidal Recirculation Vortex
                float recircSign = mix(-0.78, 1.18, clamp(abs(dr) * 1.4, 0.0, 1.0));
                vec3 uvw1 = vec3(p.x * 3.1 - uTime * (1.85 + uFuelFlow * 0.52) * recircSign, p.y * 3.5, p.z * 3.5);
                vec4 n1 = texture(uVol3D, uvw1);
                vec3 uvw2 = vec3(p.x * 5.6 - uTime * 2.8, p.y * 6.0, p.z * 6.0) + (n1.rgb - 0.5) * 0.32;
                vec4 n2 = texture(uVol3D, uvw2);

                // 24 Dilution-Air Jet Cuts at x = 0.68
                float dilAxial = exp(-pow((p.x - 0.68) / 0.036, 2.0));
                float dilAng = pow(0.5 + 0.5 * cos(24.0 * ang), 3.0);
                float dilWall = smoothstep(0.22, 0.92, abs(dr));
                float dilJetCut = 1.0 - 0.84 * dilAxial * dilAng * dilWall;

                float axEnv = smoothstep(0.0, 0.07, axial) * (1.0 - smoothstep(0.84, 1.0, axial));
                float dens = radEnv * axEnv * swirlLobe * dilJetCut * waveMask * (0.48 + 0.88 * (n1.r * 0.55 + n2.g * 0.45)) * totalInt;

                if (dens > 0.005) {
                  vec3 colBlue  = vec3(0.75, 1.68, 4.20);
                  vec3 colWhite = vec3(3.65, 2.65, 1.20);
                  vec3 colAmber = vec3(2.98, 0.96, 0.12);
                  vec3 colDeep  = vec3(1.18, 0.16, 0.02);

                  vec3 col = mix(colDeep, colAmber, clamp(n2.g * 1.48, 0.0, 1.0));
                  col = mix(col, colWhite, clamp(radEnv * (0.58 + 0.42 * n1.r) * (1.0 - axial * 0.32), 0.0, 1.0));
                  float stoichMask = primaryZone * pow(cupWave, 1.3) * (0.65 + 0.35 * n2.a);
                  col = mix(col, colBlue, clamp(stoichMask * 0.92, 0.0, 0.94));

                  float sigmaT = dens * 4.4;
                  float stepT = exp(-sigmaT * dt);
                  accumLight += trans * col * (dens * 6.4) * dt;
                  trans *= stepT;
                  if (trans < 0.018) break;
                }
              }
            }
          }
          t += dt;
        }

        float alpha = clamp(1.0 - trans, 0.0, 0.97);
        if (alpha < 0.004) discard;
        fragColor = vec4(accumLight, alpha);
      }
    `,
  });

  return { material, uniforms };
}
