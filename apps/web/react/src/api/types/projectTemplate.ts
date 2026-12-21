export interface ProjectTemplate {
  id: string
  source?: 'BUILTIN' | 'USER'
  builtinKey?: string | null
  templateVersion?: number
  scenario?: string | null
  visualStyle?: string | null
  pageCount?: number
  projectId: string
  releaseId: string
  templateName: string
  templateDesc?: string
  coverImage?: string
  projectType?: string
  category?: string
  tags?: string[]
  status: 'ENABLED' | 'DISABLED'
  visibility: 'LOGIN_VISIBLE' | 'PRIVATE'
  createdBy: string
  creatorName?: string
  useCount: number
  viewCount: number
  canManage?: boolean
  createdAt?: string
  updatedAt?: string
}

export interface QueryProjectTemplateDTO {
  includeDisabled?: boolean
  source?: 'BUILTIN' | 'USER'
  scenario?: string
  visualStyle?: string
  pageNum?: number
  pageSize?: number
  keyword?: string
  projectType?: string
  category?: string
}

export interface CreateProjectTemplateDTO {
  projectId: string
  expectedReleaseId?: string
  templateName: string
  templateDesc?: string
  coverImage?: string
  category?: string
  tags?: string[]
  visibility?: ProjectTemplate['visibility']
}

export interface UpdateProjectTemplateDTO {
  id: string
  templateName?: string
  templateDesc?: string
  coverImage?: string
  category?: string
  tags?: string[]
  status?: 'ENABLED' | 'DISABLED'
}

export interface CreateProjectFromTemplateDTO {
  clientRequestId: string
  expectedReleaseId?: string
  sceneStrategy?: 'copy' | 'reference'
  dataMode?: 'sample' | 'pending'
  templateId: string
  projectName: string
  description?: string
}

export interface ProjectTemplateDetail extends ProjectTemplate {
  sceneData?: Record<string, any> | null
  dataFields?: Array<{ name: string; field: string; unit: string }>
  versionNo?: number | null
  versionName?: string | null
  pageCount?: number
  homePageUid?: string
  pageFolders?: Array<{
    id: string
    name: string
    parentId?: string | null
    order?: number
  }>
  pages?: Array<{
    id: string
    sourcePageId?: string
    pageUid: string
    pageName: string
    contentJson?: string
    description?: string
    folderId?: string | null
    sortOrder?: number
    isHome?: number
  }>
}

export interface CreateProjectFromTemplateResult {
  projectId: string
  projectType: string
  sceneStrategy: 'copy' | 'reference'
  sceneProjects: Array<{ projectId: string; releaseId: string; sceneHash: string; revision: string }>
}
