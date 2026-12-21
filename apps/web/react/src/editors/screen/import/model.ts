import { cloneComponentTrees, readDocument, walkComponents, type DataRecord, type ScreenDocument } from '@w3d/screen-core';

const isObject = (value: unknown): value is DataRecord => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function readPageImport(text: string): { document: ScreenDocument; complete: boolean } {
    let source: unknown;
    try { source = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { throw new Error('文件不是有效的 JSON，请检查文件内容'); }
    if (!isObject(source) || !Array.isArray(source.componentList)) throw new Error('文件缺少有效的页面组件列表');
    if (source.editCanvasConfig !== undefined && !isObject(source.editCanvasConfig) || source.requestGlobalConfig !== undefined && !isObject(source.requestGlobalConfig))
        throw new Error('页面画布或公共接口配置格式错误');
    const ids = new Set<string>();
    function validate(items: unknown[]) {
        for (const item of items) {
            if (!isObject(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id)) throw new Error('页面组件缺少 ID 或包含重复 ID');
            ids.add(item.id);
            const attr = item.attr;
            if (!isObject(attr) || !isObject(item.option) || !['x', 'y', 'w', 'h'].every(key => typeof attr[key] === 'number' && Number.isFinite(attr[key])) || Number(attr.w) < 0 || Number(attr.h) < 0)
                throw new Error('组件 ' + item.id + ' 的位置、尺寸或配置无效');
            for (const field of ['groupList', 'childrenList']) {
                const children = item[field];
                if (children != null && !Array.isArray(children)) throw new Error('组件 ' + item.id + ' 的子组件列表无效');
                if (Array.isArray(children)) validate(children);
            }
        }
    }
    validate(source.componentList);
    const result = readDocument(source as ScreenDocument);
    if (![result.editCanvasConfig.width, result.editCanvasConfig.height].every(value => typeof value === 'number' && Number.isFinite(value) && value > 0))
        throw new Error('页面画布尺寸无效');
    const canvas = source.editCanvasConfig;
    return { document: result, complete: isObject(canvas) && ['width', 'height'].every(key => typeof canvas[key] === 'number') && isObject(source.requestGlobalConfig) };
}

export function conflictingComponentIds(source: ScreenDocument, target: ScreenDocument): string[] {
    const existing = new Set([...walkComponents(target.componentList)].map(component => component.id));
    return [...walkComponents(source.componentList)].map(component => component.id).filter(id => existing.has(id));
}

export function appendPageComponents(target: ScreenDocument, source: ScreenDocument, createId: () => string): string[] {
    const nodes = [...walkComponents(source.componentList)], reserved = new Set([...walkComponents(target.componentList)].map(component => component.id));
    const allIds = new Set([...reserved, ...nodes.map(component => component.id)]), ids = new Map<string, string>();
    for (const component of nodes) {
        let id = component.id;
        if (reserved.has(id)) { do { id = createId(); } while (allIds.has(id)); allIds.add(id); }
        ids.set(component.id, id);
    }
    const changed = [...ids].some(([before, after]) => before !== after);
    let cursor = 0;
    const components = changed ? cloneComponentTrees(source.componentList, () => ids.get(nodes[cursor++].id)!) : structuredClone(source.componentList);
    target.componentList.push(...components);
    return components.map(component => component.id);
}

export function replacePageDocument(target: ScreenDocument, source: ScreenDocument) {
    const identity = { projectId: target.editCanvasConfig.projectId, pageUid: target.editCanvasConfig.pageUid };
    for (const key of Object.keys(target)) delete target[key];
    for (const [key, value] of Object.entries(structuredClone(source)))
        Object.defineProperty(target, key, { value, configurable: true, enumerable: true, writable: true });
    Object.assign(target.editCanvasConfig, identity);
}
