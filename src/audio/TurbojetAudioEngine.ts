import * as THREE from 'three';
import { clamp, smoothstep } from '../physics/aerodynamics';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import type { AcousticRoomMode } from '../config/state';
import { SpatialAcousticField, type SpatialAcousticMetrics } from './SpatialAcousticField';
import { TurbojetAcousticLayers } from './acousticLayers';

export interface SpectrumSnapshot {
  bins: Uint8Array<ArrayBuffer>;
  waterfall: Uint8Array<ArrayBuffer>[];
  live: boolean;
  metrics: SpatialAcousticMetrics;
}

/**
 * STJ-593X "APEX" — Master 10D+ Spatialized Supersonic Turbojet Audio Engine
 * Feeds live 512-point AnalyserNode FFT & rolling waterfall spectrogram into EICAS.
 */
export class TurbojetAudioEngine {
  public enabled = false;
  public imaxScoreEnabled = true;
  public masterVol = 0.78;

  private ctx: AudioContext | null = null;
  private field: SpatialAcousticField | null = null;
  private layers: TurbojetAcousticLayers | null = null;
  private readonly fallbackBins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private readonly waterfallRows: Uint8Array<ArrayBuffer>[] = [];
  private readonly maxWaterfallRows = 28;
  private waterfallAccum = 0;

  public init(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.field = new SpatialAcousticField(this.ctx);
    this.layers = new TurbojetAcousticLayers(this.ctx, this.field);
  }

  public toggle(): boolean {
    if (!this.ctx) this.init();
    if (!this.ctx || !this.field) return false;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.enabled = !this.enabled;
    this.field.masterGain.gain.setTargetAtTime(this.enabled ? this.masterVol * 0.55 : 0.0, this.ctx.currentTime, 0.08);
    return this.enabled;
  }

  public setVolume(v01: number): void {
    this.masterVol = clamp(v01, 0, 1);
    if (this.ctx && this.field && this.enabled) {
      this.field.masterGain.gain.setTargetAtTime(this.masterVol * 0.55, this.ctx.currentTime, 0.05);
    }
  }

  public setRoomMode(mode: AcousticRoomMode): void {
    this.field?.setRoomMode(mode);
  }

  public enableForRecording(): MediaStream | null {
    if (!this.ctx) this.init();
    if (!this.ctx || !this.field) return null;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.enabled = true;
    this.field.masterGain.gain.setTargetAtTime(this.masterVol * 0.55, this.ctx.currentTime, 0.06);
    return this.field.mediaDest ? this.field.mediaDest.stream : null;
  }

  public triggerSparkClick(): void {
    if (this.enabled) this.layers?.triggerSparkClick();
  }

  public triggerAfterburnerConcussion(zone: number): void {
    if (this.enabled) this.layers?.triggerAfterburnerConcussion(zone);
  }

  public triggerSurgeCannonBang(): void {
    if (this.enabled) this.layers?.triggerSurgeCannonBang();
  }

  public triggerImaxBraaam(duration = 2.6): void {
    if (this.enabled && this.imaxScoreEnabled) this.layers?.triggerImaxBraaam(duration);
  }

  public update(physics: TurbojetPhysicsEngine, camera: THREE.Camera, dt: number, cinemaActive: boolean): void {
    if (!this.ctx || !this.field || !this.layers || !this.enabled) return;
    const metrics = this.field.updateListenerAndField(
      camera,
      dt,
      physics.rho0,
      physics.flightMach,
      physics.abZoneLevel
    );
    this.layers.update(physics, metrics, dt, this.imaxScoreEnabled && (cinemaActive || physics.mode === 'AUTOSTART'));

    this.waterfallAccum += dt;
    if (this.waterfallAccum >= 0.065) {
      this.waterfallAccum = 0;
      this.field.analyser.getByteFrequencyData(this.field.fftBins);
      const row = new Uint8Array(new ArrayBuffer(64));
      for (let i = 0; i < 64; i++) row[i] = this.field.fftBins[i * 2];
      this.waterfallRows.unshift(row);
      if (this.waterfallRows.length > this.maxWaterfallRows) this.waterfallRows.pop();
    }
  }

  public getSpectrumAndWaterfall(p: TurbojetPhysicsEngine, nowSec: number): SpectrumSnapshot {
    if (this.field && this.enabled) {
      this.field.analyser.getByteFrequencyData(this.field.fftBins);
      return {
        bins: this.field.fftBins,
        waterfall: this.waterfallRows,
        live: true,
        metrics: this.field.metrics,
      };
    }

    const n1f = p.n1Pct / 100;
    const n2f = p.n2Pct / 100;
    const ab = p.abZoneLevel;
    const jet = p.flameIntensity;
    for (let i = 0; i < 64; i++) {
      const fNorm = i / 63;
      const abSub =
        (jet * 130 + ab * 115) * Math.exp(-fNorm * 4.5) * (0.86 + 0.14 * Math.sin(nowSec * 16 + i * 1.4));
      const hpcWhistle = Math.exp(-Math.pow((fNorm - (0.34 + n2f * 0.36)) * 20, 2)) * n2f * 145;
      const lpcBpf = Math.exp(-Math.pow((fNorm - (0.14 + n1f * 0.18)) * 18, 2)) * n1f * 105;
      const machCrackle =
        Math.exp(-Math.pow((fNorm - 0.72) * 8, 2)) * smoothstep(1.05, 2.0, p.Mj) * (jet * 75 + ab * 90);
      this.fallbackBins[i] = clamp(Math.round(8 + abSub + hpcWhistle + lpcBpf + machCrackle), 0, 255);
    }
    if (this.waterfallRows.length === 0 || Math.floor(nowSec * 15) % 2 === 0) {
      const row = new Uint8Array(new ArrayBuffer(64));
      for (let i = 0; i < 64; i++) row[i] = this.fallbackBins[i];
      this.waterfallRows.unshift(row);
      if (this.waterfallRows.length > this.maxWaterfallRows) this.waterfallRows.pop();
    }

    return {
      bins: this.fallbackBins,
      waterfall: this.waterfallRows,
      live: false,
      metrics: this.field?.metrics ?? {
        azimuthDeg: 0,
        elevationDeg: 0,
        distanceM: 6.5,
        dopplerFactor: 1.0,
        forwardLobe: 0.5,
        lateralLobe: 0.7,
        machConeLobe: 0.6,
        aftSubLobe: 0.5,
        airCutoffHz: 14000,
      },
    };
  }
}
