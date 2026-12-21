import { Module } from '@nestjs/common';
import { LocationSimulatorController } from './location-simulator.controller';
import { LocationSimulatorService } from './location-simulator.service';
import { LocationSimulatorWsService } from './location-simulator-ws.service';

@Module({
  controllers: [LocationSimulatorController],
  providers: [LocationSimulatorService, LocationSimulatorWsService],
  exports: [LocationSimulatorService, LocationSimulatorWsService],
})
export class LocationSimulatorModule {}
