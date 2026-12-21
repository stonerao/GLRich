import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, IsIn } from 'class-validator';

export class UploadResourceDto {
  @ApiProperty({
    description: '项目ID',
    example: 'project-123',
    required: true,
  })
  @IsString()
  @IsNotEmpty({ message: '项目ID不能为空' })
  projectId: string;

  @ApiProperty({
    description: '资源名称',
    example: '建筑模型-A',
    required: true,
  })
  @IsString()
  @IsNotEmpty({ message: '资源名称不能为空' })
  resourceName: string;

  @ApiProperty({
    description: '资源类型（image/model/texture等）',
    example: 'model',
    required: true,
  })
  @IsString()
  @IsNotEmpty({ message: '资源类型不能为空' })
  resourceType: string;

  @ApiProperty({
    description: '资源范围（public/project）',
    example: 'project',
    required: false,
  })
  @IsOptional()
  @IsString()
  @IsIn(['public', 'project'], { message: 'scope 仅支持 public 或 project' })
  scope?: string;
}
