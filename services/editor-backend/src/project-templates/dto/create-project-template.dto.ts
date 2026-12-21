import { IsIn, IsOptional } from 'class-validator';

export class CreateProjectTemplateDto {
  projectId: string;
  expectedReleaseId?: string;
  templateName: string;
  templateDesc?: string;
  coverImage?: string;
  category?: string;
  tags?: string[];

  @IsOptional()
  @IsIn(['LOGIN_VISIBLE', 'PRIVATE'])
  visibility?: 'LOGIN_VISIBLE' | 'PRIVATE';
}
