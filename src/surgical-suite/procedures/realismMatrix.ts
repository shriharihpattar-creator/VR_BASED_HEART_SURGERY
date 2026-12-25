// Procedure realism matrix (brief §5.1) as data. Each row declares the real setting, and the environment variant,
// team, displays and allowed interactions follow from it. Content is at a general educational level, unreviewed (🩺).
// sources: empty until references are actually consulted and checked; never invented.
import type { ScenarioKind } from '../types';
import type { Variant } from '../environment/theatre';

export type Role = 'surgeon' | 'interventional_cardiologist' | 'scrub_nurse' | 'circulating_nurse' | 'anaesthetist' | 'perfusionist' | 'radiographer' | 'echocardiographer' | 'cath_lab_nurse';

export interface RealismRow {
  kind: ScenarioKind;
  procedure: string;
  setting: string;
  environment: Variant;
  access: string;
  imaging: string;
  team: Role[];
  openChest: boolean;
  heartHandling: 'exam-only' | 'savr-exposure' | 'none';
  learnerInteractions: string;
  displays: ('patient-monitor' | 'imaging-boom' | 'heart-lung-machine')[];
  sources: { title: string; publisher: string; url: string }[];
  medicalReviewStatus: 'unreviewed' | 'reviewed';
  /** built in this version of the app */
  available: boolean;
}

export const REALISM: RealismRow[] = [
  { kind: 'exam', procedure: 'Anatomy examination (heart model on a sterile tray)', setting: 'Cardiac theatre, Anatomy Examination Mode', environment: 'cardiac',
    access: 'None (educational model)', imaging: 'None', team: ['surgeon', 'scrub_nurse', 'anaesthetist'], openChest: false, heartHandling: 'exam-only',
    learnerInteractions: 'Pick up, turn and name structures of an educational heart model; check the monitor.', displays: ['patient-monitor', 'heart-lung-machine'],
    sources: [], medicalReviewStatus: 'unreviewed', available: true },
  { kind: 'pci', procedure: 'Coronary stent (PCI)', setting: 'Cath lab / hybrid OR', environment: 'hybrid',
    access: 'Radial or femoral arterial access', imaging: 'Fluoroscopy with contrast angiography', team: ['interventional_cardiologist', 'cath_lab_nurse', 'radiographer', 'anaesthetist'],
    openChest: false, heartHandling: 'none', learnerInteractions: 'Catheter and guidewire handling on a simulated fluoroscopy view; balloon and stent positioning at the target lesion.',
    displays: ['patient-monitor', 'imaging-boom'], sources: [], medicalReviewStatus: 'unreviewed', available: false },
  { kind: 'teer', procedure: 'Mitral transcatheter edge-to-edge repair (clip)', setting: 'Hybrid OR / cath lab', environment: 'hybrid',
    access: 'Transfemoral venous, transseptal', imaging: 'TEE plus fluoroscopy', team: ['interventional_cardiologist', 'echocardiographer', 'anaesthetist', 'scrub_nurse'],
    openChest: false, heartHandling: 'none', learnerInteractions: 'Steering the delivery system on simulated TEE and fluoroscopy views; leaflet-grasp targeting.',
    displays: ['patient-monitor', 'imaging-boom'], sources: [], medicalReviewStatus: 'unreviewed', available: false },
  { kind: 'savr', procedure: 'Aortic valve replacement, surgical (SAVR)', setting: 'Cardiac OR', environment: 'cardiac',
    access: 'Median sternotomy; cardiopulmonary bypass', imaging: 'TEE', team: ['surgeon', 'anaesthetist', 'perfusionist', 'scrub_nurse', 'circulating_nurse'],
    openChest: true, heartHandling: 'savr-exposure', learnerInteractions: 'Instrument selection and handling; staged exposure; valve sizing and seating at the annulus.',
    displays: ['patient-monitor', 'heart-lung-machine'], sources: [], medicalReviewStatus: 'unreviewed', available: false },
  { kind: 'tavr', procedure: 'Aortic valve replacement, transcatheter (TAVR)', setting: 'Hybrid OR', environment: 'hybrid',
    access: 'Transfemoral', imaging: 'Fluoroscopy; rapid pacing during deployment', team: ['interventional_cardiologist', 'anaesthetist', 'scrub_nurse', 'radiographer'],
    openChest: false, heartHandling: 'none', learnerInteractions: 'Positioning and deployment on simulated imaging.',
    displays: ['patient-monitor', 'imaging-boom'], sources: [], medicalReviewStatus: 'unreviewed', available: false },
];

export const rowFor = (kind: ScenarioKind) => REALISM.find((r) => r.kind === kind) ?? REALISM[0];
