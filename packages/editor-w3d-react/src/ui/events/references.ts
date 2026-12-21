import { asRecord, availableVariables, type AvailableVariable, type Config, type W3DProject } from '../../core/index.js';

export const conditionSources = [
    ['variable', '全局变量'], ['localStorage', '本地存储'], ['sessionStorage', '会话存储'],
    ['eventData', '事件数据'], ['eventArg', '事件参数'], ['componentConfig', '组件配置'],
    ['componentInstance', '组件实例'], ['publicSource', '公共接口'], ['static', '常量'], ['code', '脚本返回值']
].map(([value, label]) => ({ value, label }));

export const conditionOperators = [
    ['truthy', '为真'], ['falsy', '为假'], ['eq', '等于'], ['neq', '不等于'], ['gt', '大于'],
    ['gte', '大于等于'], ['lt', '小于'], ['lte', '小于等于'], ['contains', '包含'],
    ['notContains', '不包含'], ['empty', '为空'], ['notEmpty', '不为空'], ['regex', '匹配正则']
].map(([value, label]) => ({ value, label }));

export const defaultConditionCode = 'async ({ eventData, variables, inputs }) => {\n  return true\n}';

export function conditionChoices(project: W3DProject, variables: AvailableVariable[] = availableVariables(project)) {
    const sources = asRecord(project.dataSourceConfig).publicDataSources;
    return {
        variables: variables.map(variable => ({ value: variable.name, label: `${variable.label} (${variable.type}${variable.bindingScope === 'page' ? '，页面变量' : ''})` })),
        publicSources: (Array.isArray(sources) ? sources : []).map(asRecord).map(source => ({ value: String(source.id), label: String(source.name || source.id) }))
    };
}

export function conditionSourcePatch(input: Config, source: string, project: W3DProject, variables?: AvailableVariable[]): Config {
    const choices = conditionChoices(project, variables);
    return { ...input, source,
        ...(source === 'variable' && !input.variableName ? { variableName: choices.variables[0]?.value || '' } : {}),
        ...(source === 'publicSource' && !input.publicSourceId ? { publicSourceId: choices.publicSources[0]?.value || '' } : {}) };
}

export function createConditionReference(inputs: Config[], project: W3DProject, variables?: AvailableVariable[]): Config {
    const choices = conditionChoices(project, variables);
    const aliases = new Set(inputs.map(input => String(input.alias ?? '').trim()));
    let index = 1;
    while (aliases.has(`value${index}`)) index++;
    return conditionSourcePatch({ id: crypto.randomUUID(), alias: `value${index}`, key: '', path: '', argIndex: 0,
        componentId: '', publicSourceId: choices.publicSources[0]?.value || '', value: '', code: 'async ({ eventData, variables, inputs }) => {\n  return eventData;\n}' }, 'variable', project, variables);
}

export function conditionModePatch(data: Config, conditionMode: string): Config {
    const updates: Config = { conditionMode };
    if (conditionMode === 'expression' && !String(data.expression ?? '').trim()) updates.expression = 'true';
    if (conditionMode === 'compare') {
        updates.leftExpression = data.leftExpression === '' || data.leftExpression == null ? 'value1' : data.leftExpression;
        updates.operator = data.operator || 'eq';
        updates.rightExpression = data.rightExpression ?? '';
    }
    if (conditionMode === 'code' && !String(data.conditionCode ?? '').trim()) {
        updates.conditionCode = defaultConditionCode;
    }
    return updates;
}

export function validateConditionReferences(value: unknown): void {
    const aliases = new Set<string>();
    for (const input of (Array.isArray(value) ? value : []).map(asRecord)) {
        const alias = String(input.alias || '').trim();
        if (!alias) continue;
        if (!/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(alias)) throw new Error(`数据引用名“${alias}”只能使用字母、数字、下划线，且不能以数字开头`);
        if (aliases.has(alias)) throw new Error(`数据引用名“${alias}”重复，请换一个`);
        aliases.add(alias);
    }
}

export function hasLegacyParameters(parameters: Config[]): boolean {
    return parameters.some(parameter => ['source', 'type', 'defaultValue', 'index'].some(key => Object.hasOwn(parameter, key)));
}
