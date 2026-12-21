import { ApiProperty } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsIn,
  IsUUID,
  MaxLength,
  IsJSON,
} from 'class-validator';

export class UploadModelDto {
  @ApiProperty({
    description: '项目ID',
    example: 'default',
    required: false,
  })
  @IsString()
  @IsOptional()
  projectId?: string;

  @ApiProperty({
    description: '模型名称',
    example: '新厂房',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({
    description: '模型分类路径',
    example: '3D资源/用户上传',
    required: false,
  })
  @IsString()
  @IsOptional()
  @MaxLength(500)
  path?: string;

  @ApiProperty({
    description: '资源范围（public/project）',
    example: 'project',
    required: false,
  })
  @IsString()
  @IsOptional()
  @IsIn(['public', 'project'])
  scope?: string;

  @IsOptional()
  @IsUUID('4')
  clientUploadId?: string;

  @IsOptional()
  @IsJSON()
  fileDetails?: string;
}
