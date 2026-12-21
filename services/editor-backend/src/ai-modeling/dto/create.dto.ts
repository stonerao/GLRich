import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ModelingConstraintsDto {
  @IsIn(['industrial', 'building', 'furniture', 'low-poly', 'custom'])
  category: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  style?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(200)
  width?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(200)
  height?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  @Max(200)
  depth?: number;

  @IsIn(['m', 'cm', 'mm'])
  unit: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1000)
  @Max(500000)
  maxTriangles: number;

  @Type(() => Number)
  @IsIn([512, 1024, 2048])
  textureSize: number;

  @IsBoolean()
  embedTextures: boolean;
}

export class CreateAIModelingJobDto {
  @IsUUID()
  clientRequestId: string;

  // 省略时产物保存到公共资源，不需要项目上下文。
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsString()
  @MaxLength(6000)
  prompt: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsUUID(undefined, { each: true })
  attachmentIds?: string[];

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ModelingConstraintsDto)
  constraints?: ModelingConstraintsDto;
}
