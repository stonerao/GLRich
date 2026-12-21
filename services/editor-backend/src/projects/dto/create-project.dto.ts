import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateProjectDto {
  @ApiProperty({ description: '项目名称', example: '新建工程 1' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiPropertyOptional({ description: '项目描述', example: '我的第一个项目' })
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
