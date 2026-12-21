import { record, type ScreenComponent } from '@w3d/screen-core';

export function embeddedProjectData(component?: ScreenComponent) {
  return component?.option.projectData || record(component?.chartConfig?.option).projectData;
}

export interface SceneProjectSource {
  projectId: string
  projectName: string
  kind: 'draft' | 'published'
  revision: string
  releaseId: string
  versionName: string
  syncedAt: string
}

export interface SceneProjectSelection {
  source: SceneProjectSource
  projectData: Record<string, any>
}

export function extractSceneProjectData(config: any): Record<string, any> {
  const data = config?.w3dProjectData || config?.projectData || config
  if (!data || typeof data !== 'object' || (!data.scene && !Array.isArray(data.components))) {
    throw new Error('该三维项目尚未保存工程数据，请先打开源项目保存')
  }
  return data
}

export function createSceneProjectSelection(
  project: { id: string; name: string; updatedAt?: string; draftRevision?: number; config?: any },
  release?: { id: string; versionName: string; configSnapshot?: any }
): SceneProjectSelection {
  const projectData = extractSceneProjectData(release ? release.configSnapshot : project.config)
  return {
    source: {
      projectId: project.id,
      projectName: project.name,
      kind: release ? 'published' : 'draft',
      revision: release?.id || `${project.draftRevision ?? ''}:${project.updatedAt || projectData.savedAt || ''}`,
      releaseId: release?.id || '',
      versionName: release?.versionName || '已保存草稿',
      syncedAt: new Date().toISOString()
    },
    // 快照随二维页面发布冻结；运行时与其他实例均不能修改它。
    projectData: JSON.parse(JSON.stringify(projectData))
  }
}
