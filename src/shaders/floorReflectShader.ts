import * as THREE from 'three';

export interface StudioFloorBundle {
  group: THREE.Group;
  shadowMat: THREE.ShadowMaterial;
  uniforms: {
    uFirePos: { value: THREE.Vector3 };
    uFireIntensity: { value: number };
    uFireColor: { value: THREE.Color };
    uLightMode: { value: number };
    uTime: { value: number };
  };
}

/**
 * Infinite Alpha-Faded Studio Floor with Contact Shadows & Rippled Dynamic Afterburner Fire Bounce
 */
export function createStudioFloor(): StudioFloorBundle {
  const group = new THREE.Group();
  group.userData.excludeFromFit = true;

  const uniforms = {
    uFirePos: { value: new THREE.Vector3(4.8, -1.18, 0.0) },
    uFireIntensity: { value: 0.0 },
    uFireColor: { value: new THREE.Color(0xff6a1a) },
    uLightMode: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.36 });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(28, 28).rotateX(-Math.PI / 2), shadowMat);
  shadowMesh.position.set(0.4, -1.18, 0);
  shadowMesh.receiveShadow = true;
  shadowMesh.userData.excludeFromFit = true;
  group.add(shadowMesh);

  const reflectMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(28, 28).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec3 vWPos; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vWPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `
        uniform vec3 uFirePos; uniform float uFireIntensity; uniform vec3 uFireColor; uniform float uLightMode; uniform float uTime;
        varying vec3 vWPos;
        void main() {
          float radFade = 1.0 - smoothstep(3.0, 12.5, length(vWPos.xz - vec2(0.8, 0.0)));
          float ao = exp(-((vWPos.x - 0.1) * (vWPos.x - 0.1) / 8.2 + vWPos.z * vWPos.z / 0.92)) * mix(0.30, 0.16, uLightMode);
          vec2 dFire = vWPos.xz - uFirePos.xz;
          float plumePool = exp(-(dFire.x * dFire.x / 7.8 + dFire.y * dFire.y / 1.95));
          float ripple = 0.84 + 0.16 * sin(vWPos.x * 4.8 - uTime * 22.0) * cos(vWPos.z * 6.2 + uTime * 13.0);
          vec3 fireBounce = mix(vec3(0.45, 0.34, 1.0), uFireColor, smoothstep(-1.2, 2.4, dFire.x)) * plumePool * uFireIntensity * ripple * 0.52;
          vec3 baseCol = mix(vec3(0.02, 0.03, 0.05), vec3(0.62, 0.68, 0.76), uLightMode);
          vec3 finalCol = baseCol * ao + fireBounce;
          float alpha = clamp((ao + plumePool * uFireIntensity * 0.54) * radFade, 0.0, 0.86);
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(finalCol, alpha);
        }`,
    })
  );
  reflectMesh.position.set(0.4, -1.182, 0);
  reflectMesh.userData.excludeFromFit = true;
  group.add(reflectMesh);

  return { group, shadowMat, uniforms };
}
