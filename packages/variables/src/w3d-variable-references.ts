type Config = Record<string, unknown>;
const asRecord = (value: unknown): Config => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Config : {};

const rows = (value: unknown): Config[] => Array.isArray(value) ? value.map(asRecord) : [];

export class VariableReferenceLockedError extends Error {}

function renameField(target: Config, key: string, previous: string, next: string) {
    if (typeof target[key] !== 'string' || target[key].trim() !== previous) return false;
    target[key] = next;
    return true;
}

function renamePairs(source: Config, previous: string, next: string) {
    let changed = false;
    for (const key of ['params', 'headers', 'bodyParams']) {
        for (const pair of rows(source[key])) {
            if (pair.valueSource === 'local' && renameField(pair, 'variableName', previous, next)) changed = true;
        }
    }
    return changed;
}

function renameBim(value: unknown, previous: string, next: string) {
    let changed = false;
    for (const element of rows(asRecord(value).elements)) {
        if (renameField(asRecord(element.binding), 'variableName', previous, next)) changed = true;
    }
    return changed;
}

function renameComponent(component: Config, previous: string, next: string) {
    let changed = false;
    const bindings = asRecord(component.variableBindings);
    for (const key of Object.keys(bindings)) {
        if (renameField(bindings, key, previous, next)) changed = true;
    }
    for (const event of rows(component.events)) {
        for (const node of rows(asRecord(event.blueprint).nodes)) {
            const data = asRecord(node.data);
            if (node.type === 'variable' && renameField(data, 'variableName', previous, next)) changed = true;
            if (node.type === 'condition') {
                for (const input of rows(data.conditionInputs)) {
                    if ((!input.source || input.source === 'variable') && renameField(input, 'variableName', previous, next)) changed = true;
                }
            }
        }
    }
    for (const source of rows(asRecord(component.dataBinding).sources)) {
        if (renamePairs(source, previous, next)) changed = true;
    }
    if (renameBim(asRecord(component.config).bimBinding, previous, next)) changed = true;
    if (changed && component.locked === true) throw new VariableReferenceLockedError('三维组件“' + String(component.name || component.id || '未命名') + '”已锁定，请先解锁');
    return changed;
}

// 调用方传入可丢弃的文档草稿，锁定或作用域冲突时不得提交草稿。
export function renameW3DVariableReferences(value: unknown, previous: string, next: string) {
    const project = asRecord(value), config = asRecord(project.dataSourceConfig);
    let changed = false;
    for (const component of rows(project.components)) {
        if (renameComponent(component, previous, next)) changed = true;
    }
    for (const source of rows(config.publicDataSources)) {
        if (renamePairs(source, previous, next)) changed = true;
    }
    for (const connection of rows(config.protocolConnections)) {
        for (const tag of rows(connection.tags)) {
            if (renameField(tag, 'variableName', previous, next)) changed = true;
        }
    }
    const alarms = Array.isArray(project.alarmRules) ? project.alarmRules : asRecord(project.alarmRules).rules;
    for (const rule of rows(alarms)) {
        if ((rule.sourceMode || (rule.sourceId ? 'data-source' : 'variable')) === 'variable' && renameField(rule, 'variableName', previous, next)) changed = true;
    }
    const manifest = asRecord(asRecord(asRecord(project.ui).largeSceneGovernance).manifest);
    for (const chunk of rows(manifest.chunks)) {
        for (const resource of rows(chunk.resources)) {
            if (renameBim(resource.bimBinding, previous, next)) changed = true;
        }
    }
    return changed;
}
