import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Min } from 'class-validator';

/** 编辑器保存页面草稿的请求参数。 */
export class SaveProjectPageDto {
  @IsUUID()
  projectId: string;

  @IsUUID()
  pageUid: string;

  @IsString()
  contentJson: string;

  /** 缺省时兼容旧客户端；Agent 和新版编辑器必须传入。 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision?: number;

  @IsOptional()
  @IsUUID()
  lockSessionId?: string;
}
