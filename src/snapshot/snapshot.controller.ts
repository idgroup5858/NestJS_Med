import { Controller, Get } from '@nestjs/common';
import type { SnapshotResponse } from '../domain/api';
import { StoreService } from '../store/store.service';

@Controller('snapshot')
export class SnapshotController {
  constructor(private readonly store: StoreService) {}

  /** Butun holat (`Db`, parollarsiz) va `rev` — brauzer kirgandan keyin va qayta ulanganda oladi. */
  @Get()
  snapshot(): Promise<SnapshotResponse> {
    return this.store.snapshot();
  }
}
