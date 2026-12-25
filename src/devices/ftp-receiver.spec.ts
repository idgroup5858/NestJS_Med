import { connect, createServer, type Socket } from 'node:net';
import { FtpReceiver, resolveFtpPath, type FtpEvent, type FtpFile } from './ftp-receiver';

/** Sinov FTP mijozi (EKG apparati o'rnida): javoblarni qatorma-qator o'qiydi (ko'p qatorli `211-` ham). */
class Client {
  private buffer = '';
  private readonly lines: string[] = [];
  private waiters: (() => void)[] = [];

  private constructor(readonly socket: Socket) {
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf('\r\n')) >= 0) {
        this.lines.push(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 2);
      }
      const waiters = this.waiters;
      this.waiters = [];
      waiters.forEach((w) => w());
    });
  }

  static open(port: number): Promise<Client> {
    return new Promise((resolve, reject) => {
      const socket = connect({ host: '127.0.0.1', port }, () => resolve(new Client(socket)));
      socket.once('error', reject);
    });
  }

  private async line(): Promise<string> {
    while (!this.lines.length) await new Promise<void>((r) => this.waiters.push(r));
    return this.lines.shift()!;
  }

  async reply(): Promise<{ code: number; text: string }> {
    let line = await this.line();
    const code = Number(line.slice(0, 3));
    if (line[3] === '-') while (!line.startsWith(`${code} `)) line = await this.line();
    return { code, text: line.slice(4) };
  }

  async cmd(line: string): Promise<{ code: number; text: string }> {
    this.socket.write(`${line}\r\n`);
    return this.reply();
  }

  close(): void {
    this.socket.destroy();
  }
}

function connectData(port: number): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect({ host: '127.0.0.1', port }, () => resolve(socket));
    socket.once('error', reject);
  });
}

describe('FTP qabul qiluvchi (EKG)', () => {
  const pasvMin = 40000 + Math.floor(Math.random() * 20000);
  let receiver: FtpReceiver;
  let port: number;
  const files: FtpFile[] = [];
  const events: FtpEvent[] = [];
  const renamed: [string, string][] = [];
  const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200_000, 7), Buffer.from('\n%%EOF\n')]);

  beforeAll(async () => {
    receiver = new FtpReceiver({
      port: 0,
      user: 'ekg',
      password: () => 'abc123',
      pasvMin,
      pasvMax: pasvMin + 5,
      maxBytes: 1_000_000,
      onFile: async (file) => {
        files.push(file);
        return `id${files.length}`;
      },
      onRename: async (id, name) => {
        renamed.push([id, name]);
      },
      onEvent: (e) => events.push(e),
      timeouts: { loginDelayMs: 10, dataConnectMs: 2000 },
    });
    await receiver.start();
    port = receiver.port!;
  });

  afterAll(() => receiver.stop());

  beforeEach(() => {
    files.length = 0;
    renamed.length = 0;
  });

  async function login(): Promise<Client> {
    const c = await Client.open(port);
    expect((await c.reply()).code).toBe(220);
    expect((await c.cmd('USER ekg')).code).toBe(331);
    expect((await c.cmd('PASS abc123')).code).toBe(230);
    return c;
  }

  it('passiv rejimda faylni qabul qiladi (PASV + STOR)', async () => {
    const c = await login();
    expect((await c.cmd('CWD ekg')).code).toBe(250);
    expect(await c.cmd('PWD')).toEqual({ code: 257, text: '"/ekg" is the current directory' });
    expect((await c.cmd('TYPE I')).code).toBe(200);
    const pasv = await c.cmd('PASV');
    expect(pasv.code).toBe(227);
    const [h1, h2, h3, h4, p1, p2] = /\((\d+),(\d+),(\d+),(\d+),(\d+),(\d+)\)/.exec(pasv.text)!.slice(1).map(Number);
    expect([h1, h2, h3, h4].join('.')).toBe('127.0.0.1');
    const data = await connectData(p1 * 256 + p2);
    c.socket.write('STOR 0001_test.pdf\r\n');
    expect((await c.reply()).code).toBe(150);
    data.end(PDF);
    expect((await c.reply()).code).toBe(226);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ name: '0001_test.pdf', path: '/ekg/0001_test.pdf', incomplete: false, remote: '127.0.0.1', user: 'ekg' });
    expect(files[0].data.equals(PDF)).toBe(true);
    // yuklangandan keyin tekshirish (ba'zi apparatlar shunday qiladi)
    expect(await c.cmd('SIZE 0001_test.pdf')).toEqual({ code: 213, text: String(PDF.length) });
    expect((await c.cmd('RNFR 0001_test.pdf')).code).toBe(350);
    expect((await c.cmd('RNTO final.pdf')).code).toBe(250);
    expect(renamed).toEqual([['id1', 'final.pdf']]);
    expect((await c.cmd('QUIT')).code).toBe(221);
    c.close();
  });

  it('faol rejimda ham qabul qiladi (PORT + STOR)', async () => {
    const c = await login();
    const listener = createServer((data) => data.end(Buffer.from('%PDF-active')));
    await new Promise<void>((r) => listener.listen(0, '127.0.0.1', () => r()));
    const address = listener.address();
    const dataPort = typeof address === 'object' && address ? address.port : 0;
    expect((await c.cmd(`PORT 127,0,0,1,${dataPort >> 8},${dataPort & 255}`)).code).toBe(200);
    c.socket.write('STOR active.pdf\r\n');
    expect((await c.reply()).code).toBe(150);
    expect((await c.reply()).code).toBe(226);
    expect(files.map((f) => f.data.toString())).toEqual(['%PDF-active']);
    listener.close();
    c.close();
  });

  it('boshqa manzilga PORT rad etiladi (FTP bounce)', async () => {
    const c = await login();
    expect((await c.cmd('PORT 10,0,0,9,200,1')).code).toBe(500);
    c.close();
  });

  it("noto'g'ri parol — kirmaydi, fayl qabul qilinmaydi", async () => {
    const c = await Client.open(port);
    await c.reply();
    await c.cmd('USER ekg');
    expect((await c.cmd('PASS wrong')).code).toBe(530);
    expect((await c.cmd('PASV')).code).toBe(530);
    expect(files).toHaveLength(0);
    expect(events.some((e) => e.level === 'warn' && e.text.includes("noto'g'ri"))).toBe(true);
    c.close();
  });

  it('juda katta fayl rad etiladi', async () => {
    const c = await login();
    const pasv = await c.cmd('EPSV');
    expect(pasv.code).toBe(229);
    const dataPort = Number(/\|\|\|(\d+)\|/.exec(pasv.text)![1]);
    const data = await connectData(dataPort);
    data.on('error', () => undefined);
    c.socket.write('STOR big.pdf\r\n');
    expect((await c.reply()).code).toBe(150);
    data.write(Buffer.alloc(1_100_000));
    expect((await c.reply()).code).toBe(552);
    expect(files).toHaveLength(0);
    c.close();
  });

  it('FTP yo‘li: nisbiy, mutlaq va ildizdan chiqib bo‘lmaydi', () => {
    expect(resolveFtpPath('/', 'ekg')).toBe('/ekg');
    expect(resolveFtpPath('/ekg', 'a.pdf')).toBe('/ekg/a.pdf');
    expect(resolveFtpPath('/ekg', '/x/b.pdf')).toBe('/x/b.pdf');
    expect(resolveFtpPath('/ekg', '../../../etc/passwd')).toBe('/etc/passwd');
    expect(resolveFtpPath('/', '..\\..\\win.ini')).toBe('/win.ini');
    expect(resolveFtpPath('/ekg/', '..')).toBe('/');
  });
});
