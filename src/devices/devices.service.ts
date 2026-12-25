import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type { Server } from 'dcmjs-dimse';
import { fail } from '../common/errors';
import { devicesConfig, loadFtpPassword, newDevicePassword, saveFtpPassword, serverAddresses } from './devices.config';
import { DeviceStore, safeExt, type FoundFile } from './devices.store';
import type { DeviceEvent, DeviceKind, DevicesState, DicomSummary, ListenerStatus } from './devices.types';
import { dicomPreview, dicomText, pixelInfo, TS_IMPLICIT_LE } from './dicom-image';
import { createDicomServer, listenDicom, sopName, type DicomStoreInput } from './dicom-receiver';
import { FtpReceiver, type FtpFile } from './ftp-receiver';

const MAX_EVENTS = 200;

/** Port xatosi — tushunarli matn. */
export function listenError(error: unknown, port: number): ListenerStatus {
  const code = (error as NodeJS.ErrnoException)?.code;
  const message = (error as Error)?.message ?? String(error);
  const text =
    code === 'EACCES'
      ? `${port}-port uchun ruxsat yo'q (Linux: backend'ni ishga tushiruvchi node'ga «cap_net_bind_service» bering)`
      : code === 'EADDRINUSE'
        ? `${port}-port band — serverda boshqa dastur (masalan, boshqa FTP server) shu portni ishlatyapti`
        : message;
  return { state: 'error', code, error: text, since: new Date().toISOString() };
}

/**
 * «Apparatlar»: EKG (FTP orqali PDF) va UZI (DICOM) qabul qiluvchilari backend bilan birga ishga tushadi va to'xtaydi.
 * Kelgan fayllar diskda (`DeviceStore`), hodisalar (ulanish, xato, sinov) — xotirada, oxirgi 200 tasi. Port band
 * bo'lsa ham backend ishlayveradi — holat sahifada xato bilan ko'rinadi.
 */
@Injectable()
export class DevicesService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Devices');
  private readonly config = devicesConfig();
  private readonly store = new DeviceStore(this.config.dir);
  private ftp?: FtpReceiver;
  private dicom?: Server;
  private ftpStatus: ListenerStatus = { state: 'off' };
  private dicomStatus: ListenerStatus = { state: 'off' };
  private password = '';
  private readonly events: DeviceEvent[] = [];

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.enabled) await this.start();
  }

  async onApplicationShutdown(): Promise<void> {
    await this.stop();
  }

  private event(kind: DeviceKind, level: DeviceEvent['level'], text: string, remote?: string): void {
    this.events.unshift({ at: new Date().toISOString(), kind, level, text, remote });
    if (this.events.length > MAX_EVENTS) this.events.length = MAX_EVENTS;
    if (level !== 'info') this.logger.warn(`${text}${remote ? ` (${remote})` : ''}`);
  }

  private allow = (ip: string): boolean => !this.config.allow.length || this.config.allow.includes(ip);

  async start(): Promise<void> {
    const { ftp, dicom } = this.config;
    this.password = ftp.envPassword ?? (await loadFtpPassword(this.config.dir).catch(() => newDevicePassword()));

    const receiver = new FtpReceiver({
      port: ftp.port,
      user: ftp.user,
      password: () => this.password,
      pasvMin: ftp.pasvMin,
      pasvMax: ftp.pasvMax,
      maxBytes: ftp.maxBytes,
      allow: this.allow,
      onFile: (file) => this.saveEkg(file),
      onRename: (id, name) => this.store.rename(id, name),
      onEvent: (e) => this.event('ekg', e.level, e.text, e.remote),
    });
    try {
      await receiver.start();
      this.ftp = receiver;
      this.ftpStatus = { state: 'listening', since: new Date().toISOString() };
      this.event('ekg', 'info', `FTP qabul qiluvchi ishga tushdi (port ${ftp.port})`);
    } catch (error) {
      this.ftpStatus = listenError(error, ftp.port);
      this.event('ekg', 'error', `FTP ishga tushmadi: ${this.ftpStatus.error}`);
    }

    const server = createDicomServer({
      aeTitle: dicom.aeTitle,
      allow: this.allow,
      onEvent: (e) => this.event('uzi', e.level, e.text, e.remote),
      onStore: (input) => this.saveUzi(input),
    });
    try {
      await listenDicom(server, dicom.port, (e) => this.event('uzi', e.level, e.text, e.remote));
      this.dicom = server;
      this.dicomStatus = { state: 'listening', since: new Date().toISOString() };
      this.event('uzi', 'info', `DICOM qabul qiluvchi ishga tushdi (port ${dicom.port}, AE «${dicom.aeTitle}»)`);
    } catch (error) {
      server.close();
      this.dicomStatus = listenError(error, dicom.port);
      this.event('uzi', 'error', `DICOM ishga tushmadi: ${this.dicomStatus.error}`);
    }
  }

  async stop(): Promise<void> {
    await this.ftp?.stop();
    this.ftp = undefined;
    this.dicom?.close();
    this.dicom = undefined;
    this.ftpStatus = { state: 'off' };
    this.dicomStatus = { state: 'off' };
  }

  /** Admin: «Qayta ishga tushirish» (masalan, port bo'shatilgandan keyin). */
  async restart(): Promise<DevicesState> {
    if (!this.config.enabled) fail('forbidden', 'DEVICES=off');
    await this.stop();
    await this.start();
    return this.state(true);
  }

  /** Admin: yangi FTP parol (apparatda ham almashtirish kerak). */
  async regeneratePassword(): Promise<DevicesState> {
    if (this.config.ftp.envPassword) fail('forbidden', 'DEVICES_FTP_PASSWORD');
    this.password = await saveFtpPassword(this.config.dir, newDevicePassword());
    this.event('ekg', 'info', 'FTP parol yangilandi — apparatda ham yangisini kiriting');
    return this.state(true);
  }

  private async saveEkg(file: FtpFile): Promise<string> {
    const isPdf = file.data.subarray(0, 5).toString('latin1') === '%PDF-';
    const meta = await this.store.save({
      kind: 'ekg',
      ext: isPdf ? 'pdf' : safeExt(file.name),
      data: file.data,
      meta: { name: file.name, remote: file.remote, isPdf, ftpPath: file.path, incomplete: file.incomplete || undefined },
    });
    const kb = Math.max(1, Math.round(file.data.length / 1024));
    this.event('ekg', isPdf ? 'info' : 'warn', isPdf ? `EKG qabul qilindi: ${file.name} (${kb} KB)` : `Fayl keldi, lekin PDF emas: ${file.name} — apparatda «Файл → Формат: PDF» qiling`, file.remote);
    if (file.incomplete) this.event('ekg', 'warn', `Uzatish oxirigacha bormadi: ${file.name} — fayl to'liq bo'lmasligi mumkin`, file.remote);
    return meta.id;
  }

  private async saveUzi(input: DicomStoreInput): Promise<void> {
    const { dataset } = input;
    const elements = dataset.getElements();
    const transferSyntax = dataset.getTransferSyntaxUid() || TS_IMPLICIT_LE;
    let preview: ReturnType<typeof dicomPreview>;
    try {
      preview = dicomPreview(elements, transferSyntax);
    } catch {
      preview = undefined;
    }
    const info = pixelInfo(elements);
    const frames = Number(dicomText(elements.NumberOfFrames) ?? 1);
    const dicom: DicomSummary = {
      patientName: dicomText(elements.PatientName),
      patientId: dicomText(elements.PatientID),
      accession: dicomText(elements.AccessionNumber),
      studyDate: dicomText(elements.StudyDate),
      modality: dicomText(elements.Modality),
      sopClass: sopName(dicomText(elements.SOPClassUID) ?? ''),
      transferSyntax,
      rows: info.rows || undefined,
      columns: info.columns || undefined,
      frames: Number.isFinite(frames) ? frames : undefined,
      photometric: info.photometric || undefined,
      manufacturer: dicomText(elements.Manufacturer),
      model: dicomText(elements.ManufacturerModelName),
      callingAe: input.callingAe || undefined,
    };
    const name = `${dicomText(elements.SOPInstanceUID) ?? 'image'}.dcm`;
    await this.store.save({
      kind: 'uzi',
      ext: 'dcm',
      data: (path) =>
        new Promise<void>((resolve, reject) => {
          dataset.toFile(path, (error) => (error ? reject(error) : resolve()));
        }),
      preview,
      meta: { name, remote: input.remote, dicom },
    });
    const who = [dicom.patientName, dicom.patientId].filter(Boolean).join(', ');
    this.event('uzi', 'info', `UZI rasm qabul qilindi${who ? `: ${who}` : ''}${preview ? '' : ' (ko‘rinishsiz — format qo‘llab-quvvatlanmaydi)'}`, input.remote);
  }

  async state(admin: boolean): Promise<DevicesState> {
    const { ftp, dicom } = this.config;
    const [ekgFiles, uziFiles] = await Promise.all([this.store.list('ekg'), this.store.list('uzi')]);
    return {
      enabled: this.config.enabled,
      addresses: serverAddresses(),
      dir: this.config.dir,
      allow: this.config.allow,
      ekg: {
        status: this.ftpStatus,
        port: ftp.port,
        user: ftp.user,
        password: admin ? this.password || undefined : undefined,
        passwordFromEnv: !!ftp.envPassword,
        pasv: `${ftp.pasvMin}-${ftp.pasvMax}`,
        files: ekgFiles,
      },
      uzi: { status: this.dicomStatus, port: dicom.port, aeTitle: dicom.aeTitle, files: uziFiles },
      events: this.events.slice(0, 100),
    };
  }

  async file(id: string): Promise<FoundFile> {
    return (await this.store.find(id)) ?? fail('not_found', id);
  }
}
