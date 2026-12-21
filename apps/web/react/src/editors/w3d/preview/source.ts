import type { Config } from '@w3d/editor-w3d-react';
import { readToken, requestData } from '../../../api/client';
import { fetchW3DProject } from '../../../api/w3d';
import { assertPreviewRevision } from '../../preview-revision';
import type { SceneProjectSource } from '../../screen/w3d/source-model';

export type W3DPreviewTarget = { mode: 'draft'; expectedRevision?: string } | { mode: 'published' } | { mode: 'release'; releaseId: string };
export interface W3DPreviewSource { projectId: string; name: string; mode: W3DPreviewTarget['mode']; draftRevision?: number; projectData: Config; source: SceneProjectSource }
interface PublishedRelease { id: string; projectName?: string; projectType?: string; versionName: string; configSnapshot?: Config | null }
const isProject = (value: unknown): value is Config => Boolean(value && typeof value === 'object' && !Array.isArray(value) && ['scene', 'components', 'variables', 'alarmRules'].some(key => key in value));
export function extractPreviewProject(config: Config): Config | null {
    const candidates = [config.w3dProjectData, config.projectData, config];
    return candidates.find(isProject) ?? candidates.find((value): value is Config =>
        Boolean(value && typeof value === 'object' && !Array.isArray(value) && 'sceneConfig' in value &&
            value.sceneConfig && typeof value.sceneConfig === 'object' && !Array.isArray(value.sceneConfig))) ?? null;
}
export async function loadW3DPreviewSource(projectId: string, target: W3DPreviewTarget, signal?: AbortSignal): Promise<W3DPreviewSource> {
    if (!projectId) throw new Error('缺少项目ID');
    const actor = readToken();
    const { mode } = target;
    const draft = mode === 'draft' ? await fetchW3DProject(projectId, signal) : undefined;
    const release = mode === 'draft' ? undefined : await requestData<PublishedRelease>(mode === 'release' ? '/project-release/detail' : '/project-release/current', {
        params: mode === 'release' ? { projectId, releaseId: target.releaseId } : { projectId }, signal,
    });
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开预览');
    if (mode === 'draft' && target.expectedRevision !== undefined) assertPreviewRevision(target.expectedRevision, draft?.draftRevision);
    if (mode === 'release' && release?.id !== target.releaseId) throw Error('读取到的三维版本与所选版本不一致');
    const projectType = release?.projectType || draft?.projectType;
    if (projectType && projectType !== '3d') throw Error('请选择三维项目');
    const projectData = extractPreviewProject(release?.configSnapshot || draft?.config || {});
    if (!projectData) throw new Error(mode === 'draft' ? '当前草稿没有可用的三维项目数据' : '当前发布版本没有可用的三维项目数据');
    const name = release?.projectName || draft?.name || '未命名项目';
    return { projectId, name, mode, draftRevision: draft?.draftRevision, projectData, source: { projectId, projectName: name, kind: release ? 'published' : 'draft', revision: release?.id || `${draft?.draftRevision ?? ''}:`, releaseId: release?.id || '', versionName: release?.versionName || '已保存草稿', syncedAt: new Date().toISOString() } };
}
