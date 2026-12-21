import { Type } from 'class-transformer';
import { IsObject, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

export class CreateAISkillDto {
  name: string;
  target?: string;
  description?: string;
  systemPrompt: string;
  outputRules?: string[];
  enabled?: boolean;
}

export class UpdateAISkillDto {
  name?: string;
  target?: string;
  description?: string;
  systemPrompt?: string;
  outputRules?: string[];
  enabled?: boolean;
}

export class GenerateCustomComponentDto {
  skillId?: string;
  requirement: string;
  currentCode?: {
    template?: string;
    script?: string;
    style?: string;
    manifest?: Record<string, any>;
  };
  previewError?: string;
  sampleData?: any;
}

class ReactCustomComponentSourceDto {
  @IsString()
  @MaxLength(8192)
  template: string;

  @IsString()
  @MaxLength(12288)
  script: string;

  @IsString()
  @MaxLength(6144)
  style: string;

  @IsObject()
  manifest: Record<string, unknown>;
}

export class PreviewReactCustomComponentDto {
  @IsString()
  @MaxLength(4000)
  requirement: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ReactCustomComponentSourceDto)
  currentCode?: ReactCustomComponentSourceDto;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  previewError?: string;
}

export type CustomComponentAIResult = {
  template: string;
  script: string;
  style: string;
  manifest: Record<string, any>;
  summary: string;
  warnings: string[];
};
