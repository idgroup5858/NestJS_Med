import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { Patch } from '../domain/api';

type Listener = (patch: Patch) => void;

/**
 * Patch'lar ekranlarga `rev` tartibida ketsin. Yozishlar bazada navbat bilan (qulf) bajariladi, lekin tranzaksiyadan
 * keyingi xabarlar ba'zan o'rin almashishi mumkin — ular shu yerda tartiblanadi. Oraliq 2 s ichida kelmasa (bo'lmasligi
 * kerak) — borlari yuboriladi, brauzer esa oraliqni ko'rib snapshot'ni qayta oladi.
 */
@Injectable()
export class PatchBus implements OnModuleDestroy {
  private readonly listeners = new Set<Listener>();
  private next: number | null = null;
  private readonly pending = new Map<number, Patch>();
  private timer: NodeJS.Timeout | null = null;

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publish(patch: Patch): void {
    if (patch.reload) {
      this.pending.clear();
      this.next = patch.rev + 1;
      this.emit(patch);
      return;
    }
    if (this.next === null || patch.rev <= this.next) {
      this.emit(patch);
      this.next = Math.max(this.next ?? 0, patch.rev + 1);
      this.flush();
      return;
    }
    this.pending.set(patch.rev, patch);
    this.timer ??= setTimeout(() => this.release(), 2000);
  }

  private flush(): void {
    while (this.next !== null && this.pending.has(this.next)) {
      const p = this.pending.get(this.next)!;
      this.pending.delete(this.next);
      this.emit(p);
      this.next += 1;
    }
    if (!this.pending.size && this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private release(): void {
    this.timer = null;
    const revs = [...this.pending.keys()].sort((a, b) => a - b);
    for (const rev of revs) {
      this.emit(this.pending.get(rev)!);
      this.next = rev + 1;
    }
    this.pending.clear();
  }

  private emit(patch: Patch): void {
    for (const listener of this.listeners) listener(patch);
  }

  onModuleDestroy() {
    if (this.timer) clearTimeout(this.timer);
  }
}
