import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsObject, IsOptional } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DataAccessService } from './data-access.service';

class ExecuteReceivedAccessDto {
  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

@ApiTags('数据接入-收到的分享')
@Controller(['api/data-access/shared', 'w3d-api/data-access/shared'])
@UseGuards(JwtAuthGuard)
export class DataAccessReceivedController {
  constructor(private readonly access: DataAccessService) {}

  @Get('received')
  list(@Req() req: any) {
    return this.access.listReceived(req.user);
  }

  @Post(':id/execute')
  @HttpCode(HttpStatus.OK)
  async execute(
    @Param('id') id: string,
    @Body() dto: ExecuteReceivedAccessDto,
    @Req() req: any,
  ) {
    return {
      data: await this.access.executeReceived(id, dto?.params || {}, req.user),
    };
  }
}
