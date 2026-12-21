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
  CreateCustomComponentDto,
  CreateReactMigrationDto,
  CustomComponentStateDto,
  ImportCustomComponentsDto,
  UpdateCustomComponentDto,
} from './dto/custom-component.dto';
import { CustomComponentsService } from './custom-components.service';

@Controller('api/custom-components')
@UseGuards(JwtAuthGuard)
export class CustomComponentsController {
  constructor(private readonly service: CustomComponentsService) {}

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
  @RequirePermission('customComponent:manage')
  async create(@Body() dto: CreateCustomComponentDto, @Request() req: any) {
    return ok(await this.service.create(dto, req.user));
  }

  @Post(':id/react-migration')
  @UseGuards(PermissionGuard)
  @RequirePermission('customComponent:manage')
  async createReactMigration(@Param('id') id: string, @Body() dto: CreateReactMigrationDto, @Request() req: any) {
    return ok(await this.service.createReactMigration(id, dto, req.user));
  }

  @Put(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('customComponent:manage')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomComponentDto,
    @Request() req: any,
  ) {
    return ok(await this.service.update(id, dto, req.user));
  }

  @Delete(':id')
  @UseGuards(PermissionGuard)
  @RequirePermission('customComponent:manage')
  async remove(@Param('id') id: string, @Request() req: any) {
    await this.service.remove(id, req.user);
    return ok(true);
  }

  @Post(':id/publish')
  @UseGuards(PermissionGuard)
  @RequirePermission('customComponent:manage')
  async publish(
    @Param('id') id: string,
    @Body() dto: CustomComponentStateDto,
    @Request() req: any,
  ) {
    return ok(await this.service.publish(id, req.user, dto?.expectedStateHash));
  }

  @Get(':id/versions')
  async versions(@Param('id') id: string) {
    return ok(await this.service.versions(id));
  }

  @Post(':id/rollback/:version')
  @UseGuards(PermissionGuard)
  @RequirePermission('customComponent:manage')
  async rollback(
    @Param('id') id: string,
    @Param('version') version: string,
    @Body() dto: CustomComponentStateDto,
    @Request() req: any,
  ) {
    return ok(
      await this.service.rollback(id, Number(version), req.user, dto?.expectedStateHash),
    );
  }

  @Post('import-local')
  @UseGuards(PermissionGuard)
  @RequirePermission('customComponent:manage')
  async importLocal(@Body() dto: ImportCustomComponentsDto, @Request() req: any) {
    return ok(await this.service.importLocal(dto, req.user));
  }
}
