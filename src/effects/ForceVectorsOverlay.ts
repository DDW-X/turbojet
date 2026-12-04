import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';
import type { AxialForceBreakdown, TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';

export interface ForceVectorsOverlayRig {
  group: THREE.Group;
  update: (p: TurbojetPhysicsEngine, visible: boolean) => void;
}

function createTextSprite(text: string, bgColor: string): {
  sprite: THREE.Sprite;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  bgColor: string;
} {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 72;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect(6, 8, 244, 56, 8);
  ctx.fill();
  ctx.fillStyle = '#edf0f4';
  ctx.font = 'bold 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 36);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(0.76, 0.22, 1);
  return { sprite, ctx, tex, bgColor };
}

/**
 * 3D Station-by-Station Axial Internal Thrust/Drag Force Vectors Overlay
 */
export function createForceVectorsOverlay(scene: THREE.Scene): ForceVectorsOverlayRig {
  const group = new THREE.Group();
  group.visible = false;
  group.userData.excludeFromFit = true;
  scene.add(group);

  const defs: Array<{ key: keyof AxialForceBreakdown; label: string; x: number; y: number; forward: boolean }> = [
    { key: 'inletSpike', label: 'INLET', x: -2.45, y: 0.92, forward: true },
    { key: 'compressors', label: 'LPC/HPC', x: -0.55, y: 0.88, forward: true },
    { key: 'combustor', label: 'COMB', x: 0.64, y: 0.86, forward: true },
    { key: 'turbines', label: 'TURB', x: 1.28, y: 0.90, forward: false },
    { key: 'afterburnerNozzle', label: 'AB/NOZ', x: 2.65, y: 0.92, forward: true },
  ];

  const items = defs.map((vd) => {
    const arrow = new THREE.ArrowHelper(
      new THREE.Vector3(vd.forward ? -1 : 1, 0, 0),
      new THREE.Vector3(vd.x, vd.y, 0.22),
      0.45,
      vd.forward ? 0x3a9d6e : 0xc73e3e,
      0.14,
      0.085
    );
    const tag = createTextSprite(`${vd.label} 0kN`, vd.forward ? 'rgba(58, 157, 110, 0.90)' : 'rgba(199, 62, 62, 0.90)');
    tag.sprite.position.set(vd.x, vd.y + 0.19, 0.22);
    group.add(arrow, tag.sprite);
    return { vd, arrow, tag };
  });

  const update = (p: TurbojetPhysicsEngine, visible: boolean): void => {
    group.visible = visible;
    if (!visible) return;
    items.forEach(({ vd, arrow, tag }) => {
      const val = p.axialForces[vd.key] || 0;
      const forward = val >= 0;
      arrow.setDirection(new THREE.Vector3(forward ? -1 : 1, 0, 0));
      arrow.setColor(forward ? 0x3a9d6e : 0xc73e3e);
      const len = clamp(0.18 + Math.abs(val) * 0.0042, 0.18, 1.05);
      arrow.setLength(len, Math.min(0.16, len * 0.35), 0.08);
      tag.ctx.clearRect(0, 0, 256, 72);
      tag.ctx.fillStyle = forward ? 'rgba(58, 157, 110, 0.90)' : 'rgba(199, 62, 62, 0.90)';
      tag.ctx.beginPath();
      tag.ctx.roundRect(6, 8, 244, 56, 8);
      tag.ctx.fill();
      tag.ctx.fillStyle = '#edf0f4';
      tag.ctx.font = 'bold 22px "JetBrains Mono", monospace';
      tag.ctx.textAlign = 'center';
      tag.ctx.textBaseline = 'middle';
      tag.ctx.fillText(`${vd.label} ${val >= 0 ? '+' : ''}${val.toFixed(0)}kN`, 128, 36);
      tag.tex.needsUpdate = true;
    });
  };

  return { group, update };
}
