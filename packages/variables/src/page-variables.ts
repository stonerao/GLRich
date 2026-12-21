import { migrateLegacyVariables } from './migration.js';
import { normalizeVariable, validateVariableName } from './serializer.js';
import { renameW3DVariableReferences, VariableReferenceLockedError } from './w3d-variable-references.js';
import type { VariableDefinition, VariableRef, VariableScope, VariableType } from './types.js';

type DataRecord = Record<string, unknown>;
const record = (value: unknown): DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};

export function validateVariableValue(type: VariableType, value: unknown) {
    if (value === null) return;
    const valid = type === 'number' ? typeof value === 'number' && Number.isFinite(value) : type === 'boolean' ? typeof value === 'boolean' : type === 'string' ? typeof value === 'string' : type === 'object' ? typeof value === 'object' && !Array.isArray(value) :
        Array.isArray(value) && (type === 'array' || value.length === (type === 'vector2' ? 2 : 3) && value.every(item => typeof item === 'number' && Number.isFinite(item)));
    if (!valid) throw new Error('变量值与类型 ' + type + ' 不一致');
}

export function parseVariableValueText(text: string, type?: VariableType): { type: VariableType; value: unknown } {
    const source = text.trim();
    if (type === 'string' && !source.startsWith('"') && source !== 'null') return { type, value: text };

    let value: unknown;
    try {
        value = JSON.parse(source, (_key, item) => {
            if (typeof item === 'number' && !Number.isFinite(item)) throw Error('JSON 数值超出可表示范围');
            return item;
        });
    } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        if (!type && !/^[\[{"]/.test(source)) return { type: 'string', value: text };
        throw Error('请输入有效的 JSON');
    }
    const inferred = type ?? (Array.isArray(value) ? 'array' : value !== null && typeof value === 'object' ? 'object' :
        typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string');
    validateVariableValue(inferred, value);
    return { type: inferred, value };
}
export function readVariableDefinitions(input: unknown) {
    return migrateLegacyVariables((Array.isArray(input) ? input : []).map((value, index) => {
        const item = record(value); return { ...item, id: String(item.id || `page-variable:${index}:${record(item.ref).name || item.name || ''}`) };
    }), { scope: 'page' });
}

export const pageVariableName = (variable: VariableDefinition) => variable.displayName ?? variable.ref.name;

export function pageVariableGroupPath(variable: VariableDefinition): readonly string[] {
    return variable.groupPath ?? (variable.group && variable.group !== '默认' ? [variable.group] : []);
}

export function pageVariableLabel(variable: VariableDefinition) {
    return [...pageVariableGroupPath(variable), pageVariableName(variable)].join(' / ');
}

export function assertPageVariableNameAvailable(definitions: readonly VariableDefinition[], name: string, groupPath: readonly string[]) {
    const group = JSON.stringify(groupPath);
    if (definitions.some(item => pageVariableName(item) === name && JSON.stringify(pageVariableGroupPath(item)) === group)) {
        throw new Error(`${groupPath.length ? '分组「' + groupPath.join(' / ') + '」' : '未分组'}中已存在变量「${name}」`);
    }
}

function availableReferenceName(id: string, names: ReadonlySet<string>) {
    const base = 'pageVar_' + id.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 32);
    let name = base;
    for (let suffix = 2; names.has(name); suffix++) name = base + '_' + suffix;
    return name;
}

export function saveVariableDefinition(input: unknown, value: VariableDefinition, previousId?: string, now = Date.now()): DataRecord[] {
    const raw = (Array.isArray(input) ? input : []).map(record), definitions = readVariableDefinitions(raw);
    validateVariableValue(value.type, value.value);
    if (value.defaultValue !== undefined) validateVariableValue(value.type, value.defaultValue);
    const index = previousId === undefined ? -1 : definitions.findIndex(item => item.id === previousId);
    if (previousId !== undefined && index < 0) throw new Error('变量已不存在，请重新打开');
    const previous = definitions[index], others = definitions.filter((_, at) => at !== index);
    const name = pageVariableName(value).trim(), groupPath = pageVariableGroupPath(value);
    const validation = validateVariableName(name);
    if (!validation.valid) throw new Error(validation.message);
    assertPageVariableNameAvailable(others, name, groupPath);

    // 分组变量的引用名独立于树中的名称和位置，移动或改名时仍指向原变量。
    const keepReference = previous && (previous.displayName !== undefined || pageVariableGroupPath(previous).length || groupPath.length);
    const preferred = keepReference ? previous.ref.name : name;
    const references = new Set(others.map(item => item.ref.name));
    const referenceName = (!previous && value.groupPath?.length) || references.has(preferred)
        ? availableReferenceName(value.id, references)
        : preferred;
    const normalized = normalizeVariable({
        ...value,
        ref: { ...value.ref, name: referenceName },
        displayName: name === referenceName ? undefined : name,
        group: value.groupPath === undefined ? value.group : groupPath.join(' / ') || '默认',
    });
    const original = index < 0 ? {} : raw[index], next = { ...original, ...normalized, ref: { ...record(original.ref), ...normalized.ref }, ...(Object.prototype.hasOwnProperty.call(original, 'name') ? { name: normalized.ref.name } : {}), updatedAt: now };
    if (value.defaultValue === undefined) delete next.defaultValue;
    if (normalized.displayName === undefined) delete next.displayName;
    if (normalized.groupPath === undefined) delete next.groupPath;
    return index < 0 ? [...raw, next] : raw.map((item, i) => i === index ? next : item);
}

export type PageVariableDocument = { editCanvasConfig: DataRecord; componentList: unknown[] };

const sameRef = (value: Record<string, unknown>, ref: VariableRef) =>
    value.scope === ref.scope && value.name === ref.name && (value.ownerId || '') === (ref.ownerId || '');

function renameValue(value: unknown, previous: VariableRef, next: VariableRef) {
    if (typeof value !== 'string') return value;
    const text = value.trim(), [scope, ownerId, name, ...rest] = text.split(':'), scopes: VariableScope[] = ['project', 'page', 'sceneLocal'];
    if (scopes.includes(scope as VariableScope) && name) {
        return sameRef({ scope, ownerId, name }, previous) ? [scope, ownerId, next.name, ...rest].join(':') : value;
    }
    return sameRef({ scope: 'page', name: text }, previous) ? next.name : value;
}

function renameBindings(value: unknown, previous: VariableRef, next: VariableRef) {
    let changed = false;
    for (const raw of Object.values(record(value))) {
        const source = record(raw);
        if (source.type !== 'variable') continue;
        if (source.ref) {
            const ref = record(source.ref);
            if (!sameRef(ref, previous)) continue;
            ref.name = next.name;
            const sourceValue = renameValue(source.sourceValue, previous, next);
            if (sourceValue !== source.sourceValue) source.sourceValue = sourceValue;
            changed = true;
        } else {
            const key = source.sourceValue == null ? 'value' : 'sourceValue', renamed = renameValue(source[key], previous, next);
            if (renamed !== source[key]) { source[key] = renamed; changed = true; }
        }
    }
    return changed;
}

export function renamePageVariableReferences(document: PageVariableDocument, previous: VariableRef, next: VariableRef) {
    if (previous.name === next.name || previous.scope !== next.scope || (previous.ownerId || '') !== (next.ownerId || '')) return { canvasChanged: false, componentIds: [] };
    const componentIds: string[] = [];
    const canvasChanged = renameBindings(document.editCanvasConfig.variableBindings, previous, next);
    const visit = (components: unknown[], inheritedLock = false) => {
        for (const value of components) {
            const component = record(value), option = record(component.option), chartConfig = record(component.chartConfig);
            const locked = inheritedLock || record(component.status).lock === true;
            let changed = renameBindings(component.variableBindings, previous, next);
            if (renameBindings(record(option.biQuery).parameterBindings, previous, next)) changed = true;
            if (previous.scope === 'page' && (component.key || chartConfig.key) === 'W3DEditor' && !option.projectSource &&
                renameW3DVariableReferences(option.projectData || record(chartConfig.option).projectData, previous.name, next.name)) changed = true;
            if (changed && locked) throw new VariableReferenceLockedError('组件“' + String(chartConfig.title || component.id) + '”已锁定，请先解锁');
            if (changed && typeof component.id === 'string') componentIds.push(component.id);
            if (Array.isArray(component.groupList)) visit(component.groupList, locked);
            if (Array.isArray(component.childrenList)) visit(component.childrenList, locked);
        }
    };
    visit(document.componentList);
    return { canvasChanged, componentIds };
}
