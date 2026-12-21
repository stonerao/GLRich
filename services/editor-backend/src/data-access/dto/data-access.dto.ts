import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import type { DataBlueprintOutput } from '@w3d/contracts/schemas';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { DatasetDraftDto } from '../dataset/draft.dto';

export class CreateDataAccessDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => DatasetDraftDto)
  datasetDraft?: DatasetDraftDto;

  @ApiProperty({ description: '数据接入编码', example: 'acc_user_list' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  accessCode: string;

  @ApiProperty({ description: '数据接入名称', example: '用户列表查询' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  accessName: string;

  @ApiPropertyOptional({ description: '所属数据接入文件夹ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  folderId?: string | null;

  @ApiProperty({ description: '所属数据库编码', example: 'db_main' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dbCode?: string;

  @ApiPropertyOptional({
    description: '数据源类型: db / file / http',
    default: 'db',
    example: 'db',
  })
  @IsOptional()
  @IsString()
  @IsIn(['db', 'file', 'http'])
  sourceType?: string;

  @ApiPropertyOptional({ description: '文件数据源ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  fileSourceId?: string;

  @ApiPropertyOptional({ description: '文件数据源物理表名' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  physicalTableName?: string;

  @ApiPropertyOptional({
    description: '模式: table / sql',
    default: 'table',
    example: 'table',
  })
  @IsOptional()
  @IsString()
  @IsIn(['table', 'sql', 'pipeline'])
  mode?: string;

  @ApiPropertyOptional({ description: 'table 模式下的目标表名', example: 'users' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tableName?: string;

  @ApiPropertyOptional({
    description: 'sql 模式下的 SQL 语句',
    example: 'SELECT * FROM users WHERE status = :status',
  })
  @IsOptional()
  @IsString()
  sqlText?: string;

  @ApiPropertyOptional({
    description: 'HTTP 数据源配置',
    example: { method: 'GET', url: 'https://example.com/api/list' },
  })
  @IsOptional()
  @IsObject()
  httpConfig?: Record<string, any>;

  @ApiPropertyOptional({
    description: '输入参数配置',
    example: [{ name: 'status', type: 'int', required: true }],
  })
  @IsOptional()
  @IsArray()
  inputParams?: Record<string, any>[];

  @ApiPropertyOptional({
    description: '输出字段配置',
    example: [{ name: 'id', type: 'varchar', alias: 'code' }],
  })
  @IsOptional()
  @IsArray()
  outputFields?: Record<string, any>[];

  @ApiPropertyOptional({
    description: '结果类型: list / object',
    default: 'list',
  })
  @IsOptional()
  @IsString()
  @IsIn(['list', 'object'])
  resultType?: string;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;

  @ApiPropertyOptional({ description: '排序', default: 0 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ description: '蓝图布局及输出结构数据' })
  @IsOptional()
  @IsObject()
  blueprintData?: Record<string, any>;
}

export class ResultBlueprintDraftDto {
  @IsObject()
  baseline: Record<string, unknown>;

  @IsObject()
  value: Record<string, unknown>;
}

export class UpdateDataAccessDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => DatasetDraftDto)
  datasetDraft?: DatasetDraftDto;

  @ApiPropertyOptional({ description: '数据接入名称' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  accessName?: string;

  @ApiPropertyOptional({ description: '所属数据接入文件夹ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  folderId?: string | null;

  @ApiPropertyOptional({ description: '所属数据库编码' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dbCode?: string;

  @ApiPropertyOptional({ description: '数据源类型: db / file / http' })
  @IsOptional()
  @IsString()
  @IsIn(['db', 'file', 'http'])
  sourceType?: string;

  @ApiPropertyOptional({ description: '文件数据源ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  fileSourceId?: string;

  @ApiPropertyOptional({ description: '文件数据源物理表名' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  physicalTableName?: string;

  @ApiPropertyOptional({ description: '模式: table / sql' })
  @IsOptional()
  @IsString()
  @IsIn(['table', 'sql', 'pipeline'])
  mode?: string;

  @ApiPropertyOptional({ description: '目标表名' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tableName?: string;

  @ApiPropertyOptional({ description: 'SQL 语句' })
  @IsOptional()
  @IsString()
  sqlText?: string;

  @ApiPropertyOptional({ description: 'HTTP 数据源配置' })
  @IsOptional()
  @IsObject()
  httpConfig?: Record<string, any>;

  @ApiPropertyOptional({ description: '输入参数配置' })
  @IsOptional()
  @IsArray()
  inputParams?: Record<string, any>[];

  @ApiPropertyOptional({ description: '输出字段配置' })
  @IsOptional()
  @IsArray()
  outputFields?: Record<string, any>[];

  @ApiPropertyOptional({ description: '结果类型' })
  @IsOptional()
  @IsString()
  @IsIn(['list', 'object'])
  resultType?: string;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;

  @ApiPropertyOptional({ description: '状态' })
  @IsOptional()
  @IsInt()
  @IsIn([0, 1])
  status?: number;

  @ApiPropertyOptional({ description: '排序' })
  @IsOptional()
  @IsInt()
  sortOrder?: number;

  @ApiPropertyOptional({ description: '蓝图布局及输出结构数据' })
  @IsOptional()
  @IsObject()
  blueprintData?: Record<string, any>;
}

export class UpdateDataAccessFolderDto {
  @ApiPropertyOptional({ description: '所属数据接入文件夹ID，传空则移入未分类' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  folderId?: string | null;
}

export class ExecuteDataAccessDto {
  @ApiProperty({ description: '数据接入编码', example: 'acc_user_list' })
  @IsString()
  @IsNotEmpty()
  accessCode: string;

  @ApiPropertyOptional({ description: '固定场景的数据接入 ID' })
  @IsOptional()
  @IsUUID()
  accessId?: string;

  @ApiPropertyOptional({ description: '读取完整的固定表列表，超限时只返回完整性状态' })
  @IsOptional()
  @IsBoolean()
  completeResult?: boolean;

  @ApiPropertyOptional({ description: '从已保存的数据蓝图中选择组件所用的输出' })
  @IsOptional()
  @IsObject()
  blueprintOutput?: DataBlueprintOutput;

  @ApiPropertyOptional({
    description: '执行参数',
    example: { status: 1, keyword: 'test' },
  })
  @IsOptional()
  @IsObject()
  params?: Record<string, any>;

  @ApiPropertyOptional({
    description: '临时预览配置，不落库，仅用于执行测试',
    example: {
      tableName: 'mock_daily_metrics',
      outputFields: [{ name: 'metric_date', alias: 'date' }],
      blueprintData: { outputStructure: { template: 'table-list' } },
    },
  })
  @IsOptional()
  @IsObject()
  previewConfig?: Record<string, any>;
}

export class ReadBlueprintSampleDto {
  @IsOptional()
  @IsUUID()
  accessId?: string;

  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  interactive?: boolean;
}

export class BatchExportDataAccessDto {
  @ApiPropertyOptional({ description: '按HTTP来源导出；省略则保留全部HTTP接入行为' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  httpSourceId?: string;

  @ApiPropertyOptional({ description: '数据源类型: db / file / http' })
  @IsOptional()
  @IsString()
  @IsIn(['db', 'file', 'http'])
  sourceType?: string;

  @ApiPropertyOptional({ description: '数据库编码' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dbCode?: string;

  @ApiPropertyOptional({ description: '文件数据源 ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  fileSourceId?: string;

  @ApiPropertyOptional({ description: '需要导出的接入编码列表' })
  @IsOptional()
  @IsArray()
  accessCodes?: string[];

  @ApiPropertyOptional({ description: '按接入 ID 选择要导出的记录' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(36, { each: true })
  accessIds?: string[];

  @ApiPropertyOptional({ description: '是否附带脱敏来源元数据', default: true })
  @IsOptional()
  @IsBoolean()
  includeDependencies?: boolean;
}

export class BatchImportDataAccessDto {
  @ApiPropertyOptional({ description: '导入接入绑定的HTTP来源' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  httpSourceId?: string;

  @ApiProperty({ description: '目标数据源类型: db / file / http' })
  @IsString()
  @IsIn(['db', 'file', 'http'])
  sourceType: string;

  @ApiPropertyOptional({ description: '目标数据库编码' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dbCode?: string;

  @ApiPropertyOptional({ description: '目标文件数据源 ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  fileSourceId?: string;

  @ApiProperty({ description: '导入的数据接入配置列表' })
  @IsArray()
  items: Record<string, any>[];

  @ApiPropertyOptional({ description: '同编码接入是否覆盖', default: false })
  @IsOptional()
  @IsBoolean()
  overwrite?: boolean;

  @ApiPropertyOptional({ description: '仅预检查，不写入数据库', default: false })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
