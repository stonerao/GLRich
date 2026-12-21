export const AGENT_POINTER_ONLY_MESSAGE = 'prepareFromGround 仅允许真实指针射线调用；AI 请使用语义漫游准备并等待用户点选地面';

const isTrustedPointerMethod = (name) => String(name || '').trim() === 'prepareFromGround';

/** @param {unknown} type @param {{methodName?: unknown, method?: unknown} | null | undefined} params */
export function isAgentTrustedPointerCall(type, params) {
    return (type === 'call_component_method' || type === 'w3d.call_component_method') && isTrustedPointerMethod(params?.methodName || params?.method);
}

function filterMethods(methods) {
    return methods.filter(method => !isTrustedPointerMethod(typeof method === 'string' ? method : method?.name));
}

/** 只过滤提供给 Agent 的能力视图；原始 SDK 目录及人工操作保持完整。 @template T @param {T} value @returns {T} */
export function filterAgentComponentCapability(value) {
    if (Array.isArray(value)) return /** @type {T} */ (value.map(filterAgentComponentCapability));
    if (!value || typeof value !== 'object') return value;
    const source = /** @type {Record<string, any>} */ (value);
    if (source.type === 'FirstPersonControls') {
        const result = { ...source };
        for (const key of ['methods', 'methodDefinitions']) if (Array.isArray(source[key])) result[key] = filterMethods(source[key]);
        if (source.counts && Array.isArray(result.methods)) result.counts = { ...source.counts, methods: result.methods.length };
        if (source.metadata && typeof source.metadata === 'object' && !Array.isArray(source.metadata)) {
            const metadata = { ...source.metadata };
            for (const key of ['methods', 'methodDefinitions']) if (Array.isArray(metadata[key])) metadata[key] = filterMethods(metadata[key]);
            if (metadata.counts && Array.isArray(metadata.methods)) metadata.counts = { ...metadata.counts, methods: metadata.methods.length };
            result.metadata = metadata;
        }
        return /** @type {T} */ (result);
    }
    if (Array.isArray(source.items)) return /** @type {T} */ ({ ...source, items: source.items.map(filterAgentComponentCapability) });
    if (source.component) return /** @type {T} */ ({ ...source, component: filterAgentComponentCapability(source.component) });
    return value;
}
