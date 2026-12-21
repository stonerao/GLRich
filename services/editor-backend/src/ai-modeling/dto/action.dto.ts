import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ConfirmAIModelingJobDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  planHash?: string;
}

export class RefineAIModelingJobDto {
  @IsString()
  @MaxLength(2000)
  prompt: string;
}

export class SaveAIModelingJobDto {
  @IsString()
  @MaxLength(120)
  name: string;
}
