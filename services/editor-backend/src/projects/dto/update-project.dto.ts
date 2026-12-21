import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Min, ValidateIf } from 'class-validator';

export class UpdateProjectDto {
  @ApiPropertyOptional({ description: '保存草稿时读取到的项目版本', minimum: 0 })
  @IsInt()
  @Min(0)
  @ValidateIf((_object, value) => value !== undefined)
  expectedRevision?: number;

  @ApiPropertyOptional({ description: '项目名称', example: '重命名后的工程' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ description: '项目描述', example: '更新后的描述' })
  @IsString()
  @IsOptional()
  description?: string;

  @ApiPropertyOptional({ description: '项目配置 JSON', example: { schemaVersion: 1 } })
  @IsOptional()
  config?: any;

  @ApiPropertyOptional({ description: '项目类型', example: '2d', enum: ['2d', '3d'] })
  @IsIn(['2d', '3d'])
  @IsString()
  @IsOptional()
  projectType?: string;

  @ApiPropertyOptional({ description: 'Draft updated time' })
  @IsOptional()
  draftUpdatedAt?: Date | null;

  @ApiPropertyOptional({ description: 'Publish time' })
  @IsOptional()
  publishTime?: Date | null;

  @ApiPropertyOptional({ description: 'Current published release id' })
  @IsOptional()
  currentPublishedReleaseId?: string | null;

  @ApiPropertyOptional({ description: 'Latest release id' })
  @IsOptional()
  latestReleaseId?: string | null;
}
