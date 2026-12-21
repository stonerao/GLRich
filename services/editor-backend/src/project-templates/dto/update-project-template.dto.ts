export class UpdateProjectTemplateDto {
  id: string;
  templateName?: string;
  templateDesc?: string;
  coverImage?: string;
  category?: string;
  tags?: string[];
  status?: 'ENABLED' | 'DISABLED';
}
