import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { AuthService } from '../auth/auth.service';
import { SessionEvents } from '../auth/session-events';
import type { Patch } from '../domain/api';
import type { Role, Staff } from '../domain/types';
import { ROLES } from '../clinic/dto/common.dto';
import { PatchBus } from '../store/patch-bus';
import { StoreService } from '../store/store.service';
import { patchFor, touchesRestricted } from '../store/visibility';

export const STAFF_ROOM = 'staff';

/** Parol almashtirilganda eski socket'lar shuncha kechikib uziladi: o'zgartirgan tab yangi token bilan qayta ulanib ulgursin. */
export const REVOKE_DELAY_MS = 1500;

/** setTimeout chegarasi (~24.8 kun) — token muddati 24 soat, baribir ehtiyot uchun. */
const MAX_TIMER_MS = 2 ** 31 - 1;

/** Rol xonasi: yopiq ro'yxatlarga tegadigan patch har rolga o'z ko'rinishida yuboriladi (`store/visibility.ts`). */
export const roleRoom = (role: Role) => `role:${role}`;

interface SocketData {
  staffId?: string;
  /** ulanishdagi token versiyasi — xodimning tokenlari bekor qilinganda (parol, nofaol) solishtiriladi */
  ver?: number;
  /** ulanishdagi rol — o'zgarsa ekran uziladi (qayta ulanib, yangi rolga mos snapshot oladi) */
  role?: Role;
}

/**
 * Socket.IO — faqat serverdan ekranlarga (buyruqlar REST orqali). Ulanishda `auth: { token }` — xodim tokeni.
 * Voqealar: `ready` ({ rev } — ulanganda), `patch` (Patch — har bir o'zgarishdan keyin, `rev` tartibida),
 * `auth_error` (token yaroqsiz, muddati tugagan, bekor qilingan yoki xodim nofaol — ulanish uziladi).
 * Qayta ulanganda brauzer snapshot'ni qaytadan oladi (uzilish paytidagi patch'lar yo'qolgan bo'lishi mumkin).
 */
@WebSocketGateway({ cors: { origin: true }, pingInterval: 10_000, pingTimeout: 10_000 })
export class RealtimeGateway implements OnGatewayConnection, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Realtime');
  private readonly unsubscribe: (() => void)[] = [];
  private readonly timers = new Set<NodeJS.Timeout>();

  @WebSocketServer()
  server?: Server;

  constructor(
    private readonly auth: AuthService,
    private readonly bus: PatchBus,
    private readonly store: StoreService,
    private readonly sessions: SessionEvents,
  ) {}

  onModuleInit() {
    this.unsubscribe.push(this.bus.subscribe((patch) => this.broadcast(patch)));
    this.unsubscribe.push(
      this.sessions.subscribe((staffId, version) => this.later(REVOKE_DELAY_MS, () => void this.kickStale(staffId, version))),
    );
  }

  onModuleDestroy() {
    for (const off of this.unsubscribe) off();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  /** Jest / to'xtatish jarayonini ushlab turmaydigan taymer. */
  private later(ms: number, fn: () => void): NodeJS.Timeout {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      fn();
    }, ms);
    timer.unref();
    this.timers.add(timer);
    return timer;
  }

  private reject(client: { emit(event: 'auth_error', payload: { code: string }): unknown; disconnect(close?: boolean): unknown }) {
    client.emit('auth_error', { code: 'unauthorized' });
    client.disconnect(true);
  }

  async handleConnection(client: Socket) {
    try {
      const token = (client.handshake.auth as { token?: unknown } | undefined)?.token;
      const auth = typeof token === 'string' ? await this.auth.verifySocket(token) : null;
      if (!auth) {
        this.reject(client);
        return;
      }
      const data = client.data as SocketData;
      data.staffId = auth.staff.id;
      data.ver = auth.ver;
      data.role = auth.staff.role;
      // token muddati tugaganda ekran ham uziladi (aks holda patch'lar kelaverardi)
      if (auth.expiresAt !== null) {
        const timer = this.later(Math.min(Math.max(0, auth.expiresAt - Date.now()), MAX_TIMER_MS), () => this.reject(client));
        client.once('disconnect', () => {
          clearTimeout(timer);
          this.timers.delete(timer);
        });
      }
      await client.join([STAFF_ROOM, roleRoom(auth.staff.role)]);
      // xonaga qo'shilgandan KEYIN joriy rev: bundan keyingi patch'lar xonaga keladi, oldingisi bo'lsa — brauzer
      // o'zidagi rev bilan solishtirib, snapshot'ni qaytadan oladi (ulanish oralig'ida patch yo'qolmasin)
      client.emit('ready', { rev: await this.store.rev() });
    } catch (error) {
      // baza vaqtincha javob bermadi — bu token xatosi emas: ulanish yopiladi, brauzer o'zi qayta ulanadi
      this.logger.warn(`socket ulanishi: ${(error as Error).message}`);
      client.conn.close();
    }
  }

  private broadcast(patch: Patch) {
    const server = this.server;
    if (!server) return;
    // yopiq ro'yxat (sklad harakatlari, xarajatlar) bo'lsa — har rol xonasiga o'z ko'rinishi; sinxron, shuning uchun
    // patch'lar tartibi saqlanadi (har socket aynan bitta rol xonasida)
    if (!touchesRestricted(patch)) server.to(STAFF_ROOM).emit('patch', patch);
    else for (const role of ROLES) server.to(roleRoom(role)).emit('patch', patchFor(patch, role));
    // nofaol qilingan xodimning ochiq ekranlari darhol uziladi; roli o'zgarganniki ham (boshqa ko'rinish kerak)
    const staff = (patch.upsert?.staff ?? []) as Staff[];
    const blocked = new Set(staff.filter((s) => !s.active).map((s) => s.id));
    const roles = new Map(staff.map((s) => [s.id, s.role]));
    if (blocked.size || roles.size)
      void this.kickWhere((data) => blocked.has(data.staffId ?? '') || (roles.has(data.staffId ?? '') && roles.get(data.staffId ?? '') !== data.role));
  }

  /** Xodimning tokenlari bekor qilindi (parol almashtirildi / tiklandi, nofaol qilindi): eski versiyali ekranlari uziladi. */
  private kickStale(staffId: string, version: number) {
    return this.kickWhere((data) => data.staffId === staffId && (data.ver ?? 0) < version);
  }

  private async kickWhere(match: (data: SocketData) => boolean): Promise<void> {
    const server = this.server;
    if (!server) return;
    try {
      const sockets = await server.in(STAFF_ROOM).fetchSockets();
      for (const s of sockets) if (match(s.data as SocketData)) this.reject(s);
    } catch (error) {
      this.logger.warn((error as Error).message);
    }
  }
}
