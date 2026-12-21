import { Module } from '@nestjs/common';
import { LegacyAdapterService } from './legacy-adapter.service';

@Module({
  providers: [LegacyAdapterService],
  exports: [LegacyAdapterService],
})
export class LegacyAdapterModule {}
