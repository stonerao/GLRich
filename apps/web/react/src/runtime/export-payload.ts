import type { PageFolder, ProjectPage } from '../api/projects';

export interface StandalonePayload {
    version: 1;
    project: { id: string; projectName: string; pageFolders?: PageFolder[] };
    pages: ProjectPage[];
    sceneData?: Record<string, unknown>;
    pageFolders?: PageFolder[];
    homePageUid?: string;
    apiBaseUrl?: string;
    desktop?: { platform: boolean; live: number; snapshots: number };
    fontCssMap?: Record<string, string>;
    industrialRuntime?: Record<string, unknown>;
    exportWarnings?: { dataSnapshots?: Array<{ pageUid: string; componentId: string; modelSnapshotMissing?: boolean }> };
}

export function standaloneExportPayload(): StandalonePayload | null {
    if (typeof window === 'undefined') return null;
    const globals = window as unknown as Record<string, unknown>;
    if (globals.__GLRICH_STANDALONE_EXPORT__ !== true) return null;
    const payload = globals.__GLRICH_EXPORT_PROJECT__ as StandalonePayload | undefined;
    if (!payload || payload.version !== 1 || !Array.isArray(payload.pages) || !payload.project) {
        throw new Error('运行包缺少有效的项目数据。');
    }
    if (payload.sceneData !== undefined && (!payload.sceneData || typeof payload.sceneData !== 'object' || Array.isArray(payload.sceneData))) {
        throw new Error('运行包缺少有效的三维场景。');
    }
    return payload;
}
export function standaloneApiBaseUrl(): string | undefined {
    const value = standaloneExportPayload()?.apiBaseUrl;
    if (typeof value !== 'string') return undefined;
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error('导出包业务服务地址无效');
    return url.href.replace(/\/+$/, '');
}
export function standaloneNativeApiBaseUrl(): string | undefined {
    const base = standaloneApiBaseUrl();
    if (!base) return undefined;
    const url = new URL(base);
    if (!url.pathname.endsWith('/api')) throw Error('导出包业务服务地址必须以 /api 结束');
    url.pathname = url.pathname.slice(0, -4);
    return url.href.replace(/\/+$/, '');
}
