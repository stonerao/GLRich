import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { DataAccessService } from '../data-access.service';
import { CreateHttpSourceDto, SourceAuthDto, UpdateHttpSourceDto } from './dto';
import { HttpSourceService } from './service';

@Controller(['api/data-access/http-source', 'w3d-api/data-access/http-source'])
@UseGuards(JwtAuthGuard)
export class HttpSourceController {
  constructor(
    private readonly sources: HttpSourceService,
    private readonly access: DataAccessService,
  ) {}
  @Get() list(@Req() req: any) {
    return this.sources.list(req.user);
  }
  @Post()
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  create(@Body() dto: CreateHttpSourceDto, @Req() req: any) {
    return this.sources.create(dto, req.user);
  }
  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateHttpSourceDto,
    @Req() req: any,
  ) {
    return this.sources.update(id, dto, req.user);
  }
  @Get(':id/dependencies') dependencies(
    @Param('id') id: string,
    @Req() req: any,
  ) {
    return this.sources.dependencies(id, req.user);
  }
  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  remove(@Param('id') id: string, @Req() req: any) {
    return this.sources.remove(id, req.user);
  }
  @Get(':id/auth') auth(@Param('id') id: string, @Req() req: any) {
    return this.sources.getAuth(id, req.user);
  }
  @Put(':id/auth')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  saveAuth(
    @Param('id') id: string,
    @Body() dto: SourceAuthDto,
    @Req() req: any,
  ) {
    return this.access.saveHttpSourceAuth(id, dto, req.user);
  }
  @Post(':id/auth/test')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  test(@Param('id') id: string, @Body() dto: SourceAuthDto, @Req() req: any) {
    return this.access.testHttpSourceAuth(id, dto, req.user);
  }
}
