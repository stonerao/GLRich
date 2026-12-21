import { findComponent, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import {
    buildDataPathOptions, coerceDataValue, collectSourceFieldOptions, collectTemplateBindingTargets, getRowsInfo, getValueByPath, resolveDataTransformOutputMode,
    setValueByPath, type DataTransformCoercion,
} from '@w3d/screen-core/data';
import { requestData } from '../../../../api/client';
import { basicLeafColumns } from '../../tables/basic/columns';
import { loadBindingTemplate } from '../template/defaults';
import { bindingSourceRoot } from '../template/source';
import type { DataResponse } from '../runtime';
import { previewTransform, transformTargets, transformUnits } from './model';

type Kind = 'number' | 'string' | 'boolean' | 'unknown';
type Source = { path: string; values: unknown[] };
type Target = { target: string; label: string; kind: Kind; example?: unknown };
type Choice = { label: string; kind: 'choice'; choices: string[] };
type Match = { source?: string; operation?: DataTransformCoercion; constant?: string | null };
type Project = { projectId: string; pageUid: string };

const operations = new Map(transformUnits);
const skip = '暂不绑定', empty = '设为 null';
const kindOf = (value: unknown): Kind => typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? typeof value as Kind : 'unknown';
const leaf = (path: string) => path.split(/[.[\]]/).filter(Boolean).at(-1) ?? '';
const normalize = (value: string) => value.toLocaleLowerCase().replace(/[\s_\-:：]/g, '');
const safePath = (path: string) => Boolean(path) && !path.split(/[.[\]]/).some(key => ['__proto__', 'prototype', 'constructor'].includes(key.toLowerCase()));
const dataValues = (source: Source) => source.values.filter(value => value != null && value !== '');

function kindFor(target: string, example: unknown): Kind {
    if (/^(value|previousValue)$/i.test(leaf(target)) && (example == null || example === '')) return 'number';
    return kindOf(example);
}

function sourceOptions(input: unknown[]): Source[] {
    const found = new Map<string, unknown[]>();
    for (const row of input.slice(0, 12)) {
        const fields = row === null || kindOf(row) !== 'unknown'
            ? [{ path: '$', value: row }] : collectSourceFieldOptions(row);
        for (const field of fields) {
            if (!safePath(field.path) || field.path.length > 104) continue;
            const values = found.get(field.path) ?? [];
            values.push(field.value);
            found.set(field.path, values);
        }
    }
    return [...found].slice(0, 150).map(([path, values]) => ({ path, values }));
}

function compatible(target: Target, source: Source) {
    const values = dataValues(source);
    return (values.length > 0 || source.path === '$') && values.every(value => target.kind === 'unknown' || target.kind === 'string' || typeof value === target.kind ||
        target.kind === 'number' && coerceDataValue(value, 'number') !== null ||
        target.kind === 'boolean' && coerceDataValue(value, 'boolean') !== null);
}

function valueOperation(target: Target): DataTransformCoercion | undefined {
    if (target.kind === 'number' || target.kind === 'boolean') return target.kind;
    if (target.kind === 'string') return 'text';
}

function rowValues(value: unknown) {
    const info = getRowsInfo(value);
    return info.rows.map(row => {
        if (!Array.isArray(row)) return row;
        const columns = info.dimensions.length ? info.dimensions : row.map((_, index) => String(index));
        return Object.fromEntries(columns.map((key, index) => [key, row[index]]));
    });
}

function targetKind(component: ScreenComponent, path: string, example: unknown): Kind {
    const key = component.key || component.chartConfig?.key;
    const valueField = String(component.option.valueField || 'value');
    return key === 'ScreenMetricValue' && normalize(leaf(path)) === normalize(valueField) ? 'unknown' : kindFor(path, example);
}

function templateTargets(component: ScreenComponent, template: unknown): Target[] {
    return collectTemplateBindingTargets(template).filter(item => safePath(item.target))
        .map(item => ({ target: item.target, label: item.label, example: item.value, kind: targetKind(component, item.target, item.value) }));
}

function listTargets(component: ScreenComponent, template: unknown): Target[] {
    const key = component.key || component.chartConfig?.key;
    const columns = component.option.columns ?? component.option.tableColumns;
    const configured = key === 'TablesBasic' && Array.isArray(columns) ? basicLeafColumns(columns).map(item => {
        const column = record(item);
        const target = String(column.key || column.field || column.dataIndex || (typeof item === 'string' ? item : ''));
        return { target, label: String(column.title || column.label || target) };
    }).filter(item => item.target) : [];
    const shape = getRowsInfo(template);
    const example = record(rowValues(template)[0]);
    const dimensions = shape.dimensions.length ? shape.dimensions : Object.keys(example);
    const rawDimensions = record(template).dimensions;
    const candidates = configured.length ? configured : dimensions.length ? dimensions.map((target, index) => {
        const dimension = record(Array.isArray(rawDimensions) ? rawDimensions[index] : undefined);
        return { target, label: String(dimension.title || dimension.label || target) };
    }) : transformTargets(component);
    return [...new Map(candidates.filter(item => safePath(item.target)).map(item => [item.target, {
        ...item, example: example[item.target], kind: targetKind(component, item.target, example[item.target]),
    }])).values()];
}

function listInput(config: DataRecord, source: DataResponse) {
    if (config.extractPath && config.enabled) return { path: String(config.extractPath), value: getValueByPath(source.response, String(config.extractPath)) };
    const direct = getRowsInfo(source.data);
    if (direct.isDataset || Array.isArray(source.data)) return { path: '', value: source.data };
    const paths = buildDataPathOptions(source.data).filter(({ value }) => safePath(value));
    if (paths.length === 1) {
        const path = paths[0].value, value = getValueByPath(source.data, path);
        if (source.data === source.response) return { path, value };
        if (source.data === record(source.response).data) return { path: 'data.' + path, value };
    }
    if (paths.length > 1) throw Error('返回结果包含多个列表，请在「数据路径」中选定要使用的列表。');
    return { path: '', value: source.data };
}

function inferredMatch(target: Target, fields: Source[], candidates: Source[], targets: Target[]) {
    const name = normalize(leaf(target.target)), label = normalize(target.label);
    const names = target.target === '$' ? [name, label, 'value'] : [name, label];
    const exact = fields.filter(source => names.includes(normalize(leaf(source.path))));
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
        const valid = exact.filter(source => candidates.includes(source));
        return valid.length === 1 ? valid[0] : undefined;
    }
    if (candidates.length === 1 && (target.target === '$' || name === 'value' && candidates[0].path === '$')) return candidates[0];
    if (targets.filter(item => item.kind === target.kind).length !== 1) return;
    const typed = candidates.filter(source => dataValues(source).length > 0 && dataValues(source).every(value => kindOf(value) === target.kind));
    if (typed.length === 1) return typed[0];
}

function onlySourceField(fields: Source[]) {
    const filled = fields.filter(item => dataValues(item).length > 0);
    const candidates = filled.length ? filled : fields;
    return candidates.length === 1 ? candidates[0] : undefined;
}

function primaryValueTarget(component: ScreenComponent, targets: Target[], source: Source) {
    if (targets.length === 1) return targets[0];
    const valueField = String(component.option.valueField || '');
    const named = targets.filter(item => normalize(leaf(item.target)) === normalize(valueField || 'value'));
    if (named.length || valueField) return named.length === 1 ? named[0] : undefined;
    const candidates = targets.filter(item => normalize(leaf(item.target)) !== 'previousvalue' && compatible(item, source));
    if (candidates.length === 1) return candidates[0];
    const currentValue = component.option.value;
    const current = candidates.filter(item => item.example != null && currentValue != null && String(item.example) === String(currentValue));
    if (current.length === 1) return current[0];
    const values = dataValues(source);
    const typed = candidates.filter(item => values.length > 0 && values.every(value => typeof value === item.kind));
    return typed.length === 1 ? typed[0] : undefined;
}

function singleValueMatch(component: ScreenComponent, source: DataResponse, config: DataRecord, template: unknown) {
    if (getRowsInfo(template).rows.length !== 1) return;
    const root = bindingSourceRoot(component, source, config, { singleRow: true });
    const field = onlySourceField(sourceOptions([root]));
    if (!field || field.path.includes('[') && !(Array.isArray(root) && root.length === 1 && field.path === '[0]')) return;
    const target = primaryValueTarget(component, templateTargets(component, template), field);
    if (target) return { target, source: field, root };
}

function completeListMappings(targets: Target[], mappings: DataRecord[]) {
    const byTarget = new Map(mappings.map(mapping => [mapping.target, mapping]));
    const slots = targets.map(({ target, label }) => {
        const mapping = byTarget.get(target);
        byTarget.delete(target);
        return { target, label, source: '', fallback: null, ...mapping };
    });
    return [...slots, ...byTarget.values()];
}

export async function matchComponentData(component: ScreenComponent, source: DataResponse, project: Project, prompt: string, signal: AbortSignal) {
    const key = component.key || component.chartConfig?.key || '';
    const config = record(record(component.request).dataTransformConfig), binding = record(config.templateBinding);
    const outputMode = resolveDataTransformOutputMode(component);
    const preferList = !binding.enabled && (outputMode !== 'auto' || key === 'TablesBasic');
    const authored = component.option.dataset;
    const authoredShape = getRowsInfo(authored);
    const scalarComponent = record(findComponent(key)?.capability?.data).shape === 'scalar';
    const useAuthored = scalarComponent ? kindOf(authored) !== 'unknown'
        : preferList ? authoredShape.dimensions.length > 0 || Array.isArray(authored) && authored.length > 0 || authoredShape.rows.some(row => Object.keys(record(row)).length > 0)
        : collectTemplateBindingTargets(authored).length > 0;
    const template = binding.template ?? (useAuthored ? authored : await loadBindingTemplate(component));
    signal.throwIfAborted();
    const scalarTarget = kindOf(template) !== 'unknown';
    const templateShape = getRowsInfo(template);
    const valuesList = Array.isArray(template) && template.length > 0 && template.every(item => item === null || kindOf(item) !== 'unknown');
    const single = !prompt ? singleValueMatch(component, source, config, template) : undefined;
    const rowTemplate = Array.isArray(template) || templateShape.isDataset;
    const selected = !scalarTarget && !single && !binding.enabled && (preferList || rowTemplate) ? listInput(config, source) : undefined;
    const list = selected !== undefined && (preferList || valuesList || getRowsInfo(selected.value).rows.length > 1);
    const fields = single ? [single.source] : list ? sourceOptions(rowValues(selected.value)) : sourceOptions([bindingSourceRoot(component, source, config)]);
    const example = valuesList ? template.find(item => item !== null) : undefined;
    const availableTargets: Target[] = single ? [single.target] : list
        ? valuesList ? [{ target: '$', label: '列表值', kind: kindOf(example), example }] : listTargets(component, template)
        : templateTargets(component, template);
    const listField = !prompt && list ? onlySourceField(fields) : undefined;
    const listTarget = listField && primaryValueTarget(component, availableTargets, listField);
    const primary = single ?? (listTarget && listField ? { target: listTarget, source: listField } : undefined);
    const targets = primary ? [primary.target] : availableTargets;
    if (!targets.length) throw Error('当前组件没有可匹配的字段或模板槽位。');
    if (!fields.length) throw Error('当前请求未返回可匹配的数据字段，请检查参数或蓝图输出。');

    const original = (Array.isArray(list ? config.fieldMapping : binding.bindings) ? (list ? config.fieldMapping : binding.bindings) : []) as unknown[];
    const existing = new Map(original.map(record).filter(item => item.source).map(item => [String(item.target), item]));
    if (single) {
        const target = single.target.target, previousPath = existing.get(target)?.source;
        if (typeof previousPath === 'string' && previousPath !== single.source.path &&
            getValueByPath(single.root, previousPath) === undefined && getValueByPath(source.response, previousPath) === undefined) {
            existing.delete(target);
        }
    }
    const matches = new Map<string, Match>();
    const questions: Choice[] = [], answers = new Map<string, (value: string) => void>(), unresolved = new Map<string, string>();
    const strings = [...new Set([...prompt.matchAll(/[“「"]([^”」"\r\n]{1,100})[”」"]/gu)].map(item => item[1]))];
    const warnings: string[] = [];
    const question = (label: string, choices: string[], apply: (choice: string) => void) => {
        if (questions.length >= 20 || !choices.length) return;
        questions.push({ label, kind: 'choice', choices });
        answers.set(label, apply);
    };
    for (const target of targets) {
        if (existing.has(target.target)) continue;
        const candidates = fields.filter(field => compatible(target, field));
        const exact = primary?.source ?? inferredMatch(target, fields, candidates, targets);
        const named = fields.filter(field => normalize(leaf(field.path)) === normalize(leaf(target.target)));
        if (named.some(field => dataValues(field).length) && !named.some(field => candidates.includes(field))) unresolved.set(target.target, '类型不符');
        else if (candidates.length > 1) unresolved.set(target.target, '有多个候选');
        else if (!candidates.length) unresolved.set(target.target, '缺少可用字段');
        const match: Match = exact ? { source: exact.path, operation: valueOperation(target) } : {};
        matches.set(target.target, match);
        if (!prompt && (exact || !candidates.length)) continue;
        const choices = new Map(candidates.slice(0, 68).map(field => [field.path + ' · ' + [...new Set(dataValues(field).map(kindOf))].join('/'), field]));
        const literals = !list && target.kind === 'string' ? strings.slice(0, 8).map(value => '固定文本 · ' + value) : [];
        const options = [...choices.keys(), ...literals, ...(!list && prompt ? [empty] : [])];
        if (!options.length) continue;
        const name = (target.target + ' ' + target.label).slice(0, 120);
        question((questions.length + 1) + '. ' + name + ' 来源', [...options, skip], value => {
            if (value === skip) return;
            const field = choices.get(value);
            if (field) {
                match.source = field.path;
                match.operation = valueOperation(target);
            } else {
                match.constant = value === empty ? null : value.slice('固定文本 · '.length);
                delete match.source;
            }
        });
        if (prompt && (target.kind === 'number' || target.kind === 'unknown') &&
            candidates.some(field => dataValues(field).every(value => coerceDataValue(value, 'number') !== null))) {
            question((questions.length + 1) + '. ' + name + ' 单位', ['保持原单位', ...operations.keys()], value => {
                const field = candidates.find(item => item.path === match.source);
                if (operations.has(value) && field && dataValues(field).every(item => coerceDataValue(item, 'number') !== null))
                    match.operation = operations.get(value);
            });
        }
    }
    if (questions.length) {
        try {
            const result = await requestData<{ changes: { label: string; value: string }[]; clarification?: { question: string } }>('/agent/runs/component-settings', {
                method: 'post', signal, timeout: 120000, data: { ...project, componentType: key, area: '数据整理 · 字段匹配', fields: questions,
                    input: ('请按每项的目标和候选字段匹配。字段路径必须从候选中选，$ 表示当前记录的整个值。业务含义不明确则选暂不绑定。单位只有在明确提出换算时才改。' +
                        (prompt ? '\n用户要求：' + prompt : '')).slice(0, 4000) },
            });
            signal.throwIfAborted();
            const changes = new Map(result.changes.map(change => [change.label, change.value]));
            for (const item of questions) {
                const value = changes.get(item.label);
                if (value !== undefined && item.choices.includes(value)) answers.get(item.label)?.(value);
            }
            if (result.clarification?.question) warnings.push(result.clarification.question);
        } catch (reason) {
            signal.throwIfAborted();
            warnings.push('AI 匹配未完成。' + (reason instanceof Error ? reason.message : '请重试。'));
        }
    }
    const mapped: DataRecord[] = [];
    let nextTemplate = list ? undefined : structuredClone(template);
    const missing: string[] = [];
    let matched = 0;
    for (const target of targets) {
        if (existing.has(target.target)) continue;
        const match = matches.get(target.target);
        if (match?.source) {
            const field = fields.find(item => item.path === match.source);
            if (field && dataValues(field).some(value => coerceDataValue(value, match.operation) === null))
                warnings.push('字段「' + target.label + '」中无法转换的值按空值处理。');
            mapped.push({ target: target.target, label: target.label, source: match.source, operation: match.operation,
                ...(!list ? { valueMode: 'typed', fallback: null } : {}) });
            matched++;
        } else if (!list && match?.constant !== undefined) {
            if (scalarTarget) nextTemplate = match.constant;
            else setValueByPath(nextTemplate, target.target, match.constant);
            matched++;
        } else {
            const reason = unresolved.get(target.target);
            missing.push(reason ? target.label + '（' + reason + '）' : target.label);
            if (!list && !scalarTarget && binding.template === undefined && (target.kind !== 'string' || !useAuthored)) setValueByPath(nextTemplate, target.target, null);
        }
    }
    if (missing.length) warnings.push('待补全：' + missing.slice(0, 10).join('、') + (missing.length > 10 ? '等 ' + missing.length + ' 项' : ''));
    if (!matched) return { matched, warnings };
    const updated = [...original.map(record).filter(item => !mapped.some(next => next.target === item.target)), ...mapped];
    const base = { ...config, ...(Number(record(component.request).requestDataType ?? 0) === 0 ? { applyToStatic: true } : {}) };
    const listOutput = valuesList ? 'values' : outputMode !== 'auto' ? outputMode : templateShape.isDataset ? 'dataset' : 'array';
    const next: DataRecord = list ? { ...base, enabled: true, extractPath: selected.path, outputMode: listOutput, fieldMapping: completeListMappings(availableTargets, updated) } :
        { ...base, outputMode: scalarTarget ? 'auto' : outputMode, templateBinding: { ...binding, enabled: true, template: nextTemplate, bindings: updated } };
    previewTransform(next, source, component);
    return { config: next, matched, warnings };
}
