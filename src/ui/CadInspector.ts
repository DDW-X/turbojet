import * as THREE from 'three';
import type { ModuleKey } from '../config/constants';
import { appState } from '../config/state';
import type { TurbojetPhysicsEngine } from '../physics/TurbojetPhysicsEngine';

interface ModuleMeta {
  name: string;
  station: string;
  alloy: string;
  tempC: (p: TurbojetPhysicsEngine) => number;
  press: (p: TurbojetPhysicsEngine) => string;
  rpm: (p: TurbojetPhysicsEngine) => string;
}

export const MODULE_METADATA: Record<ModuleKey, ModuleMeta> = {
  inlet: {
    name: 'Translating-Spike Supersonic Inlet',
    station: 'SAE AS755 Stn 0-2',
    alloy: 'Ti-6Al-4V / Inconel 718 Tip',
    tempC: (p) => p.Tt2_K - 273.15,
    press: (p) => `${(p.Pt2_Pa / 1000).toFixed(0)} kPa (ηr ${Math.round(p.inletRecovery * 100)}%)`,
    rpm: (p) => `Spike ${(p.spikePosM * 100).toFixed(1)} cm | M0 ${p.flightMach.toFixed(2)}`,
  },
  lpc: {
    name: '6-Stage Axial LPC (Zero Bypass)',
    station: 'SAE AS755 Stn 2-2.5',
    alloy: 'Ti-6Al-4V Forged Blisks',
    tempC: (p) => p.Tt25_K - 273.15,
    press: (p) => `${(p.Pt25_Pa / 1000).toFixed(0)} kPa (PR ${p.lpcPr.toFixed(2)})`,
    rpm: (p) => `${Math.round((p.n1Pct / 100) * p.N1_MAX_RPM)} RPM (N1)`,
  },
  hpc: {
    name: '8-Stage HPC + Live IGV/6-VSV + Bleed-Bypass',
    station: 'SAE AS755 Stn 2.5-3',
    alloy: 'Ti-6242 / Inconel 718',
    tempC: (p) => p.Tt3_K - 273.15,
    press: (p) => `${(p.Pt3_Pa / 1000).toFixed(0)} kPa (OPR ${p.opr.toFixed(1)})`,
    rpm: (p) => `VSV ${p.vsvAngleDeg.toFixed(1)}° | ${Math.round((p.n2Pct / 100) * p.N2_MAX_RPM)} RPM`,
  },
  combustor: {
    name: 'Annular TBC Combustor & 4x 20kV Igniters',
    station: 'SAE AS755 Stn 3-4',
    alloy: 'Haynes 282 + YSZ Ceramic TBC',
    tempC: (p) => p.Tt4_K - 273.15,
    press: (p) => `${(p.Pt4_Pa / 1000).toFixed(0)} kPa`,
    rpm: () => '24 Airblast Atomizers // 32-Step Fire',
  },
  turbines: {
    name: '2-Stage CMSX-4 HPT + 2-Stage LPT + 12 EGT',
    station: 'SAE AS755 Stn 4-5',
    alloy: 'Single-Crystal CMSX-4 / René 80',
    tempC: (p) => p.Tt5_K - 273.15,
    press: (p) => `${(p.Pt5_Pa / 1000).toFixed(0)} kPa`,
    rpm: (p) => `N2 ${p.n2Pct.toFixed(0)}% / N1 ${p.n1Pct.toFixed(0)}%`,
  },
  afterburner: {
    name: '5-Zone Screech-Lined Afterburner (Reheat)',
    station: 'SAE AS755 Stn 5-7',
    alloy: 'Hastelloy X / Haynes 282 V-Gutters',
    tempC: (p) => p.Tt7_K - 273.15,
    press: (p) => `${(p.Pt7_Pa / 1000).toFixed(0)} kPa`,
    rpm: (p) => (p.abZone > 0 ? `ZONE AB-${p.abZone} ACTIVE` : 'DRY AUGMENTER'),
  },
  nozzle: {
    name: 'Variable A8/A9 Con-Di Nozzle & Clamshell REV',
    station: 'SAE AS755 Stn 7-9',
    alloy: 'Iridescent Ti / Inconel 625',
    tempC: (p) => p.T9_K - 273.15,
    press: (p) => `NPR ${p.npr.toFixed(2)} | M9 ${p.M9.toFixed(2)}`,
    rpm: (p) => `A9/A8 = ${p.areaRatioA9A8.toFixed(2)} | V9 ${Math.round(p.V9)} m/s`,
  },
  shafts: {
    name: 'Coaxial N1/N2 Shafts & 6 Windowed Bearings',
    station: 'CORE ROTORLINE',
    alloy: 'Maraging-300 / Inconel 718 / Bronze',
    tempC: (p) => (p.Tt3_K - 273.15) * 0.72,
    press: (p) => `${Math.round(p.oilPressPsi)} PSI Oil`,
    rpm: (p) => `DN ${p.bearingDN_M.toFixed(2)}M | Epicyclic 0.5x`,
  },
  agb: {
    name: 'Slim Conformal AGB (m=4.0mm) & 6 Accessories',
    station: 'EXT-AGB // NASA PLATE',
    alloy: 'Cast Mg + Carburized Steel Gears',
    tempC: (p) => p.oilTempC,
    press: (p) => `${Math.round(p.oilPressPsi)} PSI Lube`,
    rpm: (p) => `m=4.0mm Involute | ${Math.round(p.n2Pct * 115)} RPM`,
  },
  shroud: {
    name: 'Supersonic Titanium Outer Shroud & Panels',
    station: 'AIRFRAME POD',
    alloy: 'Ti-6Al-4V High-Temp Skin',
    tempC: (p) => p.Tt2_K - 273.15,
    press: (p) => `${(p.P0_Pa / 1000).toFixed(1)} kPa Ambient`,
    rpm: () => 'Zero-Bypass Sleek Pod (BPR 0.00)',
  },
};

export function createCadInspector(
  domElement: HTMLElement,
  camera: THREE.Camera,
  engineRoot: THREE.Group,
  physics: TurbojetPhysicsEngine,
  isDirectorActive: () => boolean
): void {
  const raycaster = new THREE.Raycaster();
  const mouseNdc = new THREE.Vector2(-9, -9);

  domElement.addEventListener('pointermove', (e) => {
    const tt = document.getElementById('cad-tooltip');
    if (!tt) return;
    if (!appState.inspectorEnabled || isDirectorActive() || appState.borescopeActive) {
      tt.style.display = 'none';
      return;
    }
    mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(mouseNdc, camera);
    const hits = raycaster.intersectObjects(engineRoot.children, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.userData.moduleKey) obj = obj.parent;
      const key = obj?.userData.moduleKey as ModuleKey | undefined;
      if (key && MODULE_METADATA[key]) {
        const meta = MODULE_METADATA[key];
        const setTxt = (id: string, txt: string): void => {
          const el = document.getElementById(id);
          if (el) el.textContent = txt;
        };
        setTxt('ct-name', meta.name);
        setTxt('ct-station', meta.station);
        setTxt('ct-alloy', meta.alloy);
        setTxt('ct-temp', `${Math.round(meta.tempC(physics))} C`);
        setTxt('ct-press', meta.press(physics));
        setTxt('ct-rpm', meta.rpm(physics));
        tt.style.left = `${Math.min(window.innerWidth - 252, e.clientX + 16)}px`;
        tt.style.top = `${Math.min(window.innerHeight - 135, e.clientY + 14)}px`;
        tt.style.display = 'block';
        return;
      }
    }
    tt.style.display = 'none';
  });
}
