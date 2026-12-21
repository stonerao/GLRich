import { findComponentById, type ScreenSession, type ScreenComponent } from '@w3d/screen-core';
import type { PersistProject } from '@w3d/editor-w3d-react';
import { readToken } from '../../../api/client';
import { assertEmbeddedSceneWritable } from './write-guard';

const fingerprint = (component: ScreenComponent) => JSON.stringify([component.option.projectData ?? null, component.option.projectSource ?? null]);
export function createEmbeddedPersistence(parent: ScreenSession, id: string, view: ScreenSession = parent): PersistProject {
    const initial = parent.getSnapshot(), target = findComponentById(initial.document, id);
    if (!target || (target.key || target.chartConfig?.key) !== 'W3DEditor') throw new Error('三维组件已不存在');
    if (target.option.projectSource) throw new Error('引用的场景快照请在源项目编辑，或转为独立场景后编辑');
    let baseline = fingerprint(target);
    const actor = readToken();
    const identity = JSON.stringify([initial.document.editCanvasConfig.projectId, initial.document.editCanvasConfig.pageUid]);
    return async ({ projectData, expectedRevision, signal, origin = 'user' }) => {
        signal.throwIfAborted();
        if (readToken() !== actor) throw new Error('登录身份已变化，请用原账号保存，或重新打开场景');
        const snapshot = parent.getSnapshot(), current = assertEmbeddedSceneWritable(parent, view, id, { allowAgent: origin === 'agent' });
        if (identity !== JSON.stringify([snapshot.document.editCanvasConfig.projectId, snapshot.document.editCanvasConfig.pageUid]) || fingerprint(current) !== baseline) throw new Error('原三维场景已变化，请关闭后重新打开编辑');
        if (origin === 'agent' && expectedRevision !== snapshot.draftRevision) throw new Error('页面版本已变化，请重新打开场景并生成计划');
        const receipt = await parent.commit({ label: '保存嵌入三维场景', origin }, snapshot.draftRevision, document => {
            const component = findComponentById(document, id)!;
            component.option.projectData = structuredClone(projectData);
        });
        baseline = fingerprint(findComponentById(parent.getSnapshot().document, id)!);
        return receipt;
    };
}
