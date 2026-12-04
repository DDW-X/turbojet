import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';

export interface MetalMapSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface AlbedoNormalSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
}

export interface ProceduralTexturePack {
  brushedTi: MetalMapSet;
  brushedAl: MetalMapSet;
  heatInconel: MetalMapSet;
  castMag: MetalMapSet;
  filmHpt: AlbedoNormalSet;
  flameOuter: AlbedoNormalSet;
  flameInnerTbc: AlbedoNormalSet;
  screechLiner: AlbedoNormalSet;
  dimpledBlanket: AlbedoNormalSet;
  braidedSteel: AlbedoNormalSet;
  shroudSkin: MetalMapSet;
  nasaDataPlate: THREE.CanvasTexture;
  exciterPlate: THREE.CanvasTexture;
  turbAtlas: THREE.DataTexture;
  softSprite: THREE.CanvasTexture;
}

function setAniso<T extends THREE.Texture>(tex: T, maxAniso: number, repX?: number, repY?: number): T {
  tex.anisotropy = maxAniso;
  if (repX !== undefined && repY !== undefined) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repX, repY);
  }
  return tex;
}

/**
 * Sobel 3x3 height-to-tangent-space RGB normal map generator
 */
export function heightCanvasToNormalMap(canvas: HTMLCanvasElement, strength = 2.0, maxAniso = 4): THREE.CanvasTexture {
  const w = canvas.width;
  const h = canvas.height;
  const srcCtx = canvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;
  const outC = document.createElement('canvas');
  outC.width = w;
  outC.height = h;
  const outCtx = outC.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const lum = (x: number, y: number): number => {
    const xm = (x + w) % w;
    const ym = (y + h) % h;
    return src[(ym * w + xm) * 4] / 255.0;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = lum(x - 1, y - 1);
      const tc = lum(x, y - 1);
      const tr = lum(x + 1, y - 1);
      const ml = lum(x - 1, y);
      const mr = lum(x + 1, y);
      const bl = lum(x - 1, y + 1);
      const bc = lum(x, y + 1);
      const br = lum(x + 1, y + 1);
      const dX = tr + 2 * mr + br - (tl + 2 * ml + bl);
      const dY = bl + 2 * bc + br - (tl + 2 * tc + tr);
      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invL = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invL;
      ny *= invL;
      nz *= invL;
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outC);
  tex.colorSpace = THREE.NoColorSpace;
  return setAniso(tex, maxAniso);
}

function createBrushedMetalMaps(baseHex: string, contrast: number, size: number, maxAniso: number): MetalMapSet {
  const cA = document.createElement('canvas');
  const cR = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cR.width = cH.width = size;
  cA.height = cR.height = cH.height = size;
  const ctxA = cA.getContext('2d')!;
  const ctxR = cR.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  ctxA.fillStyle = baseHex;
  ctxA.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#5c5c5c';
  ctxR.fillRect(0, 0, size, size);
  ctxH.fillStyle = '#808080';
  ctxH.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const delta = Math.round((Math.random() - 0.5) * contrast);
    const alpha = 0.06 + Math.random() * 0.11;
    ctxA.fillStyle = delta > 0 ? `rgba(255,255,255,${alpha * 0.5})` : `rgba(0,0,0,${alpha * 0.6})`;
    ctxA.fillRect(0, y, size, 1 + (Math.random() > 0.72 ? 1 : 0));
    const rv = clamp(90 + delta * 2, 38, 175);
    ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
    ctxR.fillRect(0, y, size, 2);
    const hv = clamp(128 + delta * 2.1, 78, 182);
    ctxH.fillStyle = `rgb(${hv},${hv},${hv})`;
    ctxH.fillRect(0, y, size, 2);
  }
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso, 3, 3);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = setAniso(new THREE.CanvasTexture(cR), maxAniso, 3, 3);
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 1.4, maxAniso), maxAniso, 3, 3);
  return { map, roughnessMap, normalMap };
}

function createHeatTemperedInconelMaps(maxAniso: number): MetalMapSet {
  const w = 512;
  const h = 512;
  const cA = document.createElement('canvas');
  const cR = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cR.width = cH.width = w;
  cA.height = cR.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxR = cR.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  const g = ctxA.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#4f5560');
  g.addColorStop(0.24, '#6b604d');
  g.addColorStop(0.48, '#6f5446');
  g.addColorStop(0.68, '#4c5068');
  g.addColorStop(0.86, '#5c544d');
  g.addColorStop(1.0, '#474d56');
  ctxA.fillStyle = g;
  ctxA.fillRect(0, 0, w, h);
  ctxR.fillStyle = '#626262';
  ctxR.fillRect(0, 0, w, h);
  ctxH.fillStyle = '#808080';
  ctxH.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y += 2) {
    const d = (Math.random() - 0.5) * 18;
    ctxA.fillStyle = d > 0 ? 'rgba(255,248,235,0.05)' : 'rgba(10,12,18,0.07)';
    ctxA.fillRect(0, y, w, 1);
    const rv = clamp(94 + d * 1.8, 52, 152);
    ctxR.fillStyle = `rgb(${rv},${rv},${rv})`;
    ctxR.fillRect(0, y, w, 2);
    const hv = clamp(128 + d * 1.6, 92, 166);
    ctxH.fillStyle = `rgb(${hv},${hv},${hv})`;
    ctxH.fillRect(0, y, w, 2);
  }
  [0.24, 0.52, 0.78].forEach((vf) => {
    const wy = Math.round(vf * h);
    ctxA.fillStyle = 'rgba(110, 92, 132, 0.24)';
    ctxA.fillRect(0, wy - 6, w, 12);
    ctxH.fillStyle = '#a4a4a4';
    ctxH.fillRect(0, wy - 2, w, 4);
  });

  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = setAniso(new THREE.CanvasTexture(cR), maxAniso);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 1.8, maxAniso), maxAniso);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, roughnessMap, normalMap };
}

function createCastGrainMaps(baseHex: string, maxAniso: number): MetalMapSet {
  const w = 512;
  const h = 512;
  const cA = document.createElement('canvas');
  const cH = document.createElement('canvas');
  const cR = document.createElement('canvas');
  cA.width = cH.width = cR.width = w;
  cA.height = cH.height = cR.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  const ctxR = cR.getContext('2d')!;
  ctxA.fillStyle = baseHex;
  ctxA.fillRect(0, 0, w, h);
  const imgH = ctxH.createImageData(w, h);
  const imgR = ctxR.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const n = Math.random();
    const b = Math.floor(104 + n * 48);
    const r = Math.floor(124 + n * 40);
    const idx = i * 4;
    imgH.data[idx] = imgH.data[idx + 1] = imgH.data[idx + 2] = b;
    imgH.data[idx + 3] = 255;
    imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = r;
    imgR.data[idx + 3] = 255;
  }
  ctxH.putImageData(imgH, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso, 4, 4);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 1.5, maxAniso), maxAniso, 4, 4);
  const roughnessMap = setAniso(new THREE.CanvasTexture(cR), maxAniso, 4, 4);
  return { map, roughnessMap, normalMap };
}

function createFilmCooledHptMaps(maxAniso: number): AlbedoNormalSet {
  const w = 512;
  const h = 512;
  const cA = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cH.width = w;
  cA.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  const g = ctxA.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, '#6c645c');
  g.addColorStop(0.5, '#8a8177');
  g.addColorStop(1.0, '#766e66');
  ctxA.fillStyle = g;
  ctxA.fillRect(0, 0, w, h);
  ctxH.fillStyle = '#909090';
  ctxH.fillRect(0, 0, w, h);
  [0.04, 0.08, 0.22, 0.34, 0.46, 0.90, 0.95].forEach((uf) => {
    const cx = uf * w;
    for (let r = 0; r < 26; r++) {
      const cy = (0.06 + (r / 25) * 0.88) * h;
      ctxA.fillStyle = '#14110f';
      ctxA.beginPath();
      ctxA.ellipse(cx, cy, 2.8, 1.9, 0.2, 0, Math.PI * 2);
      ctxA.fill();
      ctxH.fillStyle = '#121212';
      ctxH.beginPath();
      ctxH.ellipse(cx, cy, 3.2, 2.2, 0.2, 0, Math.PI * 2);
      ctxH.fill();
    }
  });
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 2.6, maxAniso), maxAniso);
  return { map, normalMap };
}

function createFlameLinerMaps(isInnerTbc: boolean, maxAniso: number): AlbedoNormalSet {
  const w = 1024;
  const h = 512;
  const cA = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cH.width = w;
  cA.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  ctxA.fillStyle = isInnerTbc ? '#c8c0b4' : '#675f58';
  ctxA.fillRect(0, 0, w, h);
  ctxH.fillStyle = '#888888';
  ctxH.fillRect(0, 0, w, h);

  for (let band = 0; band < 5; band++) {
    const y0 = Math.round((band / 5) * h);
    const bh = Math.round(h / 5);
    const g = ctxA.createLinearGradient(0, y0, 0, y0 + bh);
    if (isInnerTbc) {
      g.addColorStop(0, '#aba296');
      g.addColorStop(0.25, '#d4ccc1');
      g.addColorStop(1, '#968d80');
    } else {
      g.addColorStop(0, '#463f39');
      g.addColorStop(0.25, '#72685f');
      g.addColorStop(1, '#38322d');
    }
    ctxA.fillStyle = g;
    ctxA.fillRect(0, y0, w, bh);
    ctxH.fillStyle = '#323232';
    ctxH.fillRect(0, y0, w, 6);
    for (let k = 0; k < 72; k++) {
      const cx = (k + 0.5) * (w / 72);
      ctxA.fillStyle = '#14100d';
      ctxA.beginPath();
      ctxA.arc(cx, y0 + 20, 3.0, 0, Math.PI * 2);
      ctxA.fill();
      ctxH.fillStyle = '#141414';
      ctxH.beginPath();
      ctxH.arc(cx, y0 + 20, 3.2, 0, Math.PI * 2);
      ctxH.fill();
    }
  }
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 2.2, maxAniso), maxAniso);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, normalMap };
}

/** Perforated Corrugated Afterburner Acoustic Screech Liner (Hastelloy X) */
function createScreechLinerMaps(maxAniso: number): AlbedoNormalSet {
  const w = 512;
  const h = 512;
  const cA = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cH.width = w;
  cA.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;

  // Axial corrugation ribs
  for (let x = 0; x < w; x++) {
    const wave = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 32);
    const cVal = Math.round(62 + wave * 34);
    ctxA.fillStyle = `rgb(${cVal + 6}, ${cVal}, ${cVal - 6})`;
    ctxA.fillRect(x, 0, 1, h);
    const hVal = Math.round(96 + wave * 68);
    ctxH.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
    ctxH.fillRect(x, 0, 1, h);
  }
  // Dense acoustic Helmholtz screech-suppression perforations
  for (let y = 8; y < h; y += 16) {
    for (let x = 8; x < w; x += 16) {
      const ox = x + ((y / 16) % 2) * 8;
      ctxA.fillStyle = '#0e0b0a';
      ctxA.beginPath();
      ctxA.arc(ox, y, 3.2, 0, Math.PI * 2);
      ctxA.fill();
      ctxH.fillStyle = '#101010';
      ctxH.beginPath();
      ctxH.arc(ox, y, 3.5, 0, Math.PI * 2);
      ctxH.fill();
    }
  }
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso, 6, 3);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 2.5, maxAniso), maxAniso, 6, 3);
  return { map, normalMap };
}

function createDimpledBlanketMaps(maxAniso: number): AlbedoNormalSet {
  const w = 512;
  const h = 512;
  const cA = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cH.width = w;
  cA.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  ctxA.fillStyle = '#7e848d';
  ctxA.fillRect(0, 0, w, h);
  ctxH.fillStyle = '#808080';
  ctxH.fillRect(0, 0, w, h);
  for (let y = 12; y < h; y += 24) {
    for (let x = 12; x < w; x += 24) {
      const ox = x + ((y / 24) % 2) * 12;
      ctxA.strokeStyle = 'rgba(255,255,255,0.20)';
      ctxA.lineWidth = 2;
      ctxA.beginPath();
      ctxA.arc(ox, y, 7.5, 0, Math.PI * 2);
      ctxA.stroke();
      ctxH.fillStyle = '#c8c8c8';
      ctxH.beginPath();
      ctxH.arc(ox, y, 7.5, 0, Math.PI * 2);
      ctxH.fill();
      ctxH.fillStyle = '#484848';
      ctxH.beginPath();
      ctxH.arc(ox + 2, y + 2, 4.5, 0, Math.PI * 2);
      ctxH.fill();
    }
  }
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso, 5, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 2.4, maxAniso), maxAniso, 5, 2);
  return { map, normalMap };
}

function createBraidedSteelMaps(maxAniso: number): AlbedoNormalSet {
  const w = 256;
  const h = 256;
  const cA = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cH.width = w;
  cA.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  ctxA.fillStyle = '#6f7782';
  ctxA.fillRect(0, 0, w, h);
  ctxH.fillStyle = '#707070';
  ctxH.fillRect(0, 0, w, h);
  for (let i = -w; i < w * 2; i += 14) {
    ctxA.strokeStyle = '#b4bcc8';
    ctxA.lineWidth = 4;
    ctxA.beginPath();
    ctxA.moveTo(i, 0);
    ctxA.lineTo(i + h, h);
    ctxA.stroke();
    ctxA.strokeStyle = '#474e58';
    ctxA.beginPath();
    ctxA.moveTo(i + 7, 0);
    ctxA.lineTo(i + 7 - h, h);
    ctxA.stroke();
    ctxH.strokeStyle = '#c8c8c8';
    ctxH.lineWidth = 4;
    ctxH.beginPath();
    ctxH.moveTo(i, 0);
    ctxH.lineTo(i + h, h);
    ctxH.stroke();
    ctxH.strokeStyle = '#404040';
    ctxH.beginPath();
    ctxH.moveTo(i + 7, 0);
    ctxH.lineTo(i + 7 - h, h);
    ctxH.stroke();
  }
  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso, 16, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 2.2, maxAniso), maxAniso, 16, 2);
  return { map, normalMap };
}

function createSupersonicShroudMaps(maxAniso: number): MetalMapSet {
  const w = 1024;
  const h = 512;
  const cA = document.createElement('canvas');
  const cR = document.createElement('canvas');
  const cH = document.createElement('canvas');
  cA.width = cR.width = cH.width = w;
  cA.height = cR.height = cH.height = h;
  const ctxA = cA.getContext('2d')!;
  const ctxR = cR.getContext('2d')!;
  const ctxH = cH.getContext('2d')!;
  const grad = ctxA.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#2c333f');
  grad.addColorStop(0.5, '#373f4d');
  grad.addColorStop(1.0, '#232833');
  ctxA.fillStyle = grad;
  ctxA.fillRect(0, 0, w, h);
  ctxR.fillStyle = '#5a5a5a';
  ctxR.fillRect(0, 0, w, h);
  ctxH.fillStyle = '#808080';
  ctxH.fillRect(0, 0, w, h);

  // Supersonic titanium skin panel seams & flush fasteners
  [0.12, 0.34, 0.58, 0.80].forEach((vf) => {
    const y = Math.round(vf * h);
    ctxA.fillStyle = 'rgba(10,14,20,0.65)';
    ctxA.fillRect(0, y, w, 2);
    ctxH.fillStyle = '#282828';
    ctxH.fillRect(0, y, w, 2);
    for (let x = 14; x < w; x += 22) {
      ctxA.fillStyle = 'rgba(180,192,210,0.38)';
      ctxA.beginPath();
      ctxA.arc(x, y - 7, 1.8, 0, Math.PI * 2);
      ctxA.fill();
      ctxA.beginPath();
      ctxA.arc(x, y + 9, 1.8, 0, Math.PI * 2);
      ctxA.fill();
    }
  });
  ctxA.fillStyle = '#b91c1c';
  ctxA.fillRect(140, 86, 184, 30);
  ctxA.strokeStyle = '#d49b35';
  ctxA.lineWidth = 2;
  ctxA.strokeRect(142, 88, 180, 26);
  ctxA.fillStyle = '#ffffff';
  ctxA.font = 'bold 13px "JetBrains Mono", monospace';
  ctxA.fillText('DANGER SUPERSONIC INTAKE', 148, 105);

  const map = setAniso(new THREE.CanvasTexture(cA), maxAniso);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = setAniso(new THREE.CanvasTexture(cR), maxAniso);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  const normalMap = setAniso(heightCanvasToNormalMap(cH, 2.0, maxAniso), maxAniso);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, roughnessMap, normalMap };
}

function createNasaDataPlateTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#181d25';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#cfd6e0';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.strokeStyle = '#8c95a4';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.fillStyle = '#edf0f4';
  ctx.font = 'bold 23px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('NASA GLENN // STJ-593X APEX', w / 2, 62);
  ctx.fillStyle = '#b7bfcc';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('SUPERSONIC AFTERBURNING TURBOJET', w / 2, 94);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(40, 112);
  ctx.lineTo(w - 40, 112);
  ctx.stroke();
  ctx.fillStyle = '#e2e6ed';
  ctx.font = 'bold 15px "JetBrains Mono", monospace';
  ctx.fillText('BPR 0.00 | OPR 24.5:1 | MACH 3.20', w / 2, 148);
  ctx.fillStyle = '#d49b35';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('DRY 138 kN | MAX REHEAT 215 kN | T7 2280 K', w / 2, 184);
  ctx.fillStyle = '#8c95a4';
  ctx.font = '12px "JetBrains Mono", monospace';
  ctx.fillText('SAE AS755 // NASA/SP-2016-6105 // S/N 593-001', w / 2, 220);
  const tex = setAniso(new THREE.CanvasTexture(c), maxAniso);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createExciterPlateTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252a32';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(16, 16, w - 32, 64);
  ctx.strokeStyle = '#d49b35';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, w - 40, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DANGER 20,000V', w / 2, 57);
  ctx.fillStyle = '#e8ecf2';
  ctx.font = 'bold 19px "JetBrains Mono", monospace';
  ctx.fillText('HIGH ENERGY IGNITION EXCITER', w / 2, 130);
  ctx.fillStyle = '#a3abb8';
  ctx.font = '15px "JetBrains Mono", monospace';
  ctx.fillText('CORE + AFTERBURNER TORCH CIRCUIT', w / 2, 166);
  ctx.fillStyle = '#d49b35';
  ctx.font = 'bold 14px "JetBrains Mono", monospace';
  ctx.fillText('WAIT 5 MIN BEFORE DISCONNECTING LEAD', w / 2, 212);
  const tex = setAniso(new THREE.CanvasTexture(c), maxAniso);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTurbulenceAtlasTexture(): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  let seed = 1337;
  const rand = (): number => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const grid = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) grid[i] = rand();
  const sampleTile = (x: number, y: number, freq: number): number => {
    const fx = (((x * freq) % freq) + freq) % freq;
    const fy = (((y * freq) % freq) + freq) % freq;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = (x0 + 1) % freq;
    const y1 = (y0 + 1) % freq;
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const h = (ix: number, iy: number): number => grid[(iy * 131 + ix * 37) & 65535];
    return (h(x0, y0) * (1 - sx) + h(x1, y0) * sx) * (1 - sy) + (h(x0, y1) * (1 - sx) + h(x1, y1) * sx) * sy;
  };
  for (let y = 0; y < N; y++) {
    const v = y / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const fine = sampleTile(u, v, 16) * 0.55 + sampleTile(u, v, 32) * 0.3 + sampleTile(u, v, 64) * 0.15;
      const eddy = sampleTile(u, v, 4) * 0.52 + sampleTile(u, v, 8) * 0.33 + sampleTile(u, v, 16) * 0.15;
      const streak = sampleTile(u * 0.5, v * 2.0, 12) * 0.65 + sampleTile(u, v * 3.0, 24) * 0.35;
      const idx = (y * N + x) * 4;
      data[idx] = Math.round(clamp(fine, 0, 1) * 255);
      data[idx + 1] = Math.round(clamp(eddy, 0, 1) * 255);
      data[idx + 2] = Math.round(clamp(streak, 0, 1) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function createSoftSpriteTexture(): THREE.CanvasTexture {
  const N = 64;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(N / 2, N / 2, 1, N / 2, N / 2, N / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.12)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, N, N);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTexturePack(maxAniso = 4): ProceduralTexturePack {
  return {
    brushedTi: createBrushedMetalMaps('#8f98a6', 20, 512, maxAniso),
    brushedAl: createBrushedMetalMaps('#bfc7d1', 16, 512, maxAniso),
    heatInconel: createHeatTemperedInconelMaps(maxAniso),
    castMag: createCastGrainMaps('#4a505a', maxAniso),
    filmHpt: createFilmCooledHptMaps(maxAniso),
    flameOuter: createFlameLinerMaps(false, maxAniso),
    flameInnerTbc: createFlameLinerMaps(true, maxAniso),
    screechLiner: createScreechLinerMaps(maxAniso),
    dimpledBlanket: createDimpledBlanketMaps(maxAniso),
    braidedSteel: createBraidedSteelMaps(maxAniso),
    shroudSkin: createSupersonicShroudMaps(maxAniso),
    nasaDataPlate: createNasaDataPlateTexture(maxAniso),
    exciterPlate: createExciterPlateTexture(maxAniso),
    turbAtlas: createTurbulenceAtlasTexture(),
    softSprite: createSoftSpriteTexture(),
  };
}
