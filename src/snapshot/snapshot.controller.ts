import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '../auth/decorators';
import type { SnapshotResponse } from '../domain/api';
import type { Staff } from '../domain/types';
import { StoreService } from '../store/store.service';

@Controller('snapshot')
export class SnapshotController {
  constructor(private readonly store: StoreService) {}

  /**
   * Butun holat (`Db`, parollarsiz) va `rev` — brauzer kirgandan keyin va qayta ulanganda oladi. Rolga yopiq ro'yxatlar
   * (sklad harakatlari, xarajatlar — `store/visibility.ts`) — bo'sh.
   */
  @Get()
  snapshot(@CurrentUser() me: Staff): Promise<SnapshotResponse> {
    return this.store.snapshot(me.role);
  }
}
