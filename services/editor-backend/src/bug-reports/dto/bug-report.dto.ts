import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import type {
  BugReportSeverity,
  BugReportStatus,
} from '../entities/bug-report.entity';

export const BUG_REPORT_SEVERITIES: BugReportSeverity[] = [
  'low',
  'medium',
  'high',
  'blocker',
];

export const BUG_REPORT_STATUSES: BugReportStatus[] = [
  'open',
  'processing',
  'resolved',
  'closed',
  'rejected',
];

export class CreateBugReportDto {
  @ApiProperty({ description: '问题标题' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @ApiProperty({ description: '问题描述' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiPropertyOptional({ description: '复现步骤' })
  @IsOptional()
  @IsString()
  steps?: string;

  @ApiPropertyOptional({ description: '严重程度', enum: BUG_REPORT_SEVERITIES })
  @IsOptional()
  @IsString()
  @IsIn(BUG_REPORT_SEVERITIES)
  severity?: BugReportSeverity;

  @ApiPropertyOptional({ description: '当前页面路由' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  route?: string;

  @ApiPropertyOptional({ description: '浏览器与系统信息' })
  @IsOptional()
  @IsString()
  browserInfo?: string;

  @ApiPropertyOptional({ description: '截图地址' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  screenshotUrl?: string;
}

export class QueryBugReportDto {
  pageNum?: number;
  pageSize?: number;
  keyword?: string;
  status?: BugReportStatus | '';
  severity?: BugReportSeverity | '';
  reporterName?: string;
}

export class UpdateBugReportDto {
  @ApiPropertyOptional({ description: '严重程度', enum: BUG_REPORT_SEVERITIES })
  @IsOptional()
  @IsString()
  @IsIn(BUG_REPORT_SEVERITIES)
  severity?: BugReportSeverity;

  @ApiPropertyOptional({ description: '处理状态', enum: BUG_REPORT_STATUSES })
  @IsOptional()
  @IsString()
  @IsIn(BUG_REPORT_STATUSES)
  status?: BugReportStatus;

  @ApiPropertyOptional({ description: '管理员处理备注' })
  @IsOptional()
  @IsString()
  adminRemark?: string;
}
