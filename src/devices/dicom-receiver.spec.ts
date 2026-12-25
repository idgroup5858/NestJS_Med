import { Client, constants, Dataset, requests } from 'dcmjs-dimse';
import { createServer } from 'node:net';
import { dicomPreview } from './dicom-image';
import { createDicomServer, listenDicom, pickTransferSyntax, type DicomEvent, type DicomStoreInput } from './dicom-receiver';

const { Status, TransferSyntax } = constants;

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const address = s.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      s.close(() => resolve(port));
    });
  });
}

/** Soxta UZI apparati: bitta so'rov yuboradi, javob holatini qaytaradi. */
function send(port: number, request: InstanceType<typeof requests.CEchoRequest> | InstanceType<typeof requests.CStoreRequest>, callingAe = 'MYLAB'): Promise<number> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    let status = -1;
    request.on('response', (response) => {
      status = response.getStatus();
    });
    client.addRequest(request);
    client.on('networkError', reject);
    client.on('closed', () => resolve(status));
    client.send('127.0.0.1', port, callingAe, 'VITAMED');
  });
}

describe('DICOM qabul qiluvchi (UZI)', () => {
  let port: number;
  let server: ReturnType<typeof createDicomServer>;
  const events: DicomEvent[] = [];
  const stored: DicomStoreInput[] = [];

  beforeAll(async () => {
    port = await freePort();
    server = createDicomServer({
      aeTitle: 'VITAMED',
      onEvent: (e) => events.push(e),
      onStore: async (input) => {
        stored.push(input);
      },
    });
    await listenDicom(server, port, (e) => events.push(e));
  });

  afterAll(() => server.close());

  it('uzatish sintaksisi: JPEG Baseline afzal, keyin siqilmagan', () => {
    expect(pickTransferSyntax([TransferSyntax.ImplicitVRLittleEndian, TransferSyntax.JpegBaseline])).toBe(TransferSyntax.JpegBaseline);
    expect(pickTransferSyntax([TransferSyntax.ImplicitVRLittleEndian])).toBe(TransferSyntax.ImplicitVRLittleEndian);
    expect(pickTransferSyntax(['1.2.840.10008.1.2.4.90'])).toBeUndefined();
  });

  it('sinov (C-ECHO) — muvaffaqiyatli, jurnalda ko‘rinadi', async () => {
    expect(await send(port, new requests.CEchoRequest())).toBe(Status.Success);
    expect(events.some((e) => e.level === 'info' && e.text.includes('Echo'))).toBe(true);
    expect(events.some((e) => e.text.includes('AE «MYLAB»'))).toBe(true);
  });

  it('rasm (C-STORE) qabul qilinadi va ko‘rinishi chiqadi', async () => {
    const pixels = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]); // 2x2 RGB
    const dataset = new Dataset(
      {
        SOPClassUID: '1.2.840.10008.5.1.4.1.1.6.1',
        SOPInstanceUID: '1.2.826.0.1.3680043.2.1125.1.1',
        StudyInstanceUID: '1.2.826.0.1.3680043.2.1125.1.2',
        SeriesInstanceUID: '1.2.826.0.1.3680043.2.1125.1.3',
        PatientName: 'ALIYEV^VALI',
        PatientID: '1042',
        AccessionNumber: '1042',
        Modality: 'US',
        Rows: 2,
        Columns: 2,
        SamplesPerPixel: 3,
        PhotometricInterpretation: 'RGB',
        PlanarConfiguration: 0,
        BitsAllocated: 8,
        BitsStored: 8,
        HighBit: 7,
        PixelRepresentation: 0,
        PixelData: [pixels.buffer],
        _vrMap: { PixelData: 'OB' },
      },
      TransferSyntax.ExplicitVRLittleEndian,
    );
    expect(await send(port, new requests.CStoreRequest(dataset))).toBe(Status.Success);
    expect(stored).toHaveLength(1);
    const elements = stored[0].dataset.getElements();
    expect(stored[0].callingAe).toBe('MYLAB');
    expect(String(elements.PatientID)).toBe('1042');
    const preview = dicomPreview(elements, stored[0].dataset.getTransferSyntaxUid());
    expect(preview?.ext).toBe('png');
  });

  it('Worklist so‘rovi hozircha qabul qilinmaydi — jurnalda yoziladi', async () => {
    const request = requests.CFindRequest.createWorklistFindRequest({ PatientName: '*' });
    await send(port, request).catch(() => -1);
    expect(events.some((e) => e.level === 'warn' && e.text.includes('Modality Worklist'))).toBe(true);
  });
});
