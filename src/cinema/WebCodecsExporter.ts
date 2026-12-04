import * as Mp4Muxer from 'mp4-muxer';
import * as WebMMuxer from 'webm-muxer';
import type * as THREE from 'three';
import { appState } from '../config/state';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';
import type { TurbojetAudioEngine } from '../audio/TurbojetAudioEngine';
import type { RenderPipeline } from '../rendering/RenderPipeline';
import type { FilmDirector } from './FilmDirector';

export interface ExportConfig {
  width: number;
  height: number;
  fps: number;
  mbps: number;
  fmt: 'mp4' | 'webm';
  clip: 'full120' | 'highlight20' | 'verify5';
  burnIn: boolean;
}

interface VerifiedCodecInfo {
  container: 'mp4' | 'webm';
  muxCodec: string;
  codec: string;
  label: string;
  config: VideoEncoderConfig;
  w: number;
  h: number;
  fps: number;
}

export class WebCodecsExporter {
  public readonly cfg: ExportConfig = {
    width: 3840,
    height: 2160,
    fps: 60,
    mbps: 60,
    fmt: 'mp4',
    clip: 'full120',
    burnIn: true,
  };

  private verified: VerifiedCodecInfo | null = null;
  private liveRecorder: MediaRecorder | null = null;
  private liveChunks: Blob[] = [];

  constructor(
    private readonly pipeline: RenderPipeline,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly physics: TurbojetPhysicsEngine,
    private readonly audio: TurbojetAudioEngine,
    private readonly director: FilmDirector,
    private readonly stepAndRender: (dt: number, wallSec: number, isOffline: boolean, lowVram: boolean) => void,
    private readonly showToast: (msg: string, ms?: number) => void
  ) {}

  public getClampedDims(): { w: number; h: number } {
    const maxS = this.pipeline.gpuMaxSize;
    const w = Math.floor(Math.min(this.cfg.width, maxS) / 16) * 16;
    const h = Math.floor(Math.min(this.cfg.height, maxS) / 16) * 16;
    return { w: Math.max(320, w), h: Math.max(240, h) };
  }

  public async probeHardwareCodec(): Promise<VerifiedCodecInfo | null> {
    const { w, h } = this.getClampedDims();
    const fps = this.cfg.fps;
    const bitrate = this.cfg.mbps * 1_000_000;
    const badge = document.getElementById('gpu-limit-badge');
    const clamped = this.cfg.width > this.pipeline.gpuMaxSize || this.cfg.height > this.pipeline.gpuMaxSize;
    if (badge) {
      badge.textContent = clamped ? `GPU CLAMPED: ${w}x${h}` : `GPU MAX: ${this.pipeline.gpuMaxSize}PX // OK`;
      badge.classList.toggle('warn', clamped);
    }
    const setTxt = (id: string, txt: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };
    setTxt('exp-res-readout', `${w} x ${h}`);
    setTxt('exp-fps-readout', `${fps} FPS`);
    setTxt('exp-bit-readout', `${this.cfg.mbps} MBPS`);

    const outEl = document.getElementById('exp-codec-verified');
    if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
      this.verified = null;
      if (outEl) {
        outEl.textContent = 'WebCodecs Unavailable';
        outEl.style.color = '#df8b8b';
      }
      return null;
    }

    const needsHighArea = w * h > 3840 * 2160 || fps > 60;
    const candidates: Array<{ container: 'mp4' | 'webm'; muxCodec: string; codec: string; label: string }> = [];
    if (this.cfg.fmt === 'mp4' && !needsHighArea) {
      candidates.push(
        { container: 'mp4', muxCodec: 'avc', codec: 'avc1.640033', label: 'MP4 // H.264 High L5.1' },
        { container: 'mp4', muxCodec: 'avc', codec: 'avc1.640034', label: 'MP4 // H.264 High L5.2' },
        { container: 'mp4', muxCodec: 'av1', codec: 'av01.0.12M.08', label: 'MP4 // AV1 Main' }
      );
    }
    candidates.push(
      { container: 'webm', muxCodec: 'V_VP9', codec: 'vp09.0062.08', label: 'WebM // VP9 L6.2' },
      { container: 'webm', muxCodec: 'V_VP9', codec: 'vp09.0051.08', label: 'WebM // VP9 L5.1' },
      { container: 'webm', muxCodec: 'V_AV1', codec: 'av01.0.16M.08', label: 'WebM // AV1 L6.0' },
      { container: 'webm', muxCodec: 'V_VP8', codec: 'vp8', label: 'WebM // VP8 Fallback' }
    );

    for (const c of candidates) {
      const config: VideoEncoderConfig = {
        codec: c.codec,
        width: w,
        height: h,
        bitrate,
        framerate: fps,
        hardwareAcceleration: 'prefer-hardware',
      };
      if (c.muxCodec === 'avc') (config as VideoEncoderConfig & { avc?: { format: string } }).avc = { format: 'avc' };
      try {
        const sup = await VideoEncoder.isConfigSupported(config);
        if (sup?.supported) {
          this.verified = { ...c, config: sup.config || config, w, h, fps };
          if (outEl) {
            outEl.textContent = `${c.label} // ${w}x${h} @ ${fps}FPS`;
            outEl.style.color = '#8ad6b1';
          }
          return this.verified;
        }
      } catch {
        // try next codec
      }
    }

    this.verified = null;
    if (outEl) {
      outEl.textContent = `No WebCodecs profile for ${w}x${h} @ ${fps}fps`;
      outEl.style.color = '#edd095';
    }
    return null;
  }

  private paintBg(ctx2d: CanvasRenderingContext2D, w: number, h: number): void {
    if (appState.studioTheme === 'imax') {
      ctx2d.fillStyle = '#010203';
      ctx2d.fillRect(0, 0, w, h);
    } else if (appState.studioTheme === 'pearl') {
      const g = ctx2d.createRadialGradient(w * 0.5, h * 0.44, w * 0.05, w * 0.5, h * 0.44, w * 0.72);
      g.addColorStop(0, '#eaedf2');
      g.addColorStop(1, '#cbd3df');
      ctx2d.fillStyle = g;
      ctx2d.fillRect(0, 0, w, h);
    } else {
      const g = ctx2d.createRadialGradient(w * 0.5, h * 0.44, w * 0.05, w * 0.5, h * 0.44, w * 0.72);
      g.addColorStop(0, '#10131a');
      g.addColorStop(1, '#020305');
      ctx2d.fillStyle = g;
      ctx2d.fillRect(0, 0, w, h);
    }
  }

  private drawBurnIn(ctx2d: CanvasRenderingContext2D, w: number, h: number): void {
    const barH = Math.round(h * 0.074);
    ctx2d.fillStyle = '#020304';
    ctx2d.fillRect(0, 0, w, barH);
    ctx2d.fillRect(0, h - barH, w, barH);
    const s = h / 1080;
    if (this.director.active && this.director.captionAlpha > 0.02) {
      ctx2d.save();
      ctx2d.globalAlpha = this.director.captionAlpha;
      const lx = Math.round(w * 0.04);
      const by = h - barH - Math.round(32 * s);
      ctx2d.fillStyle = '#a3abb8';
      ctx2d.font = `600 ${Math.round(12.5 * s)}px "JetBrains Mono", monospace`;
      ctx2d.fillText(this.director.currentKicker, lx, by - Math.round(44 * s));
      ctx2d.fillStyle = '#edf0f4';
      ctx2d.font = `600 ${Math.round(24 * s)}px Inter, sans-serif`;
      ctx2d.fillText(this.director.currentTitle, lx, by - Math.round(10 * s));
      ctx2d.fillStyle = '#b7bfcc';
      ctx2d.font = `500 ${Math.round(12.5 * s)}px "JetBrains Mono", monospace`;
      ctx2d.fillText(this.director.currentSub, lx, by + Math.round(12 * s));
      ctx2d.restore();
    }
    ctx2d.fillStyle = 'rgba(163, 171, 184, 0.85)';
    ctx2d.font = `600 ${Math.round(12 * s)}px "JetBrains Mono", monospace`;
    ctx2d.textAlign = 'right';
    ctx2d.fillText(
      `STJ-593X APEX // BPR 0.00 // M0 ${this.physics.flightMach.toFixed(2)} // AB-${this.physics.abZone} // THRUST ${this.physics.netThrustKn.toFixed(1)} kN`,
      w - Math.round(w * 0.04),
      h - Math.round(barH * 0.36)
    );
    ctx2d.textAlign = 'left';
  }

  public async runMasterExport(): Promise<void> {
    const info = await this.probeHardwareCodec();
    if (!info) {
      this.showToast('WebCodecs hardware encoder unavailable for this profile.', 4000);
      return;
    }
    appState.exportActive = true;
    appState.exportCancelled = false;
    if (this.pipeline.gtaoPass) this.pipeline.gtaoPass.enabled = false;

    const { w: targetW, h: targetH, fps, container: cont, muxCodec, config } = info;
    const dtFixed = 1.0 / fps;
    const startSec = this.cfg.clip === 'highlight20' ? 49.0 : this.cfg.clip === 'verify5' ? 57.5 : 0.0;
    const durSec = this.cfg.clip === 'highlight20' ? 20.0 : this.cfg.clip === 'verify5' ? 5.0 : 120.0;
    const totalFrames = Math.round(durSec * fps);

    const origW = window.innerWidth;
    const origH = window.innerHeight;
    const origDPR = this.pipeline.renderer.getPixelRatio();
    const lowVram = targetW > 2560;
    this.pipeline.renderer.setPixelRatio(1);
    this.pipeline.renderer.setSize(targetW, targetH, false);
    if (!lowVram) this.pipeline.composer.setSize(targetW, targetH);
    this.camera.aspect = targetW / targetH;
    this.camera.updateProjectionMatrix();

    const compCanvas = document.createElement('canvas');
    compCanvas.width = targetW;
    compCanvas.height = targetH;
    const compCtx = compCanvas.getContext('2d', { alpha: false })!;
    const prevCanvas = document.getElementById('exp-preview-canvas') as HTMLCanvasElement | null;
    const prevCtx = prevCanvas?.getContext('2d');

    const mp4Target = cont === 'mp4' ? new Mp4Muxer.ArrayBufferTarget() : null;
    const webmTarget = cont === 'webm' ? new WebMMuxer.ArrayBufferTarget() : null;
    const muxer =
      cont === 'mp4'
        ? new Mp4Muxer.Muxer({
            target: mp4Target!,
            video: { codec: muxCodec as 'avc' | 'av1', width: targetW, height: targetH },
            fastStart: 'in-memory',
            firstTimestampBehavior: 'offset',
          })
        : new WebMMuxer.Muxer({
            target: webmTarget!,
            video: { codec: muxCodec, width: targetW, height: targetH, frameRate: fps },
            firstTimestampBehavior: 'offset',
          });

    let encodedBytes = 0;
    let encoderError: unknown = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => {
        encodedBytes += chunk.byteLength;
        muxer.addVideoChunk(chunk, meta);
      },
      error: (err) => {
        encoderError = err;
        appState.exportCancelled = true;
      },
    });
    videoEncoder.configure(config);

    this.director.start(startSec, startSec + durSec);
    const progHud = document.getElementById('export-progress-hud');
    progHud?.classList.add('visible');
    const t0 = performance.now();

    try {
      for (let f = 0; f < totalFrames; f++) {
        if (appState.exportCancelled || encoderError) break;
        this.stepAndRender(dtFixed, startSec + f * dtFixed, true, lowVram);
        this.paintBg(compCtx, targetW, targetH);
        compCtx.drawImage(this.pipeline.renderer.domElement, 0, 0, targetW, targetH);
        if (this.cfg.burnIn) this.drawBurnIn(compCtx, targetW, targetH);

        const frame = new VideoFrame(compCanvas, {
          timestamp: Math.round((f * 1_000_000) / fps),
          duration: Math.round(1_000_000 / fps),
        });
        videoEncoder.encode(frame, { keyFrame: f % fps === 0 });
        frame.close();
        while (videoEncoder.encodeQueueSize > 8 && !appState.exportCancelled) {
          await new Promise((r) => setTimeout(r, 4));
        }
        if (f % 4 === 0 || f === totalFrames - 1) {
          if (prevCanvas && prevCtx) prevCtx.drawImage(compCanvas, 0, 0, prevCanvas.width, prevCanvas.height);
          const elapsed = Math.max(0.05, (performance.now() - t0) / 1000);
          const rate = (f + 1) / elapsed;
          const setT = (id: string, txt: string): void => {
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
          };
          setT('exp-prog-frame', `Encoding Frame ${f + 1} / ${totalFrames}`);
          const bar = document.getElementById('exp-prog-bar');
          if (bar) bar.style.width = `${(((f + 1) / totalFrames) * 100).toFixed(1)}%`;
          setT('exp-prog-mb', `Encoded: ${(encodedBytes / 1048576).toFixed(2)} MB`);
          setT('exp-prog-speed', `Speed: ${rate.toFixed(1)} fps`);
          setT('exp-prog-eta', `ETA: ${((totalFrames - f - 1) / Math.max(0.1, rate)).toFixed(1)}s`);
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      await videoEncoder.flush();
      videoEncoder.close();
      muxer.finalize();
    } catch (err) {
      encoderError = err;
    }

    progHud?.classList.remove('visible');
    this.director.stop();
    this.pipeline.renderer.setPixelRatio(origDPR);
    this.pipeline.resize(origW, origH);
    appState.exportActive = false;

    if (encoderError) {
      this.showToast(`Encoder error: ${String(encoderError)}`, 4500);
      return;
    }

    const buf = cont === 'mp4' ? mp4Target!.buffer : webmTarget!.buffer;
    if (buf && buf.byteLength > 0) {
      const blob = new Blob([buf], { type: cont === 'mp4' ? 'video/mp4' : 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stj593x_apex_${targetW}x${targetH}_${fps}fps.${cont}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 6000);
      this.showToast(`Saved ${cont.toUpperCase()} (${(buf.byteLength / 1048576).toFixed(1)} MB)`, 4800);
    }
  }

  public saveHighResPng(): void {
    const { w: targetW, h: targetH } = this.getClampedDims();
    const origW = window.innerWidth;
    const origH = window.innerHeight;
    const origDPR = this.pipeline.renderer.getPixelRatio();
    const lowVram = targetW > 2560;
    this.pipeline.renderer.setPixelRatio(1);
    this.pipeline.renderer.setSize(targetW, targetH, false);
    if (!lowVram) this.pipeline.composer.setSize(targetW, targetH);
    this.camera.aspect = targetW / targetH;
    this.camera.updateProjectionMatrix();
    if (lowVram) this.pipeline.renderer.render(this.scene, this.camera);
    else this.pipeline.composer.render();

    const snap = document.createElement('canvas');
    snap.width = targetW;
    snap.height = targetH;
    const ctx2d = snap.getContext('2d', { alpha: false })!;
    this.paintBg(ctx2d, targetW, targetH);
    ctx2d.drawImage(this.pipeline.renderer.domElement, 0, 0, targetW, targetH);

    this.pipeline.renderer.setPixelRatio(origDPR);
    this.pipeline.resize(origW, origH);

    snap.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stj593x_apex_${targetW}x${targetH}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.showToast(`Saved ${targetW}x${targetH} Studio PNG`, 3600);
    }, 'image/png');
  }

  public startRealtimeAudioCapture(): void {
    if (typeof MediaRecorder === 'undefined' || !this.pipeline.renderer.domElement.captureStream) {
      this.showToast('Live MediaRecorder capture not supported in this browser.', 3500);
      return;
    }
    const capFps = Math.min(60, this.cfg.fps);
    const audioStream = this.audio.enableForRecording();
    const vStream = this.pipeline.renderer.domElement.captureStream(capFps);
    const tracks = [...vStream.getVideoTracks()];
    if (audioStream) tracks.push(...audioStream.getAudioTracks());
    const mimeType =
      ['video/webm;codecs=vp9,opus', 'video/webm;codecs=h264,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    this.liveChunks = [];
    this.liveRecorder = new MediaRecorder(new MediaStream(tracks), mimeType ? { mimeType, videoBitsPerSecond: 25_000_000 } : {});
    this.liveRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.liveChunks.push(e.data);
    };
    this.liveRecorder.onstop = () => {
      const blob = new Blob(this.liveChunks, { type: mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stj593x_apex_live_10d_audio.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.showToast('Saved Live Real-Time WebM with 10D Spatial Audio', 4000);
    };
    this.liveRecorder.start(250);
    this.director.start(0, this.cfg.clip === 'verify5' ? 5 : this.cfg.clip === 'highlight20' ? 20 : 120);
  }

  public stopRealtimeCapture(): void {
    if (this.liveRecorder && this.liveRecorder.state !== 'inactive') {
      this.liveRecorder.stop();
    }
    this.liveRecorder = null;
  }
}
