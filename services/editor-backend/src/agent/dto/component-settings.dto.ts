import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, Length, MaxLength, ValidateNested } from 'class-validator';

class SettingFieldDto {
  @IsString()
  @Length(1, 160)
  label: string;

  @IsIn(['text', 'boolean', 'number', 'color', 'choice'])
  kind: 'text' | 'boolean' | 'number' | 'color' | 'choice';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  current?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(80)
  @IsString({ each: true })
  @MaxLength(160, { each: true })
  choices?: string[];
}

export class ComponentSettingsDto {
  @IsString()
  @Length(1, 128)
  projectId: string;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  pageUid?: string;

  @IsString()
  @Length(1, 128)
  componentType: string;

  @IsString()
  @Length(1, 80)
  area: string;

  @IsString()
  @Length(1, 4000)
  input: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(120)
  @ValidateNested({ each: true })
  @Type(() => SettingFieldDto)
  fields: SettingFieldDto[];
}
