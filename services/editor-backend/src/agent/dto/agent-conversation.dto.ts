import { IsBoolean, IsIn, IsInt, Min, IsOptional, IsString, IsUUID, Length, Matches, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateAgentConversationDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  title?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;
}

export class QueryAgentMessagesDto {
  /** 回放游标：只返回 seq 大于该值的消息。 */
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/)
  after = '0';

  /** 向前翻页；latest 读取最近一页，数字读取该 seq 之前的一页。 */
  @IsOptional()
  @IsString()
  @Matches(/^(?:\d+|latest)$/)
  before?: string;

  @IsOptional()
  @Type(() => Number)
  @Max(500)
  limit?: number;
}

export class QueryConversationsDto {
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsIn(['unassigned'])
  scope?: 'unassigned';

  @IsOptional()
  @IsIn(['recent', 'archived'])
  view?: 'recent' | 'archived';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}

export class UpdateConversationDto {
  @IsOptional()
  @IsString()
  @Length(1, 255)
  title?: string;

  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class RetrySubmissionDto {
  @IsUUID()
  rootRequestId: string;

  @IsUUID()
  requestId: string;

  @IsInt()
  @Min(1)
  @Max(3)
  attempt: number;

  @IsIn([0, 408, 429, 500, 502, 503, 504])
  status: number;
}
