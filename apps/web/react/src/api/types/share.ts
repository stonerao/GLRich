export enum ShareStatus {
  DISABLED = 0,
  ENABLED = 1
}

export type ShareRouteNavPreset = 'dark-tech' | 'glass' | 'light-clean' | 'minimal'
export type ShareRouteNavPosition = 'left' | 'right'
export type PageRole = 'display' | 'control'

export interface ShareRouteNavConfig {
  visible?: boolean
  preset?: ShareRouteNavPreset
  position?: ShareRouteNavPosition
  defaultCollapsed?: boolean
  showProjectName?: boolean
  showHomeBadge?: boolean
  showPageIcon?: boolean
  width?: number
  accentColor?: string
}

export interface ProjectShareDTO {
  id?: string
  projectId: string
  releaseId?: string
  expectedReleaseId?: string
  shareName?: string
  password?: string
  expireTime?: number | null
  maxVisitCount?: number | null
  shareCode?: string
  versionRemark?: string
  routeNavConfig?: ShareRouteNavConfig
}

export interface ProjectPageShareVO {
  id: string
  sourcePageId: string
  pageUid: string
  pageName: string
  defaultUrl: string
  shortCode?: string
  shortUrl?: string
  hasPassword: boolean
  visitCount: number
  status: number
  isHome?: boolean
  pageRole?: PageRole
  demoModeEnabled?: boolean
}

export interface ProjectShareVO {
  id: string
  projectId: string
  projectName: string
  ownerName?: string
  ownerUsername?: string
  coverImage?: string
  releaseId?: string
  releaseVersionNo?: number
  shareCode: string
  shareUrl: string
  shareName?: string
  hasPassword: boolean
  expireTime?: string
  visitCount: number
  maxVisitCount?: number
  status: ShareStatus
  version?: number
  versionRemark?: string
  routeNavConfig?: ShareRouteNavConfig
  publishTime?: string
  createTime?: string
  updateTime?: string
  createdAt?: string
  updatedAt?: string
  createBy?: string
  pageShares?: ProjectPageShareVO[]
}

export interface SharePageVO {
  id: string
  sourcePageId?: string
  pageUid: string
  pageName: string
  pageCode?: string
  description?: string
  pageUrl?: string
  folderId?: string | null
  width?: number
  height?: number
  backgroundColor?: string
  backgroundImage?: string
  publishedContentJson?: string
  parentPageUid?: string | null
  defaultChildPageUid?: string | null
  isHome: boolean
  pageRole?: PageRole
  sortOrder?: number
}

export interface ShareProjectVO {
  shareCode: string
  projectId: string
  projectName: string
  description?: string
  coverImage?: string
  theme?: string
  defaultWidth?: number
  defaultHeight?: number
  hasPassword?: boolean
  routeNavConfig?: ShareRouteNavConfig
  isExpired?: boolean
  isDisabled?: boolean
  isOverLimit?: boolean
  pageFolders?: Array<{
    id: string
    name: string
    parentId?: string | null
    order?: number
  }>
  pages: SharePageVO[]
}

export interface ShareCheckResult {
  valid: boolean
  hasPassword?: boolean
  isExpired?: boolean
  isDisabled?: boolean
  isOverLimit?: boolean
  message?: string
}

export interface ShareListParams {
  pageNum?: number
  pageSize?: number
  projectName?: string
  projectId?: string
}
