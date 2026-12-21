import { Type } from 'class-transformer';
import { IsArray, IsInt, IsOptional, IsString, Matches, MaxLength, Min, ValidateNested } from 'class-validator';

class DatasetRunDto {
  @Matches(/^[a-f0-9]{64}$/)
  proof: string;

  @IsArray()
  sourceRows: unknown[];
}

export class DatasetDraftDto {
  @IsInt()
  @Min(0)
  revision: number;

  @IsString()
  @MaxLength(255)
  primaryKey: string;

  @IsOptional()
  @IsArray()
  rows?: unknown[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DatasetRunDto)
  run?: DatasetRunDto;
}
