import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { LocationSimulatorService } from './location-simulator.service';
import type {
  CreateLocationSimulatorSessionDto,
  UpdateLocationSimulatorSessionDto,
} from './location-simulator.types';

@Public()
@Controller('api/location-simulator')
export class LocationSimulatorController {
  constructor(private readonly locationSimulatorService: LocationSimulatorService) {}

  @Get('sessions')
  listSessions() {
    return {
      success: true,
      items: this.locationSimulatorService.listSessions(),
    };
  }

  @Post('sessions')
  createSession(@Body() body: CreateLocationSimulatorSessionDto = {}) {
    return {
      success: true,
      item: this.locationSimulatorService.createSession(body),
    };
  }

  @Get('sessions/:sessionId')
  getSession(@Param('sessionId') sessionId: string) {
    return {
      success: true,
      item: this.locationSimulatorService.getSession(sessionId),
    };
  }

  @Patch('sessions/:sessionId')
  updateSession(
    @Param('sessionId') sessionId: string,
    @Body() body: UpdateLocationSimulatorSessionDto = {},
  ) {
    return {
      success: true,
      item: this.locationSimulatorService.updateSession(sessionId, body),
    };
  }

  @Post('sessions/:sessionId/start')
  startSession(@Param('sessionId') sessionId: string) {
    return {
      success: true,
      item: this.locationSimulatorService.startSession(sessionId),
    };
  }

  @Post('sessions/:sessionId/stop')
  stopSession(@Param('sessionId') sessionId: string) {
    return {
      success: true,
      item: this.locationSimulatorService.stopSession(sessionId),
    };
  }

  @Delete('sessions/:sessionId')
  deleteSession(@Param('sessionId') sessionId: string) {
    return {
      success: true,
      item: this.locationSimulatorService.deleteSession(sessionId),
    };
  }
}
