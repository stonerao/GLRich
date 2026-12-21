import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { MockDataService } from './mock-data.service';

@Public()
@Controller('api/mock-data')
export class MockDataController {
  constructor(private readonly mockDataService: MockDataService) {}

  @Get('scenarios')
  listScenarios() {
    return {
      success: true,
      items: this.mockDataService.listScenarios(),
    };
  }

  @Get('scenarios/:scenarioId/snapshot')
  getSnapshot(
    @Param('scenarioId') scenarioId: string,
    @Query('limit') limit?: string,
  ) {
    return {
      success: true,
      ...this.mockDataService.createSnapshot(scenarioId, {
        limit: limit ? Number(limit) : undefined,
      }),
    };
  }

  @Post('scenarios/:scenarioId/query')
  postQuery(
    @Param('scenarioId') scenarioId: string,
    @Body()
    body?: {
      limit?: number;
      page?: number;
      pageSize?: number;
      intervalMs?: number;
    },
  ) {
    return {
      success: true,
      ...this.mockDataService.queryScenario(scenarioId, body || {}),
    };
  }
}
