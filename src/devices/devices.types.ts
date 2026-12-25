/**
 * «Apparatlar» bo'limi API tiplari. Alohida modul (umumiy `domain` ga kirmaydi) — bo'lim olib tashlansa, iz qolmaydi.
 * Frontend nusxasi: `ReactJS_Med/src/api/devices.ts`.
 */

export type DeviceKind = 'ekg' | 'uzi';

export interface DicomSummary {
  patientName?: string;
  patientId?: string;
  accession?: string;
  studyDate?: string;
  modality?: string;
  sopClass?: string;
  transferSyntax?: string;
  rows?: number;
  columns?: number;
  frames?: number;
  photometric?: string;
  manufacturer?: string;
  model?: string;
  callingAe?: string;
}

/** Apparatdan kelgan bitta fayl. */
export interface DeviceFile {
  /** `ekg.2026-12-25.120305123-a1b2c3` */
  id: string;
  kind: DeviceKind;
  /** apparat bergan nom */
  name: string;
  /** saqlangan kengaytma: `pdf`, `dcm`, ... */
  ext: string;
  size: number;
  /** qaysi IP dan */
  remote: string;
  receivedAt: string;
  /** UZI: ko'rib chiqish rasmi bor */
  preview?: 'jpg' | 'png';
  /** uzatish oxirigacha bormadi */
  incomplete?: boolean;
  /** EKG: fayl PDF mi (boshi `%PDF`) */
  isPdf?: boolean;
  /** EKG: FTP dagi yo'l */
  ftpPath?: string;
  dicom?: DicomSummary;
}

export interface ListenerStatus {
  state: 'off' | 'listening' | 'error';
  /** xato kodi: EACCES, EADDRINUSE ... */
  code?: string;
  error?: string;
  since?: string;
}

export interface DeviceEvent {
  at: string;
  kind: DeviceKind;
  level: 'info' | 'warn' | 'error';
  text: string;
  remote?: string;
}

export interface DevicesState {
  /** `DEVICES=off` bo'lsa — qabul qiluvchilar ishga tushmaydi */
  enabled: boolean;
  /** serverning tarmoqdagi IPv4 manzillari (apparatga «Server IP») */
  addresses: string[];
  /** fayllar papkasi (serverda) */
  dir: string;
  /** ruxsat etilgan IP lar (`DEVICES_ALLOW`); bo'sh — hamma */
  allow: string[];
  ekg: {
    status: ListenerStatus;
    port: number;
    user: string;
    /** faqat admin ko'radi */
    password?: string;
    /** parol `.env` da (`DEVICES_FTP_PASSWORD`) — bu yerdan yangilanmaydi */
    passwordFromEnv: boolean;
    pasv: string;
    files: DeviceFile[];
  };
  uzi: {
    status: ListenerStatus;
    port: number;
    aeTitle: string;
    files: DeviceFile[];
  };
  events: DeviceEvent[];
}
