import { assertPageVariableNameAvailable, pageVariableGroupPath, pageVariableName, readVariableDefinitions } from './page-variables.js';
import type { VariableDefinition } from './types.js';

type Canvas = Record<string, unknown>;
type GroupPath = readonly string[];

export const pageVariableGroupKey = (path: GroupPath) => JSON.stringify(path);

export function isPageVariableGroupWithin(path: GroupPath, parent: GroupPath) {
    return parent.length <= path.length && parent.every((part, index) => part === path[index]);
}

export function readPageVariableGroups(input: unknown, variables: readonly VariableDefinition[]) {
    const groups = new Map<string, string[]>();
    const add = (path: GroupPath) => {
        for (let depth = 1; depth <= path.length; depth++) {
            const group = path.slice(0, depth);
            groups.set(pageVariableGroupKey(group), group);
        }
    };
    if (Array.isArray(input)) {
        for (const path of input) {
            if (Array.isArray(path) && path.every(part => typeof part === 'string' && part.trim())) add(path);
        }
    }
    for (const variable of variables) add(pageVariableGroupPath(variable));
    return [...groups.values()];
}

export function assertPageVariableGroupExists(groups: readonly GroupPath[], path: GroupPath) {
    if (path.length && !groups.some(group => pageVariableGroupKey(group) === pageVariableGroupKey(path))) {
        throw new Error('分组已移动或删除，请重新选择');
    }
}

function replaceVariableGroups(canvas: Canvas, variables: VariableDefinition[], from: GroupPath, to: GroupPath) {
    let changed = false;
    const next = (Array.isArray(canvas.variables) ? canvas.variables : []).map((row, index) => {
        const group = pageVariableGroupPath(variables[index]);
        if (!isPageVariableGroupWithin(group, from)) return row;
        changed = true;
        const groupPath = [...to, ...group.slice(from.length)];
        return { ...row, groupPath, group: groupPath.join(' / ') || '默认' };
    });
    if (changed) canvas.variables = next;
}

export function savePageVariableGroup(canvas: Canvas, parent: GroupPath, name: string, previous?: GroupPath) {
    const variables = readVariableDefinitions(canvas.variables), groups = readPageVariableGroups(canvas.variableGroups, variables);
    const title = name.trim(), next = [...parent, title];
    if (!title) throw new Error('请输入分组名称');
    assertPageVariableGroupExists(groups, parent);
    if (previous) {
        assertPageVariableGroupExists(groups, previous);
        if (pageVariableGroupKey(previous) === pageVariableGroupKey(next)) return next;
        if (isPageVariableGroupWithin(parent, previous)) throw new Error('不能将分组移入自身或子分组');
    }
    if (groups.some(group => pageVariableGroupKey(group) === pageVariableGroupKey(next))) {
        throw new Error(`当前层级已存在分组「${title}」`);
    }
    if (previous) {
        canvas.variableGroups = groups.map(group => isPageVariableGroupWithin(group, previous) ? [...next, ...group.slice(previous.length)] : group);
        replaceVariableGroups(canvas, variables, previous, next);
    } else {
        canvas.variableGroups = [...groups, next];
    }
    return next;
}

export function removePageVariableGroup(canvas: Canvas, path: GroupPath) {
    const variables = readVariableDefinitions(canvas.variables), groups = readPageVariableGroups(canvas.variableGroups, variables);
    assertPageVariableGroupExists(groups, path);
    const key = pageVariableGroupKey(path), parent = path.slice(0, -1);
    const parentVariables = variables.filter(variable => pageVariableGroupKey(pageVariableGroupPath(variable)) === pageVariableGroupKey(parent));
    for (const variable of variables) {
        if (pageVariableGroupKey(pageVariableGroupPath(variable)) === key) {
            assertPageVariableNameAvailable(parentVariables, pageVariableName(variable), parent);
        }
    }
    const occupied = new Set(groups.filter(group => !isPageVariableGroupWithin(group, path)).map(pageVariableGroupKey));
    const next = groups.filter(group => pageVariableGroupKey(group) !== key).map(group => {
        if (!isPageVariableGroupWithin(group, path)) return group;
        const moved = [...parent, ...group.slice(path.length)];
        if (occupied.has(pageVariableGroupKey(moved))) throw new Error(`上一级已存在分组「${moved.join(' / ')}」`);
        return moved;
    });
    canvas.variableGroups = next;
    replaceVariableGroups(canvas, variables, path, parent);
}
