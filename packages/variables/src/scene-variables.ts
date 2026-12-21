import { getDefaultValue, isVariableType, normalizeVariable, serializeLegacyVariables } from './serializer.js';
import { pageVariableLabel } from './page-variables.js';
import { renameW3DVariableReferences } from './w3d-variable-references.js';
import type { VariableDefinition, VariableType } from './types.js';

type Config = Record<string, unknown>;
const asRecord = (value: unknown): Config => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Config : {};
export type SceneVariableProperty = 'position' | 'rotation' | 'scale' | 'visible' | 'previewVisible' | 'locked';

export interface AuthorVariable extends Config { id: string; name: string; type: VariableType; value: unknown; defaultValue: unknown }
export interface AvailableVariable extends AuthorVariable { bindingScope: 'scene' | 'page'; label: string }
export const bindingFields: Record<SceneVariableProperty, { label: string; types: VariableType[] }> = {
    position: { label: '位置', types: ['vector3', 'array', 'object'] },
    rotation: { label: '旋转', types: ['vector3', 'array', 'object'] },
    scale: { label: '缩放', types: ['number', 'vector3', 'array', 'object'] },
    visible: { label: '编辑显示', types: ['boolean'] }, previewVisible: { label: '预览显示', types: ['boolean'] }, locked: { label: '编辑锁定', types: ['boolean'] }
};
const rawVariables = (project: Config): unknown[] => Array.isArray(project.sharedVariables) ? project.sharedVariables : Array.isArray(project.variables) ? project.variables : [];
export function authorVariables(project: Config): AuthorVariable[] {
    return rawVariables(project).map((value, index) => {
        const raw = asRecord(value);
        const type = isVariableType(raw.type) ? raw.type : 'string', defaultValue = raw.defaultValue !== undefined ? raw.defaultValue : getDefaultValue(type);
        return { ...raw, id: String(raw.id || 'legacy-variable-' + index), name: String(asRecord(raw.ref).name || raw.name || '').trim(), type, value: raw.value !== undefined ? raw.value : defaultValue, defaultValue };
    });
}
export function availableSceneVariables(project: Config, pageVariables: VariableDefinition[] = []): AvailableVariable[] {
    const variables = new Map<string, AvailableVariable>(authorVariables(project).map(variable => [variable.name, { ...variable, bindingScope: 'scene', label: variable.name }]));
    for (const variable of pageVariables) variables.set(variable.ref.name, { ...variable, name: variable.ref.name, label: pageVariableLabel(variable), defaultValue: variable.defaultValue !== undefined ? variable.defaultValue : getDefaultValue(variable.type), bindingScope: 'page' });
    return [...variables.values()];
}
function writeVariables<Project extends Config>(project: Project, variables: unknown[]): Project {
    // 两个历史字段是同一变量表的别名；同时存在时同步，避免宿主与运行时采用不同优先级。
    return { ...project, variables, ...(Array.isArray(project.sharedVariables) ? { sharedVariables: variables } : {}) };
}
function normalized(raw: Config, id: string): Config {
    const source = { ...raw, id, ...(raw.ref ? { ref: { ...asRecord(raw.ref), name: String(raw.name ?? asRecord(raw.ref).name ?? '') } } : {}) };
    const result = normalizeVariable(source);
    return { ...raw, ...serializeLegacyVariables([result])[0], ...(raw.ref ? { ref: { ...asRecord(raw.ref), ...result.ref } } : {}) };
}
export function upsertAuthorVariable<Project extends Config>(
    project: Project, value: Config, id?: string, pageVariables: VariableDefinition[] = [],
    identity: { newId?: string; at: number } = { at: Date.now() },
): Project {
    const variables = authorVariables(project), index = id === undefined ? -1 : variables.findIndex(item => item.id === id);
    if (id !== undefined && index < 0) throw new Error('变量不存在');
    if (value.type !== undefined && !isVariableType(value.type)) throw new Error('无效的变量类型');
    const previous = index < 0 ? {} : asRecord(rawVariables(project)[index]);
    const next = normalized({ ...previous, ...value, createdAt: previous.createdAt || identity.at, updatedAt: identity.at },
        index < 0 ? identity.newId ?? crypto.randomUUID() : variables[index].id);
    if (variables.some((item, at) => at !== index && item.name === next.name)) throw new Error('变量名已存在');
    const rows = [...rawVariables(project)]; if (index < 0) rows.push(next); else rows[index] = next;
    const previousName = index < 0 ? '' : variables[index].name, nextName = String(next.name);
    const pageNames = new Set(pageVariables.map(variable => variable.ref.name));
    let updated = project;
    if (previousName && previousName !== nextName && !pageNames.has(previousName)) {
        updated = structuredClone(project);
        const changed = renameW3DVariableReferences(updated, previousName, nextName);
        if (changed && pageNames.has(nextName)) throw new Error('页面变量“' + nextName + '”优先于同名场景变量，请先调整名称或绑定');
    }
    return writeVariables(updated, rows);
}
export function removeAuthorVariable<Project extends Config>(project: Project, id: string): Project {
    const variables = authorVariables(project);
    const index = variables.findIndex(item => item.id === id);
    if (index < 0) throw new Error('变量不存在');
    // 旧存档用行号生成临时 ID，删行时先固定剩余行的 ID。
    return writeVariables(project, rawVariables(project).flatMap((row, at) =>
        at === index ? [] : [asRecord(row).id ? row : { ...asRecord(row), id: variables[at].id }]));
}
export function importAuthorVariables<Project extends Config>(project: Project, values: Config[], merge: boolean): Project {
    const rows = merge ? [...rawVariables(project)] : [], names = new Set(merge ? authorVariables(project).map(item => item.name) : []), ids = new Set(rows.map(item => String(asRecord(item).id)));
    for (const raw of values) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('无效的变量数据格式');
        if (merge && names.has(String(asRecord(raw.ref).name || raw.name || '').trim())) continue;
        if (!isVariableType(raw.type)) throw new Error('无效的变量类型');
        const next = normalized(raw, typeof raw.id === 'string' && raw.id && !ids.has(raw.id) ? raw.id : crypto.randomUUID());
        if (names.has(String(next.name))) { if (merge) continue; throw new Error('导入数据包含重名变量'); }
        names.add(String(next.name)); ids.add(String(next.id)); rows.push(next);
    }
    return writeVariables(project, rows);
}
