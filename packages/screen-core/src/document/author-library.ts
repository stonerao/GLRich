import { cloneComponentTrees } from './clipboard.js';
import { walkComponents } from './serialization.js';
import type { DataRecord, ScreenComponent, ScreenDocument } from './types.js';

export type { ScreenComponent } from './types.js';
export { buildBuiltinCombination } from './builtin-combinations/build.js';

export interface PublishedCustomSource {
    id: string; name: string; template: string; script: string; style: string; manifest: DataRecord;
}
export interface PublishedCombinationSource {
    name: string;
    definition: { components: ScreenComponent[]; bounds: { w: number; h: number } };
}

export function customChartConfig(component: PublishedCustomSource) {
    const key = 'CustomComponent_' + component.id, manifest = structuredClone(component.manifest);
    return { key, chartKey: 'V' + key, conKey: 'VC' + key, title: component.name, category: 'Custom', categoryName: '自定义组件', package: 'CustomComponents', packageName: '自定义组件', chartFrame: 'common', redirectComponent: 'CustomComponents/Custom/CustomComponentRenderer',
        visualChannels: manifest.visualChannels || [], exposedProperties: manifest.exposedProperties || [], eventTriggers: manifest.events || [] };
}

export function createCustomInstance(source: PublishedCustomSource, id: string): ScreenComponent {
    const chartConfig = customChartConfig(source);
    return { id, key: chartConfig.key, isGroup: false, layer: 0, chartConfig, attr: { x: 50, y: 50, w: 240, h: 140, offsetX: 0, offsetY: 0, zIndex: 1 }, status: { lock: false, hide: false, editorHide: false },
        styles: { opacity: 1, filterShow: false, rotateZ: 0, rotateX: 0, rotateY: 0, skewX: 0, skewY: 0, blendMode: 'normal', animations: [] }, preview: { overFlowHidden: false }, responsive: { enabled: false, xMode: 'scale', yMode: 'scale', keepAspectRatio: false }, theme: { enabled: false },
        option: { componentId: source.id, componentName: source.name, template: source.template, script: source.script, style: source.style, manifest: structuredClone(source.manifest), dataset: {}, backgroundColor: 'transparent', borderWidth: 0, borderColor: '#ffffff', borderRadius: 0, paddingX: 0, paddingY: 0 },
        request: { requestDataType: 0, requestUrl: '', requestHttpType: 'get', requestParams: { Header: {}, Params: {}, Body: { 'form-data': {}, 'x-www-form-urlencoded': {}, json: '', xml: '' } } }, events: { baseEvent: {}, advancedEvents: {} } };
}

export function createCombinationGroup(
    source: PublishedCombinationSource, document: Pick<ScreenDocument, 'componentList' | 'editCanvasConfig'>,
    createId: () => string, position = { x: 40, y: 40 },
): ScreenComponent {
    const definition = source.definition, children = cloneComponentTrees(definition.components, createId);
    const originals = [...walkComponents(definition.components)], clones = [...walkComponents(children)];
    const ids = new Map(originals.map((component, index) => [component.id, clones[index].id]));
    const dataPaths = new Set(['option.dataset', 'option.projectData', 'option.projectSource', 'request.requestParams',
        'request.requestSQLContent', 'request.dataAccessConfig', 'request.dataModelConfig', 'events', 'variableBindings']);
    // 保留旧组合中的自定义联动，同时不把业务数据、场景身份和请求参数当作组件引用。
    function remap(value: unknown, path: string): unknown {
        if (dataPaths.has(path)) return value;
        if (typeof value === 'string') return ids.get(value) || value;
        if (Array.isArray(value)) return value.map(item => remap(item, path));
        if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) (value as DataRecord)[key] = remap(child, path + '.' + key);
        return value;
    }
    for (const component of clones) for (const [key, value] of Object.entries(component)) {
        if (!['id', 'parentId', 'groupList', 'childrenList'].includes(key)) component[key] = remap(value, key);
    }
    const existing = [...walkComponents(document.componentList)], titles = new Set(existing.map(component => String(component.chartConfig?.title || ''))), counts = new Map<string, number>();
    const typeKey = (component: ScreenComponent) => String(component.chartConfig?.chartKey || component.chartConfig?.key || component.key || component.chartConfig?.title || '');
    for (const component of existing) counts.set(typeKey(component), (counts.get(typeKey(component)) || 0) + 1);
    for (const component of clones) {
        component.attr.offsetX = 0; component.attr.offsetY = 0;
        if (!component.chartConfig?.title || component.isGroup) continue;
        const key = typeKey(component), prefix = component.chartConfig.title.replace(/\d+$/, '') || component.chartConfig.title;
        let next = (counts.get(key) || 0) + 1;
        while (titles.has(prefix + next)) next++;
        component.chartConfig.title = prefix + next;
        titles.add(component.chartConfig.title); counts.set(key, (counts.get(key) || 0) + 1);
    }
    return { id: createId(), key: 'group', isGroup: true, chartConfig: { key: 'group', chartKey: 'group', conKey: 'group', category: 'group', categoryName: 'group', package: 'Basics', chartFrame: 'common', title: source.name || '组合' },
        groupList: children, attr: { x: Math.round(position.x), y: Math.round(position.y), w: Math.max(1, Math.round(definition.bounds.w)), h: Math.max(1, Math.round(definition.bounds.h)), offsetX: 0, offsetY: 0, zIndex: 1 },
        layer: document.editCanvasConfig.displayLayer || 0, option: {}, styles: { opacity: 1, rotateZ: 0, animations: [] }, status: { lock: false, hide: false, editorHide: false } };
}
