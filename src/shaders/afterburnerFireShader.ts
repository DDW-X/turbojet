import * as THREE from 'three';

export interface AfterburnerFireBundle {
  material: THREE.ShaderMaterial;
  uniforms: {
    uVol3D: { value: THREE.Data3DTexture };
    uCamLocal: { value: THREE.Vector3 };
    uTime: { value: number };
    uJitter: { value: number };
    uAbLevel: { value: number };
    uAbZone: { value: number };
    uPulse: { value: number };
    uCutaway: { value: number };
  };
}

/**
 * 40-Step Volumetric Multi-Zone Afterburner Reheat Flame Raymarcher (Stn 6 -> 7, x = 1.96..2.84)
 * Anchored directly behind all 3 concentric V-gutter rings (r = 0.16, 0.27, 0.37),
 * lighting up progressively across Zones AB-1 through AB-5!
 */
export function createAfterburnerFireShader(volNoise3D: THREE.Data3DTexture): AfterburnerFireBundle {
  const uniforms = {
    uVol3D: { value: volNoise3D },
    uCamLocal: { value: new THREE.Vector3() },
    uTime: { value: 0.0 },
    uJitter: { value: 0.0 },
    uAbLevel: { value: 0.0 },
    uAbZone: { value: 0.0 },
    uPulse: { value: 0.0 },
    uCutaway: { value: 1.0 },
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
      uniform float uAbLevel;
      uniform float uAbZone;
      uniform float uPulse;
      uniform float uCutaway;
      in vec3 vLocalPos;
      out vec4 fragColor;

      void main() {
        float level = clamp(uAbLevel + uPulse * 0.35, 0.0, 1.35);
        if (level < 0.015) discard;

        vec3 ro = vLocalPos;
        vec3 rd = normalize(vLocalPos - uCamLocal);
        const int STEPS = 40;
        float dt = 0.92 / float(STEPS);
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(uJitter * 1.37, uJitter), vec2(0.06711056, 0.00583715))));
        float t = ign * dt;

        vec3 accumLight = vec3(0.0);
        float trans = 1.0;

        for (int i = 0; i < STEPS; i++) {
          vec3 p = ro + rd * t;
          float r = length(p.yz);
          if (p.x >= 1.96 && p.x <= 2.84 && r <= 0.428) {
            float ang = atan(p.z, p.y);
            float angDeg = degrees(ang < 0.0 ? ang + 6.2831853 : ang);
            bool inCutGap = (uCutaway > 0.5) && (angDeg > 16.5 && angDeg < 128.5);
            if (!inCutGap) {
              float u = clamp((p.x - 1.96) / 0.88, 0.0, 1.0);

              // 3 Concentric V-Gutter Flameholder Anchors (Inner r=0.16, Mid r=0.27, Outer r=0.37)
              float spread = 0.032 + u * 0.095;
              float ring1 = exp(-pow((r - 0.16) / spread, 2.0)) * smoothstep(0.02, 0.22, level);
              float ring2 = exp(-pow((r - 0.27) / spread, 2.0)) * smoothstep(0.22, 0.55, level);
              float ring3 = exp(-pow((r - 0.37) / spread, 2.0)) * smoothstep(0.50, 0.92, level);
              // Full-bore merged core downstream as AB approaches Zone 4-5
              float coreFill = exp(-pow(r / 0.34, 2.0)) * smoothstep(0.25, 0.95, u) * smoothstep(0.35, 1.0, level);
              float anchor = max(max(ring1, ring2), max(ring3, coreFill * 0.88));

              // 18 Spraybar azimuthal streaks near flameholder plane
              float sprayWave = 0.72 + 0.28 * cos(18.0 * ang + u * 4.0 - uTime * 9.0);

              vec3 uvw1 = vec3(p.x * 2.2 - uTime * (4.6 + level * 2.4), p.y * 2.8, p.z * 2.8);
              vec4 n1 = texture(uVol3D, uvw1);
              vec3 uvw2 = vec3(p.x * 4.4 - uTime * 7.4, p.y * 4.6, p.z * 4.6) + (n1.rgb - 0.5) * 0.34;
              vec4 n2 = texture(uVol3D, uvw2);

              float axEnv = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(0.90, 1.0, u) * 0.35);
              float wallFade = 1.0 - smoothstep(0.36, 0.428, r);
              float dens = anchor * sprayWave * axEnv * wallFade * (0.52 + 0.78 * (n1.r * 0.5 + n2.g * 0.5)) * level;

              if (dens > 0.005) {
                // Blue-violet stoichiometric V-gutter shear sheet -> white-gold incandescent reheat core
                vec3 colBlue  = vec3(0.65, 1.55, 4.40);
                vec3 colWhite = vec3(4.10, 3.35, 1.85);
                vec3 colGold  = vec3(3.40, 1.52, 0.24);
                vec3 colDeep  = vec3(1.55, 0.28, 0.04);

                vec3 col = mix(colDeep, colGold, clamp(n2.g * 1.4, 0.0, 1.0));
                col = mix(col, colWhite, clamp(anchor * (0.45 + 0.55 * n1.r) * (0.5 + 0.5 * level), 0.0, 1.0));
                float vGutterBlue = (1.0 - smoothstep(0.05, 0.34, u)) * max(ring1, max(ring2, ring3));
                col = mix(col, colBlue, clamp(vGutterBlue * 0.85, 0.0, 0.88));

                float sigmaT = dens * 3.2;
                float stepT = exp(-sigmaT * dt);
                accumLight += trans * col * (dens * 5.8) * dt;
                trans *= stepT;
                if (trans < 0.018) break;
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
