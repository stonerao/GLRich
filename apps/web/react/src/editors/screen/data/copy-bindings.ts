import { projectDataSources, syncProjectDataSources, record, remapRequestComponentReferences, walkComponents, type DataRecord, type ScreenClipboard, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';
import { assertPageVariableNameAvailable, pageVariableGroupPath, pageVariableLabel, pageVariableName, readPageVariableGroups, readVariableDefinitions } from '@w3d/variables';
import { bindingsOf, componentKey, targetClaims } from './distributor/model';
import { httpDefaults } from './http-defaults';
import { pondItems } from './pond/model';
import { sourceMode } from './request';

const records = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const bindingReferences = (component: ScreenComponent) => [component.variableBindings, record(component.option.biQuery).parameterBindings].flatMap(value => Object.values(record(value)).map(record));

function requestComponentIds(request: DataRecord) {
    return [
        ...records(record(request.dataAccessConfig).inputParams).filter(item => item.valueSource === 'component').map(item => item.sourceComponentId || item.sourceKey),
        ...records(record(record(request.dataModelConfig).parameterBindings).sharedDependencies).map(item => item.componentId)
    ];
}

export function copyWithDataSources(document: ScreenDocument, selection: readonly string[], copy: (ids: readonly string[]) => ScreenClipboard) {
    const available = new Set([...walkComponents(document.componentList)].map(item => item.id));
    const claims = targetClaims(document), ponds = new Map(pondItems(document.requestGlobalConfig).map(item => [item.dataPondId, record(item.dataPondRequestConfig)]));
    const ids = new Set(selection);
    let clipboard = copy([...ids]);
    for (;;) {
        const size = ids.size, components = [...walkComponents(clipboard.components)];
        const included = new Set(components.map(item => item.id));
        for (const component of components) {
            const request = record(component.request);
            const inputs = [component.option.filterQuerySourceId, component.option.sceneRef,
                ...requestComponentIds(request), ...requestComponentIds(ponds.get(request.requestDataPondId) ?? {}),
                ...bindingReferences(component).filter(item => item.type === 'component').map(item => String(item.sourceValue ?? item.value ?? '').split(/[:.]/, 1)[0]),
                ...(claims.get(component.id) || [])];
            for (const id of inputs) if (typeof id === 'string' && available.has(id) && !included.has(id)) ids.add(id);
        }
        if (ids.size === size) return clipboard;
        clipboard = copy([...ids]);
    }
}

const json = (value: unknown) => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

function preserveRequestDefaults(request: DataRecord, source: DataRecord, target: DataRecord, http: boolean) {
    if (http && request.requestHttpDefaults === undefined) {
        const defaults = httpDefaults(request, source);
        if (json(defaults) !== json(httpDefaults(request, target))) request.requestHttpDefaults = structuredClone(defaults);
    }
    if (request.requestInterval == null && (Number(source.requestInterval || 0) !== Number(target.requestInterval || 0) ||
        String(source.requestIntervalUnit || 'second') !== String(target.requestIntervalUnit || 'second'))) {
        request.requestInterval = source.requestInterval ?? 0;
        request.requestIntervalUnit = source.requestIntervalUnit || 'second';
    }
}

function collectPageReferences(value: unknown, variables: Set<string>, parameters: Set<string>) {
    const variable = (name: string) => {
        if (!name.includes(':')) variables.add(name);
        else if (name.startsWith('page:')) variables.add(name.split(':')[2]);
    };
    const text = (raw: string) => {
        for (const [, name] of raw.matchAll(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_.:-]*)\s*\}\}/g)) {
            if (name.startsWith('pageParam.')) parameters.add(name.slice(10));
            else if (name.startsWith('variable.')) variable(name.slice(9));
            else if (!name.startsWith('event.')) { variable(name); parameters.add(name); }
        }
    };
    const visit = (item: unknown) => {
        if (typeof item === 'string') { text(item); return; }
        if (Array.isArray(item)) { item.forEach(visit); return; }
        const source = record(item), ref = record(source.ref), name = String(source.sourceValue ?? source.value ?? '');
        if (source.type === 'variable') {
            if (ref.scope === 'page' && typeof ref.name === 'string') variables.add(ref.name);
            else if (!source.ref) variable(name);
        }
        if (source.type === 'pageParam') parameters.add(name);
        if (source.type === 'expression') {
            for (const [, scope, reference] of String(source.expression || name).matchAll(/\b(variable|pageParam)\.([a-zA-Z_][a-zA-Z0-9_.]*)/g)) {
                if (scope === 'variable') variable(reference); else parameters.add(reference);
            }
        }
        Object.values(source).forEach(visit);
    };
    visit(value);
}

function copyPageDefinitions(source: DataRecord, target: DataRecord, variables: Set<string>, parameters: Set<string>, allocate: () => string) {
    const definitions = readVariableDefinitions(target.variables);
    const added: typeof definitions = [];
    for (const item of readVariableDefinitions(source.variables)) {
        if (!variables.has(item.ref.name)) continue;
        const existing = definitions.find(entry => entry.ref.name === item.ref.name) ?? added.find(entry => entry.ref.name === item.ref.name);
        if (existing) {
            const value = ({ type, value, defaultValue }: typeof item) => json([type, value, defaultValue]);
            if (value(existing) !== value(item)) throw Error('目标页面已有不同配置的变量「' + pageVariableLabel(existing) + '」');
        } else {
            assertPageVariableNameAvailable([...definitions, ...added], pageVariableName(item), pageVariableGroupPath(item));
            added.push({ ...item, id: allocate() });
        }
    }
    if (added.length) {
        target.variables = [...records(target.variables), ...structuredClone(added)];
        const groups = readPageVariableGroups(target.variableGroups, [...definitions, ...added]);
        if (groups.length) target.variableGroups = groups;
    }

    const asEntries = (input: unknown) => Array.isArray(input)
        ? records(input) : Object.entries(record(input)).map(([key, value]): DataRecord => ({ key, value }));
    const keyOf = (item: DataRecord) => String(item.key ?? item.name ?? '');
    const targetEntries = asEntries(target.pageParams), existing = new Map(targetEntries.map(item => [keyOf(item), item]));
    const referenced = (key: string) => [...parameters].some(name => name === key || name.startsWith(key + '.') || name.startsWith(key + '['));
    const newParams = asEntries(source.pageParams).filter(item => {
        const name = keyOf(item);
        if (!name || !referenced(name)) return false;
        const found = existing.get(name);
        if (found && json(found.value ?? found.defaultValue) !== json(item.value ?? item.defaultValue)) throw Error('目标页面已有不同默认值的同名参数「' + name + '」');
        return !found;
    });
    if (newParams.length) target.pageParams = [...targetEntries, ...structuredClone(newParams)];
}

export function copyPageDataBindings(source: ScreenDocument, target: ScreenDocument, added: readonly ScreenComponent[], ids: ReadonlyMap<string, string>, allocate: () => string) {
    const from = source.requestGlobalConfig, to = target.requestGlobalConfig;
    const originalPonds = new Map(pondItems(from).map(item => [item.dataPondId, item]));
    const ponds = pondItems(to), copiedPonds = new Map<unknown, unknown>();
    const variables = new Set<string>(), parameters = new Set<string>();
    const pasted = new Set(ids.values());
    for (const component of walkComponents(added)) {
        const request = record(component.request), mode = sourceMode(request);
        if (mode === 2) {
            const id = request.requestDataPondId, original = originalPonds.get(id);
            if (original && !copiedPonds.has(id)) {
                const definition = structuredClone(original), leaf = record(definition.dataPondRequestConfig);
                const leafMode = sourceMode(leaf);
                preserveRequestDefaults(leaf, from, to, !leafMode || leafMode === 1 || leafMode === 2);
                remapRequestComponentReferences(leaf, ids);
                // 自动分配不同 ID，只在目标已有完全一致的定义时复用原 ID。
                const existing = ponds.find(item => item.dataPondId === id);
                if (!existing || json(existing) !== json(definition)) {
                    if (existing) definition.dataPondId = allocate();
                    to.requestDataPond = [...ponds, definition];
                    ponds.push(definition);
                }
                copiedPonds.set(id, definition.dataPondId);
                collectPageReferences(leaf, variables, parameters);
                if (!leafMode || leafMode === 1 || leafMode === 2) collectPageReferences(httpDefaults(leaf, to), variables, parameters);
            }
            if (copiedPonds.has(id)) request.requestDataPondId = copiedPonds.get(id);
            else if (id && ponds.some(item => item.dataPondId === id)) throw Error('来源页面的公共接口已失效，请重新绑定后复制');
        } else if (mode === 5) {
            const definition = projectDataSources(from).find(item => item.id === request.projectDataSourceId);
            if (definition) collectPageReferences(definition.request, variables, parameters);
        } else if (mode) {
            preserveRequestDefaults(request, from, to, mode === 1);
            if (mode === 1) collectPageReferences(httpDefaults(request, to), variables, parameters);
        }
        collectPageReferences([request, component.variableBindings, record(component.option.biQuery).parameterBindings], variables, parameters);
        if (componentKey(component) === 'DataSourceNew') {
            for (const binding of bindingsOf(component.option)) if (binding.targetComponentId && !pasted.has(binding.targetComponentId)) binding.enabled = false;
        }
    }
    syncProjectDataSources(target, [...projectDataSources(from), ...projectDataSources(to)]);
    copyPageDefinitions(source.editCanvasConfig, target.editCanvasConfig, variables, parameters, allocate);
}
