import { record, type ScreenSession } from '@w3d/screen-core';
import { ApiError, readToken } from '../../../api/client';
import { fetchPage, persistPage, type ProjectPage } from '../../../api/projects';
import { createPageContentWithDemoMode, safeReadPageDemoModeEnabled } from './demo-document';

export function pageDemoModeEnabled(page: ProjectPage, currentPageUid: string, session: ScreenSession) {
    return page.pageUid === currentPageUid
        ? Boolean(record(session.getSnapshot().document.editCanvasConfig.demoMode).enabled)
        : safeReadPageDemoModeEnabled(page);
}

export function setCanvasDemoMode(session: ScreenSession, enabled: boolean, execute: ScreenSession['execute'] = session.execute) {
    execute({ label: enabled ? '设为演示页面' : '取消演示页面' }, draft => {
        draft.editCanvasConfig.demoMode = { ...record(draft.editCanvasConfig.demoMode), enabled };
    });
}

export async function setPageDemoMode(projectId: string, currentPageUid: string, target: ProjectPage, session: ScreenSession, enabled: boolean, signal: AbortSignal, owner: ReturnType<ScreenSession['lockForPageOperation']>) {
    const token = readToken();
    const assertActive = () => {
        if (signal.aborted) throw new DOMException('页面操作已取消', 'AbortError');
        if (readToken() !== token) throw Error('登录身份已变化，请重新打开编辑器核对页面设置');
    };
    assertActive();
    if (target.pageRole === 'control') throw Error('操作页不能设为演示页面');
    if (target.pageUid === currentPageUid) {
        setCanvasDemoMode(session, enabled, owner.execute);
        const receipt = await owner.save();
        assertActive();
        return receipt;
    }
    const expectedRevision = session.getSnapshot().draftRevision;
    const page = await fetchPage(projectId, target.pageUid, signal);
    assertActive();
    if (page.pageRole === 'control') throw Error('操作页不能设为演示页面');
    const content: unknown = page.contentJson?.trim() ? JSON.parse(page.contentJson) : {};
    if (!content || typeof content !== 'object' || Array.isArray(content)) throw Error('页面内容不是可编辑的文档，请先核对页面内容');
    const contentJson = createPageContentWithDemoMode(record(content), page, { id: projectId }, enabled);
    let receipt;
    try {
        receipt = await persistPage({ projectId, pageUid: page.pageUid, contentJson, expectedRevision, signal });
    } catch (reason) {
        if (reason instanceof ApiError && (reason.status === 0 || reason.status >= 500)) throw Error('演示设置保存结果尚未确认，请重新加载并核对工程版本');
        throw reason;
    }
    assertActive();
    session.adoptRevision(receipt.draftRevision);
    return receipt;
}
