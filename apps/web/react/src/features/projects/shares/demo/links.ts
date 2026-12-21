import type { ManagedProjectShare } from '../../../../api/shares';
import { projectShareUrl } from '../format';

export interface DemoLinkSelection {
    displayPageUid: string;
    controlPageUid: string;
    sessionId: string;
    idleMinutes: number;
}

export function demoPairLinks(share: ManagedProjectShare, selection: DemoLinkSelection) {
    const pages = share.pageShares || [];
    const display = pages.find(
        (page) =>
            page.pageUid === selection.displayPageUid &&
            page.pageRole !== 'control' &&
            page.demoModeEnabled
    );
    const control = pages.find(
        (page) => page.pageUid === selection.controlPageUid && page.pageRole === 'control'
    );
    if (!display || !control) throw Error('请从当前发布版本选择已开启演示模式的展示页和操作页');
    const idleMinutes = Math.min(
        1440,
        Math.max(1, Math.round(Number.isFinite(selection.idleMinutes) ? selection.idleMinutes : 60))
    );
    const url = (pageUid: string) => {
        const value = new URL(projectShareUrl(share.shareCode));
        value.search = new URLSearchParams({
            pageUid,
            demoSessionId: selection.sessionId,
            demoIdleTimeoutMinutes: String(idleMinutes)
        }).toString();
        return value.href;
    };
    return { displayUrl: url(display.pageUid), controlUrl: url(control.pageUid), idleMinutes };
}

export function demoPairText(pair: ReturnType<typeof demoPairLinks>) {
    return (
        '演示端\n' +
        pair.displayUrl +
        '\n操作端\n' +
        pair.controlUrl +
        '\n空闲释放 ' +
        pair.idleMinutes +
        ' 分钟'
    );
}
