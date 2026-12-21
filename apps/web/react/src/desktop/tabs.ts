export interface DesktopTabs {
    open(href: string, title: string, fresh?: boolean): Window;
    report(page: Window, pathname: string, title: string): void;
    tasks(): DesktopTask[];
}

export interface DesktopTask {
    title: string;
    status: string;
    activate: () => void;
}

declare global {
    interface Window { glrichCurrentTask?: DesktopTask; __GLRICH_PACKAGE_API__?: number }
    interface Window { glrichDesktopTabs?: DesktopTabs; __GLRICH_EXTENSION_API__?: number; __GLRICH_BUILTIN_API__?: number; __GLRICH_MODELING_API__?: number; __GLRICH_AGENT_API__?: number; __GLRICH_COMMAND_API__?: number; __GLRICH_CHAT_API__?: number }
}

export function desktopPackagingAvailable() {
    return import.meta.env?.MODE === 'desktop' && Boolean(desktopTabs()) && window.parent.__GLRICH_PACKAGE_API__ === 1;
}

export function desktopExtensionsAvailable() {
    if (import.meta.env?.MODE !== 'desktop' || window.parent === window) return false;
    try { return window.parent.__GLRICH_EXTENSION_API__ === 1 && Boolean(desktopTabs()); }
    catch { return false; }
}

export function desktopBuiltinsAvailable() {
    return desktopExtensionsAvailable() && window.parent.__GLRICH_BUILTIN_API__ === 1;
}
export function desktopModelingAvailable() {
    return desktopBuiltinsAvailable() && window.parent.__GLRICH_MODELING_API__ === 1;
}
export function desktopAgentAvailable() {
    return desktopBuiltinsAvailable() && window.parent.__GLRICH_AGENT_API__ === 1;
}
export function desktopCommandsAvailable() {
    return desktopAgentAvailable() && window.parent.__GLRICH_COMMAND_API__ === 1;
}

export function desktopTabs() {
    if (import.meta.env.MODE !== 'desktop' || window.parent === window) return;
    try { return window.parent.glrichDesktopTabs; }
    catch { return undefined; }
}

export function workspaceHref(path: string) {
    return import.meta.env.BASE_URL + path.replace(/^\//, '');
}

// 浏览器预留弹窗以保留用户手势，桌面端在保存成功后才创建预览标签。
export function preparePreviewTab(title: string) {
    const desktop = desktopTabs();
    const popup = desktop ? null : window.open('', '_blank');
    if (!desktop && !popup) throw Error('请允许浏览器打开预览窗口。');
    if (popup) popup.opener = null;
    return {
        show(target: URL, connect?: (tab: Window) => void) {
            const tab = desktop ? desktop.open(target.href, title, Boolean(connect)) : popup;
            if (!tab || tab.closed) return;
            connect?.(tab);
            if (!desktop) tab.location.href = target.href;
        },
        cancel() { popup?.close(); }
    };
}
