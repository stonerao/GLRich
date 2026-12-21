import { IsOptional, IsUUID } from 'class-validator';

/** multipart 附带的可选归属信息，文件所有者始终取 JWT 用户。 */
export class UploadAgentAttachmentsDto {
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsOptional()
  @IsUUID()
  runId?: string;
}
