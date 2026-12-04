import * as THREE from 'three';
import { clamp } from '../physics/aerodynamics';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import type { TurbojetAudioEngine } from '../audio/TurbojetAudioEngine';
import { appState } from '../config/state';

/**
 * FAR 25.1322 / MIL-STD-1472 Monochrome-First Precision EICAS Display
 * + 5-Tab High-DPI Analyzer (T-s Cycle with Reheat Loop, Compressor Map, Flight Envelope, Axial kN, 10D FFT + Waterfall)
 */
export class EicasDisplay {
  private readonly plotCanvas: HTMLCanvasElement;
  private readonly pCtx: CanvasRenderingContext2D;

  constructor() {
    this.plotCanvas = document.getElementById('plot-canvas') as HTMLCanvasElement;
    this.pCtx = this.plotCanvas.getContext('2d')!;
    this._populateDialTicks();
  }

  private _populateDialTicks(): void {
    ['ticks-n1', 'ticks-n2', 'ticks-egt'].forEach((id) => {
      const g = document.getElementById(id);
      if (!g) return;
      for (let i = 0; i <= 16; i++) {
        const angDeg = -128 + (i / 16) * 256;
        const rad = THREE.MathUtils.degToRad(angDeg - 90);
        const major = i % 4 === 0;
        const r1 = major ? 27.2 : 28.8;
        const r2 = 32.0;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', (42 + Math.cos(rad) * r1).toFixed(2));
        line.setAttribute('y1', (40 + Math.sin(rad) * r1).toFixed(2));
        line.setAttribute('x2', (42 + Math.cos(rad) * r2).toFixed(2));
        line.setAttribute('y2', (40 + Math.sin(rad) * r2).toFixed(2));
        if (major) line.setAttribute('stroke', '#8c95a4');
        g.appendChild(line);
      }
    });
  }

  public update(p: TurbojetPhysicsEngine, audio: TurbojetAudioEngine, nowSec: number): void {
    const ARC = 146;
    const egtC = p.Tt5_K - 273.15;
    const n1F = clamp(p.n1Pct / 105, 0, 1);
    const n2F = clamp(p.n2Pct / 105, 0, 1);
    const egtF = clamp((egtC - 15) / 1050, 0, 1);

    const setAttr = (id: string, attr: string, val: string): void => {
      document.getElementById(id)?.setAttribute(attr, val);
    };
    const setStyle = (id: string, prop: 'strokeDashoffset' | 'stroke', val: string): void => {
      const el = document.getElementById(id);
      if (el) el.style[prop] = val;
    };
    const setTxt = (id: string, txt: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setStyle('arc-n1', 'strokeDashoffset', (ARC * (1 - n1F)).toFixed(1));
    setStyle('arc-n2', 'strokeDashoffset', (ARC * (1 - n2F)).toFixed(1));
    setStyle('arc-egt', 'strokeDashoffset', (ARC * (1 - egtF)).toFixed(1));
    setStyle(
      'arc-egt',
      'stroke',
      egtC > 880 ? 'rgba(199,62,62,0.45)' : egtC > 620 ? 'rgba(212,155,53,0.38)' : 'rgba(232,236,242,0.28)'
    );

    const degOf = (f: number): string => (-128 + clamp(f, 0, 1) * 256).toFixed(1);
    setAttr('needle-n1', 'transform', `translate(42,40) rotate(${degOf(n1F)})`);
    setAttr('needle-n2', 'transform', `translate(42,40) rotate(${degOf(n2F)})`);
    setAttr('needle-egt', 'transform', `translate(42,40) rotate(${degOf(egtF)})`);

    setTxt('val-n1', p.n1Pct.toFixed(1));
    setTxt('val-n2', p.n2Pct.toFixed(1));
    setTxt('val-egt', String(Math.round(egtC)));
    setAttr('val-egt', 'fill', egtC > 880 ? '#df7373' : egtC > 740 ? '#e6bd6b' : '#edf0f4');

    const abEl = document.getElementById('val-abzone');
    if (abEl) {
      abEl.textContent = p.abZone > 0 ? `AB-${p.abZone}` : 'DRY';
      abEl.classList.toggle('reheat', p.abZone > 0);
    }
    setTxt('val-a8a9', `${Math.round(100 + p.a8Frac * 82)}% / ${Math.round(104 + p.a9Frac * 130)}%`);
    setTxt('val-nprm9', `${p.npr.toFixed(1)} / M${p.M9.toFixed(2)}`);

    setTxt('val-thrust', p.netThrustKn.toFixed(1));
    setTxt('val-mach', p.flightMach.toFixed(2));
    setTxt('val-etar', `${Math.round(p.inletRecovery * 100)}%`);
    setTxt('val-opr', p.opr.toFixed(1));
    setTxt('val-t4', String(Math.round(p.Tt4_K)));
    setTxt('val-t7', String(Math.round(p.Tt7_K)));
    setTxt('val-ff', p.mdotFuelTotal.toFixed(2));
    setTxt('val-tsfc', p.tsfc > 0 ? p.tsfc.toFixed(1) : '--');
    setTxt('val-etath', String(Math.round(p.etaTh)));
    setTxt('val-etap', String(Math.round(p.etaP)));
    setTxt('val-vsv', p.vsvAngleDeg.toFixed(1));
    setTxt('val-bleed', `${Math.round(Math.max(p.bleedDoorOpen, p.highMachBleedFrac * 5) * 100)}%`);
    setTxt('val-spike', (p.spikePosM * 100).toFixed(1));
    setTxt('val-oilp', String(Math.round(p.oilPressPsi)));
    setTxt('val-oilt', `${Math.round(p.oilTempC)}C`);
    setTxt('val-sm', `${p.surgeMarginPct.toFixed(0)}%`);
    setTxt('val-vib', p.vibIps.toFixed(2));
    setTxt('hud-regime', p.getRegimeLabel());

    this.drawPlot(p, audio, nowSec);
  }

  public drawPlot(p: TurbojetPhysicsEngine, audio: TurbojetAudioEngine, nowSec: number): void {
    const ctx = this.pCtx;
    const w = this.plotCanvas.width;
    const h = this.plotCanvas.height;
    ctx.clearRect(0, 0, w, h);
    const axisCol = 'rgba(255,255,255,0.22)';
    const textCol = '#8c95a4';
    const hiCol = '#edf0f4';

    if (appState.plotTab === 'ts') {
      const padL = 46;
      const padR = 16;
      const padT = 20;
      const padB = 28;
      const pw = w - padL - padR;
      const ph = h - padT - padB;
      ctx.strokeStyle = axisCol;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();

      const pts = p.tsPoints;
      const mapX = (s: number): number => padL + clamp(s / 1850.0, 0, 1) * pw;
      const mapY = (T: number): number => h - padB - clamp((T - 180.0) / 2220.0, 0, 1) * ph;

      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const x = mapX(pt.s);
        const y = mapY(pt.T);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fillStyle = p.abZone > 0 ? 'rgba(199, 62, 62, 0.18)' : 'rgba(212, 155, 53, 0.15)';
      ctx.fill();

      const segColors = ['#b7bfcc', '#d49b35', '#8c95a4', '#c73e3e', '#6bc497'];
      for (let i = 0; i < pts.length - 1; i++) {
        ctx.strokeStyle = segColors[i] || '#edf0f4';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(mapX(pts[i].s), mapY(pts[i].T));
        ctx.lineTo(mapX(pts[i + 1].s), mapY(pts[i + 1].T));
        ctx.stroke();
      }
      ctx.font = '14px "JetBrains Mono", monospace';
      pts.forEach((pt, idx) => {
        const x = mapX(pt.s);
        const y = mapY(pt.T);
        ctx.fillStyle = idx === 4 && p.abZone > 0 ? '#f09595' : idx === 2 ? '#d49b35' : hiCol;
        ctx.beginPath();
        ctx.arc(x, y, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillText(pt.label, x + 6, y - 4);
      });
      ctx.fillStyle = textCol;
      ctx.fillText('T-s BRAYTON + REHEAT', padL + 8, 16);
      ctx.fillStyle = p.abZone > 0 ? '#f09595' : '#d49b35';
      ctx.fillText(`T7 ${Math.round(p.Tt7_K)}K`, w - 102, 16);
    } else if (appState.plotTab === 'map') {
      const padL = 46;
      const padR = 16;
      const padT = 20;
      const padB = 28;
      const pw = w - padL - padR;
      const ph = h - padT - padB;
      ctx.strokeStyle = axisCol;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();
      const mx = (f: number): number => padL + clamp(f / 1.15, 0, 1) * pw;
      const my = (pr: number): number => h - padB - clamp((pr - 1.0) / 34.0, 0, 1) * ph;

      ctx.strokeStyle = '#c73e3e';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 20; i++) {
        const f = (i / 20) * 1.15;
        const x = mx(f);
        const y = my(1.0 + 31.5 * Math.pow(f, 1.75));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const opX = mx(p.compFlowNorm);
      const opY = my(p.opr);
      ctx.fillStyle = p.surgeActive ? '#c73e3e' : '#3a9d6e';
      ctx.beginPath();
      ctx.arc(opX, opY, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#edf0f4';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '14px "JetBrains Mono", monospace';
      ctx.fillStyle = '#c73e3e';
      ctx.fillText('SURGE LINE', padL + 10, 16);
      ctx.fillStyle = p.surgeActive ? '#c73e3e' : '#3a9d6e';
      ctx.fillText(`SM ${p.surgeMarginPct.toFixed(0)}%`, w - 92, 16);
    } else if (appState.plotTab === 'envelope') {
      // Flight Envelope (Altitude 0-25km vs Flight Mach 0-3.2)
      const padL = 48;
      const padR = 16;
      const padT = 20;
      const padB = 28;
      const pw = w - padL - padR;
      const ph = h - padT - padB;
      ctx.strokeStyle = axisCol;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, h - padB);
      ctx.lineTo(w - padR, h - padB);
      ctx.stroke();

      const mapM = (m: number): number => padL + clamp(m / 3.2, 0, 1) * pw;
      const mapAlt = (a: number): number => h - padB - clamp(a / 25000, 0, 1) * ph;

      // Operating corridor polygon (0 -> M1.2 SL -> M3.2 24km -> M0.4 16km)
      ctx.beginPath();
      ctx.moveTo(mapM(0), mapAlt(0));
      ctx.lineTo(mapM(1.25), mapAlt(0));
      ctx.lineTo(mapM(2.2), mapAlt(12000));
      ctx.lineTo(mapM(3.2), mapAlt(21000));
      ctx.lineTo(mapM(3.2), mapAlt(24500));
      ctx.lineTo(mapM(1.5), mapAlt(19000));
      ctx.lineTo(mapM(0.4), mapAlt(12000));
      ctx.lineTo(mapM(0), mapAlt(4000));
      ctx.closePath();
      ctx.fillStyle = 'rgba(58, 157, 110, 0.16)';
      ctx.fill();
      ctx.strokeStyle = '#3a9d6e';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Current operating point
      const cx = mapM(p.flightMach);
      const cy = mapAlt(p.altitudeM);
      ctx.fillStyle = p.flightMach > 2.2 ? '#f09595' : '#edf0f4';
      ctx.beginPath();
      ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '14px "JetBrains Mono", monospace';
      ctx.fillStyle = textCol;
      ctx.fillText('FLIGHT ENVELOPE (ALT vs M0)', padL + 8, 16);
      ctx.fillText('0', padL, h - 8);
      ctx.fillText('M 1.6', mapM(1.6) - 18, h - 8);
      ctx.fillText('M 3.2', w - 58, h - 8);
    } else if (appState.plotTab === 'thrust') {
      const af = p.axialForces;
      const rows = [
        { lbl: 'INLET', val: af.inletSpike },
        { lbl: 'LPC/HPC', val: af.compressors },
        { lbl: 'COMB', val: af.combustor },
        { lbl: 'TURB', val: af.turbines },
        { lbl: 'AB/NOZ', val: af.afterburnerNozzle },
      ];
      const maxAbs = Math.max(25, ...rows.map((r) => Math.abs(r.val)));
      const midX = 285;
      const halfW = 155;
      ctx.strokeStyle = axisCol;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(midX, 12);
      ctx.lineTo(midX, h - 28);
      ctx.stroke();
      ctx.font = '15px "JetBrains Mono", monospace';
      rows.forEach((r, i) => {
        const y = 20 + i * 35;
        const bw = (Math.abs(r.val) / maxAbs) * halfW;
        ctx.fillStyle = textCol;
        ctx.textAlign = 'left';
        ctx.fillText(r.lbl, 8, y + 17);
        ctx.fillStyle = r.val >= 0 ? '#3a9d6e' : '#c73e3e';
        if (r.val >= 0) ctx.fillRect(midX, y + 2, bw, 18);
        else ctx.fillRect(midX - bw, y + 2, bw, 18);
        ctx.fillStyle = hiCol;
        ctx.textAlign = r.val >= 0 ? 'left' : 'right';
        ctx.fillText(`${r.val >= 0 ? '+' : ''}${r.val.toFixed(0)}`, r.val >= 0 ? midX + bw + 6 : midX - bw - 6, y + 17);
      });
      ctx.textAlign = 'left';
      ctx.fillStyle = textCol;
      ctx.fillText(`GROSS: ${af.netGross.toFixed(1)} kN // NET: ${p.netThrustKn.toFixed(1)} kN`, 8, h - 6);
    } else {
      // 10D Acoustic FFT + Rolling Waterfall Spectrogram
      const snap = audio.getSpectrumAndWaterfall(p, nowSec);
      const padL = 10;
      const pw = w - 20;
      const fftH = 92;
      const wfTop = 122;
      const wfH = h - wfTop - 22;

      // Top half: Live FFT bars
      const nBars = 48;
      const bw = pw / nBars;
      for (let i = 0; i < nBars; i++) {
        const v = snap.bins[i] / 255.0;
        const bh = Math.max(2, v * fftH);
        ctx.fillStyle = i < 10 ? '#d49b35' : i < 24 ? '#cfd6e0' : '#f09595';
        ctx.fillRect(padL + i * bw + 1, 22 + fftH - bh, bw - 2, bh);
      }

      // Bottom half: Rolling Waterfall Spectrogram
      const rows = snap.waterfall;
      const rowH = Math.max(2, wfH / Math.max(1, rows.length));
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const y = wfTop + r * rowH;
        for (let c = 0; c < 48; c++) {
          const val = row[c] / 255.0;
          if (val < 0.08) continue;
          const cr = Math.round(clamp(val * 2.2, 0, 1) * 235);
          const cg = Math.round(clamp(val * 1.4 - 0.25, 0, 1) * 185);
          const cb = Math.round(clamp(1.0 - val * 0.9, 0.15, 0.9) * 120 * val);
          ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
          ctx.fillRect(padL + c * bw, y, bw, rowH + 0.5);
        }
      }

      ctx.font = '13px "JetBrains Mono", monospace';
      ctx.fillStyle = snap.live ? '#3a9d6e' : '#8c95a4';
      ctx.fillText(
        snap.live
          ? `10D HRTF LIVE // AZ ${Math.round(snap.metrics.azimuthDeg)}° // DOP ${snap.metrics.dopplerFactor.toFixed(2)}x`
          : '10D ACOUSTIC MODEL (AUDIO OFF)',
        10,
        15
      );
      ctx.fillStyle = '#d49b35';
      ctx.fillText('AB SUB', 10, h - 5);
      ctx.fillStyle = '#cfd6e0';
      ctx.fillText('HPC WHISTLE', 175, h - 5);
      ctx.fillStyle = '#f09595';
      ctx.fillText('MACH CRACKLE', 375, h - 5);
    }
  }
}
