import * as THREE from 'three';

export interface StudioLightRig {
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  combustorLight: THREE.PointLight;
  afterburnerLight: THREE.PointLight;
  sparkLight: THREE.PointLight;
  abTorchLight: THREE.PointLight;
  exhaustFireLight: THREE.PointLight;
  surgeFrontLight: THREE.PointLight;
  borescopeLight: THREE.PointLight;
}

/**
 * Bespoke Procedural HDR Softbox Studio IBL + Negative-Fill Bounce Cards + Localized Engine Lights
 */
export function createStudioLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene): StudioLightRig {
  const studioEnvScene = new THREE.Scene();
  studioEnvScene.background = new THREE.Color(0x05070b);

  const addSoftbox = (
    w: number,
    h: number,
    pos: [number, number, number],
    look: [number, number, number],
    hex: number,
    intensity: number
  ): void => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(...pos);
    m.lookAt(...look);
    studioEnvScene.add(m);
  };

  // Overhead Key Strip Softboxes aligned parallel to supersonic turbojet X-axis
  addSoftbox(20.0, 2.2, [0.4, 7.2, 2.8], [0.4, 0, 0], 0xfff9f0, 4.4);
  addSoftbox(20.0, 2.2, [0.4, 7.2, -2.8], [0.4, 0, 0], 0xfff9f0, 4.4);
  // Cool-sapphire Cyclorama Fill Panels on flanks
  addSoftbox(16.0, 5.0, [0.0, 1.4, 8.6], [0.0, 0, 0], 0xc9dff7, 1.85);
  addSoftbox(16.0, 5.0, [0.0, 1.4, -8.6], [0.0, 0, 0], 0xc9dff7, 1.85);
  // High-contrast Silver-White Rim Strip behind/top
  addSoftbox(18.0, 1.6, [-4.8, 5.8, -7.2], [0.0, 0, 0], 0xeaf3ff, 5.4);
  addSoftbox(7.0, 3.6, [-9.5, 1.8, 2.2], [0.0, 0, 0], 0xf0f5ff, 2.8);
  // Negative-Fill Matte Obsidian Bounce Cards for razor-sharp dark bevel contrast
  addSoftbox(20.0, 2.4, [0.4, 6.8, 0.0], [0.4, 0, 0], 0x040609, 1.0);
  addSoftbox(20.0, 3.2, [0.4, -5.0, 4.8], [0.4, 0, 0], 0x040609, 1.0);
  addSoftbox(20.0, 3.2, [0.4, -5.0, -4.8], [0.4, 0, 0], 0x040609, 1.0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(studioEnvScene, 0.018);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const hemiLight = new THREE.HemisphereLight(0xdce6f2, 0x10141c, 0.36);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.55);
  keyLight.position.set(4.5, 6.4, 5.8);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 26.0;
  const dSh = 6.2;
  keyLight.shadow.camera.left = -dSh;
  keyLight.shadow.camera.right = dSh;
  keyLight.shadow.camera.top = dSh;
  keyLight.shadow.camera.bottom = -dSh;
  keyLight.shadow.bias = -0.00035;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xc9dff7, 0.62);
  fillLight.position.set(-5.2, 2.0, 3.8);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xeaf3ff, 1.08);
  rimLight.position.set(-3.8, 4.2, -5.8);
  scene.add(rimLight);

  const combustorLight = new THREE.PointLight(0xff7a24, 0.0, 1.35, 2.3);
  combustorLight.position.set(0.64, 0.0, 0.0);
  scene.add(combustorLight);

  const afterburnerLight = new THREE.PointLight(0xff8c2b, 0.0, 2.6, 2.0);
  afterburnerLight.position.set(2.25, 0.0, 0.0);
  scene.add(afterburnerLight);

  const sparkLight = new THREE.PointLight(0x7dd3fc, 0.0, 0.95, 2.2);
  sparkLight.position.set(0.56, -0.25, 0.29);
  scene.add(sparkLight);

  const abTorchLight = new THREE.PointLight(0x7dd3fc, 0.0, 1.1, 2.2);
  abTorchLight.position.set(1.92, -0.28, 0.30);
  scene.add(abTorchLight);

  const exhaustFireLight = new THREE.PointLight(0xff6b1a, 0.0, 8.2, 1.7);
  exhaustFireLight.position.set(4.85, -0.05, 0.0);
  scene.add(exhaustFireLight);

  const surgeFrontLight = new THREE.PointLight(0xff5511, 0.0, 4.8, 2.0);
  surgeFrontLight.position.set(-2.4, 0.0, 0.0);
  scene.add(surgeFrontLight);

  const borescopeLight = new THREE.PointLight(0xf0f9ff, 0.0, 2.0, 1.8);
  scene.add(borescopeLight);

  return {
    hemiLight,
    keyLight,
    fillLight,
    rimLight,
    combustorLight,
    afterburnerLight,
    sparkLight,
    abTorchLight,
    exhaustFireLight,
    surgeFrontLight,
    borescopeLight,
  };
}
