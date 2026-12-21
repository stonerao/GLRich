import { Module } from '@nestjs/common';
import { TiandituController } from './tianditu.controller';

@Module({
  controllers: [TiandituController],
})
export class MapProxyModule {}
