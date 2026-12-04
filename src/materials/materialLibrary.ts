import * as THREE from 'three';
import type { ProceduralTexturePack } from './proceduralTextures';

export interface ThermalUniforms {
  uCoreTempC: { value: number };
  uAbTempC: { value: number };
}

export interface MaterialLibrary {
  thermalUniforms: ThermalUniforms;
  cutCap: THREE.MeshStandardMaterial;
  titanium: THREE.MeshPhysicalMaterial;
  titaniumAO: THREE.MeshPhysicalMaterial;
  titaniumDark: THREE.MeshPhysicalMaterial;
  compressorBladeTi: THREE.MeshPhysicalMaterial;
  machinedAlum: THREE.MeshPhysicalMaterial;
  machinedAlumAO: THREE.MeshPhysicalMaterial;
  chromeRod: THREE.MeshPhysicalMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  n1ShaftSteel: THREE.MeshPhysicalMaterial;
  n2ShaftInconel: THREE.MeshPhysicalMaterial;
  bearingJournal: THREE.MeshPhysicalMaterial;
  bearingBronze: THREE.MeshPhysicalMaterial;
  ceramicWhite: THREE.MeshPhysicalMaterial;
  siliconCarbide: THREE.MeshStandardMaterial;
  copperGasket: THREE.MeshStandardMaterial;
  carbonSeal: THREE.MeshStandardMaterial;
  honeycombSeal: THREE.MeshStandardMaterial;
  heatTemperedInconel: THREE.MeshPhysicalMaterial;
  heatTemperedInconelAO: THREE.MeshPhysicalMaterial;
  nozzlePetalTi: THREE.MeshPhysicalMaterial;
  flameLinerOuter: THREE.MeshStandardMaterial;
  flameLinerTBC: THREE.MeshStandardMaterial;
  hptFilmCooledHot: THREE.MeshStandardMaterial;
  turbineBladeHot: THREE.MeshStandardMaterial;
  abScreechLinerHot: THREE.MeshStandardMaterial;
  abVGutterHot: THREE.MeshStandardMaterial;
  dimpledBlanket: THREE.MeshStandardMaterial;
  castMagAgb: THREE.MeshStandardMaterial;
  braidedStainless: THREE.MeshStandardMaterial;
  goldCadmium: THREE.MeshPhysicalMaterial;
  anodizedRed: THREE.MeshPhysicalMaterial;
  anodizedBlue: THREE.MeshPhysicalMaterial;
  fireSprayRed: THREE.MeshStandardMaterial;
  torqueStripeYellow: THREE.MeshBasicMaterial;
  kevlarBlack: THREE.MeshStandardMaterial;
  shroudSkin: THREE.MeshPhysicalMaterial;
  intakeLip: THREE.MeshPhysicalMaterial;
  nasaPlate: THREE.MeshStandardMaterial;
  exciterPlate: THREE.MeshStandardMaterial;
  sightGlass: THREE.MeshPhysicalMaterial;
  oilFluid: THREE.MeshStandardMaterial;
  sparkCoreMat: THREE.MeshBasicMaterial;
  sparkCoronaTubeMat: THREE.MeshBasicMaterial;
  sparkCoronaSpriteMat: THREE.SpriteMaterial;
}

/**
 * Internal gas-path ONLY Planck blackbody incandescence.
 * External casings NEVER get fake emissive glow; they use real thin-film interference iridescence.
 */
function attachBlackbodyShader(
  material: THREE.MeshStandardMaterial,
  tempUniform: { value: number },
  heatScale: number,
  keyTag: string
): THREE.MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTempC = tempUniform;
    shader.uniforms.uHeatScale = { value: heatScale };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBbWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 bbPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        bbPos = instanceMatrix * bbPos;
        #endif
        vBbWorldPos = (modelMatrix * bbPos).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTempC;
        uniform float uHeatScale;
        varying vec3 vBbWorldPos;
        vec3 planckGlow(float tempC) {
          if (tempC < 480.0) return vec3(0.0);
          float t = clamp((tempC - 480.0) / 680.0, 0.0, 1.35);
          vec3 c0 = vec3(0.0);
          vec3 c1 = vec3(0.82, 0.04, 0.004);
          vec3 c2 = vec3(1.95, 0.38, 0.015);
          vec3 c3 = vec3(2.95, 1.32, 0.22);
          vec3 c4 = vec3(3.65, 2.55, 1.18);
          if (t < 0.28) return mix(c0, c1, t / 0.28);
          if (t < 0.62) return mix(c1, c2, (t - 0.28) / 0.34);
          if (t < 0.96) return mix(c2, c3, (t - 0.62) / 0.34);
          return mix(c3, c4, clamp((t - 0.96) / 0.39, 0.0, 1.0));
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += planckGlow(uTempC * uHeatScale);`
      );
  };
  material.customProgramCacheKey = () => `planck_stj593x_${keyTag}_${heatScale}`;
  return material;
}

export function createMaterialLibrary(tex: ProceduralTexturePack): MaterialLibrary {
  const thermalUniforms: ThermalUniforms = {
    uCoreTempC: { value: 780.0 },
    uAbTempC: { value: 640.0 },
  };
  const ENV_I = 0.78;

  return {
    thermalUniforms,
    cutCap: new THREE.MeshStandardMaterial({ color: 0x8b1e24, roughness: 0.44, metalness: 0.14, envMapIntensity: 0.50 }),
    titanium: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      normalMap: tex.brushedTi.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0x8e98a6,
      metalness: 0.84,
      roughness: 0.32,
      anisotropy: 0.46,
      envMapIntensity: ENV_I,
    }),
    titaniumAO: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      normalMap: tex.brushedTi.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0x8e98a6,
      metalness: 0.84,
      roughness: 0.32,
      anisotropy: 0.48,
      vertexColors: true,
      envMapIntensity: ENV_I,
    }),
    titaniumDark: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      normalMap: tex.brushedTi.normalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      color: 0x58616e,
      metalness: 0.82,
      roughness: 0.38,
      anisotropy: 0.42,
      envMapIntensity: ENV_I,
    }),
    // Dedicated satin-forged Ti-6Al-4V airfoil material: zero strobing/glare on spinning blades!
    compressorBladeTi: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      normalMap: tex.brushedTi.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      color: 0xa4aebc,
      metalness: 0.82,
      roughness: 0.36,
      anisotropy: 0.24,
      envMapIntensity: 0.66,
    }),
    machinedAlum: new THREE.MeshPhysicalMaterial({
      map: tex.brushedAl.map,
      roughnessMap: tex.brushedAl.roughnessMap,
      normalMap: tex.brushedAl.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      color: 0xbac3ce,
      metalness: 0.85,
      roughness: 0.29,
      anisotropy: 0.44,
      envMapIntensity: 0.78,
    }),
    machinedAlumAO: new THREE.MeshPhysicalMaterial({
      map: tex.brushedAl.map,
      roughnessMap: tex.brushedAl.roughnessMap,
      normalMap: tex.brushedAl.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      color: 0xbac3ce,
      metalness: 0.85,
      roughness: 0.29,
      anisotropy: 0.44,
      vertexColors: true,
      envMapIntensity: 0.78,
    }),
    chromeRod: new THREE.MeshPhysicalMaterial({ color: 0xdce2ec, metalness: 0.94, roughness: 0.16, anisotropy: 0.50, envMapIntensity: 0.88 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: 0x454d58, metalness: 0.84, roughness: 0.38, envMapIntensity: ENV_I }),
    n1ShaftSteel: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      normalMap: tex.brushedTi.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      color: 0x5c6674,
      metalness: 0.88,
      roughness: 0.26,
      anisotropy: 0.52,
      envMapIntensity: 0.84,
    }),
    n2ShaftInconel: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      normalMap: tex.brushedTi.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      color: 0x7b7268,
      metalness: 0.86,
      roughness: 0.28,
      anisotropy: 0.50,
      iridescence: 0.38,
      iridescenceIOR: 1.8,
      iridescenceThicknessRange: [180, 340],
      envMapIntensity: 0.84,
    }),
    bearingJournal: new THREE.MeshPhysicalMaterial({ color: 0x2c323b, metalness: 0.88, roughness: 0.20, anisotropy: 0.48, envMapIntensity: 0.86 }),
    bearingBronze: new THREE.MeshPhysicalMaterial({ color: 0xb08448, metalness: 0.86, roughness: 0.30, anisotropy: 0.45, envMapIntensity: ENV_I }),
    ceramicWhite: new THREE.MeshPhysicalMaterial({ color: 0xedf0f4, metalness: 0.04, roughness: 0.18, clearcoat: 0.95, clearcoatRoughness: 0.10, envMapIntensity: 0.68 }),
    siliconCarbide: new THREE.MeshStandardMaterial({ color: 0x202329, metalness: 0.35, roughness: 0.62, envMapIntensity: 0.45 }),
    copperGasket: new THREE.MeshStandardMaterial({ color: 0xb86f42, metalness: 0.86, roughness: 0.32, envMapIntensity: ENV_I }),
    carbonSeal: new THREE.MeshStandardMaterial({ color: 0x1a1d22, metalness: 0.15, roughness: 0.72, envMapIntensity: 0.40 }),
    honeycombSeal: new THREE.MeshStandardMaterial({
      map: tex.screechLiner.map,
      normalMap: tex.screechLiner.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      color: 0x2d323a,
      metalness: 0.45,
      roughness: 0.68,
      envMapIntensity: 0.45,
    }),
    heatTemperedInconel: new THREE.MeshPhysicalMaterial({
      map: tex.heatInconel.map,
      roughnessMap: tex.heatInconel.roughnessMap,
      normalMap: tex.heatInconel.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      metalness: 0.86,
      roughness: 0.34,
      iridescence: 0.68,
      iridescenceIOR: 1.85,
      iridescenceThicknessRange: [180, 460],
      envMapIntensity: 0.86,
    }),
    heatTemperedInconelAO: new THREE.MeshPhysicalMaterial({
      map: tex.heatInconel.map,
      roughnessMap: tex.heatInconel.roughnessMap,
      normalMap: tex.heatInconel.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      metalness: 0.86,
      roughness: 0.34,
      iridescence: 0.68,
      iridescenceIOR: 1.85,
      iridescenceThicknessRange: [180, 460],
      vertexColors: true,
      envMapIntensity: 0.86,
    }),
    nozzlePetalTi: new THREE.MeshPhysicalMaterial({
      map: tex.heatInconel.map,
      roughnessMap: tex.heatInconel.roughnessMap,
      normalMap: tex.heatInconel.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      color: 0x5c6270,
      metalness: 0.88,
      roughness: 0.30,
      iridescence: 0.72,
      iridescenceIOR: 1.9,
      iridescenceThicknessRange: [200, 480],
      envMapIntensity: 0.86,
    }),
    flameLinerOuter: attachBlackbodyShader(
      new THREE.MeshStandardMaterial({
        map: tex.flameOuter.map,
        normalMap: tex.flameOuter.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        color: 0x675f58,
        metalness: 0.80,
        roughness: 0.42,
        envMapIntensity: ENV_I,
      }),
      thermalUniforms.uCoreTempC,
      1.12,
      'comb_out'
    ),
    flameLinerTBC: attachBlackbodyShader(
      new THREE.MeshStandardMaterial({
        map: tex.flameInnerTbc.map,
        normalMap: tex.flameInnerTbc.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        color: 0xc8c0b4,
        metalness: 0.16,
        roughness: 0.66,
        envMapIntensity: 0.55,
      }),
      thermalUniforms.uCoreTempC,
      1.18,
      'comb_tbc'
    ),
    hptFilmCooledHot: attachBlackbodyShader(
      new THREE.MeshStandardMaterial({
        map: tex.filmHpt.map,
        normalMap: tex.filmHpt.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        metalness: 0.78,
        roughness: 0.36,
        envMapIntensity: ENV_I,
      }),
      thermalUniforms.uCoreTempC,
      1.10,
      'hpt_film'
    ),
    turbineBladeHot: attachBlackbodyShader(
      new THREE.MeshStandardMaterial({ color: 0x7d756d, metalness: 0.82, roughness: 0.36, envMapIntensity: ENV_I }),
      thermalUniforms.uCoreTempC,
      1.02,
      'lpt_blade'
    ),
    abScreechLinerHot: attachBlackbodyShader(
      new THREE.MeshStandardMaterial({
        map: tex.screechLiner.map,
        normalMap: tex.screechLiner.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        color: 0x5c534c,
        metalness: 0.78,
        roughness: 0.46,
        envMapIntensity: ENV_I,
      }),
      thermalUniforms.uAbTempC,
      1.05,
      'ab_screech'
    ),
    abVGutterHot: attachBlackbodyShader(
      new THREE.MeshStandardMaterial({ color: 0x6a6058, metalness: 0.82, roughness: 0.38, envMapIntensity: ENV_I }),
      thermalUniforms.uAbTempC,
      1.24,
      'ab_vgutter'
    ),
    dimpledBlanket: new THREE.MeshStandardMaterial({
      map: tex.dimpledBlanket.map,
      normalMap: tex.dimpledBlanket.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: 0x858b94,
      metalness: 0.78,
      roughness: 0.38,
      envMapIntensity: ENV_I,
    }),
    castMagAgb: new THREE.MeshStandardMaterial({
      map: tex.castMag.map,
      normalMap: tex.castMag.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: tex.castMag.roughnessMap,
      roughness: 0.56,
      metalness: 0.52,
      envMapIntensity: 0.68,
    }),
    braidedStainless: new THREE.MeshStandardMaterial({
      map: tex.braidedSteel.map,
      normalMap: tex.braidedSteel.normalMap,
      normalScale: new THREE.Vector2(0.80, 0.80),
      color: 0xa4acb6,
      metalness: 0.84,
      roughness: 0.36,
      envMapIntensity: ENV_I,
    }),
    goldCadmium: new THREE.MeshPhysicalMaterial({ color: 0xa88a4e, metalness: 0.84, roughness: 0.28, clearcoat: 0.55, clearcoatRoughness: 0.20, envMapIntensity: 0.82 }),
    anodizedRed: new THREE.MeshPhysicalMaterial({ color: 0x942424, metalness: 0.54, roughness: 0.32, clearcoat: 0.70, clearcoatRoughness: 0.18, envMapIntensity: 0.74 }),
    anodizedBlue: new THREE.MeshPhysicalMaterial({ color: 0x264e7c, metalness: 0.54, roughness: 0.32, clearcoat: 0.70, clearcoatRoughness: 0.18, envMapIntensity: 0.74 }),
    fireSprayRed: new THREE.MeshStandardMaterial({ color: 0xb02222, metalness: 0.45, roughness: 0.34, envMapIntensity: 0.65 }),
    torqueStripeYellow: new THREE.MeshBasicMaterial({ color: 0xe6b830 }),
    kevlarBlack: new THREE.MeshStandardMaterial({ color: 0x1a1e24, metalness: 0.18, roughness: 0.62, envMapIntensity: 0.48 }),
    shroudSkin: new THREE.MeshPhysicalMaterial({
      map: tex.shroudSkin.map,
      normalMap: tex.shroudSkin.normalMap,
      normalScale: new THREE.Vector2(0.60, 0.60),
      roughnessMap: tex.shroudSkin.roughnessMap,
      metalness: 0.74,
      roughness: 0.36,
      clearcoat: 0.48,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.82,
    }),
    intakeLip: new THREE.MeshPhysicalMaterial({
      map: tex.brushedTi.map,
      roughnessMap: tex.brushedTi.roughnessMap,
      color: 0xbcc6d4,
      metalness: 0.88,
      roughness: 0.24,
      anisotropy: 0.42,
      envMapIntensity: 0.82,
    }),
    nasaPlate: new THREE.MeshStandardMaterial({ map: tex.nasaDataPlate, metalness: 0.65, roughness: 0.28, envMapIntensity: 0.75 }),
    exciterPlate: new THREE.MeshStandardMaterial({ map: tex.exciterPlate, metalness: 0.45, roughness: 0.38, envMapIntensity: 0.65 }),
    sightGlass: new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, metalness: 0.05, roughness: 0.08, clearcoat: 1.0, transparent: true, opacity: 0.48 }),
    oilFluid: new THREE.MeshStandardMaterial({ color: 0xb45309, metalness: 0.1, roughness: 0.22 }),
    sparkCoreMat: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
    sparkCoronaTubeMat: new THREE.MeshBasicMaterial({ color: 0x5da9ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
    sparkCoronaSpriteMat: new THREE.SpriteMaterial({ map: tex.softSprite, color: 0x7dd3fc, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
}
