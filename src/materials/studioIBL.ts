import * as THREE from 'three';

export interface StudioLightRig {
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  fillLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  underBounceLight: THREE.DirectionalLight;
  combustorLight: THREE.PointLight;
  afterburnerLight: THREE.PointLight;
  sparkLight: THREE.PointLight;
  abTorchLight: THREE.PointLight;
  exhaustFireLight: THREE.PointLight;
  surgeFrontLight: THREE.PointLight;
  borescopeLight: THREE.PointLight;
}

/**
 * Calibrated Aerospace Studio IBL + Negative-Fill Contrast Cards + Precision 4-Point Studio Lights
 * - Eliminates harsh front-axial specular blowout on spinning compressor blades
 * - Preserves crisp brushed-titanium & heat-tempered Inconel bevel definition across all cutaways
 */
export function createStudioLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene): StudioLightRig {
  const studioEnvScene = new THREE.Scene();
  studioEnvScene.background = new THREE.Color(0x06080d);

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

  // Calibrated Overhead Strip Softboxes (smooth metallic roll-off, no specular clipping)
  addSoftbox(18.0, 2.6, [0.4, 7.6, 3.4], [0.4, 0, 0], 0xfff8ee, 2.5);
  addSoftbox(18.0, 2.6, [0.4, 7.6, -3.4], [0.4, 0, 0], 0xfff8ee, 2.2);
  // Subtle Cool-Slate Side Fill Panels (reveals cutaway interior & stator rings cleanly)
  addSoftbox(15.0, 4.6, [0.2, 1.2, 9.2], [0.2, 0, 0], 0xc4d8f0, 1.15);
  addSoftbox(15.0, 4.6, [0.2, 1.2, -9.2], [0.2, 0, 0], 0xc4d8f0, 1.05);
  // Controlled Back-Top Rim Strip (separates turbine/nozzle silhouette without front blade glare)
  addSoftbox(14.0, 1.8, [3.2, 5.4, -7.8], [0.6, 0, 0], 0xe6f0ff, 2.6);
  // Warm Under-Floor Bounce Strip (illuminates bottom AGB gears, manifolds & oil tank)
  addSoftbox(12.0, 3.0, [-0.4, -4.6, 2.6], [-0.4, -0.4, 0], 0xd8d2c8, 0.75);
  // Negative-Fill Matte Obsidian Cards for deep machined groove & bolt contrast
  addSoftbox(20.0, 2.8, [0.4, 7.0, 0.0], [0.4, 0, 0], 0x040609, 1.0);
  addSoftbox(12.0, 6.0, [-9.5, 0.8, 0.0], [0.0, 0, 0], 0x05070b, 1.0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(studioEnvScene, 0.024);
  scene.environment = envRT.texture;
  pmrem.dispose();

  const hemiLight = new THREE.HemisphereLight(0xd8e2f0, 0x161b26, 0.42);
  scene.add(hemiLight);

  // Main Sculpting Key Light (3/4 overhead-right so cutaway cavity & blade twists read with high depth)
  const keyLight = new THREE.DirectionalLight(0xfff9f0, 1.42);
  keyLight.position.set(3.8, 6.6, 5.4);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 26.0;
  const dSh = 6.2;
  keyLight.shadow.camera.left = -dSh;
  keyLight.shadow.camera.right = dSh;
  keyLight.shadow.camera.top = dSh;
  keyLight.shadow.camera.bottom = -dSh;
  keyLight.shadow.bias = -0.00032;
  scene.add(keyLight);

  // Gentle Cool Fill Light (angled from side-front-high, low intensity so blades never wash out)
  const fillLight = new THREE.DirectionalLight(0xc2d8f2, 0.46);
  fillLight.position.set(-2.6, 2.8, 5.2);
  scene.add(fillLight);

  // Crisp Silhouette Rim Light
  const rimLight = new THREE.DirectionalLight(0xe4eeff, 0.88);
  rimLight.position.set(2.4, 4.4, -6.2);
  scene.add(rimLight);

  // Subtle Underside Bounce Light for AGB Gears, HMU, FADEC & Fuel Plumbing
  const underBounceLight = new THREE.DirectionalLight(0xccd6e4, 0.34);
  underBounceLight.position.set(-1.2, -5.0, 2.8);
  scene.add(underBounceLight);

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
    underBounceLight,
    combustorLight,
    afterburnerLight,
    sparkLight,
    abTorchLight,
    exhaustFireLight,
    surgeFrontLight,
    borescopeLight,
  };
}
