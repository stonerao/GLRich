import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { DataAccessShareService } from './data-access-share.service';
import {
  CreateSourceShareDto,
  SetSourceShareStatusDto,
} from './dto/source-share.dto';

@ApiTags('数据接入-接入分享')
@Controller(['api/data-access/access', 'w3d-api/data-access/access'])
@UseGuards(JwtAuthGuard)
export class DataAccessShareController {
  constructor(private readonly shares: DataAccessShareService) {}
  @Get(':sourceId/shares') list(
    @Param('sourceId') sourceId: string,
    @Req() req: any,
  ) {
    return this.shares.list(sourceId, req.user);
  }
  @Get(':sourceId/shares/targets') targets(
    @Param('sourceId') sourceId: string,
    @Req() req: any,
  ) {
    return this.shares.targets(sourceId, req.user);
  }
  @Post(':sourceId/shares') add(
    @Param('sourceId') sourceId: string,
    @Body() dto: CreateSourceShareDto,
    @Req() req: any,
  ) {
    return this.shares.add(sourceId, dto, req.user);
  }
  @Patch(':sourceId/shares/:id')
  @HttpCode(HttpStatus.OK)
  setStatus(
    @Param('sourceId') sourceId: string,
    @Param('id') id: string,
    @Body() dto: SetSourceShareStatusDto,
    @Req() req: any,
  ) {
    return this.shares.setStatus(sourceId, id, dto.status, req.user);
  }
  @Delete(':sourceId/shares/:id') remove(
    @Param('sourceId') sourceId: string,
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.shares.remove(sourceId, id, req.user);
  }
}
