export interface ShareLinkVO {
  id: string
  shareId: string
  projectId: string
  releaseId: string
  releasePageId?: string | null
  linkType: 'PROJECT' | 'PAGE'
  code: string
  fullPath: string
  targetPageUid?: string | null
  expireTime?: string | null
  maxVisitCount?: number | null
  visitCount: number
  status: number
  createdAt: string
  updatedAt: string
}
