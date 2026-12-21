import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class FileColumnMetadataDto {
  @ApiProperty({ description: '列索引' })
  @IsNumber()
  columnIndex: number;

  @ApiProperty({ description: '数据库字段名' })
  @IsString()
  dbColumnName: string;

  @ApiProperty({ description: '原始字段名' })
  @IsString()
  originalColumnName: string;

  @ApiPropertyOptional({ description: '字段别名' })
  @IsOptional()
  @IsString()
  columnAlias?: string;

  @ApiProperty({ description: '数据类型' })
  @IsString()
  dataType: string;

  @ApiPropertyOptional({ description: '最大长度' })
  @IsOptional()
  @IsNumber()
  maxLength?: number;

  @ApiPropertyOptional({ description: '精度' })
  @IsOptional()
  @IsNumber()
  precision?: number;

  @ApiPropertyOptional({ description: '小数位' })
  @IsOptional()
  @IsNumber()
  scale?: number;

  @ApiPropertyOptional({ description: '是否主键' })
  @IsOptional()
  @IsBoolean()
  isPrimaryKey?: boolean;
}

export class ImportFileSheetDto {
  @ApiProperty({ description: 'Sheet 名称' })
  @IsString()
  originalName: string;

  @ApiProperty({ description: 'Sheet 索引' })
  @IsNumber()
  sheetIndex: number;

  @ApiPropertyOptional({ description: '是否包含表头' })
  @IsOptional()
  @IsBoolean()
  hasHeader?: boolean;

  @ApiProperty({ description: '字段元数据', type: [FileColumnMetadataDto] })
  @IsArray()
  columns: FileColumnMetadataDto[];

  @ApiPropertyOptional({ description: '业务主键字段' })
  @IsOptional()
  @IsString()
  primaryKey?: string;
}

export class ParseFileSourceDto {
  @ApiProperty({ description: '上传文件ID' })
  @IsString()
  @IsNotEmpty()
  fileId: string;

  @ApiProperty({ description: '上传文件路径' })
  @IsString()
  @IsNotEmpty()
  filePath: string;

  @ApiPropertyOptional({ description: '是否包含表头', default: true })
  @IsOptional()
  @IsBoolean()
  hasHeader?: boolean;

  @ApiPropertyOptional({ description: '文本编码', default: 'utf-8' })
  @IsOptional()
  @IsIn(['utf-8', 'utf-16le', 'utf-16be', 'gb18030'])
  encoding?: string;

  @ApiPropertyOptional({
    description: 'CSV/TXT 分隔符；默认 CSV 逗号、TXT 制表符',
  })
  @IsOptional()
  @IsIn([',', ';', '\t', '|'])
  delimiter?: string;
}

export class ImportFileSourceDto extends ParseFileSourceDto {
  @ApiProperty({ description: '文件数据源名称' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sourceName: string;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;

  @ApiProperty({ description: '文件名' })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({ description: '文件大小' })
  @IsNumber()
  fileSize: number;

  @ApiPropertyOptional({ description: '更新策略', default: 'REPLACE' })
  @IsOptional()
  @IsString()
  @IsIn(['REPLACE', 'APPEND'])
  updateStrategy?: string;

  @ApiProperty({ description: '导入 Sheet 配置', type: [ImportFileSheetDto] })
  @IsArray()
  sheets: ImportFileSheetDto[];
}

export class FileSourceColumnVo {
  name: string;
  type: string;
  nullable: boolean;
  key: string;
  defaultValue: any;
  comment: string;
}

export class UpdateFileSourceInfoDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  sourceName?: string;
  @IsOptional()
  @IsString()
  remark?: string;
  @IsOptional()
  @IsIn([0, 1])
  status?: number;
}

export class UpdateFileSheetDto extends ImportFileSheetDto {
  @IsString()
  @IsNotEmpty()
  tableName: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  dropColumns?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  changeColumnTypes?: string[];
}

export class UpdateFileSourceDataDto extends ParseFileSourceDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
  @IsIn(['REPLACE', 'APPEND'])
  updateMode: 'REPLACE' | 'APPEND';
  @IsOptional()
  @IsBoolean()
  backupBeforeUpdate?: boolean;
  @IsOptional()
  @IsBoolean()
  autoAdaptSchema?: boolean;
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName: string;
  @IsNumber()
  @Min(0)
  fileSize: number;
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateFileSheetDto)
  sheets: UpdateFileSheetDto[];
}

export class DeleteFileSourceDto {
  @IsInt()
  @Min(1)
  expectedVersion: number;
}

export class FileSourceTableVo {
  id: string;
  sourceId: string;
  tableName: string;
  sheetName: string;
  sheetIndex: number;
  rowCount: number;
  columnCount: number;
  columns: Record<string, any>[];
}

export type ParsedSheetVo = {
  originalName: string;
  sheetIndex: number;
  tableName?: string;
  hasHeader: boolean;
  totalRows: number;
  totalColumns: number;
  columns: Record<string, any>[];
  previewData: any[][];
};

export type ParsedFileSourceVo = {
  totalRows: number;
  totalColumns: number;
  sheetCount: number;
  sheets: ParsedSheetVo[];
};
