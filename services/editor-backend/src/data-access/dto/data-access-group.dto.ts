import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  MaxLength,
  IsIn,
} from 'class-validator';

export class CreateDataAccessGroupDto {
  @ApiProperty({ description: '集合编码', example: 'grp_user' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  groupCode?: string;

  @ApiProperty({ description: '集合名称', example: '用户相关接入' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  groupName: string;

  @ApiPropertyOptional({ description: '所属数据库编码', example: 'db_main' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dbCode?: string;

  @ApiPropertyOptional({ description: '数据源类型: db / file / http', default: 'db' })
  @IsOptional()
  @IsString()
  @IsIn(['db', 'file', 'http'])
  sourceType?: string;

  @ApiPropertyOptional({ description: '文件数据源ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  fileSourceId?: string | null;

  @ApiPropertyOptional({ description: 'HTTP来源ID；省略时为原有通用文件夹' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  httpSourceId?: string | null;

  @ApiPropertyOptional({ description: '父级文件夹ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  parentId?: string | null;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;

  @ApiPropertyOptional({ description: '排序', default: 0 })
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class UpdateDataAccessGroupDto {
  @ApiPropertyOptional({ description: '集合名称' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  groupName?: string;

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
  fileSourceId?: string | null;

  @ApiPropertyOptional({ description: 'HTTP来源ID；省略时为原有通用文件夹' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  httpSourceId?: string | null;

  @ApiPropertyOptional({ description: '父级文件夹ID' })
  @IsOptional()
  @IsString()
  @MaxLength(36)
  parentId?: string | null;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;

  @ApiPropertyOptional({ description: '排序' })
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}
