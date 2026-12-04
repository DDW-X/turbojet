import {
  CP_AB,
  CP_COLD,
  CP_HOT,
  GAMMA_AB,
  GAMMA_COLD,
  GAMMA_HOT,
  R_AIR,
  clamp,
  computeIsaAtmosphere,
  computeMilE5008BRecovery,
  computeNormalShockMach,
  computeObliqueShockAngleRad,
  computeShockCellLength,
  computeSpikeTranslationM,
  safeNum,
  smoothstep,
  solveSupersonicExitMach,
} from './aerodynamics';

export type EngineMode = 'OFF' | 'DRY' | 'AUTOSTART' | 'COMBUSTION';

export interface TsPoint {
  label: string;
  s: number;
  T: number;
}

export interface AxialForceBreakdown {
  inletSpike: number;
  compressors: number;
  combustor: number;
  turbines: number;
  afterburnerNozzle: number;
  totalForward: number;
  totalRearward: number;
  netGross: number;
}

/**
 * STJ-593X "APEX" — First-Principles 12-Station Zero-Bypass (BPR = 0.00)
 * Supersonic Afterburning Axial-Flow Turbojet Physics Engine (SAE AS755).
 */
export class TurbojetPhysicsEngine {
  // Hard Negative Constraint Invariant: PURE ZERO-BYPASS TURBOJET
  public readonly bypassRatio = 0.0 as const;

  // User / FADEC Controls
  public mode: EngineMode = 'COMBUSTION';
  /** PLA Throttle Gate: 0.00..1.00 = IDLE..MIL (Dry); 1.01..1.50 = AB-1..AB-5 (Max Reheat) */
  public throttleCmd = 1.0;
  public altitudeM = 0.0;
  public dT_ISA = 0.0;
  public flightMach = 0.0;
  public bleedBypassEnabled = true;
  public windmilling = true;
  public paused = false;
  public timeScale = 1.0;

  // Aft Target-Type Clamshell Bucket Thrust Reverser (Dry Power Interlock Only)
  public reverserCommanded = false;
  public reverserDeploy = 0.0;

  // Compressor Surge & FADEC Recovery
  public surgeTimer = 0.0;
  public surgeActive = false;
  public surgeFlash = 0.0;
  public surgeEvent = false;

  // Auto-Start & Ignition Telemetry
  public startTimer = 0.0;
  public startStageLabel = '';
  public igniterActive = false;
  public contIgn = false;
  public testSparkTimer = 0.0;
  public igniteWave = 1.0;
  public starterActive = false;
  public prevStarterActive = false;
  public starterCutoutEvent = false;
  public lightOffEvent = false;
  public hasLitOff = true;
  public lightOffPulse = 0.0;
  public fuelMistIntensity = 0.0;
  public sparkFlash = 0.0;
  public sparkPhase = 0.0;

  // 5-Zone Afterburner State
  public abZone = 0; // 0 = DRY, 1..5 = AB-1..AB-5
  public prevAbZone = 0;
  public abZoneLevel = 0.0; // smooth 0..1 reheat intensity
  public abLightOffEvent = false;
  public abTorchActive = false;
  public abConcussionPulse = 0.0;

  // Engine Design Constants (STJ-593X "APEX")
  public readonly LHV = 43.2e6; // JP-7 / Jet-A1 J/kg
  public readonly eta_comb = 0.99;
  public readonly eta_ab = 0.91;
  public readonly dP_comb = 0.04;
  public readonly dP_ab_dry = 0.025;
  public readonly dP_ab_wet = 0.065;
  public readonly eta_lpc = 0.885;
  public readonly eta_hpc = 0.882;
  public readonly eta_hpt = 0.905;
  public readonly eta_lpt = 0.915;
  public readonly eta_nozzle = 0.978;

  public readonly N1_MAX_RPM = 8800.0;
  public readonly N2_MAX_RPM = 15600.0;
  public readonly OMEGA1_MAX = (8800.0 * 2 * Math.PI) / 60.0;
  public readonly OMEGA2_MAX = (15600.0 * 2 * Math.PI) / 60.0;
  public readonly I_LP = 16.5;
  public readonly I_HP = 7.4;
  public readonly MDOT_CORR_DES = 158.0; // kg/s SLS core mass flow (100% core, 0% bypass)
  public readonly A8_DRY_M2 = 0.292;

  // Rotor Kinematics
  public omega1 = ((8800.0 * 2 * Math.PI) / 60.0) * 0.96;
  public omega2 = ((15600.0 * 2 * Math.PI) / 60.0) * 0.98;
  public n1Pct = 96.0;
  public n2Pct = 98.0;
  public n1Angle = 0.0;
  public n2Angle = 0.0;

  // Variable Geometry & Aerothermodynamic Schedules
  public spikePosM = 0.0;
  public auxDoorOpen = 0.85;
  public obliqueShockAngleRad = 0.95;
  public terminalShockMach = 1.0;
  public inletRecovery = 0.992;
  public vsvAngleDeg = 32.0; // IGV + 6 VSV stages
  public bleedDoorOpen = 0.0;
  public highMachBleedFrac = 0.0; // J58-class bleed-bypass above M 2.2
  public a8Frac = 0.22; // 0..1 throat area schedule
  public a9Frac = 0.28; // 0..1 exit area schedule
  public a8AreaM2 = 0.292;
  public a9AreaM2 = 0.330;
  public areaRatioA9A8 = 1.13;
  public surgeMarginPct = 24.0;
  public accValveOpen = 0.55;

  // Fuel & Flame
  public mdotCoreFuel = 2.65;
  public mdotAbFuel = 0.0;
  public mdotFuelTotal = 2.65;
  public flameIntensity = 0.86;
  public abFlameIntensity = 0.0;

  // 12-Station SAE AS755 State Variables
  public T0_K = 288.15;
  public P0_Pa = 101325.0;
  public rho0 = 1.225;
  public V0 = 0.0;

  public Tt2_K = 288.15;
  public Pt2_Pa = 100514.0;
  public Tt25_K = 446.0;
  public Pt25_Pa = 392000.0;
  public Tt3_K = 798.0;
  public Pt3_Pa = 2462000.0;
  public Tt4_K = 1820.0;
  public Pt4_Pa = 2364000.0;
  public Tt41_K = 1745.0;
  public Tt45_K = 1410.0;
  public Pt45_Pa = 785000.0;
  public Tt5_K = 1140.0;
  public Pt5_Pa = 342000.0;
  public Tt7_K = 1140.0;
  public Pt7_Pa = 333000.0;
  public T8_K = 980.0;
  public T9_K = 880.0;
  public P9_Pa = 101325.0;

  // Performance Metrics
  public lpcPr = 3.9;
  public hpcPr = 6.28;
  public opr = 24.5;
  public npr = 3.29;
  public mdotCore = 158.0;
  public mdotTotal = 158.0;
  public V9 = 890.0;
  public M8 = 1.0;
  public M9 = 1.42;
  public Mj = 1.44;
  public shockCellLengthM = 0.56;
  public grossThrustKn = 138.0;
  public ramDragKn = 0.0;
  public netThrustKn = 138.0;
  public tsfc = 19.2; // g/(kN*s)
  public etaTh = 41.0;
  public etaP = 0.0;
  public etaO = 0.0;

  // Thermal & Mechanical Health
  public thermalMetalC = 780.0;
  public abMetalC = 640.0;
  public oilPressPsi = 78.0;
  public oilTempC = 112.0;
  public bearingDN_M = 2.86;
  public vibIps = 0.14;

  // Plots & Axial Forces
  public tsPoints: TsPoint[] = [
    { label: '2', s: 0, T: 288 },
    { label: '3', s: 55, T: 798 },
    { label: '4', s: 940, T: 1820 },
    { label: '5', s: 995, T: 1140 },
    { label: '7', s: 1010, T: 1140 },
    { label: '9', s: 1040, T: 880 },
  ];
  public compFlowNorm = 0.94;
  public compSurgePR = 31.0;
  public axialForces: AxialForceBreakdown = {
    inletSpike: 18,
    compressors: 112,
    combustor: 148,
    turbines: -162,
    afterburnerNozzle: 22,
    totalForward: 300,
    totalRearward: -162,
    netGross: 138,
  };

  public startAutoStart(): void {
    this.mode = 'AUTOSTART';
    this.reverserCommanded = false;
    this.surgeActive = false;
    this.surgeTimer = 0;
    this.startTimer = 0.0;
    this.startStageLabel = 'STARTER AIR VALVE OPEN';
    this.igniterActive = false;
    this.starterActive = true;
    this.hasLitOff = false;
    this.igniteWave = 0.0;
    this.lightOffPulse = 0.0;
    this.fuelMistIntensity = 0.0;
    this.abZone = 0;
    this.abZoneLevel = 0;
    this.throttleCmd = 0.0;
    if (this.n2Pct > 38) {
      this.omega1 = this.OMEGA1_MAX * 0.02;
      this.omega2 = this.OMEGA2_MAX * 0.02;
      this.mdotCoreFuel = 0;
      this.mdotAbFuel = 0;
      this.flameIntensity = 0;
      this.abFlameIntensity = 0;
      this.thermalMetalC = Math.min(this.thermalMetalC, 120);
      this.abMetalC = Math.min(this.abMetalC, 90);
    }
  }

  public triggerSurge(): void {
    if (this.mode === 'OFF') {
      this.mode = 'COMBUSTION';
      this.omega2 = this.OMEGA2_MAX * 0.82;
      this.omega1 = this.OMEGA1_MAX * 0.72;
      this.igniteWave = 1.0;
    }
    this.surgeActive = true;
    this.surgeTimer = 3.2;
    this.surgeFlash = 1.0;
    this.surgeEvent = true;
  }

  public getRegimeLabel(): string {
    if (this.surgeActive) return 'SURGE';
    if (this.reverserDeploy > 0.15) return 'REV BKT';
    if (this.mode === 'OFF') return this.windmilling ? 'WML' : 'OFF';
    if (this.mode === 'DRY') return 'DRY';
    if (this.mode === 'AUTOSTART') return 'START';
    if (this.abZone > 0) return `AB-${this.abZone}`;
    if (this.throttleCmd < 0.15) return 'IDLE';
    if (this.throttleCmd < 0.55) return 'CLB';
    if (this.throttleCmd < 0.92) return 'CRZ';
    return 'MIL';
  }

  public step(rawDt: number): void {
    if (this.paused) return;
    this.lightOffEvent = false;
    this.starterCutoutEvent = false;
    this.surgeEvent = false;
    this.abLightOffEvent = false;

    const scaledDt = clamp(rawDt * this.timeScale, 0.00003, 0.05);
    const subSteps = Math.max(1, Math.ceil(scaledDt / 0.016));
    const dt = scaledDt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      this._integrateStep(dt);
    }
  }

  private _integrateStep(dt: number): void {
    // 1. ISA Atmosphere (0 - 25,000 m) & Supersonic Inlet (Stn 0 -> 1 -> 2)
    const isa = computeIsaAtmosphere(this.altitudeM, this.dT_ISA);
    this.T0_K = isa.T0_K;
    this.P0_Pa = isa.P0_Pa;
    this.rho0 = isa.rho0;

    const M0 = clamp(this.flightMach, 0.0, 3.2);
    this.V0 = M0 * isa.a0;
    this.inletRecovery = computeMilE5008BRecovery(M0);
    const targetSpike = computeSpikeTranslationM(M0);
    this.spikePosM += (targetSpike - this.spikePosM) * Math.min(1, dt * 4.2);
    this.obliqueShockAngleRad = computeObliqueShockAngleRad(Math.max(1.05, M0));
    this.terminalShockMach = M0 > 1.05 ? computeNormalShockMach(Math.max(1.05, M0 * 0.72)) : M0;

    const ramRatio = 1.0 + 0.5 * (GAMMA_COLD - 1.0) * M0 * M0;
    this.Tt2_K = this.T0_K * ramRatio;
    this.Pt2_Pa = this.P0_Pa * this.inletRecovery * Math.pow(ramRatio, GAMMA_COLD / (GAMMA_COLD - 1.0));

    // Auxiliary suck-in doors open at low speed / static, flush-close at supersonic speed
    const auxTarget = (1.0 - smoothstep(0.35, 0.85, M0)) * clamp(this.n1Pct / 75.0, 0.25, 1.0);
    this.auxDoorOpen += (auxTarget - this.auxDoorOpen) * Math.min(1, dt * 5.0);

    const theta2 = Math.max(0.55, this.Tt2_K / 288.15);
    const delta2 = Math.max(0.03, this.Pt2_Pa / 101325.0);

    const n1Frac = clamp(this.omega1 / this.OMEGA1_MAX, 0, 1.08);
    const n2Frac = clamp(this.omega2 / this.OMEGA2_MAX, 0, 1.08);
    this.n1Pct = n1Frac * 100.0;
    this.n2Pct = n2Frac * 100.0;

    // Live IGV + 6-Stage VSV schedule
    const n2Corr = n2Frac / Math.sqrt(theta2);
    this.vsvAngleDeg = smoothstep(0.45, 0.96, n2Corr) * 38.0;

    // Surge dynamics
    let surgeFuelTrim = 1.0;
    let surgeEgtSpikeK = 0.0;
    let surgePrSpike = 1.0;
    let surgeFlowDrop = 1.0;
    let stallPulse = 0.0;
    if (this.surgeActive) {
      this.surgeTimer -= dt;
      stallPulse = Math.sin(this.surgeTimer * 38.0) * 0.5 + 0.5;
      this.surgeFlash = Math.max(0, this.surgeFlash - dt * 2.1);
      if (this.surgeTimer > 2.3) {
        surgePrSpike = 1.34 + 0.12 * stallPulse;
        surgeFlowDrop = 0.60;
        surgeEgtSpikeK = 165.0;
        this.omega2 = Math.max(0.30 * this.OMEGA2_MAX, this.omega2 - 150.0 * dt);
      } else if (this.surgeTimer > 0.0) {
        const rec = this.surgeTimer / 2.3;
        surgeFuelTrim = 0.55 + 0.45 * (1.0 - rec);
        surgeEgtSpikeK = 165.0 * rec;
        surgePrSpike = 1.0 + 0.14 * rec;
        surgeFlowDrop = 1.0 - 0.16 * rec;
      } else {
        this.surgeActive = false;
        this.surgeTimer = 0.0;
        this.surgeFlash = 0.0;
      }
    }

    // Inter-stage surge bleed doors
    const bleedTarget = this.surgeActive ? 1.0 : this.n2Pct > 3.0 ? 1.0 - smoothstep(48.0, 72.0, this.n2Pct) : 0.12;
    this.bleedDoorOpen += (bleedTarget - this.bleedDoorOpen) * Math.min(1, dt * 8.0);

    // High-Mach J58-class 4th-stage bleed-bypass schedule (routes up to 20% air around core to AB above M 2.2)
    const targetHighMachBleed =
      this.bleedBypassEnabled && this.mode === 'COMBUSTION' ? 0.20 * smoothstep(2.15, 3.15, M0) : 0.0;
    this.highMachBleedFrac += (targetHighMachBleed - this.highMachBleedFrac) * Math.min(1, dt * 3.5);

    // Clamshell Bucket Thrust Reverser (Strictly interlocked to DRY power, M0 < 0.35)
    const dryThrottle = clamp(this.throttleCmd, 0.0, 1.0);
    const abDemandRaw = this.mode === 'COMBUSTION' && !this.reverserCommanded ? clamp((this.throttleCmd - 1.0) / 0.5, 0.0, 1.0) : 0.0;
    const revAllowed = this.reverserCommanded && this.mode === 'COMBUSTION' && abDemandRaw < 0.01 && M0 < 0.38;
    if (this.reverserCommanded && abDemandRaw >= 0.01) {
      this.reverserCommanded = false; // Auto-cancel reverser if pilot pushes into AB
    }
    this.reverserDeploy += ((revAllowed ? 1.0 : 0.0) - this.reverserDeploy) * Math.min(1, dt * 2.8);

    // Mode & Auto-Start Fuel / Starter / Igniter State Machine
    let fuelAllowed = false;
    let starterTorque = 0.0;
    let targetCoreFuel = 0.0;
    let mistTarget = 0.0;
    this.prevStarterActive = this.starterActive;
    this.igniterActive = false;
    this.starterActive = false;

    if (this.mode === 'OFF') {
      this.startStageLabel = '';
      this.lightOffPulse = Math.max(0, this.lightOffPulse - dt * 2.0);
      this.igniteWave = Math.max(0, this.igniteWave - dt * 1.5);
    } else if (this.mode === 'DRY') {
      this.starterActive = true;
      this.startStageLabel = 'DRY MOTORING';
      const dryTargetN2 = 0.24 + 0.16 * dryThrottle;
      starterTorque = (240.0 + 1750.0 * Math.max(0, dryTargetN2 - n2Frac)) * Math.max(0, 1.0 - n2Frac / 0.50);
      this.igniteWave = 0.0;
    } else if (this.mode === 'AUTOSTART') {
      this.startTimer += dt;
      if (this.startTimer < 3.4 || this.n2Pct < 18.0) {
        this.starterActive = true;
        this.startStageLabel = 'STARTER CRANK';
        starterTorque = 1650.0 * Math.max(0.15, 1.0 - n2Frac / 0.54);
      } else if (this.startTimer < 5.0) {
        this.starterActive = true;
        this.igniterActive = true;
        this.startStageLabel = '20,000V SPARK + JP-7 MIST';
        starterTorque = 1480.0 * Math.max(0.12, 1.0 - n2Frac / 0.54);
        mistTarget = smoothstep(3.8, 4.6, this.startTimer);
      } else if (this.startTimer < 8.8 && this.n2Pct < 52.0) {
        this.starterActive = true;
        this.igniterActive = true;
        this.startStageLabel = '360 DEG LIGHT-OFF WAVE';
        starterTorque = 1120.0 * Math.max(0.0, 1.0 - n2Frac / 0.52);
        fuelAllowed = true;
        targetCoreFuel = 0.42;
        mistTarget = Math.max(0, 1.0 - smoothstep(5.0, 5.6, this.startTimer));
        if (!this.hasLitOff) {
          this.hasLitOff = true;
          this.lightOffEvent = true;
          this.igniteWave = 0.02;
        }
        this.igniteWave = clamp(this.igniteWave + dt / 0.85, 0.0, 1.0);
        this.lightOffPulse = Math.max(
          this.lightOffPulse,
          smoothstep(5.0, 5.8, this.startTimer) * (1.0 - smoothstep(6.6, 8.6, this.startTimer))
        );
      } else if (this.startTimer < 13.5) {
        this.startStageLabel = 'STARTER CUTOUT';
        fuelAllowed = true;
        targetCoreFuel = 0.38;
        this.igniteWave = 1.0;
        this.lightOffPulse = Math.max(0, this.lightOffPulse - dt * 1.4);
      } else if (this.startTimer < 16.0) {
        this.startStageLabel = 'GROUND IDLE';
        fuelAllowed = true;
        targetCoreFuel = 0.35;
        this.igniteWave = 1.0;
        this.lightOffPulse = 0.0;
      } else {
        this.mode = 'COMBUSTION';
        this.throttleCmd = 0.0;
        this.startStageLabel = '';
        fuelAllowed = true;
        targetCoreFuel = 0.35;
        this.igniteWave = 1.0;
      }
    } else if (this.mode === 'COMBUSTION') {
      this.startStageLabel = '';
      fuelAllowed = true;
      this.igniteWave = clamp(this.igniteWave + dt / 0.45, 0.0, 1.0);
      const hotLimiter = this.dT_ISA > 18 ? Math.max(0.86, 1.0 - (this.dT_ISA - 18) * 0.007) : 1.0;
      const tDry = dryThrottle * hotLimiter;
      targetCoreFuel =
        (0.34 + 2.38 * Math.pow(tDry, 1.38)) * clamp(delta2 / Math.sqrt(theta2), 0.12, 2.6) * surgeFuelTrim;
      this.lightOffPulse = Math.max(0, this.lightOffPulse - dt * 2.0);
    }

    if (this.testSparkTimer > 0) {
      this.testSparkTimer = Math.max(0, this.testSparkTimer - dt / Math.max(0.03, this.timeScale));
    }
    const firingSparks = this.igniterActive || this.contIgn || this.testSparkTimer > 0;
    this.fuelMistIntensity += (mistTarget - this.fuelMistIntensity) * Math.min(1, dt * 8.0);
    if (this.prevStarterActive && !this.starterActive && this.mode === 'AUTOSTART') {
      this.starterCutoutEvent = true;
    }

    if (firingSparks) {
      this.sparkPhase += (dt * (this.testSparkTimer > 0 ? 3.2 : 1.75)) / Math.max(0.18, this.timeScale);
      const frac = this.sparkPhase % 1.0;
      this.sparkFlash = frac < 0.25 ? 1.0 : Math.max(0.16, this.sparkFlash - dt * 12.0);
    } else {
      this.sparkFlash = 0.0;
    }

    // Core fuel lag
    const fuelTau = targetCoreFuel > this.mdotCoreFuel ? 0.55 : 0.28;
    const nextCoreFuel = fuelAllowed ? targetCoreFuel : 0.0;
    this.mdotCoreFuel += (nextCoreFuel - this.mdotCoreFuel) * (1.0 - Math.exp(-dt / fuelTau));
    if (this.mdotCoreFuel < 1e-4) this.mdotCoreFuel = 0.0;

    // 2. Zero-Bypass Coaxial Compression (Stn 2 -> 2.5 -> 3)
    const n1Corr = n1Frac / Math.sqrt(theta2);
    const gExpC = (GAMMA_COLD - 1.0) / GAMMA_COLD;
    const flowScale = delta2 / Math.sqrt(theta2);

    // 100% of ingested airflow passes through the axial core (BPR === 0.00)
    this.mdotTotal = Math.max(0.18, this.MDOT_CORR_DES * flowScale * Math.pow(Math.max(0.01, n1Frac), 1.08) * surgeFlowDrop);
    this.mdotCore = this.mdotTotal * (1.0 - this.highMachBleedFrac);

    // 6-Stage LPC (Stn 2 -> 2.5)
    this.lpcPr = 1.0 + 2.9 * Math.pow(Math.min(1.08, n1Corr), 1.85);
    this.Pt25_Pa = this.Pt2_Pa * this.lpcPr;
    this.Tt25_K = this.Tt2_K * (1.0 + (Math.pow(this.lpcPr, gExpC) - 1.0) / this.eta_lpc);

    // 8-Stage HPC (Stn 2.5 -> 3)
    const vsvEff = 0.93 + 0.07 * (this.vsvAngleDeg / 38.0);
    this.hpcPr = (1.0 + 5.28 * Math.pow(Math.min(1.08, n2Corr), 2.02) * vsvEff) * surgePrSpike;
    this.opr = this.lpcPr * this.hpcPr;
    this.Pt3_Pa = this.Pt25_Pa * this.hpcPr;
    this.Tt3_K = Math.max(this.Tt25_K, this.Tt25_K * (1.0 + (Math.pow(this.hpcPr, gExpC) - 1.0) / this.eta_hpc));

    // Compressor surge margin
    this.compFlowNorm = clamp(n2Corr * 0.98 * surgeFlowDrop + this.bleedDoorOpen * 0.06, 0.02, 1.15);
    this.compSurgePR = 1.0 + 31.5 * Math.pow(this.compFlowNorm, 1.75);
    this.surgeMarginPct =
      this.opr > 1.05
        ? clamp(
            ((this.compSurgePR - this.opr) / Math.max(1e-6, this.opr)) * 100.0 +
              (this.surgeActive ? -14.0 : this.bleedDoorOpen * 6.0),
            -12.0,
            38.0
          )
        : 28.0;

    // 3. Core Annular TBC Combustor (Stn 3 -> 4)
    this.Pt4_Pa = this.Pt3_Pa * (1.0 - this.dP_comb);
    if (this.mdotCoreFuel > 0.005) {
      const effAir = Math.max(4.0, this.mdotCore);
      const dTComb = (this.mdotCoreFuel * this.LHV * this.eta_comb) / (effAir * CP_HOT);
      this.Tt4_K = Math.min(1920.0, this.Tt3_K + dTComb + this.lightOffPulse * 160.0 + surgeEgtSpikeK);
      this.Tt41_K = this.Tt4_K * 0.959;
      const normHeat = clamp((this.Tt4_K - this.Tt3_K) / 1020.0, 0, 1);
      this.flameIntensity +=
        (Math.min(1.0, normHeat + this.lightOffPulse * 0.38) - this.flameIntensity) * (1.0 - Math.exp(-dt / 0.22));
    } else {
      this.Tt4_K = this.Tt3_K;
      this.Tt41_K = this.Tt3_K;
      this.flameIntensity += (0.0 - this.flameIntensity) * (1.0 - Math.exp(-dt / 0.22));
    }

    // 4. Work-Matched 2-Stage HPT & 2-Stage LPT (Stn 4 -> 4.5 -> 5)
    this.accValveOpen = smoothstep(0.45, 0.88, n2Frac) * (this.altitudeM > 5000 ? 1.0 : 0.6);
    const accBonus = this.accValveOpen * 0.01;
    const mdotTurb = Math.max(0.25, this.mdotCore + this.mdotCoreFuel);

    const P_AGB_W = 280000.0 * Math.pow(n2Frac, 1.5);
    const W_HPC_W = this.mdotCore * CP_COLD * Math.max(0, this.Tt3_K - this.Tt25_K);
    const W_HPT_W = W_HPC_W + P_AGB_W;
    const dT_HPT = Math.min(W_HPT_W / (mdotTurb * CP_HOT), Math.max(0, this.Tt4_K * 0.30));
    this.Tt45_K = Math.max(this.T0_K, this.Tt4_K - dT_HPT);

    const gExpH = GAMMA_HOT / (GAMMA_HOT - 1.0);
    const hptRatio = Math.max(0.18, 1.0 - (1.0 - this.Tt45_K / Math.max(1.0, this.Tt4_K)) / (this.eta_hpt + accBonus));
    this.Pt45_Pa = Math.max(this.P0_Pa, this.Pt4_Pa * Math.pow(hptRatio, gExpH));

    const W_LPC_W = this.mdotTotal * CP_COLD * Math.max(0, this.Tt25_K - this.Tt2_K);
    const dT_LPT = Math.min(W_LPC_W / (mdotTurb * CP_HOT), Math.max(0, this.Tt45_K * 0.28));
    this.Tt5_K = Math.max(this.T0_K, this.Tt45_K - dT_LPT + surgeEgtSpikeK * 0.85);

    const lptRatio = Math.max(0.20, 1.0 - (1.0 - this.Tt5_K / Math.max(1.0, this.Tt45_K)) / (this.eta_lpt + accBonus));
    this.Pt5_Pa = Math.max(this.P0_Pa, this.Pt45_Pa * Math.pow(lptRatio, gExpH));

    // Spool Dynamics (N1 & N2)
    const omega2Safe = Math.max(60.0, this.omega2);
    const omega1Safe = Math.max(40.0, this.omega1);
    const hotEnergy = Math.max(0, (this.Tt4_K - this.Tt3_K) / 960.0);
    const targetN2Comb = fuelAllowed ? 0.62 + 0.38 * Math.pow(dryThrottle, 0.72) : 0.0;
    const targetN1Comb = fuelAllowed ? 0.36 + 0.64 * Math.pow(dryThrottle, 0.82) : 0.0;

    const tau_HPC = (W_HPC_W / omega2Safe) * 0.0018;
    const tau_AGB = (P_AGB_W / omega2Safe) * 0.0018;
    const tau_HPT = fuelAllowed
      ? tau_HPC + tau_AGB + (targetN2Comb * this.OMEGA2_MAX - this.omega2) * (this.I_HP / 1.15) * Math.max(0.28, hotEnergy)
      : 0.0;

    const tau_LPC = (W_LPC_W / omega1Safe) * 0.0018;
    const tau_LPT = fuelAllowed
      ? tau_LPC + (targetN1Comb * this.OMEGA1_MAX - this.omega1) * (this.I_LP / 1.85) * Math.max(0.25, hotEnergy)
      : 0.0;

    const targetN1FromN2 = n2Frac * 0.48 * this.OMEGA1_MAX;
    const tau_aero = !fuelAllowed && n2Frac > 0.02 ? Math.max(0, (targetN1FromN2 - this.omega1) * 5.8) : 0.0;
    const tau_drag2 = 4.2 * this.omega2 * 0.007 + 0.000014 * this.omega2 * this.omega2;
    const tau_drag1 = 5.0 * this.omega1 * 0.010 + 0.000045 * this.omega1 * this.omega1;

    const windmillTarget1 = this.mode === 'OFF' && this.windmilling ? (18.0 * 2 * Math.PI) / 60.0 : 0.0;
    const tau_windmill1 =
      this.mode === 'OFF' && this.windmilling && this.omega1 < windmillTarget1
        ? (windmillTarget1 - this.omega1) * 38.0
        : 0.0;

    this.omega2 = clamp(
      this.omega2 + ((tau_HPT - tau_HPC - tau_AGB + starterTorque - tau_drag2) / this.I_HP) * dt,
      0.0,
      this.OMEGA2_MAX * 1.05
    );
    this.omega1 = clamp(
      this.omega1 + ((tau_LPT - tau_LPC + tau_aero + tau_windmill1 - tau_drag1) / this.I_LP) * dt,
      0.0,
      this.OMEGA1_MAX * 1.05
    );

    const visualScale = 0.042;
    this.n1Angle += this.omega1 * visualScale * dt;
    this.n2Angle += this.omega2 * visualScale * dt;

    // 5. 5-Zone Supersonic Afterburner / Reheat Augmenter (Stn 5 -> 6 -> 7)
    this.prevAbZone = this.abZone;
    const abPermitted = this.mode === 'COMBUSTION' && !this.surgeActive && this.reverserDeploy < 0.05 && this.n2Pct > 84.0;
    const activeAbDemand = abPermitted ? abDemandRaw : 0.0;
    this.abZone = activeAbDemand > 0.01 ? clamp(Math.ceil(activeAbDemand * 5.0), 1, 5) : 0;

    if (this.abZone > this.prevAbZone && this.abZone >= 1) {
      this.abLightOffEvent = true;
      this.abConcussionPulse = 1.0;
    }
    this.abConcussionPulse = Math.max(0, this.abConcussionPulse - dt * 2.4);
    this.abTorchActive = this.abZone >= 1 && (this.abConcussionPulse > 0.1 || this.contIgn || this.testSparkTimer > 0);

    // Smooth reheat level
    this.abZoneLevel += (activeAbDemand - this.abZoneLevel) * (1.0 - Math.exp(-dt / 0.32));
    if (this.abZoneLevel < 0.002) this.abZoneLevel = 0.0;

    // Reheat air includes both turbine exhaust + high-Mach bleed-bypass air
    const mdotAbAir = Math.max(0.3, this.mdotTotal + this.mdotCoreFuel);
    const targetAbTempK =
      this.abZoneLevel > 0.005
        ? Math.min(2320.0, this.Tt5_K + (2280.0 - Math.min(1320.0, this.Tt5_K)) * Math.pow(this.abZoneLevel, 0.86))
        : this.Tt5_K;
    const targetAbFuel =
      this.abZoneLevel > 0.005
        ? (mdotAbAir * CP_AB * Math.max(0, targetAbTempK - this.Tt5_K)) / (this.LHV * this.eta_ab)
        : 0.0;
    this.mdotAbFuel += (targetAbFuel - this.mdotAbFuel) * (1.0 - Math.exp(-dt / 0.28));
    if (this.mdotAbFuel < 1e-4) this.mdotAbFuel = 0.0;
    this.mdotFuelTotal = this.mdotCoreFuel + this.mdotAbFuel;

    const abTempRise = (this.mdotAbFuel * this.LHV * this.eta_ab) / (mdotAbAir * CP_AB);
    this.Tt7_K = Math.min(2320.0, this.Tt5_K + abTempRise);
    const abLoss = this.dP_ab_dry + (this.dP_ab_wet - this.dP_ab_dry) * this.abZoneLevel;
    this.Pt7_Pa = Math.max(this.P0_Pa * 1.01, this.Pt5_Pa * (1.0 - abLoss));
    this.abFlameIntensity = clamp(this.abZoneLevel + this.abConcussionPulse * 0.25, 0.0, 1.2);

    // 6. Independent Variable Convergent-Divergent (Con-Di) Supersonic Nozzle (Stn 7 -> 8 -> 9)
    const mdotExhaust = Math.max(0.3, this.mdotTotal + this.mdotFuelTotal);
    const gammaExit = this.abZoneLevel > 0.05 ? GAMMA_AB : GAMMA_HOT;
    const cpExit = this.abZoneLevel > 0.05 ? CP_AB : CP_HOT;
    const gExpExit = gammaExit / (gammaExit - 1.0);

    this.npr = this.Pt7_Pa / Math.max(1.0, this.P0_Pa);

    // A8 schedules proportionally to mdot * sqrt(Tt7) / Pt7 to preserve constant turbine operating line!
    const tempRatioSqrt = Math.sqrt(Math.max(1.0, this.Tt7_K / Math.max(300.0, this.Tt5_K)));
    const a8TargetArea = this.A8_DRY_M2 * tempRatioSqrt * (0.94 + 0.08 * dryThrottle);
    const a8FracTarget = clamp((a8TargetArea - 0.275) / 0.23, 0.0, 1.0);
    this.a8Frac += (a8FracTarget - this.a8Frac) * Math.min(1, dt * 4.5);
    this.a8AreaM2 = 0.275 + this.a8Frac * 0.23;

    // A9 schedules independently with NPR (and M0) to maximize supersonic expansion efficiency
    const idealExpansionRatio = clamp(1.04 + 0.14 * Math.pow(Math.max(0, this.npr - 1.8), 0.72) + 0.12 * smoothstep(1.2, 3.0, M0), 1.04, 2.35);
    const a9TargetArea = this.a8AreaM2 * idealExpansionRatio;
    const a9FracTarget = clamp((a9TargetArea - 0.31) / 0.56, 0.0, 1.0);
    this.a9Frac += (a9FracTarget - this.a9Frac) * Math.min(1, dt * 4.0);
    this.a9AreaM2 = Math.max(this.a8AreaM2 * 1.04, 0.31 + this.a9Frac * 0.56);
    this.areaRatioA9A8 = this.a9AreaM2 / Math.max(0.05, this.a8AreaM2);

    // Throat & Exit Supersonic Flow
    const prCrit = Math.pow((gammaExit + 1.0) / 2.0, gExpExit);
    const choked = this.npr >= prCrit;
    this.M8 = choked ? 1.0 : clamp(Math.sqrt((2.0 / (gammaExit - 1.0)) * (Math.pow(this.npr, 1.0 / gExpExit) - 1.0)), 0.0, 1.0);

    // Ideal fully-expanded jet Mach number Mj
    this.Mj = Math.sqrt(Math.max(0.0, (2.0 / (gammaExit - 1.0)) * (Math.pow(Math.max(1.0, this.npr), 1.0 / gExpExit) - 1.0)));

    if (choked) {
      this.M9 = Math.min(2.85, solveSupersonicExitMach(this.areaRatioA9A8, gammaExit));
      const p9Iso = this.Pt7_Pa / Math.pow(1.0 + 0.5 * (gammaExit - 1.0) * this.M9 * this.M9, gExpExit);
      this.P9_Pa = Math.max(this.P0_Pa * 0.45, p9Iso);
    } else {
      this.M9 = this.M8;
      this.P9_Pa = this.P0_Pa;
    }

    const t9Iso = this.Tt7_K / (1.0 + 0.5 * (gammaExit - 1.0) * this.M9 * this.M9);
    this.T9_K = this.Tt7_K - this.eta_nozzle * (this.Tt7_K - t9Iso);
    this.T8_K = this.Tt7_K / (1.0 + 0.5 * (gammaExit - 1.0) * this.M8 * this.M8);
    this.V9 = Math.sqrt(Math.max(0, 2.0 * cpExit * Math.max(0, this.Tt7_K - this.T9_K)));

    const d9 = 2.0 * Math.sqrt(this.a9AreaM2 / Math.PI);
    this.shockCellLengthM = computeShockCellLength(d9, Math.max(1.05, this.Mj));

    // Gross Thrust, Ram Drag, Net Thrust (with Clamshell Bucket Reverser)
    const modeScale = this.mode === 'OFF' || this.mode === 'DRY' ? 0.08 : 1.0;
    const rawGrossN = (mdotExhaust * this.V9 + this.a9AreaM2 * (this.P9_Pa - this.P0_Pa)) * modeScale;
    this.grossThrustKn = Math.max(0, rawGrossN / 1000.0);
    this.ramDragKn = ((this.mdotTotal * this.V0) / 1000.0) * modeScale;

    // Target-type clamshell bucket reverser deflects 100% of core jet ~45 deg forward (-0.52 net forward factor)
    const revFactor = 1.0 - 1.52 * this.reverserDeploy;
    this.netThrustKn = this.grossThrustKn * revFactor - this.ramDragKn;

    // TSFC & Efficiencies
    this.tsfc =
      this.mdotFuelTotal > 0.005 && Math.abs(this.netThrustKn) > 1.0
        ? (this.mdotFuelTotal * 1e6) / (Math.abs(this.netThrustKn) * 1000.0)
        : 0.0;

    const qInW = Math.max(1e-6, this.mdotFuelTotal * this.LHV);
    const keJetW = 0.5 * mdotExhaust * Math.max(0, this.V9 * this.V9 - this.V0 * this.V0);
    this.etaTh = this.mdotFuelTotal > 0.01 ? clamp((keJetW / qInW) * 100.0, 0, 58.0) : 0.0;
    if (this.V0 > 2.0 && this.reverserDeploy < 0.05 && this.mode === 'COMBUSTION' && this.netThrustKn > 0) {
      const usefulW = this.netThrustKn * 1000.0 * this.V0;
      this.etaP = keJetW > 10 ? clamp((usefulW / keJetW) * 100.0, 0, 92.0) : 0.0;
    } else {
      this.etaP = 0.0;
    }
    this.etaO = (this.etaTh * this.etaP) / 100.0;

    // Station-by-Station Axial Force Balance (kN)
    const gT = Math.max(0.0, this.grossThrustKn);
    const inletShare = M0 > 1.4 ? 0.42 * smoothstep(1.4, 3.2, M0) : 0.08;
    const fInlet = gT * inletShare;
    const fComp = gT * (0.78 - 0.25 * inletShare);
    const fComb = gT * 1.15;
    const fTurb = -gT * 1.18;
    const fNoz = gT - (fInlet + fComp + fComb + fTurb);
    this.axialForces = {
      inletSpike: fInlet,
      compressors: fComp,
      combustor: fComb,
      turbines: fTurb,
      afterburnerNozzle: fNoz,
      totalForward: Math.max(0, fInlet) + Math.max(0, fComp) + Math.max(0, fComb) + Math.max(0, fNoz),
      totalRearward: fTurb + Math.min(0, fNoz),
      netGross: gT,
    };

    // Thermal Metallurgy & Lubrication Health
    const egtC = this.Tt5_K - 273.15;
    const targetMetalC = this.flameIntensity > 0.02 ? Math.min(1140.0, egtC * 1.05) : this.T0_K - 273.15;
    this.thermalMetalC += (targetMetalC - this.thermalMetalC) * (1.0 - Math.exp(-dt / (targetMetalC > this.thermalMetalC ? 3.0 : 10.0)));

    const abTargetC = this.abZoneLevel > 0.02 ? Math.min(1260.0, (this.Tt7_K - 273.15) * 0.62) : Math.max(this.T0_K - 273.15, egtC * 0.72);
    this.abMetalC += (abTargetC - this.abMetalC) * (1.0 - Math.exp(-dt / (abTargetC > this.abMetalC ? 2.4 : 8.5)));

    const oilPressTarget = n2Frac > 0.03 ? 22.0 + 62.0 * Math.pow(n2Frac, 0.82) : 0.0;
    this.oilPressPsi += (oilPressTarget - this.oilPressPsi) * Math.min(1, dt * 3.0);
    const oilTempTarget = Math.max(this.T0_K - 273.15, 28.0 + 115.0 * Math.pow(n2Frac, 1.1) + M0 * 14.0);
    this.oilTempC += (oilTempTarget - this.oilTempC) * Math.min(1, dt * 0.45);
    this.bearingDN_M = n2Frac * 3.08;
    this.vibIps =
      n1Frac > 0.02
        ? 0.04 + 0.12 * n1Frac + 0.07 * n2Frac + 0.14 * this.abZoneLevel + 0.16 * this.reverserDeploy + (this.surgeActive ? 1.9 + 0.4 * stallPulse : 0)
        : 0.0;

    // 6-Point T-s Diagram (Includes Reheat Loop 5 -> 7 -> 9)
    const s2 = 0.0;
    const s3 =
      s2 +
      CP_COLD * Math.log(Math.max(1.0, this.Tt3_K / Math.max(1.0, this.Tt2_K))) -
      R_AIR * Math.log(Math.max(1.0, this.Pt3_Pa / Math.max(1.0, this.Pt2_Pa)));
    const s4 =
      s3 +
      CP_HOT * Math.log(Math.max(1.0, this.Tt4_K / Math.max(1.0, this.Tt3_K))) -
      R_AIR * Math.log(Math.max(0.5, this.Pt4_Pa / Math.max(1.0, this.Pt3_Pa)));
    const s5 =
      s4 +
      Math.max(
        15.0,
        CP_HOT * Math.log(Math.max(0.2, this.Tt5_K / Math.max(1.0, this.Tt4_K))) -
          R_AIR * Math.log(Math.max(0.05, this.Pt5_Pa / Math.max(1.0, this.Pt4_Pa)))
      );
    const s7 =
      s5 +
      Math.max(
        5.0,
        CP_AB * Math.log(Math.max(1.0, this.Tt7_K / Math.max(1.0, this.Tt5_K))) -
          R_AIR * Math.log(Math.max(0.5, this.Pt7_Pa / Math.max(1.0, this.Pt5_Pa)))
      );
    const s9 =
      s7 +
      Math.max(
        8.0,
        cpExit * Math.log(Math.max(0.2, this.T9_K / Math.max(1.0, this.Tt7_K))) -
          R_AIR * Math.log(Math.max(0.05, this.P9_Pa / Math.max(1.0, this.Pt7_Pa)))
      );

    this.tsPoints[0] = { label: '2', s: s2, T: safeNum(this.Tt2_K, 288) };
    this.tsPoints[1] = { label: '3', s: Math.max(5, safeNum(s3, 55)), T: safeNum(this.Tt3_K, 798) };
    this.tsPoints[2] = { label: '4', s: Math.max(this.tsPoints[1].s + 5, safeNum(s4, 940)), T: safeNum(this.Tt4_K, 1820) };
    this.tsPoints[3] = { label: '5', s: Math.max(this.tsPoints[2].s + 5, safeNum(s5, 995)), T: safeNum(this.Tt5_K, 1140) };
    this.tsPoints[4] = { label: '7', s: Math.max(this.tsPoints[3].s + 4, safeNum(s7, 1010)), T: safeNum(this.Tt7_K, 1140) };
    this.tsPoints[5] = { label: '9', s: Math.max(this.tsPoints[4].s + 4, safeNum(s9, 1040)), T: safeNum(this.T9_K, 880) };
  }
}
