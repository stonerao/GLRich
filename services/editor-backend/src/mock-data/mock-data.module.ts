import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MockDataController } from './mock-data.controller';
import { MockDataMqttService } from './mock-data-mqtt.service';
import { MockDataService } from './mock-data.service';
import { MockDataWsService } from './mock-data-ws.service';

@Module({
  imports: [ConfigModule],
  controllers: [MockDataController],
  providers: [MockDataService, MockDataWsService, MockDataMqttService],
  exports: [MockDataService, MockDataWsService, MockDataMqttService],
})
export class MockDataModule {}
