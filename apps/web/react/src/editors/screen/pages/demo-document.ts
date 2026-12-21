import type { ProjectPage as ProjectPageVO, Project as ProjectVO } from '../../../api/projects'

export type PageContentPayload = Record<string, any>

export function parsePageContentJson(contentJson?: string | PageContentPayload | null): PageContentPayload {
  if (!contentJson) return {}
  if (typeof contentJson === 'object') return contentJson

  const text = contentJson.trim()
  if (!text || text === '{}') return {}

  const parsed = JSON.parse(text)
  return parsed && typeof parsed === 'object' ? parsed : {}
}

export function safeReadPageDemoModeEnabled(page?: Pick<ProjectPageVO, 'contentJson'> | null): boolean {
  try {
    const content = parsePageContentJson(page?.contentJson)
    return Boolean(content?.editCanvasConfig?.demoMode?.enabled)
  } catch (error) {
    return false
  }
}

export function isPageDemoModeEnabled(
  page: ProjectPageVO | null | undefined,
  currentPage: ProjectPageVO | null | undefined,
  currentCanvasConfig?: any
): boolean {
  if (!page) return false

  if (currentPage?.id === page.id && currentCanvasConfig) {
    return Boolean(currentCanvasConfig.demoMode?.enabled)
  }

  return safeReadPageDemoModeEnabled(page)
}

export function createPageContentWithDemoMode(
  contentJson: string | PageContentPayload | null | undefined,
  page: Pick<ProjectPageVO, 'pageRole' | 'pageUid'>,
  project: Pick<ProjectVO, 'id'> | null | undefined,
  enabled: boolean
): string {
  const content = parsePageContentJson(contentJson)
  const editCanvasConfig = {
    ...(content.editCanvasConfig || {})
  }

  content.editCanvasConfig = {
    ...editCanvasConfig,
    demoMode: {
      ...(editCanvasConfig.demoMode || {}),
      enabled
    },
    pageRole: page.pageRole || editCanvasConfig.pageRole || 'display',
    pageUid: page.pageUid || editCanvasConfig.pageUid || '',
    projectId: project?.id || editCanvasConfig.projectId || ''
  }

  return JSON.stringify(content)
}
