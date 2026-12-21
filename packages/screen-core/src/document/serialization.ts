import type { ScreenComponent, ScreenDocument } from './types.js';

export function createEmptyDocument(options: { width?: number; height?: number; name?: string } = {}): ScreenDocument {
    return {
        editCanvasConfig: { width: options.width ?? 1920, height: options.height ?? 1080, projectName: options.name ?? '' },
        componentList: [],
        requestGlobalConfig: {}
    };
}

export function readDocument(content: string | ScreenDocument,
    defaults: Parameters<typeof createEmptyDocument>[0] = {}): ScreenDocument {
    const source: unknown = typeof content === 'string' ? JSON.parse(content || '{}') : structuredClone(content);
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('页面内容必须为 JSON 对象');
    const document = source as Partial<ScreenDocument>;
    if (document.componentList !== undefined && !Array.isArray(document.componentList)) throw new Error('页面组件列表格式错误');
    const empty = createEmptyDocument(defaults);
    return {
        ...source,
        editCanvasConfig: { ...empty.editCanvasConfig, ...document.editCanvasConfig },
        componentList: document.componentList ?? [],
        requestGlobalConfig: document.requestGlobalConfig ?? {}
    };
}

export const serializeDocument = (document: ScreenDocument) => JSON.stringify(document);

export function* walkComponents(components: readonly ScreenComponent[]): Generator<ScreenComponent> {
    for (const component of components) {
        yield component;
        if (component.groupList) yield* walkComponents(component.groupList);
        if (component.childrenList) yield* walkComponents(component.childrenList);
    }
}

export function findComponentById(document: ScreenDocument, id: string) {
    return [...walkComponents(document.componentList)].find(component => component.id === id);
}

export function freezeDocument<T>(value: T): T {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freezeDocument);
    }
    return value;
}

export function shareUnchanged<T>(before: T, after: T): T {
    if (Object.is(before, after)) return before;
    if (!before || !after || typeof before !== 'object' || typeof after !== 'object' ||
        Array.isArray(before) !== Array.isArray(after)) return after;
    // 编辑值可能复用已冻结的快照子树，先复制才能安全计算结构共享。
    if (Object.isFrozen(after)) return shareUnchanged(before, structuredClone(after));
    const previous = before as Record<string, unknown>;
    const next = after as Record<string, unknown>;
    const keys = Object.keys(next);
    let same = keys.length === Object.keys(previous).length;
    for (const key of keys) {
        if (!Object.hasOwn(previous, key)) { same = false; continue; }
        next[key] = shareUnchanged(previous[key], next[key]);
        if (next[key] !== previous[key]) same = false;
    }
    return same ? before : after;
}
