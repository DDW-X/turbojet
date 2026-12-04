import * as THREE from 'three';

export function createHeatHazeShader(turbAtlasTex: THREE.DataTexture) {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uTurbTex: { value: turbAtlasTex },
      uPlumeStartUV: { value: new THREE.Vector2(0.62, 0.5) },
      uPlumeEndUV: { value: new THREE.Vector2(0.98, 0.5) },
      uPlumeRadiusUV: { value: 0.08 },
      uHeatStrength: { value: 0.014 },
      uTime: { value: 0.0 },
      uAspect: { value: window.innerWidth / Math.max(1, window.innerHeight) },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform sampler2D uTurbTex;
      uniform vec2 uPlumeStartUV; uniform vec2 uPlumeEndUV; uniform float uPlumeRadiusUV;
      uniform float uHeatStrength; uniform float uTime; uniform float uAspect;
      varying vec2 vUv;
      void main() {
        vec2 uv = vUv;
        if (uHeatStrength > 0.0002) {
          vec2 a = vec2(uPlumeStartUV.x * uAspect, uPlumeStartUV.y);
          vec2 b = vec2(uPlumeEndUV.x * uAspect, uPlumeEndUV.y);
          vec2 p = vec2(uv.x * uAspect, uv.y);
          vec2 ab = b - a;
          float abLen = max(0.001, length(ab));
          float proj = clamp(dot(p - a, ab) / (abLen * abLen), 0.0, 1.0);
          vec2 closest = a + ab * proj;
          float dist = length(p - closest);
          float rLocal = uPlumeRadiusUV * (0.62 + 1.25 * proj);
          float mask = smoothstep(rLocal, rLocal * 0.10, dist) * smoothstep(0.0, 0.07, proj) * (1.0 - smoothstep(0.74, 1.0, proj));
          if (mask > 0.001) {
            vec2 tUv1 = vec2(proj * 2.0 - uTime * 3.2, (dist / max(0.01, rLocal)) * 1.3 + uTime * 0.45);
            vec2 tUv2 = vec2(proj * 4.4 - uTime * 5.2, (dist / max(0.01, rLocal)) * 2.6 - uTime * 0.65);
            vec2 n1 = texture2D(uTurbTex, tUv1).rg * 2.0 - 1.0;
            vec2 n2 = texture2D(uTurbTex, tUv2).rb * 2.0 - 1.0;
            uv += (n1 * 0.65 + n2 * 0.35) * (uHeatStrength * mask);
          }
        }
        gl_FragColor = texture2D(tDiffuse, clamp(uv, vec2(0.001), vec2(0.999)));
      }`,
  };
}

export function createBokehDofShader() {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      tDepth: { value: null as THREE.DepthTexture | null },
      uEnabled: { value: 0.0 },
      uFocusDist: { value: 5.8 },
      uAperture: { value: 2.8 },
      uNear: { value: 0.02 },
      uFar: { value: 140.0 },
      uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform sampler2D tDepth;
      uniform float uEnabled;
      uniform float uFocusDist;
      uniform float uAperture;
      uniform float uNear;
      uniform float uFar;
      uniform vec2 uResolution;
      varying vec2 vUv;

      float linearizeDepth(float d) {
        float z = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / max(0.0001, uFar + uNear - z * (uFar - uNear));
      }

      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        if (uEnabled < 0.5) { gl_FragColor = base; return; }
        float rawD = texture2D(tDepth, vUv).r;
        if (rawD >= 0.9999) { gl_FragColor = base; return; }
        float depth = linearizeDepth(rawD);
        float coc = abs(depth - uFocusDist) / max(0.35, depth * uAperture * 0.42);
        float blurPx = clamp(coc * 14.0, 0.0, 9.0);
        if (blurPx < 0.35) { gl_FragColor = base; return; }
        vec2 texel = 1.0 / uResolution;
        vec3 acc = base.rgb;
        float wSum = 1.0;
        const float GOLDEN = 2.39996323;
        for (int i = 1; i <= 12; i++) {
          float fi = float(i);
          float r = sqrt(fi / 12.0) * blurPx;
          float a = fi * GOLDEN;
          vec2 off = vec2(cos(a), sin(a)) * r * texel;
          vec3 s = texture2D(tDiffuse, clamp(vUv + off, vec2(0.002), vec2(0.998))).rgb;
          float w = 1.0 + 0.15 * dot(s, vec3(0.3, 0.5, 0.2));
          acc += s * w;
          wSum += w;
        }
        gl_FragColor = vec4(acc / wSum, base.a);
      }`,
  };
}

export function createFlirThermalShader() {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uEnabled: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uEnabled; uniform float uTime;
      varying vec2 vUv;
      vec3 ironbow(float t) {
        t = clamp(t, 0.0, 1.0);
        vec3 c0 = vec3(0.02, 0.01, 0.08), c1 = vec3(0.22, 0.04, 0.38), c2 = vec3(0.68, 0.09, 0.42);
        vec3 c3 = vec3(0.92, 0.25, 0.05), c4 = vec3(1.00, 0.82, 0.12), c5 = vec3(1.00, 1.00, 1.00);
        if (t < 0.20) return mix(c0, c1, t / 0.20);
        if (t < 0.40) return mix(c1, c2, (t - 0.20) / 0.20);
        if (t < 0.64) return mix(c2, c3, (t - 0.40) / 0.24);
        if (t < 0.86) return mix(c3, c4, (t - 0.64) / 0.22);
        return mix(c4, c5, (t - 0.86) / 0.14);
      }
      void main() {
        vec4 src = texture2D(tDiffuse, vUv);
        if (uEnabled < 0.5) { gl_FragColor = src; return; }
        float lum = dot(src.rgb, vec3(0.32, 0.56, 0.12));
        float noise = (fract(sin(dot(vUv * 512.0 + uTime * 11.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;
        gl_FragColor = vec4(ironbow(pow(clamp(lum * 1.12, 0.0, 1.0), 0.88) + noise), 1.0);
      }`,
  };
}

export function createCinemaGradeShader() {
  return {
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      uCinema: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uCinema; uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        if (uCinema < 0.01) { gl_FragColor = c; return; }
        vec3 col = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * clamp(c.rgb, 0.0, 1.0)), 0.13 * uCinema);
        float d = length((vUv - 0.5) * vec2(1.12, 1.0));
        float vig = 1.0 - smoothstep(0.50, 0.96, d) * 0.26 * uCinema;
        float grain = (fract(sin(dot(gl_FragCoord.xy + uTime * 29.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.014 * uCinema;
        gl_FragColor = vec4(max(vec3(0.0), col * vig + grain), c.a);
      }`,
  };
}
