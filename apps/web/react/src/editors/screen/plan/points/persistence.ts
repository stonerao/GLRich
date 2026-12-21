import { findComponentById, record, type DataRecord, type ScreenSession } from '@w3d/screen-core';
import { requestData } from '../../../../api/client';
import { createSceneProjectSelection, type SceneProjectSource } from '../../w3d/source-model';

export function patchCameraPointConfig(projectData: DataRecord, ref: string, patch: DataRecord) {
    const data = structuredClone(projectData), components = Array.isArray(data.components) ? data.components.map(record) : [], matches = components.filter(item => item.type === 'CameraPointManager' && [record(item.config).id, item.id, item.name].includes(ref));
    if (matches.length !== 1) throw Error('保存快照中的点位组件引用缺失或不唯一');
    matches[0].config = { ...record(matches[0].config), ...structuredClone(patch) }; return data;
}
export async function createPointPersistence(source: SceneProjectSource | null, session: ScreenSession | undefined, componentId: string, valid: () => void, signal: AbortSignal) {
    if (!source || source.kind !== 'draft') return null;
    const [project, permission] = await Promise.all([
        requestData<DataRecord>('/w3d-api/projects/' + encodeURIComponent(source.projectId), { baseURL: '', signal }),
        requestData<DataRecord>('/project/detail', { params: { id: source.projectId }, signal })
    ]); valid();
    const expected = Number(source.revision.split(':')[0]);
    if (!Number.isInteger(expected) || project.draftRevision !== expected) throw Error(`源三维已有新版本（当前 ${project.draftRevision}，快照 ${expected}），请先明确同步源项目再编辑`);
    if (!['OWNER', 'EDIT'].includes(String(permission.currentUserPermission)) || record(project.config).templateSource) return null;
    let saved = project;
    const base = session ? JSON.stringify([findComponentById(session.getSnapshot().document, componentId)?.option.projectSource, findComponentById(session.getSnapshot().document, componentId)?.option.projectData]) : '';
    return {
        async save(ref: string, patch: DataRecord) {
            valid(); signal.throwIfAborted();
            const current = session ? findComponentById(session.getSnapshot().document, componentId) : null;
            if (session && JSON.stringify([current?.option.projectSource, current?.option.projectData]) !== base) throw Error('二维场景快照已变化，请先处理当前草稿');
            const config = record(saved.config), data = patchCameraPointConfig(record(config.w3dProjectData || config.projectData), ref, patch), revision = Number(saved.draftRevision);
            saved = await requestData<DataRecord>('/w3d-api/projects/' + encodeURIComponent(source.projectId), { baseURL: '', method: 'PUT', signal, data: { expectedRevision: revision, config: { ...config, w3dProjectData: data }, draftUpdatedAt: new Date().toISOString() } });
            if (saved.draftRevision !== revision + 1) throw Error('源三维保存回执版本无效，请核对来源后再操作');
            return { success: true, sourceRevision: saved.draftRevision, message: '源三维点位已保存' };
        },
        async finalize(receipt: DataRecord) {
            if (!session) return { ...receipt, synced: false, message: `源三维已保存为版本 ${saved.draftRevision}；当前为运行预览，请在二维编辑器明确同步来源并保存页面` };
            try {
                valid();
                const current = findComponentById(session.getSnapshot().document, componentId);
                if (JSON.stringify([current?.option.projectSource, current?.option.projectData]) !== base) throw Error('二维场景快照已变化');
                const selection = createSceneProjectSelection(saved as unknown as Parameters<typeof createSceneProjectSelection>[0]);
                await session.commit({ label: '同步已保存的摄像头点位', origin: 'user' }, session.getSnapshot().draftRevision, document => { const component = findComponentById(document, componentId); if (!component) throw Error('原场景组件已移除'); component.option.projectSource = selection.source; component.option.projectData = selection.projectData; });
                return { ...receipt, synced: true, message: '源三维已保存，二维快照已同步' };
            } catch (reason) { return { ...receipt, synced: false, message: `源三维已保存为版本 ${saved.draftRevision}；二维快照未同步，请显式重新同步：${reason instanceof Error ? reason.message : '页面身份已变化'}` }; }
        }
    };
}
