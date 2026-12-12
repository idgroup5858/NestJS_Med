import { Global, Module } from '@nestjs/common';
import { PatchBus } from './patch-bus';
import { StoreService } from './store.service';

@Global()
@Module({
  providers: [StoreService, PatchBus],
  exports: [StoreService, PatchBus],
})
export class StoreModule {}
