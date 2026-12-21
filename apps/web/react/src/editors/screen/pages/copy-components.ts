import { PageLockConflictError, RevisionConflictError, pasteComponents, readDocument, serializeDocument, walkComponents, type ScreenClipboard, type ScreenDocument } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { fetchPage, persistPageWithLock, type Project } from '../../../api/projects';
import { projectMutationUncertain } from '../../../features/projects/mutation';
import { copyPageDataBindings } from '../data/copy-bindings';
import type { PageOperation } from './operation';

export function appendCopiedComponents(target: ScreenDocument, source: ScreenDocument, clipboard: ScreenClipboard, allocate = () => crypto.randomUUID()) {
    const originalIds = [...walkComponents(clipboard.components)].map(component => component.id);
    const ids = new Map<string, string>();
    let index = 0;
    pasteComponents(target, clipboard, () => {
        const id = allocate();
        ids.set(originalIds[index++], id);
        return id;
    }, { x: 0, y: 0, preserveLock: true });
    const copied = new Set(ids.values());
    copyPageDataBindings(source, target, target.componentList.filter(component => copied.has(component.id)), ids, allocate);
    return target;
}

export async function saveCopiedComponents(op: PageOperation, project: Project, pageUid: string, expectedRevision: number, source: ScreenDocument, clipboard: ScreenClipboard) {
    const page = await op.run(signal => fetchPage(project.id, pageUid, signal));
    if (page.draftRevision !== expectedRevision) throw Error('工程版本已变化，请同步最新版本后重新复制');
    const document = readDocument(page.contentJson || '{}', { width: page.width ?? project.defaultWidth, height: page.height ?? project.defaultHeight, name: project.projectName });
    appendCopiedComponents(document, source, clipboard);
    const contentJson = serializeDocument(document);
    const persist = persistPageWithLock(undefined, readToken());
    try {
        const { draftRevision } = await op.run(signal => persist({ projectId: project.id, pageUid, contentJson, expectedRevision, signal }));
        return { ...page, contentJson, draftRevision };
    } catch (reason) {
        if (!(reason instanceof PageLockConflictError || reason instanceof RevisionConflictError) && projectMutationUncertain(reason)) {
            throw Error('复制结果尚未确认，请打开目标页面核对后再重试');
        }
        throw reason;
    }
}
