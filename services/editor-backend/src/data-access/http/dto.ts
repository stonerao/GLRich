import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
  ArrayMaxSize,
} from 'class-validator';
import type { AuthEncoding } from './types';

export class CreateHttpSourceDto {
  @IsString() @IsNotEmpty() @MaxLength(100) sourceName: string;
  @IsOptional() @IsString() remark?: string;
  @IsOptional() @IsIn([0, 1]) status?: number;
}
export class UpdateHttpSourceDto extends PartialType(CreateHttpSourceDto) {}
export class AuthParamDto {
  @IsOptional() @IsString() @MaxLength(64) id?: string;
  @IsString() @IsNotEmpty() @MaxLength(200) name: string;
  @IsOptional() @IsString() value?: string;
  @IsOptional() @IsBoolean() clearValue?: boolean;
  @IsIn(['url', 'header', 'body']) location: 'url' | 'header' | 'body';
  @IsIn([
    'none',
    'UrlEncode',
    'Base64',
    'MD5',
    'Date2Stamp',
    'Date2Stamps',
    'Date2Str14',
    'Date2Str8',
    'Date2Str6',
    'Date2Day',
    'Date2Month',
    'Date2Year',
  ])
  encoding: AuthEncoding;
}
export class SourceAuthDto {
  @IsIn(['none', 'static', 'exchange']) mode: 'none' | 'static' | 'exchange';
  @IsOptional() @IsString() authUrl?: string;
  @IsIn(['GET', 'POST']) requestMethod: 'GET' | 'POST';
  @IsIn(['json', 'form-urlencoded']) bodyType: 'json' | 'form-urlencoded';
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AuthParamDto)
  authParams: AuthParamDto[];
  @IsString() tokenKey: string;
  @IsNumber() @Min(1) tokenExpiry: number;
  @IsOptional() @IsString() apiKey?: string;
  @IsOptional() @IsBoolean() clearApiKey?: boolean;
}
