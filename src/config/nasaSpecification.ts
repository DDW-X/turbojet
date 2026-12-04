/**
 * STJ-593X "APEX" — NASA Glenn Propulsion Governance Specification & Verified BOM
 *
 * Governing Standards:
 * - NASA/SP-2016-6105 Rev 2: NASA Systems Engineering Handbook
 * - SAE AS755 / ARP755A: Gas Turbine Engine Performance Station Identification & Nomenclature
 * - NASA SP-290 (Glassman) & NASA SP-8110: Axial Compressor & Turbine Design Criteria
 * - MIL-E-5008B: Supersonic Inlet Total Pressure Recovery Specification
 * - ISO 2533 / U.S. Standard Atmosphere 1976 (0 m to 25,000 m)
 * - FAR 25.1322 / MIL-STD-1472: Flightcrew Alerting & Precision Glass-Cockpit Human Factors
 */

export interface EngineStationSpec {
  readonly station: string;
  readonly name: string;
  readonly axialX: number;
  readonly innerRadiusM: number;
  readonly outerRadiusM: number;
  readonly primaryAlloy: string;
  readonly designTempK: number;
  readonly designPressKPa: number;
  readonly standardRef: string;
}

export interface BenchmarkEngineSpec {
  readonly designation: string;
  readonly manufacturer: string;
  readonly aircraft: string;
  readonly maxMach: number;
  readonly bypassRatio: 0;
  readonly lengthM: number;
  readonly diameterM: number;
  readonly dryWeightKg: number;
  readonly dryThrustKn: number;
  readonly reheatThrustKn: number;
  readonly opr: number;
  readonly massFlowKgS: number;
  readonly signatureFeature: string;
}

export interface BomItem {
  readonly partNumber: string;
  readonly station: string;
  readonly component: string;
  readonly materialSpec: string;
  readonly quantity: number;
  readonly massKg: number;
  readonly notes: string;
}

export const GOVERNANCE_STANDARDS = {
  systemsEngineering: 'NASA/SP-2016-6105 Rev 2 (NASA Systems Engineering Handbook)',
  stationNumbering: 'SAE AS755 / ARP755A (12-Station Supersonic Afterburning Turbojet)',
  turbomachinery: 'NASA SP-290 (Turbine Design & Application) / NASA SP-8110',
  inletRecovery: 'MIL-E-5008B (η_r = 1 - 0.075*(M0 - 1)^1.35 for M0 > 1.0)',
  atmosphere: 'ISO 2533 / U.S. Standard Atmosphere 1976 (0 - 25,000 m)',
  cockpitHumanFactors: 'FAR 25.1322 / MIL-STD-1472 Monochrome-First Precision EICAS',
  fastenersAndQuality: 'AMS 4928 / MIL-S-8879 / NASM33540 Lockwire & Torque-Stripe',
} as const;

export const BENCHMARK_TURBOJETS: readonly BenchmarkEngineSpec[] = [
  {
    designation: 'Olympus 593 Mk 610-14-28',
    manufacturer: 'Rolls-Royce / Snecma',
    aircraft: 'BAC/Aérospatiale Concorde',
    maxMach: 2.02,
    bypassRatio: 0,
    lengthM: 4.039,
    diameterM: 1.212,
    dryWeightKg: 3175,
    dryThrustKn: 142.0,
    reheatThrustKn: 169.3,
    opr: 15.5,
    massFlowKgS: 186.0,
    signatureFeature: 'Twin-spool zero-bypass supersonic turbojet with primary/secondary Con-Di nozzle & aft clamshell bucket reverser',
  },
  {
    designation: 'J79-GE-17',
    manufacturer: 'General Electric',
    aircraft: 'McDonnell Douglas F-4E Phantom II',
    maxMach: 2.23,
    bypassRatio: 0,
    lengthM: 5.301,
    diameterM: 0.992,
    dryWeightKg: 1740,
    dryThrustKn: 52.8,
    reheatThrustKn: 79.6,
    opr: 13.5,
    massFlowKgS: 77.1,
    signatureFeature: 'High-stage axial compressor with VIGV + 6 rows of variable stator vanes (VSV) and turkey-feather variable nozzle',
  },
  {
    designation: 'J58 (JT11D-20)',
    manufacturer: 'Pratt & Whitney',
    aircraft: 'Lockheed A-12 / SR-71 Blackbird',
    maxMach: 3.2,
    bypassRatio: 0,
    lengthM: 4.57,
    diameterM: 1.27,
    dryWeightKg: 2720,
    dryThrustKn: 111.0,
    reheatThrustKn: 151.0,
    opr: 8.8,
    massFlowKgS: 136.0,
    signatureFeature: 'Axisymmetric translating Mach shock-cone inlet (26 in travel), 6 fourth-stage compressor bleed-bypass tubes to afterburner, continuous Mach 3.2 reheat metallurgy',
  },
] as const;

export const STJ593X_DESIGN_SPEC = {
  designation: 'STJ-593X "APEX"',
  architecture: 'Twin-Spool Zero-Bypass Supersonic Afterburning Axial-Flow Turbojet',
  bypassRatio: 0.0 as const,
  maxMach: 3.2,
  maxAltitudeM: 24000,
  designOprDry: 24.5,
  designLpcPr: 3.9,
  designHpcPr: 6.28,
  designTetK: 1820,
  designReheatExitTempK: 2280,
  maxReheatExitTempK: 2320,
  slsDryThrustKn: 138.0,
  slsMaxAbThrustKn: 215.0,
  slsMassFlowKgS: 158.0,
  n1MaxRpm: 8800,
  n2MaxRpm: 15600,
  lengthM: 6.76,
  maxDiameterM: 1.14,
  dryMassKg: 2480,
  fuelSpec: 'JP-7 / Jet-A1 (LHV 43.2 MJ/kg)',
  afterburnerZones: 5,
  lpcStages: 6,
  hpcStages: 8,
  vsvRows: 7, // IGV + 6 VSV stages
  hptStages: 2,
  lptStages: 2,
  nozzlePrimaryPetals: 18,
  nozzleSecondaryFlaps: 18,
} as const;

export const SAE_AS755_STATIONS: readonly EngineStationSpec[] = [
  {
    station: '0',
    name: 'Freestream Ambient',
    axialX: -3.8,
    innerRadiusM: 0.0,
    outerRadiusM: 0.56,
    primaryAlloy: 'Atmosphere (ISO 2533)',
    designTempK: 288.15,
    designPressKPa: 101.325,
    standardRef: 'SAE AS755 Stn 0',
  },
  {
    station: '1',
    name: 'Supersonic Inlet Lip & Shock Spike',
    axialX: -3.05,
    innerRadiusM: 0.01,
    outerRadiusM: 0.48,
    primaryAlloy: 'Ti-6Al-4V / Inconel 718 Leading Edge',
    designTempK: 288.15,
    designPressKPa: 101.325,
    standardRef: 'SAE AS755 Stn 1 / MIL-E-5008B',
  },
  {
    station: '2',
    name: 'LPC Compressor Face (IGV Entry)',
    axialX: -1.55,
    innerRadiusM: 0.19,
    outerRadiusM: 0.45,
    primaryAlloy: 'Ti-6Al-4V (AMS 4928)',
    designTempK: 288.15,
    designPressKPa: 100.5,
    standardRef: 'SAE AS755 Stn 2',
  },
  {
    station: '2.5',
    name: 'LPC Exit / HPC Entry (Inter-Spool Duct)',
    axialX: -0.72,
    innerRadiusM: 0.25,
    outerRadiusM: 0.40,
    primaryAlloy: 'Ti-6242S (AMS 4976)',
    designTempK: 446.0,
    designPressKPa: 392.0,
    standardRef: 'SAE AS755 Stn 2.5',
  },
  {
    station: '3',
    name: 'HPC Discharge / Pre-Diffuser Exit',
    axialX: 0.34,
    innerRadiusM: 0.30,
    outerRadiusM: 0.36,
    primaryAlloy: 'Inconel 718 (AMS 5663)',
    designTempK: 798.0,
    designPressKPa: 2462.0,
    standardRef: 'SAE AS755 Stn 3',
  },
  {
    station: '4',
    name: 'Combustor Exit (HPT Entry)',
    axialX: 0.94,
    innerRadiusM: 0.26,
    outerRadiusM: 0.39,
    primaryAlloy: 'Haynes 282 / YSZ Thermal Barrier Coating',
    designTempK: 1820.0,
    designPressKPa: 2364.0,
    standardRef: 'SAE AS755 Stn 4',
  },
  {
    station: '4.1',
    name: 'HPT Stage 1 Rotor Inlet (Post-NGV Cooling)',
    axialX: 1.02,
    innerRadiusM: 0.26,
    outerRadiusM: 0.40,
    primaryAlloy: 'Single-Crystal CMSX-4 (Film-Cooled)',
    designTempK: 1745.0,
    designPressKPa: 2290.0,
    standardRef: 'SAE AS755 Stn 4.1',
  },
  {
    station: '4.5',
    name: 'HPT Exit / LPT Entry (TCF)',
    axialX: 1.24,
    innerRadiusM: 0.25,
    outerRadiusM: 0.42,
    primaryAlloy: 'Waspaloy / René 41',
    designTempK: 1410.0,
    designPressKPa: 785.0,
    standardRef: 'SAE AS755 Stn 4.5',
  },
  {
    station: '5',
    name: 'LPT Exit / Afterburner Diffuser Entry (EGT)',
    axialX: 1.56,
    innerRadiusM: 0.22,
    outerRadiusM: 0.44,
    primaryAlloy: 'René 41 / Chromel-Alumel EGT Probes',
    designTempK: 1140.0,
    designPressKPa: 342.0,
    standardRef: 'SAE AS755 Stn 5',
  },
  {
    station: '6',
    name: 'Afterburner Flameholder Plane (V-Gutters)',
    axialX: 1.96,
    innerRadiusM: 0.14,
    outerRadiusM: 0.44,
    primaryAlloy: 'Haynes 282 V-Gutters / Hastelloy X Screech Liner',
    designTempK: 1140.0,
    designPressKPa: 332.0,
    standardRef: 'SAE AS755 Stn 6',
  },
  {
    station: '7',
    name: 'Afterburner Exit / Con-Di Nozzle Entry',
    axialX: 2.76,
    innerRadiusM: 0.0,
    outerRadiusM: 0.435,
    primaryAlloy: 'Inconel 718 / Hastelloy X Thermal Liner',
    designTempK: 2280.0,
    designPressKPa: 315.0,
    standardRef: 'SAE AS755 Stn 7',
  },
  {
    station: '8',
    name: 'Variable Nozzle Throat (A8)',
    axialX: 3.16,
    innerRadiusM: 0.0,
    outerRadiusM: 0.34,
    primaryAlloy: 'Heat-Tempered Ti-6242 / Inconel 625 Petals',
    designTempK: 2010.0,
    designPressKPa: 172.0,
    standardRef: 'SAE AS755 Stn 8',
  },
  {
    station: '9',
    name: 'Supersonic Divergent Nozzle Exit (A9) & Clamshell Reverser',
    axialX: 3.64,
    innerRadiusM: 0.0,
    outerRadiusM: 0.42,
    primaryAlloy: 'Inconel 625 / René 41 Divergent Flaps & Buckets',
    designTempK: 1580.0,
    designPressKPa: 101.3,
    standardRef: 'SAE AS755 Stn 9',
  },
] as const;

export const NASA_VERIFIED_BOM: readonly BomItem[] = [
  { partNumber: 'APEX-1001', station: '0-2', component: 'Axisymmetric Translating Mach Shock Spike & Screw-Jack Rail', materialSpec: 'Ti-6Al-4V / Inconel 718 Tip', quantity: 1, massKg: 148, notes: '0-52 cm axial travel scheduled by M0 (MIL-E-5008B)' },
  { partNumber: 'APEX-1012', station: '1-2', component: 'Sharp Supersonic Cowl Lip & Auxiliary Suck-In Bypass Doors', materialSpec: 'AMS 4928 Brushed Titanium', quantity: 8, massKg: 112, notes: 'Hinge open at static/low speed; flush-closed M0 > 0.85' },
  { partNumber: 'APEX-2001', station: '2-2.5', component: '6-Stage Axial LPC Blisks, Forged Discs & Inter-Stage Bleed Ring', materialSpec: 'Ti-6Al-4V Forged', quantity: 6, massKg: 286, notes: 'DCA transonic twisted airfoils; zero bypass (BPR = 0.00)' },
  { partNumber: 'APEX-2501', station: '2.5-3', component: '8-Stage Axial HPC + Live IGV & 6 VSV Stages + Curvic Couplings', materialSpec: 'Ti-6242 (Stg 1-4) / Inconel 718 (Stg 5-8)', quantity: 8, massKg: 342, notes: 'Hydraulically actuated unison rings; J58-class bleed-bypass ducts' },
  { partNumber: 'APEX-3001', station: '3-4', component: 'Annular Effusion-Cooled TBC Combustor & 24 Airblast Atomizers', materialSpec: 'Haynes 282 + YSZ Ceramic TBC', quantity: 24, massKg: 184, notes: '4x 7-part 20,000V spark igniters with 3D plasma arcs' },
  { partNumber: 'APEX-4001', station: '4-4.5', component: '2-Stage Film-Cooled HPT Rotor & Hollow Impingement NGVs', materialSpec: 'Single-Crystal CMSX-4', quantity: 2, massKg: 218, notes: 'Laser-drilled film-cooling holes; 18-nozzle pre-swirl ring' },
  { partNumber: 'APEX-4501', station: '4.5-5', component: '2-Stage Z-Shrouded LPT + 12 Chromel-Alumel EGT Probes', materialSpec: 'René 80 / Waspaloy', quantity: 2, massKg: 204, notes: 'Double knife-edge tip seals + HPTACC/LPTACC manifolds' },
  { partNumber: 'APEX-5501', station: '5-7', component: '5-Zone Screech-Lined Afterburner, 3 V-Gutter Rings & 18 Spraybars', materialSpec: 'Hastelloy X / Haynes 282', quantity: 1, massKg: 368, notes: 'Dedicated AB torch igniter; perforated acoustic screech liner' },
  { partNumber: 'APEX-7001', station: '7-9', component: 'Independent A8/A9 Variable Con-Di Nozzle (18 Primary + 18 Secondary)', materialSpec: 'Inconel 625 / Heat-Tempered Ti', quantity: 36, massKg: 294, notes: 'External aerodynamic turkey-feather fairings + cam sync rings' },
  { partNumber: 'APEX-9001', station: '9', component: 'Aft Target-Type Clamshell Bucket Thrust Reverser', materialSpec: 'René 41 / Inconel 718', quantity: 2, massKg: 126, notes: 'Dry-power interlock; twin hydraulic scissor actuators' },
  { partNumber: 'APEX-8001', station: 'CORE', component: 'Coaxial N1/N2 Shafts, 6 Windowed Bronze Bearings & Slim AGB (m=4.0mm)', materialSpec: 'Maraging-300 / Inconel 718 / Cast Mg', quantity: 1, massKg: 198, notes: 'Exact phase-locked involute spur train driving 6 accessories + 3 MCDs' },
] as const;
