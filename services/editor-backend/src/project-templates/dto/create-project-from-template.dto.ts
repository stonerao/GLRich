import { IsIn, IsOptional, IsUUID } from 'class-validator';

export class CreateProjectFromTemplateDto {
  @IsUUID()
  clientRequestId: string;

  templateId: string;
  expectedReleaseId?: string;
  projectName: string;
  description?: string;

  @IsOptional()
  @IsIn(['sample', 'pending'])
  dataMode?: 'sample' | 'pending';

  @IsOptional()
  @IsIn(['copy', 'reference'])
  sceneStrategy?: 'copy' | 'reference';
}
