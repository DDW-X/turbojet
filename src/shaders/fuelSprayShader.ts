import * as THREE from 'three';

export interface FuelSprayShaderSet {
  fuelMistMat: THREE.ShaderMaterial;
  swirlFlameMat: THREE.ShaderMaterial;
  abSpraySheetMat: THREE.ShaderMaterial;
  mistUniforms: { uTime: { value: number }; uMist: { value: number } };
  swirlUniforms: { uTime: { value: number }; uInt: { value: number }; uWave: { value: number } };
  abSprayUniforms: { uTime: { value: number }; uAbLevel: { value: number } };
}

export function createFuelSprayShaders(): FuelSprayShaderSet {
  const mistUniforms = { uTime: { value: 0 }, uMist: { value: 0.0 } };
  const fuelMistMat = new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform float uMist; varying vec2 vUv;
      void main() {
        if (uMist < 0.01) discard;
        float streak = 0.65 + 0.35 * sin(vUv.y * 42.0 - uTime * 28.0 + sin(vUv.x * 18.0) * 1.2);
        float env = smoothstep(0.0, 0.15, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        gl_FragColor = vec4(vec3(0.75, 0.88, 1.0) * 0.72, env * streak * uMist * 0.44);
      }`,
  });

  const swirlUniforms = { uTime: { value: 0 }, uInt: { value: 0.85 }, uWave: { value: 1.0 } };
  const swirlFlameMat = new THREE.ShaderMaterial({
    uniforms: swirlUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform float uInt; uniform float uWave; varying vec2 vUv;
      void main() {
        float s = uInt * uWave;
        if (s < 0.02) discard;
        float n = 0.75 + 0.25 * sin(vUv.y * 28.0 - uTime * 34.0 + vUv.x * 12.0);
        float env = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.45, 1.0, vUv.y));
        vec3 col = mix(vec3(0.35, 0.68, 2.8), vec3(2.8, 2.0, 0.8), smoothstep(0.15, 0.75, vUv.y));
        gl_FragColor = vec4(col * n * s, env * s * 0.75);
      }`,
  });

  const abSprayUniforms = { uTime: { value: 0 }, uAbLevel: { value: 0.0 } };
  const abSpraySheetMat = new THREE.ShaderMaterial({
    uniforms: abSprayUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform float uAbLevel; varying vec2 vUv;
      void main() {
        if (uAbLevel < 0.02) discard;
        float streak = 0.62 + 0.38 * sin(vUv.y * 52.0 - uTime * 42.0 + vUv.x * 14.0);
        float env = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
        vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.78, 0.42), smoothstep(0.3, 0.9, vUv.y));
        gl_FragColor = vec4(col * streak * uAbLevel, env * uAbLevel * 0.42);
      }`,
  });

  return { fuelMistMat, swirlFlameMat, abSpraySheetMat, mistUniforms, swirlUniforms, abSprayUniforms };
}
