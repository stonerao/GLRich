import { IsOptional, IsString, Matches } from 'class-validator';

export class CreateComponentCombinationDto {
  name: string;
  description?: string;
  definition?: Record<string, any>;
  previewImage?: string;
}

export class CombinationRevisionDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedRevisionToken?: string;
}

export class UpdateComponentCombinationDto extends CombinationRevisionDto {
  name?: string;
  description?: string;
  definition?: Record<string, any>;
  previewImage?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedDefinitionHash?: string;
}

export class ImportComponentCombinationsDto {
  combinations: CreateComponentCombinationDto[];
}
