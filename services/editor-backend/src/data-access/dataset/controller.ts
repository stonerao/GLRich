import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Allow, IsArray, IsInt, IsObject, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { Public } from '../../auth/decorators/public.decorator';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PermissionGuard } from '../../common/guards/permission.guard';
import { DataAccessService } from '../data-access.service';
import type { DataAccessUserContext } from '../db-source.service';
import { EditableDatasetService } from './service';
import { executeDataBlueprint, validateDataBlueprints } from '../blueprint';

type UserRequest = { user: DataAccessUserContext };

class RunAccessDto {
  @IsOptional()
  @IsUUID()
  accessId?: string;

  @IsObject()
  configuration: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

class PreviewNodeDto extends RunAccessDto {
  @IsString()
  @MaxLength(100)
  nodeId: string;
}

class PreviewBlueprintDto {
  @IsObject()
  program: Record<string, unknown>;

  @Allow()
  input?: unknown;
}

class RefreshDatasetDto {
  @IsString()
  @MaxLength(255)
  primaryKey: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

class UpdateDatasetDto {
  @IsInt()
  @Min(1)
  revision: number;

  @IsArray()
  rows: unknown[];
}

@Controller('api/data-access')
@UseGuards(JwtAuthGuard)
export class EditableDatasetController {
  constructor(
    private readonly access: DataAccessService,
    private readonly dataset: EditableDatasetService,
  ) {}

  @Post('dataset/run')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  run(@Req() request: UserRequest, @Body() body: RunAccessDto) {
    return this.access.runAccessDraft(body, request.user);
  }

  @Post('dataset/preview-blueprint')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  previewBlueprint(@Body() body: PreviewBlueprintDto) {
    const { programs } = validateDataBlueprints({ programs: [body.program] });
    return executeDataBlueprint(programs[0], body.input, true);
  }

  @Post('dataset/preview-node')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  previewNode(@Req() request: UserRequest, @Body() body: PreviewNodeDto) {
    return this.access.previewDatasetNode(body, request.user);
  }

  @Get(':id/dataset')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async read(@Param('id', ParseUUIDPipe) id: string, @Req() request: UserRequest) {
    const access = await this.access.findById(id, request.user);
    const snapshot = this.dataset.describe(await this.dataset.read(id));
    return { snapshot, result: snapshot ? this.access.datasetResult(access, snapshot.rows) : null };
  }

  @Post(':id/dataset/refresh')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  refresh(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: UserRequest,
    @Body() body: RefreshDatasetDto,
  ) {
    return this.access.refreshDataset(id, body.primaryKey, body.params || {}, request.user);
  }

  @Put(':id/dataset')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async save(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: UserRequest,
    @Body() body: UpdateDatasetDto,
  ) {
    await this.access.findById(id, request.user);
    return this.dataset.save(id, body);
  }

  @Get(':id/webhooks/:nodeId')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async webhook(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('nodeId') nodeId: string,
    @Req() request: UserRequest,
  ) {
    return this.dataset.webhook(await this.access.findById(id, request.user), nodeId);
  }

  @Post(':id/webhooks/:nodeId/token')
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async rotateToken(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('nodeId') nodeId: string,
    @Req() request: UserRequest,
  ) {
    await this.access.findById(id, request.user);
    return this.dataset.rotateWebhook(id, nodeId);
  }

  @Public()
  @Post(':id/webhooks/:nodeId/events')
  @HttpCode(200)
  receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('nodeId') nodeId: string,
    @Headers('authorization') auth: string | undefined,
    @Headers('idempotency-key') delivery: string | undefined,
    @Body() payload: unknown,
  ) {
    return this.dataset.receive(id, nodeId, auth, delivery, payload);
  }
}
