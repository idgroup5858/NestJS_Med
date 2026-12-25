import { constants, Dataset, log, responses, Scp, Server } from 'dcmjs-dimse';
import type { Socket } from 'node:net';
import { normalizeIp } from './ftp-receiver';

/**
 * UZI apparati (Esaote MyLab) uchun DICOM qabul qiluvchi (Storage SCP): apparat tekshiruvni yopganda rasmlarni
 * yuboradi (C-STORE), sozlamalardagi «Verify / Echo» — ulanishni sinash (C-ECHO). Har qanday saqlash turi (US, US
 * Multi-frame, Secondary Capture, SR ...) qabul qilinadi; uzatish sintaksisi — JPEG Baseline (bo'lsa), keyin
 * siqilmagan. Bemorlar ro'yxati (Worklist) hozircha yo'q — so'ralsa, hodisalar jurnalida ko'rinadi.
 */

const { PresentationContextResult, RejectReason, RejectResult, RejectSource, SopClass, Status, TransferSyntax } = constants;
const { CEchoResponse, CStoreResponse } = responses;

/** dcmjs-dimse o'z xabarlarini konsolga yozmasin (hodisalar — jurnalda). */
log.setLevel('error');

const STORAGE_PREFIX = '1.2.840.10008.5.1.4.1.1.';
const PREFERRED_SYNTAXES = [TransferSyntax.JpegBaseline, TransferSyntax.ExplicitVRLittleEndian, TransferSyntax.ImplicitVRLittleEndian];

const KNOWN_SOP: Record<string, string> = {
  '1.2.840.10008.1.1': 'Verification',
  '1.2.840.10008.5.1.4.1.1.6.1': 'US Image',
  '1.2.840.10008.5.1.4.1.1.6': 'US Image (retired)',
  '1.2.840.10008.5.1.4.1.1.3.1': 'US Multi-frame',
  '1.2.840.10008.5.1.4.1.1.3': 'US Multi-frame (retired)',
  '1.2.840.10008.5.1.4.1.1.7': 'Secondary Capture',
  '1.2.840.10008.5.1.4.1.1.88.11': 'Basic Text SR',
  '1.2.840.10008.5.1.4.1.1.88.22': 'Enhanced SR',
  '1.2.840.10008.5.1.4.1.1.88.33': 'Comprehensive SR',
  '1.2.840.10008.5.1.4.31': 'Modality Worklist',
  '1.2.840.10008.3.1.2.3.3': 'MPPS',
  '1.2.840.10008.1.20.1': 'Storage Commitment',
};

export const sopName = (uid: string): string => KNOWN_SOP[uid] ?? uid;

/** Apparat taklif qilganlardan tanlanadigan uzatish sintaksisi. */
export function pickTransferSyntax(proposed: string[]): string | undefined {
  return PREFERRED_SYNTAXES.find((ts) => proposed.includes(ts));
}

export interface DicomEvent {
  level: 'info' | 'warn' | 'error';
  text: string;
  remote?: string;
}

export interface DicomStoreInput {
  dataset: Dataset;
  remote: string;
  callingAe: string;
  calledAe: string;
}

export interface DicomHandler {
  /** serverning AE nomi (apparatda «Called AE» / server AE Title) */
  aeTitle: string;
  allow?: (ip: string) => boolean;
  onEvent: (event: DicomEvent) => void;
  onStore: (input: DicomStoreInput) => Promise<void>;
}

type ScpOptions = ConstructorParameters<typeof Scp>[1];

/** DICOM server (hali tinglamaydi — `listenDicom`). */
export function createDicomServer(handler: DicomHandler): Server {
  class VitaMedScp extends Scp {
    private readonly remote: string;
    private callingAe = '';
    private calledAe = '';

    constructor(socket: Socket, options?: ScpOptions) {
      super(socket, options);
      this.remote = normalizeIp(socket.remoteAddress);
    }

    associationRequested(association: Parameters<Scp['associationRequested']>[0]): void {
      this.callingAe = (association.getCallingAeTitle() ?? '').trim();
      this.calledAe = (association.getCalledAeTitle() ?? '').trim();
      const event = (level: DicomEvent['level'], text: string) => handler.onEvent({ level, text, remote: this.remote });
      if (handler.allow && !handler.allow(this.remote)) {
        event('warn', `DICOM: ruxsat etilmagan IP dan ulanish rad etildi (${this.callingAe})`);
        this.sendAssociationReject(RejectResult.Permanent, RejectSource.ServiceUser, RejectReason.CallingAeNotRecognized);
        return;
      }
      const rejected: string[] = [];
      for (const { id } of association.getPresentationContexts()) {
        const context = association.getPresentationContext(id);
        const abstract = context.getAbstractSyntaxUid();
        if (abstract !== SopClass.Verification && !abstract.startsWith(STORAGE_PREFIX)) {
          context.setResult(PresentationContextResult.RejectAbstractSyntaxNotSupported);
          rejected.push(sopName(abstract));
          continue;
        }
        const syntax = pickTransferSyntax(context.getTransferSyntaxUids());
        if (!syntax) {
          context.setResult(PresentationContextResult.RejectTransferSyntaxesNotSupported);
          rejected.push(`${sopName(abstract)} (${context.getTransferSyntaxUids().join(', ')})`);
          continue;
        }
        context.setResult(PresentationContextResult.Accept, syntax);
      }
      this.sendAssociationAccept();
      const aeNote = this.calledAe && this.calledAe !== handler.aeTitle ? ` — apparatda server AE «${this.calledAe}», kerakli: «${handler.aeTitle}»` : '';
      event(aeNote ? 'warn' : 'info', `DICOM: apparat ulandi (AE «${this.callingAe}»)${aeNote}`);
      if (rejected.length) event('warn', `DICOM: qabul qilinmadi: ${rejected.join('; ')}`);
    }

    cEchoRequest(request: Parameters<Scp['cEchoRequest']>[0], callback: Parameters<Scp['cEchoRequest']>[1]): void {
      const response = CEchoResponse.fromRequest(request);
      response.setStatus(Status.Success);
      callback(response);
      handler.onEvent({ level: 'info', text: `DICOM: sinov (Echo) muvaffaqiyatli — ulanish ishlayapti (AE «${this.callingAe}»)`, remote: this.remote });
    }

    cStoreRequest(request: Parameters<Scp['cStoreRequest']>[0], callback: Parameters<Scp['cStoreRequest']>[1]): void {
      const response = CStoreResponse.fromRequest(request);
      const dataset = request.getDataset();
      if (!dataset) {
        response.setStatus(Status.ProcessingFailure);
        callback(response);
        return;
      }
      handler
        .onStore({ dataset, remote: this.remote, callingAe: this.callingAe, calledAe: this.calledAe })
        .then(
          () => response.setStatus(Status.Success),
          (error: unknown) => {
            response.setStatus(Status.ProcessingFailure);
            handler.onEvent({ level: 'error', text: `DICOM: rasm saqlanmadi — ${(error as Error).message}`, remote: this.remote });
          },
        )
        .finally(() => callback(response));
    }

    associationReleaseRequested(): void {
      this.sendAssociationReleaseResponse();
    }

    abort(source: number, reason: number): void {
      handler.onEvent({ level: 'warn', text: `DICOM: apparat ulanishni uzdi (abort ${source}/${reason})`, remote: this.remote });
    }
  }
  return new Server(VitaMedScp);
}

/** Tinglashni boshlaydi; port band / ruxsat yo'q bo'lsa — xato. */
export function listenDicom(server: Server, port: number, onEvent: (event: DicomEvent) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    let listening = false;
    server.on('listening', () => {
      listening = true;
      resolve();
    });
    server.on('networkError', (error: Error) => {
      if (!listening) reject(error);
      else onEvent({ level: 'warn', text: `DICOM: tarmoq xatosi — ${error.message}` });
    });
    server.listen(port);
  });
}

export { Dataset };
