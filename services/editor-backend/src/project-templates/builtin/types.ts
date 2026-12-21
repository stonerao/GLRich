export interface BuiltinTemplate {
  key: string;
  version: number;
  name: string;
  description: string;
  category: string;
  scenario: string;
  visualStyle: string;
  projectType: '2d' | '3d';
  coverImage: string;
  tags: string[];
  config: Record<string, unknown>;
  pages?: Array<{
    pageUid: string;
    pageName: string;
    width: number;
    height: number;
    backgroundColor: string;
    content: Record<string, unknown>;
  }>;
  pageSet?: string;
  entryPageUid?: string;
}

export interface BuiltinCatalog {
  templates: BuiltinTemplate[];
  pageSets?: Record<string, NonNullable<BuiltinTemplate['pages']>>;
}
