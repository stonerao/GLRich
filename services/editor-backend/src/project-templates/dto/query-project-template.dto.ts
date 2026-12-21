export class QueryProjectTemplateDto {
  pageNum?: number;
  pageSize?: number;
  keyword?: string;
  projectType?: string;
  category?: string;
  source?: 'BUILTIN' | 'USER';
  includeDisabled?: boolean | string;
  scenario?: string;
  visualStyle?: string;
}
