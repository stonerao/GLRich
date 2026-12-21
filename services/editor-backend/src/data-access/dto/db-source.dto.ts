import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  IsIn,
  Min,
  Max,
  MaxLength,
} from 'class-validator';
import { DB_TYPES } from '../db-types';

const DB_TYPE_VALUES = [...DB_TYPES];

export class CreateDbSourceDto {
  @ApiProperty({ description: '数据库编码', example: 'db_main' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  dbCode: string;

  @ApiProperty({ description: '数据库名称', example: '主数据库' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  dbName: string;

  @ApiPropertyOptional({
    description: '数据库类型',
    example: 'mysql',
    default: 'mysql',
  })
  @IsOptional()
  @IsString()
  @IsIn(DB_TYPE_VALUES)
  dbType?: string;

  @ApiProperty({ description: '主机地址', example: '127.0.0.1' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  host: string;

  @ApiPropertyOptional({ description: '端口', example: 3306, default: 3306 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @ApiProperty({ description: '用户名', example: 'root' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  username: string;

  @ApiProperty({ description: '密码', example: 'password' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  password: string;

  @ApiProperty({ description: '数据库名', example: 'my_database' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  database: string;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;
}

export class UpdateDbSourceDto {
  @ApiPropertyOptional({ description: '数据库名称' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  dbName?: string;

  @ApiPropertyOptional({ description: '数据库类型' })
  @IsOptional()
  @IsString()
  @IsIn(DB_TYPE_VALUES)
  dbType?: string;

  @ApiPropertyOptional({ description: '主机地址' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  host?: string;

  @ApiPropertyOptional({ description: '端口' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @ApiPropertyOptional({ description: '用户名' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  username?: string;

  @ApiPropertyOptional({ description: '密码' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  password?: string;

  @ApiPropertyOptional({ description: '数据库名' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  database?: string;

  @ApiPropertyOptional({ description: '备注' })
  @IsOptional()
  @IsString()
  remark?: string;

  @ApiPropertyOptional({ description: '状态 1-启用 0-禁用' })
  @IsOptional()
  @IsInt()
  @IsIn([0, 1])
  status?: number;
}

export class TestDbConnectionDto {
  @ApiProperty({ description: '数据库类型', example: 'mysql' })
  @IsString()
  @IsIn(DB_TYPE_VALUES)
  dbType: string;

  @ApiProperty({ description: '主机地址', example: '127.0.0.1' })
  @IsString()
  @IsNotEmpty()
  host: string;

  @ApiPropertyOptional({ description: '端口', example: 3306 })
  @IsOptional()
  @IsInt()
  port?: number;

  @ApiProperty({ description: '用户名', example: 'root' })
  @IsString()
  @IsNotEmpty()
  username: string;

  @ApiProperty({ description: '密码', example: 'password' })
  @IsString()
  @IsNotEmpty()
  password: string;

  @ApiProperty({ description: '数据库名', example: 'my_database' })
  @IsString()
  @IsNotEmpty()
  database: string;
}

export class TestSavedDbConnectionDto extends PartialType(
  OmitType(TestDbConnectionDto, ['password'] as const),
) {
  @ApiPropertyOptional({ description: '新密码；留空使用已保存密码' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  password?: string;
}
