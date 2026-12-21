import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionGuard } from '../common/guards/permission.guard';
import { RequirePermission } from '../common/decorators/require-permission.decorator';
import type { DataAccessUserContext } from '../data-access/db-source.service';
import { DataModelService } from './service';
import { ModelSourceService } from './source';
import { DataModelQueryService } from './query/service';
import {
  aggregationTypes,
  fieldTypes,
  modelDefinitionSchema,
  modelTypes,
  parse,
  record,
} from './types';

type AuthRequest = { user: DataAccessUserContext };
const ok = <T>(data: T) => ({ code: 200, success: true, data });
function sqlBody(body: unknown) {
  if (typeof body !== 'string') return record(body);
  const text = body.trim();
  if (text.startsWith('"') || text.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(text);
      return typeof parsed === 'string' ? { sql: parsed } : record(parsed);
    } catch {
      throw new BadRequestException('SQL 请求体不是有效 JSON');
    }
  }
  return { sql: body };
}

@Controller(['api/datamodel', 'w3d-api/datamodel'])
@UseGuards(JwtAuthGuard)
export class DataModelController {
  constructor(
    private readonly models: DataModelService,
    private readonly sources: ModelSourceService,
    private readonly queries: DataModelQueryService,
  ) {}
  @Get('list') async list(
    @Query() query: Record<string, unknown>,
    @Req() req: AuthRequest,
  ) {
    return ok(await this.models.list(query, req.user));
  }
  @Get('detail') async detail(
    @Query('id') id: string,
    @Req() req: AuthRequest,
  ) {
    return ok(await this.models.detail(id, req.user));
  }
  @Get('sources') async sourceList(@Req() req: AuthRequest) {
    return ok(await this.sources.list(req.user));
  }
  @Get('modelTypes') modelTypes() {
    return ok(modelTypes);
  }
  @Get('fieldTypes') fieldTypes() {
    return ok(fieldTypes);
  }
  @Get('aggregationTypes') aggregationTypes() {
    return ok(aggregationTypes);
  }

  @Post('create')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async create(@Body() body: unknown, @Req() req: AuthRequest) {
    return ok(await this.models.create(body, req.user));
  }
  @Post('update')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async update(@Body() body: Record<string, unknown>, @Req() req: AuthRequest) {
    return ok(await this.models.update(String(body.id || ''), body, req.user));
  }
  @Post('delete')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async remove(
    @Query('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthRequest,
  ) {
    await this.models.remove(id || String(body.id || ''), req.user);
    return ok(null);
  }
  @Post('updateStatus')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async status(
    @Query('id') id: string,
    @Query('status') status: unknown,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthRequest,
  ) {
    return ok(
      await this.models.status(
        id || String(body.id || ''),
        status ?? body.status,
        req.user,
      ),
    );
  }

  @Get('availableDatabases') async databases(
    @Query() input: Record<string, string>,
    @Req() req: AuthRequest,
  ) {
    return ok(
      await this.sources.databases(
        {
          datasourceId: input.datasourceId,
          sourceType: input.sourceType,
          datasourceType: input.datasourceType,
        },
        req.user,
      ),
    );
  }
  @Get('availableSchemas') async schemas(
    @Query() input: Record<string, string>,
    @Req() req: AuthRequest,
  ) {
    return ok(
      await this.sources.schemas(
        {
          datasourceId: input.datasourceId,
          sourceType: input.sourceType,
          datasourceType: input.datasourceType,
          databaseName: input.databaseName,
        },
        req.user,
      ),
    );
  }
  @Get('availableTables') async tables(
    @Query() input: Record<string, string>,
    @Req() req: AuthRequest,
  ) {
    const definition = {
      datasourceId: input.datasourceId,
      sourceType: input.sourceType,
      datasourceType: input.datasourceType,
      databaseName: input.databaseName,
      schema: input.schema,
      qualified: input.qualified === 'true',
    };
    if (input.includeLabels === 'true') {
      return ok(await this.sources.tableOptions(definition, req.user));
    }
    return ok(await this.sources.tables(definition, req.user));
  }
  @Get('tableFields') async fields(
    @Query() input: Record<string, string>,
    @Req() req: AuthRequest,
  ) {
    const definition = parse(modelDefinitionSchema, {
      ...input,
      modelName: '字段元数据',
      modelType: 'DETAIL',
    });
    const columns = await this.sources.withConnection(
      definition,
      {},
      req.user,
      (source) => source.columns(input.tableName),
    );
    return ok(
      columns.map((column) => ({
        fieldName: column.name,
        fieldComment: column.comment,
        dataType: column.type.toUpperCase(),
        nullable: column.nullable,
        primaryKey: ['PRI', 'UNI'].includes(column.key),
      })),
    );
  }
  @Post('validateSql')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async validateSql(
    @Query() input: Record<string, string>,
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    await this.queries.describeSql({ ...input, ...sqlBody(body) }, req.user);
    return ok(true);
  }
  @Post('parseSqlFields')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async parseSql(
    @Query() input: Record<string, string>,
    @Body() body: unknown,
    @Req() req: AuthRequest,
  ) {
    const columns = await this.queries.describeSql(
      { ...input, ...sqlBody(body) },
      req.user,
    );
    return ok(
      columns.map((column) => ({
        fieldName: column.name,
        fieldComment: column.comment,
        dataType: column.type.toUpperCase(),
        nullable: column.nullable,
        primaryKey: ['PRI', 'UNI'].includes(column.key),
      })),
    );
  }
  @Post('preview/graphical')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async graphical(@Body() input: Record<string, any>, @Req() req: AuthRequest) {
    const definition = parse(modelDefinitionSchema, {
      ...input,
      modelName: input.modelName || '图形化预览',
      modelType: input.modelType || 'DETAIL',
    });
    const result = await this.queries.previewDefinition(
      definition,
      {
        parameters: input.parameters,
        pagination: {
          page: 1,
          pageSize: Number(input.limit ?? 100),
          countTotal: false,
        },
      },
      req.user,
    );
    const columns = result.dataset.dimensions;
    return ok({
      ...result,
      columnMetadata: result.columns,
      columns,
      rows: result.dataset.source.map((row) =>
        columns.map((name) => row[name]),
      ),
      data: result.dataset.source,
      totalRows: result.dataset.source.length,
    });
  }
  @Post('preview')
  @HttpCode(200)
  async preview(@Body() input: Record<string, any>, @Req() req: AuthRequest) {
    return ok(
      await this.queries.preview(
        String(input.modelId || input.id || ''),
        input,
        req.user,
      ),
    );
  }

  @Post('preview/api-response')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async apiResponse(@Body() body: unknown, @Req() req: AuthRequest) {
    const input = record(body);
    const definition = parse(modelDefinitionSchema, {
      ...input,
      modelName: input.modelName || 'API 响应预览',
      modelType: 'API',
    });
    return ok(
      await this.sources.previewApiResponse(
        definition,
        record(input.parameters),
        req.user,
      ),
    );
  }
}

@Controller(['api/modelGroup', 'w3d-api/modelGroup'])
@UseGuards(JwtAuthGuard)
export class DataModelGroupController {
  constructor(private readonly models: DataModelService) {}
  @Get('listByDatasource') async list(
    @Query('datasourceId') id: string,
    @Req() req: AuthRequest,
  ) {
    return ok(await this.models.groupList(id, req.user));
  }
  @Get('detail') async detail(
    @Query('id') id: string,
    @Req() req: AuthRequest,
  ) {
    return ok(await this.models.groupDetail(id, req.user));
  }
  @Post('create')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async create(@Body() input: unknown, @Req() req: AuthRequest) {
    return ok(await this.models.groupSave(input, req.user));
  }
  @Post('update')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async update(@Body() input: unknown, @Req() req: AuthRequest) {
    return ok(await this.models.groupSave(input, req.user, true));
  }
  @Post('delete')
  @HttpCode(200)
  @UseGuards(PermissionGuard)
  @RequirePermission('datamanagement:manage')
  async remove(
    @Query('id') id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: AuthRequest,
  ) {
    await this.models.groupRemove(id || String(body.id || ''), req.user);
    return ok(null);
  }
}

@Controller(['api/data-query', 'w3d-api/data-query'])
@UseGuards(JwtAuthGuard)
export class DataModelQueryController {
  constructor(private readonly queries: DataModelQueryService) {}
  @Get('model/:modelId/config')
  async config(@Param('modelId') id: string, @Req() req: AuthRequest) {
    return ok(await this.queries.config(id, req.user));
  }
  @Post('query/:modelId')
  @HttpCode(200)
  async query(
    @Param('modelId') id: string,
    @Body() input: unknown,
    @Req() req: AuthRequest,
  ) {
    return ok(await this.queries.query(id, input, req.user));
  }
  @Get('preview/:modelId')
  async preview(
    @Param('modelId') id: string,
    @Query() input: Record<string, any>,
    @Req() req: AuthRequest,
  ) {
    const { limit, filterCondition, parameters, ...flat } = input;
    const values =
      parameters === undefined
        ? flat
        : parameters &&
            typeof parameters === 'object' &&
            !Array.isArray(parameters)
          ? { ...flat, ...parameters }
          : parameters;
    return ok(
      await this.queries.preview(
        id,
        { limit, filterCondition, parameters: values },
        req.user,
      ),
    );
  }
}
