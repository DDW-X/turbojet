import * as THREE from 'three';

export const CUT_START = THREE.MathUtils.degToRad(130);
export const CUT_ARC = THREE.MathUtils.degToRad(245);
export const FULL_ARC = Math.PI * 2;

// Conformal Slim AGB Bevel Drive Geometry (Tower Shaft from N2 at x = -0.74)
export const IGB_APEX_X = -0.74;
export const Z_IGB_N2 = 24;
export const Z_IGB_TOWER = 18;
export const Z_TGB_TOWER = 16;
export const Z_TGB_AGB = 22;
export const RATIO_TOWER_TO_N2 = -(Z_IGB_N2 / Z_IGB_TOWER);
export const RATIO_AGB1_TO_N2 = -(Z_IGB_N2 / Z_IGB_TOWER) * (Z_TGB_TOWER / Z_TGB_AGB);

// Exact AGB Involute Spur Gear Module (4.0 mm = 0.004 m)
export const AGB_GEAR_MODULE_M = 0.004;

export type ModuleKey =
  | 'inlet'
  | 'lpc'
  | 'hpc'
  | 'combustor'
  | 'turbines'
  | 'afterburner'
  | 'nozzle'
  | 'shafts'
  | 'agb'
  | 'shroud';

export type BorescopePortKey = 'hpc' | 'combustor' | 'hpt' | 'afterburner';

export const EXPLODE_OFFSETS: Record<ModuleKey, number> = {
  inlet: -1.75,
  shroud: -0.95,
  lpc: -0.88,
  agb: -0.52,
  hpc: -0.18,
  shafts: 0.0,
  combustor: 0.42,
  turbines: 0.96,
  afterburner: 1.62,
  nozzle: 2.38,
};

export interface StageCallout {
  station: string;
  title: string;
  desc: string;
  specs: string[];
}

export const STAGE_CALLOUTS: Record<string, StageCallout> = {
  inlet: {
    station: 'SAE AS755 STN 0-2 // AXISYMMETRIC TRANSLATING-SPIKE SUPERSONIC INLET',
    title: 'Mach 3.2 Translating Shock Cone, Bleed Perforations & Auxiliary Doors',
    desc: 'Axisymmetric conical Mach shock spike translating up to 52 cm aft along a central screw-jack rail per MIL-E-5008B pressure recovery schedule. Includes sharp titanium cowl lip, heated anti-ice piccolo ring, T1/P1 pitot-static & TAT probes, radial support struts, 8 auxiliary suck-in doors, and variable IGVs.',
    specs: ['BPR = 0.00 (100% Core)', 'Spike Travel 0-52 cm', 'MIL-E-5008B Recovery', '8 Aux Suck-In Doors'],
  },
  lpc: {
    station: 'SAE AS755 STN 2-2.5 // 6-STAGE AXIAL LOW-PRESSURE COMPRESSOR',
    title: 'Slim Ti-6Al-4V Transonic DCA Blisks & Inter-Stage Bleed Ring',
    desc: 'Zero-bypass 6-stage axial LPC driven by the N1 spool (8,800 RPM max) with double-circular-arc (DCA) twisted supersonic-tip airfoils, interlocking stator shroud rings, bolted titanium split flanges, and animated inter-stage surge bleed manifold.',
    specs: ['6 Axial Stages (N1)', 'PR 3.9:1 | 8,800 RPM', 'Ti-6Al-4V Forged Blisks', 'Animated Surge Bleed'],
  },
  hpc: {
    station: 'SAE AS755 STN 2.5-3 // 8-STAGE HPC, LIVE IGV + 6 VSV & BLEED-BYPASS',
    title: 'Live-Pitching 7-Row VSV, Curvic Couplings & J58-Class Bleed-Bypass Tubes',
    desc: '8-stage high-pressure compressor transitioning from Ti-6242 to heat-tinted Inconel 718 with curvic couplings, 3-tooth knife-edge labyrinth seals, live-pitching internal IGV + Stages 1-6 VSV stators, torque-stripe split flanges, borescope plugs, and 6 high-Mach bleed-bypass ducts routing air aft to the augmenter above Mach 2.2.',
    specs: ['Dry OPR 24.5:1', 'Live IGV + 6 VSV Rows', '6 Bleed-Bypass Tubes', 'Torque-Stripe Flanges'],
  },
  combustor: {
    station: 'SAE AS755 STN 3-4 // HIGH-INTENSITY ANNULAR TBC COMBUSTOR',
    title: 'YSZ Ceramic Liners, 24 Airblast Atomizers & 4x 20,000V Spark Igniters',
    desc: 'Effusion-cooled Haynes 282 annular flame liners with YSZ thermal barrier coating, 24 multi-part CNC dual-orifice airblast atomizers fed by braided stainless J-tubes, 4x 7-part 20,000V spark igniters firing 3D tubular plasma lightning arcs, and a 32-step FrontSide volumetric combustor fire with 360-deg light-off wave.',
    specs: ['TET Tt4 = 1,820 K', '24 Airblast Atomizers', '4x 7-Part 20kV Igniters', '32-Step Volumetric Fire'],
  },
  turbines: {
    station: 'SAE AS755 STN 4-5 // 2-STAGE FILM-COOLED HPT + 2-STAGE Z-SHROUD LPT',
    title: 'Single-Crystal CMSX-4 Film-Cooled HPT, TCF & 12 EGT Probes',
    desc: '2-stage single-crystal CMSX-4 HPT with laser-drilled film-cooling normal maps, exposed hollow NGV impingement insert at the cutaway edge, 18-nozzle pre-swirl disc cooling ring, Turbine Center Frame, 2-stage Z-shrouded LPT with double knife-edge tip seals, HPTACC/LPTACC rings, and 12 Chromel-Alumel EGT (T5) probes.',
    specs: ['CMSX-4 Film-Cooled', 'Hollow NGV Insert', '2-Stg HPT + 2-Stg LPT', '12 EGT (T5) Probes'],
  },
  afterburner: {
    station: 'SAE AS755 STN 5-7 // 5-ZONE SCREECH-LINED AFTERBURNER (REHEAT)',
    title: '3 Concentric V-Gutter Rings, 18 Spraybars, Torch Igniter & Screech Liner',
    desc: 'Full-length supersonic reheat duct featuring an exhaust diffuser tailcone, 3 concentric V-gutter flameholder rings with Planck blackbody incandescence, 18 radial multi-zone fuel spraybars fed by 3 external high-pressure manifold rings, dedicated Zone-1 plasma torch igniter, corrugated acoustic screech liner, and 40-step volumetric reheat flame.',
    specs: ['5 Reheat Zones (AB1-AB5)', 'Tt7 up to 2,280 K', '3 V-Gutter Rings', 'Perforated Screech Liner'],
  },
  nozzle: {
    station: 'SAE AS755 STN 7-9 // INDEPENDENT A8/A9 CON-DI NOZZLE & CLAMSHELL REV',
    title: '18 Primary A8 Petals, 18 Divergent A9 Turkey Feathers & Clamshell Buckets',
    desc: 'Fully articulated variable convergent-divergent supersonic nozzle scheduling throat area A8 for constant turbine backpressure and exit area A9 for NPR-matched expansion (M9 > 2.4), wrapped in iridescent titanium turkey feathers, paired with an aft target-type clamshell bucket thrust reverser (dry-power interlocked) and 64-step Mach-diamond exhaust plume.',
    specs: ['Independent A8 & A9', '18+18 Articulated Flaps', '10-12 Mach Diamonds', 'Clamshell Bucket REV'],
  },
  agb: {
    station: 'CORE / EXT-AGB // SLIM CONFORMAL AGB (m=4.0mm) & 6 WINDOWED BEARINGS',
    title: 'Phase-Locked Involute Spur Train, 6 Accessories, Oil System & NASA Plate',
    desc: 'Coaxial N1 (Maraging-300) and N2 (Inconel 718) shafts supported by 6 windowed-bronze epicyclic bearings, driving a slim bottom-mounted magnesium AGB via bevel tower shaft. Houses exact m=4.0mm involute spur gears driving ATS, HMU, High-Flow AB Fuel Pump, IDG, Lube/Scavenge Pump, and Hydraulic Pump, plus oil tank sight-glass, finned FOHE, 3 MCDs, FADEC, 20kV exciters, and NASA Glenn STJ-593X data plate.',
    specs: ['Exact m=4.0mm Involute', '6 AGB Accessories', '6 Windowed Bearings', 'NASA STJ-593X Plate'],
  },
};

export const STAGE_CAMERA_PRESETS: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  inlet: { pos: [-3.95, 0.42, 2.35], target: [-2.35, 0.0, 0.0] },
  lpc: { pos: [-1.55, 0.42, 1.75], target: [-1.12, 0.0, 0.0] },
  hpc: { pos: [-0.25, 0.45, 1.85], target: [-0.20, 0.0, 0.0] },
  combustor: { pos: [0.68, -0.20, 1.32], target: [0.64, -0.05, 0.06] },
  turbines: { pos: [1.55, 0.36, 1.65], target: [1.26, 0.0, 0.0] },
  afterburner: { pos: [2.45, 0.44, 2.25], target: [2.15, 0.0, 0.0] },
  nozzle: { pos: [5.45, 0.65, 3.85], target: [3.65, 0.0, 0.0] },
  agb: { pos: [-0.85, -0.78, 1.48], target: [-0.90, -0.62, 0.0] },
};

export const BORESCOPE_PORTS: Record<
  BorescopePortKey,
  { label: string; pos: [number, number, number]; look: [number, number, number] }
> = {
  hpc: { label: 'HPC STAGE 5', pos: [-0.08, 0.38, 0.14], look: [-0.18, 0.31, 0.0] },
  combustor: { label: 'COMBUSTOR DOME', pos: [0.62, 0.36, 0.14], look: [0.52, 0.32, 0.0] },
  hpt: { label: 'HPT STAGE 1 NGVs', pos: [0.94, 0.37, 0.14], look: [1.04, 0.32, 0.0] },
  afterburner: { label: 'AFTERBURNER V-GUTTERS', pos: [1.78, 0.38, 0.16], look: [1.98, 0.24, 0.0] },
};
