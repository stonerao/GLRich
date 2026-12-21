import { IsBoolean, IsObject, IsOptional, IsString, IsUUID, Matches } from 'class-validator';

export class CreateCustomComponentDto {
  name: string;
  description?: string;
  template?: string;
  script?: string;
  style?: string;
  manifest?: Record<string, any>;
  previewImage?: string;

  @IsOptional()
  @IsBoolean()
  agentGenerated?: boolean;
}

export class CustomComponentStateDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedStateHash?: string;
}

export class UpdateCustomComponentDto extends CustomComponentStateDto {
  name?: string;
  description?: string;
  template?: string;
  script?: string;
  style?: string;
  manifest?: Record<string, any>;
  previewImage?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedSourceHash?: string;

  @IsOptional()
  @IsBoolean()
  agentGenerated?: boolean;
}

export class CreateReactMigrationDto {
  @IsUUID()
  requestId: string;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedSourceHash: string;

  @IsString()
  template: string;

  @IsString()
  script: string;

  @IsString()
  style: string;

  @IsObject()
  manifest: Record<string, any>;
}

export class ImportCustomComponentsDto {
  components: CreateCustomComponentDto[];

  @IsOptional()
  @IsUUID()
  requestId?: string;
}
