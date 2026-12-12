import { Injectable } from '@nestjs/common';

type Listener = (staffId: string, version: number) => void;

/**
 * Xodimning eski tokenlari bekor qilindi (parol almashtirildi yoki tiklandi, xodim nofaol qilindi): `version` dan
 * kichik versiyali tokenlar endi ishlamaydi. Realtime gateway shu xodimning ochiq socket'larini uzadi.
 */
@Injectable()
export class SessionEvents {
  private readonly listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  revoked(staffId: string, version: number): void {
    for (const listener of this.listeners) listener(staffId, version);
  }
}
