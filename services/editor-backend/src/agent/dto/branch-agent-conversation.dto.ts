import { IsUUID, ValidateIf } from 'class-validator';

export class BranchAgentConversationDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID()
  throughMessageId?: string;
}
