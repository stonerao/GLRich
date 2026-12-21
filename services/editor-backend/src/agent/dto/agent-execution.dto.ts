import {
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { AgentApprovalDecision } from '../agent.types';

export class ResolveAgentApprovalDto {
  @Matches(/^[a-f0-9]{64}$/)
  planHash: string;

  @IsEnum(AgentApprovalDecision)
  decision: AgentApprovalDecision;
}

export class ClaimAgentClientStepDto {
  @IsUUID()
  clientInstanceId: string;
}

export class CompleteAgentClientStepDto {
  @IsUUID()
  clientInstanceId: string;

  @IsUUID()
  clientCallId: string;

  @IsBoolean()
  success: boolean;

  @IsOptional()
  @IsObject()
  result?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  errorCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  errorMessage?: string;
}
