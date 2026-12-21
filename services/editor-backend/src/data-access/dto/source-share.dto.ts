import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type { SourceShareTarget } from '../entities/source-share.entity';

export class CreateSourceShareDto {
  @IsIn(['USER', 'ROLE'])
  targetType: SourceShareTarget;

  @IsString()
  @IsNotEmpty()
  @MaxLength(36)
  targetId: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  remark?: string;
}

export class SetSourceShareStatusDto {
  @IsInt()
  @IsIn([0, 1])
  status: number;
}
