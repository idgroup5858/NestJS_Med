import { timingSafeEqual } from 'node:crypto';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { posix } from 'node:path';

/**
 * Faqat fayl QABUL QILADIGAN kichik FTP server — EKG apparati (EDAN SE-601) chop etgandan keyin hisobotni (PDF) shu
 * yerga yuboradi. Apparatda: Server IP, FTP login / parol, FTP yo'li. Fayl yuklab olish (RETR) yo'q; papkalar
 * virtual (CWD / MKD har doim muvaffaqiyatli), fayllarni saqlash — `onFile` (chaqiruvchi). Passiv (PASV / EPSV) va
 * faol (PORT / EPRT) rejim — apparat qaysi birini ishlatishi noma'lum. Ma'lumot ulanishi faqat boshqaruv ulanishi
 * kelgan IP bilan (boshqa manzilga PORT — "FTP bounce" — rad etiladi).
 */

export interface FtpFile {
  /** fayl nomi (yo'lsiz) */
  name: string;
  /** FTP dagi to'liq virtual yo'l: `/ekg/123.pdf` */
  path: string;
  data: Buffer;
  /** uzatish oxirigacha bormadi (ulanish keskin uzildi) — fayl to'liq bo'lmasligi mumkin */
  incomplete: boolean;
  remote: string;
  user: string;
}

export interface FtpEvent {
  level: 'info' | 'warn' | 'error';
  text: string;
  remote?: string;
}

export interface FtpReceiverOptions {
  port: number;
  host?: string;
  user: string;
  /** joriy parol (admin yangilashi mumkin) */
  password: () => string;
  pasvMin: number;
  pasvMax: number;
  /** bitta fayl chegarasi */
  maxBytes: number;
  /** ruxsat etilgan IP (berilmasa — hamma) */
  allow?: (ip: string) => boolean;
  /** saqlangan fayl id si (keyin RNFR / RNTO uchun) */
  onFile: (file: FtpFile) => Promise<string>;
  onRename?: (id: string, name: string) => Promise<void>;
  onEvent: (event: FtpEvent) => void;
  /** testlar uchun qisqa vaqtlar */
  timeouts?: Partial<FtpTimeouts>;
}

interface FtpTimeouts {
  /** boshqaruv ulanishi jim tursa */
  idleMs: number;
  /** PASV / PORT dan keyin ma'lumot ulanishi kutiladi */
  dataConnectMs: number;
  /** uzatish paytida ma'lumot kelmasa */
  dataIdleMs: number;
  /** noto'g'ri paroldan keyin javob kechiktiriladi */
  loginDelayMs: number;
}

const DEFAULT_TIMEOUTS: FtpTimeouts = { idleMs: 5 * 60_000, dataConnectMs: 30_000, dataIdleMs: 60_000, loginDelayMs: 1000 };
const MAX_SESSIONS = 10;
const MAX_LINE = 2048;
const MAX_LOGIN_FAILURES = 3;

/** `::ffff:192.168.1.5` → `192.168.1.5` */
export function normalizeIp(address: string | undefined): string {
  if (!address) return '';
  return address.startsWith('::ffff:') ? address.slice(7) : address;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/** FTP virtual yo'li: joriy papkaga nisbatan, `..` bilan ildizdan chiqib bo'lmaydi. */
export function resolveFtpPath(cwd: string, arg: string): string {
  const raw = arg.replace(/\\/g, '/');
  const joined = raw.startsWith('/') ? raw : posix.join(cwd, raw);
  const normalized = posix.normalize(`/${joined}`);
  return normalized.length > 1 && normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
}

type Received = { data: Buffer; incomplete: boolean } | 'too_large';

/** Ma'lumot ulanishidan butun faylni o'qiydi (yoki chegaradan oshsa — to'xtatadi). */
function receive(socket: Socket, maxBytes: number, idleMs: number): Promise<Received> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    let ended = false;
    const finish = (value: Received) => {
      if (done) return;
      done = true;
      socket.removeAllListeners('data');
      socket.destroy();
      resolve(value);
    };
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) return finish('too_large');
      chunks.push(chunk);
    });
    socket.on('end', () => {
      ended = true;
      finish({ data: Buffer.concat(chunks), incomplete: false });
    });
    // keskin uzilish (RST) — kelgan qismi saqlanadi, "to'liq emas" belgisi bilan
    socket.on('error', () => undefined);
    socket.on('close', () => finish({ data: Buffer.concat(chunks), incomplete: !ended }));
    socket.setTimeout(idleMs, () => finish({ data: Buffer.concat(chunks), incomplete: true }));
  });
}

function send(socket: Socket, text: string): Promise<void> {
  return new Promise((resolve) => {
    socket.on('error', () => undefined);
    socket.end(text, () => resolve());
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export class FtpReceiver {
  private server?: Server;
  private readonly sessions = new Set<FtpSession>();
  private nextPassive: number;
  readonly timeouts: FtpTimeouts;

  constructor(readonly options: FtpReceiverOptions) {
    this.nextPassive = options.pasvMin;
    this.timeouts = { ...DEFAULT_TIMEOUTS, ...options.timeouts };
  }

  /** Tinglayotgan port (0 berilgan bo'lsa — tizim tanlagani). */
  get port(): number | undefined {
    const address = this.server?.address();
    return address && typeof address === 'object' ? address.port : undefined;
  }

  start(): Promise<void> {
    return new Promise((resolve, reject) => {
      const server = createServer((socket) => this.accept(socket));
      server.once('error', reject);
      server.listen(this.options.port, this.options.host, () => {
        server.off('error', reject);
        server.on('error', (error: Error) => this.options.onEvent({ level: 'error', text: `FTP: ${error.message}` }));
        this.server = server;
        resolve();
      });
    });
  }

  async stop(): Promise<void> {
    for (const session of this.sessions) session.destroy();
    this.sessions.clear();
    const server = this.server;
    this.server = undefined;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  /** Passiv rejim uchun diapazondagi bo'sh port. */
  async listenPassive(): Promise<Server> {
    const { pasvMin, pasvMax } = this.options;
    const total = Math.max(1, pasvMax - pasvMin + 1);
    let lastError: Error | undefined;
    for (let i = 0; i < total; i++) {
      const port = this.nextPassive;
      this.nextPassive = port >= pasvMax ? pasvMin : port + 1;
      const server = createServer();
      try {
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject);
          server.listen(port, this.options.host, () => {
            server.off('error', reject);
            resolve();
          });
        });
        server.on('error', () => undefined);
        return server;
      } catch (error) {
        lastError = error as Error;
        server.close();
      }
    }
    throw lastError ?? new Error('no passive port');
  }

  private accept(socket: Socket): void {
    const remote = normalizeIp(socket.remoteAddress);
    socket.on('error', () => undefined);
    if (this.options.allow && !this.options.allow(remote)) {
      this.options.onEvent({ level: 'warn', text: `FTP: ruxsat etilmagan IP dan ulanish rad etildi`, remote });
      socket.end('421 Access denied\r\n');
      return;
    }
    if (this.sessions.size >= MAX_SESSIONS) {
      socket.end('421 Too many connections\r\n');
      return;
    }
    const session = new FtpSession(this, socket, remote);
    this.sessions.add(session);
    socket.on('close', () => {
      session.destroy();
      this.sessions.delete(session);
    });
    this.options.onEvent({ level: 'info', text: 'FTP: apparat ulandi', remote });
    session.greet();
  }
}

/** Bitta boshqaruv ulanishi (apparatning bitta FTP sessiyasi). */
class FtpSession {
  private buffer = '';
  private user = '';
  private authed = false;
  private failures = 0;
  private cwd = '/';
  private passive?: { server: Server; socket: Promise<Socket> };
  private active?: { host: string; port: number };
  private renameFrom?: string;
  private closed = false;
  private queue: Promise<void> = Promise.resolve();
  /** shu sessiyada yuklangan fayllar: yo'l → id va hajm (SIZE, LIST, RNFR uchun) */
  private readonly files = new Map<string, { id: string; size: number }>();
  private readonly unknown = new Set<string>();

  constructor(
    private readonly owner: FtpReceiver,
    private readonly socket: Socket,
    private readonly remote: string,
  ) {
    socket.setEncoding('utf8');
    socket.setTimeout(owner.timeouts.idleMs, () => {
      this.reply(421, 'Timeout');
      socket.end();
    });
    socket.on('data', (chunk: string) => this.onData(chunk));
  }

  greet(): void {
    this.reply(220, 'Vita Med FTP ready');
  }

  destroy(): void {
    if (this.closed) return;
    this.closed = true;
    this.closePassive();
    this.socket.destroy();
  }

  private event(level: FtpEvent['level'], text: string): void {
    this.owner.options.onEvent({ level, text, remote: this.remote });
  }

  private reply(code: number, text: string): void {
    if (this.closed || this.socket.destroyed || this.socket.writableEnded) return;
    this.socket.write(`${code} ${text}\r\n`);
  }

  private onData(chunk: string): void {
    this.buffer += chunk;
    if (this.buffer.length > MAX_LINE && !this.buffer.includes('\n')) {
      this.reply(500, 'Line too long');
      this.socket.end();
      return;
    }
    let index: number;
    while ((index = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, index).replace(/\r$/, '');
      this.buffer = this.buffer.slice(index + 1);
      if (!line.trim()) continue;
      this.queue = this.queue.then(() => this.handle(line)).catch((error: unknown) => {
        this.event('error', `FTP: ${(error as Error).message}`);
        this.reply(451, 'Local error');
      });
    }
  }

  private closePassive(): void {
    if (!this.passive) return;
    this.passive.server.close();
    this.passive = undefined;
  }

  /** PASV / EPSV: yangi passiv port, unga faqat shu apparat ulanadi. */
  private async enterPassive(): Promise<number> {
    this.closePassive();
    this.active = undefined;
    const server = await this.owner.listenPassive();
    const socket = new Promise<Socket>((resolve, reject) => {
      server.on('connection', (data: Socket) => {
        data.on('error', () => undefined);
        if (normalizeIp(data.remoteAddress) !== this.remote) {
          data.destroy();
          return;
        }
        server.close();
        resolve(data);
      });
      server.on('close', () => reject(new Error('passive closed')));
    });
    socket.catch(() => undefined);
    this.passive = { server, socket };
    const address = server.address();
    return address && typeof address === 'object' ? address.port : 0;
  }

  /** Ma'lumot ulanishi: passiv — apparat ulanishini kutadi, faol — o'zi ulanadi. */
  private async dataSocket(): Promise<Socket> {
    const { dataConnectMs } = this.owner.timeouts;
    if (this.passive) {
      const passive = this.passive;
      this.passive = undefined;
      try {
        return await withTimeout(passive.socket, dataConnectMs);
      } finally {
        passive.server.close();
      }
    }
    if (this.active) {
      const { host, port } = this.active;
      this.active = undefined;
      return withTimeout(
        new Promise<Socket>((resolve, reject) => {
          const socket = connect({ host, port }, () => {
            socket.off('error', reject);
            socket.on('error', () => undefined);
            resolve(socket);
          });
          socket.once('error', reject);
        }),
        dataConnectMs,
      );
    }
    throw new Error('no data connection');
  }

  private async handle(line: string): Promise<void> {
    if (this.closed) return;
    const space = line.indexOf(' ');
    const command = (space < 0 ? line : line.slice(0, space)).toUpperCase();
    const arg = space < 0 ? '' : line.slice(space + 1).trim();

    // kirishdan oldin ruxsat etilganlar
    switch (command) {
      case 'USER':
        this.user = arg;
        this.authed = false;
        return this.reply(331, 'Password required');
      case 'PASS':
        return this.login(arg);
      case 'QUIT':
        this.reply(221, 'Bye');
        this.socket.end();
        return;
      case 'SYST':
        return this.reply(215, 'UNIX Type: L8');
      case 'FEAT':
        this.socket.write('211-Features:\r\n PASV\r\n EPSV\r\n SIZE\r\n UTF8\r\n211 End\r\n');
        return;
      case 'OPTS':
        return this.reply(200, 'OK');
      case 'NOOP':
        return this.reply(200, 'OK');
      case 'AUTH':
        return this.reply(502, 'TLS not supported');
      case 'HELP':
        return this.reply(214, 'OK');
    }
    if (!this.authed) return this.reply(530, 'Not logged in');

    switch (command) {
      case 'PWD':
      case 'XPWD':
        return this.reply(257, `"${this.cwd}" is the current directory`);
      case 'CWD':
      case 'XCWD':
        this.cwd = resolveFtpPath(this.cwd, arg || '/');
        return this.reply(250, 'OK');
      case 'CDUP':
      case 'XCUP':
        this.cwd = resolveFtpPath(this.cwd, '..');
        return this.reply(250, 'OK');
      case 'MKD':
      case 'XMKD':
        return this.reply(257, `"${resolveFtpPath(this.cwd, arg)}" created`);
      case 'RMD':
      case 'XRMD':
      case 'DELE':
        return this.reply(250, 'OK');
      case 'TYPE':
      case 'MODE':
      case 'STRU':
        return this.reply(200, 'OK');
      case 'ALLO':
      case 'SITE':
        return this.reply(202, 'OK');
      case 'REST':
        // qayta davom ettirish yo'q: fayl har doim boshidan
        return arg === '0' ? this.reply(350, 'Restarting at 0') : this.reply(504, 'Resume not supported');
      case 'STAT':
        return this.reply(211, 'OK');
      case 'ABOR':
        this.closePassive();
        return this.reply(226, 'OK');
      case 'PASV': {
        const port = await this.enterPassive();
        const local = normalizeIp(this.socket.localAddress);
        const ip = IPV4.test(local) ? local : '127.0.0.1';
        return this.reply(227, `Entering Passive Mode (${ip.split('.').join(',')},${port >> 8},${port & 255})`);
      }
      case 'EPSV': {
        if (arg.toUpperCase() === 'ALL') return this.reply(200, 'OK');
        const port = await this.enterPassive();
        return this.reply(229, `Entering Extended Passive Mode (|||${port}|)`);
      }
      case 'PORT':
        return this.port(arg);
      case 'EPRT':
        return this.eprt(arg);
      case 'STOR':
      case 'STOU':
      case 'APPE':
        return this.store(command, arg);
      case 'LIST':
      case 'NLST':
      case 'MLSD':
        return this.list(command);
      case 'SIZE': {
        const file = this.files.get(resolveFtpPath(this.cwd, arg));
        return file ? this.reply(213, String(file.size)) : this.reply(550, 'Not found');
      }
      case 'RETR':
      case 'MDTM':
        return this.reply(550, 'Not available');
      case 'RNFR':
        this.renameFrom = resolveFtpPath(this.cwd, arg);
        return this.reply(350, 'Ready');
      case 'RNTO':
        return this.rename(arg);
    }
    if (!this.unknown.has(command)) {
      this.unknown.add(command);
      this.event('warn', `FTP: noma'lum buyruq ${command}`);
    }
    this.reply(502, 'Command not implemented');
  }

  private async login(password: string): Promise<void> {
    const options = this.owner.options;
    const expected = options.password();
    // parol o'rnatilmagan bo'lsa — hech kim kira olmaydi
    if (expected && sameSecret(this.user, options.user) && sameSecret(password, expected)) {
      this.authed = true;
      this.failures = 0;
      this.event('info', `FTP: kirildi (${this.user})`);
      return this.reply(230, 'Logged in');
    }
    this.failures += 1;
    this.event('warn', `FTP: login yoki parol noto'g'ri (login: «${this.user}»)`);
    await new Promise((resolve) => setTimeout(resolve, this.owner.timeouts.loginDelayMs));
    this.reply(530, 'Login incorrect');
    if (this.failures >= MAX_LOGIN_FAILURES) this.socket.end();
  }

  private port(arg: string): void {
    const parts = arg.split(',').map((x) => Number(x.trim()));
    if (parts.length !== 6 || parts.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return this.reply(501, 'Bad PORT');
    const host = parts.slice(0, 4).join('.');
    const port = parts[4] * 256 + parts[5];
    this.setActive(host, port);
  }

  private eprt(arg: string): void {
    // |1|192.168.1.5|50001|
    const delimiter = arg.charAt(0);
    const [, proto, host, port] = arg.split(delimiter);
    if (proto !== '1' || !IPV4.test(host ?? '') || !Number.isInteger(Number(port))) return this.reply(522, 'Use IPv4');
    this.setActive(host, Number(port));
  }

  private setActive(host: string, port: number): void {
    if (host !== this.remote) {
      this.event('warn', `FTP: boshqa manzilga PORT (${host}) — rad etildi`);
      return this.reply(500, 'PORT to another host not allowed');
    }
    if (port < 1 || port > 65535) return this.reply(501, 'Bad port');
    this.closePassive();
    this.active = { host, port };
    this.reply(200, 'PORT command successful');
  }

  private async store(command: string, arg: string): Promise<void> {
    if (!arg && command !== 'STOU') return this.reply(501, 'File name required');
    const path = resolveFtpPath(this.cwd, arg || `upload-${Date.now()}`);
    let data: Socket;
    try {
      data = await this.dataSocket();
    } catch {
      this.event('warn', `FTP: ma'lumot ulanishi ochilmadi (${posix.basename(path)}) — firewall'da passiv portlarni oching`);
      return this.reply(425, "Can't open data connection");
    }
    this.reply(150, 'Opening data connection');
    const options = this.owner.options;
    const received = await receive(data, options.maxBytes, this.owner.timeouts.dataIdleMs);
    if (received === 'too_large') {
      this.event('warn', `FTP: fayl juda katta (${posix.basename(path)}) — rad etildi`);
      return this.reply(552, 'File too large');
    }
    const id = await options.onFile({
      name: posix.basename(path),
      path,
      data: received.data,
      incomplete: received.incomplete,
      remote: this.remote,
      user: this.user,
    });
    this.files.set(path, { id, size: received.data.length });
    this.reply(226, 'Transfer complete');
  }

  private async list(command: string): Promise<void> {
    let data: Socket;
    try {
      data = await this.dataSocket();
    } catch {
      return this.reply(425, "Can't open data connection");
    }
    this.reply(150, 'Here comes the listing');
    const inDir = [...this.files].filter(([path]) => posix.dirname(path) === this.cwd);
    const lines = inDir.map(([path, file]) =>
      command === 'NLST'
        ? posix.basename(path)
        : command === 'MLSD'
          ? `type=file;size=${file.size}; ${posix.basename(path)}`
          : `-rw-r--r-- 1 ftp ftp ${file.size} Jan 01 00:00 ${posix.basename(path)}`,
    );
    await send(data, lines.map((l) => `${l}\r\n`).join(''));
    this.reply(226, 'Transfer complete');
  }

  private async rename(arg: string): Promise<void> {
    const from = this.renameFrom;
    this.renameFrom = undefined;
    if (!from) return this.reply(503, 'RNFR required');
    const to = resolveFtpPath(this.cwd, arg);
    const file = this.files.get(from);
    if (file) {
      this.files.delete(from);
      this.files.set(to, file);
      await this.owner.options.onRename?.(file.id, posix.basename(to));
    }
    this.reply(250, 'Renamed');
  }
}
