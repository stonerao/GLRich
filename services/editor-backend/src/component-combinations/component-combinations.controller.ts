import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../common/guards/permission.guard';
import { ok } from '../api-compat/api-response';
import {
  CombinationRevisionDto,
  CreateComponentCombinationDto,
  ImportComponentCombinationsDto,
  UpdateComponentCombinationDto,
} from './dto/component-combination.dto';
import { ComponentCombinationsService } from './component-combinations.service';

@Controller('api/component-combinations')
@UseGuards(JwtAuthGuard)
export class ComponentCombinationsController {
  constructor(private readonly service: ComponentCombinationsService) {}

  @Get()
  async findAll(
    @Query('status') status?: string,
    @Query('keyword') keyword?: string,
  ) {
    return ok(await this.service.findAll({ status, keyword }));
  }

  @Get('published')
  async findPublished() {
    return ok(await this.service.findPublished());
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return ok(await this.service.findOne(id));
  }

  @Post()
  @UseGuards(PermissionGuard)
  @RequirePermission('componentCombination:manage')
  async create(@Body() dto: CreateComponentCombinationDto, @Request() req: any) {
    return ok(await this.service.create(dto, req.user));
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('componentCombination:manage')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateComponentCombinationDto,
    @Request() req: any,
  ) {
    return ok(await this.service.update(id, dto, req.user));
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('componentCombination:manage')
  async remove(@Param('id') id: string, @Request() req: any) {
    await this.service.remove(id, req.user);
    return ok(true);
  }

  @Post(':id/publish')
  @UseGuards(PermissionGuard)
  @RequirePermission('componentCombination:manage')
  async publish(@Param('id') id: string, @Request() req: any, @Body() dto?: CombinationRevisionDto) {
    return ok(await this.service.publish(id, req.user, dto?.expectedRevisionToken));
  }

  @Get(':id/versions')
  async versions(@Param('id') id: string) {
    return ok(await this.service.versions(id));
  }

  @Post(':id/rollback/:version')
  @UseGuards(PermissionGuard)
  @RequirePermission('componentCombination:manage')
  async rollback(
    @Param('id') id: string,
    @Param('version') version: string,
    @Request() req: any,
    @Body() dto?: CombinationRevisionDto,
  ) {
    return ok(await this.service.rollback(id, Number(version), req.user, dto?.expectedRevisionToken));
  }

  @Post('import-local')
  @UseGuards(PermissionGuard)
  @RequirePermission('componentCombination:manage')
  async importLocal(@Body() dto: ImportComponentCombinationsDto, @Request() req: any) {
    return ok(await this.service.importLocal(dto, req.user));
  }
}
