/**
 * 导航类型常量定义
 */

/** 打开方式选项 */
export const OPEN_MODE_OPTIONS = [
    { label: '当前页面', value: 'self' },
    { label: '新建标签页', value: 'newTab' },
    { label: '弹出新窗口', value: 'newWindow' },
    { label: '父窗口', value: 'parent' },
    { label: '顶级窗口', value: 'top' }
];

export function navigationActionValues(config: {
    url?: unknown;
    target?: unknown;
    externalUrl?: unknown;
    openMode?: unknown;
    delay?: unknown;
    delayUnit?: unknown;
}) {
    const legacy = config.url !== undefined && config.target !== undefined &&
        config.externalUrl === undefined && config.openMode === undefined;
    const targets: Record<string, string> = { _self: 'self', _blank: 'newTab', _parent: 'parent', _top: 'top' };
    const delayUnit = legacy || config.delayUnit === 'ms' ? 'ms' : 's';
    return {
        legacy,
        externalUrl: String(config.externalUrl ?? config.url ?? ''),
        openMode: String(config.openMode || (legacy ? targets[String(config.target)] : undefined) || 'self'),
        delayUnit,
        delayMs: Math.max(0, Number(config.delay ?? 0) * (delayUnit === 'ms' ? 1 : 1000))
    };
}

/** 页面级目标（无需选择组件） */
export const PAGE_LEVEL_TARGET = '__PAGE_LEVEL__';

export const SUBROUTE_PARAMETER_PREFIX = 'sub.';

const systemRouteParameters = new Set([
    'pageUid', 'pageId', 'page', 'subPageUid', 'releaseId', 'expectedRevision',
    'demoSessionId', 'demoIdleTimeoutMs', 'demoIdleTimeoutMinutes'
]);

export function isSystemRouteParameter(name: string) {
    return systemRouteParameters.has(name);
}

export function isRouteParameterName(name: string) {
    return Boolean(name) && !isSystemRouteParameter(name) && !name.startsWith(SUBROUTE_PARAMETER_PREFIX);
}
