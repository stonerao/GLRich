import { record, type DataRecord } from '@w3d/screen-core';
import type { AccessDefinition, AccessField } from '../../../../api/data-access';
import { effectiveAccessMode } from '../pipeline/document';

export type ResponseTemplate = 'table-list' | 'echarts-dataset' | 'single-value' | 'tree';
export interface ResponseCandidate {
    path: string;
    kind: 'array' | 'object' | 'value';
    count: number;
    fields: { name: string; type: string }[];
    template: ResponseTemplate;
}
export interface ResponseSample { source: string; candidates: ResponseCandidate[] }

export function responseSourceKey(model: AccessDefinition, actor: string) {
    const { responsePath: _responsePath, ...http } = model.httpConfig || { method: 'GET', url: '' };
    return JSON.stringify([actor, model.id, model.accessCode, model.sourceType, effectiveAccessMode(model), http, model.inputParams]);
}

const isObject = (value: unknown): value is DataRecord => value !== null && typeof value === 'object' && !Array.isArray(value);
const fieldType = (value: unknown) => typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : value !== null && typeof value === 'object' ? 'json' : 'string';
const supportedPathPart = (key: string) => Boolean(key) && !key.includes('.');

function fieldsOf(value: unknown): ResponseCandidate['fields'] {
    const sample = Array.isArray(value) ? value.find(item => item !== undefined && item !== null) : value;
    if (sample === undefined || sample === null) return [];
    return isObject(sample) ? Object.entries(sample).map(([name, value]) => ({ name, type: fieldType(value) })) : [{ name: 'value', type: fieldType(sample) }];
}

function recommend(kind: ResponseCandidate['kind'], fields: ResponseCandidate['fields']): ResponseTemplate {
    const hasNumber = fields.some(field => field.type === 'number');
    const category = fields.some(field => /(name|label|type|category|time|date)/i.test(field.name));
    if (kind === 'array') return fields.length > 1 && hasNumber && category ? 'echarts-dataset' : 'table-list';
    return kind === 'value' || hasNumber || fields.some(field => /(value|count|total|amount|num|rate|score)/i.test(field.name)) ? 'single-value' : 'table-list';
}

export function responseCandidates(payload: unknown): ResponseCandidate[] {
    const candidates: ResponseCandidate[] = [];
    const visit = (value: unknown, parts: string[], depth: number) => {
        if (depth > 6 || candidates.length >= 24 || value === undefined) return;
        const kind = Array.isArray(value) ? 'array' : isObject(value) ? 'object' : 'value';
        const fields = fieldsOf(value);
        candidates.push({ path: parts.join('.'), kind, count: Array.isArray(value) ? value.length : value === null ? 0 : 1, fields, template: recommend(kind, fields) });
        if (Array.isArray(value)) {
            const index = value.findIndex(isObject);
            if (index >= 0) for (const [key, child] of Object.entries(value[index])) {
                if (candidates.length >= 24) break;
                if (supportedPathPart(key) && (Array.isArray(child) || isObject(child))) visit(child, [...parts, String(index), key], depth + 1);
            }
        } else if (isObject(value)) {
            for (const [key, child] of Object.entries(value)) {
                if (candidates.length >= 24) break;
                if (supportedPathPart(key) && (Array.isArray(child) || isObject(child))) visit(child, [...parts, key], depth + 1);
            }
        }
    };
    visit(payload, [], 0);
    return candidates.sort((a, b) => {
        const score = (item: ResponseCandidate) => (item.kind === 'array' ? 40 : item.kind === 'object' ? 20 : 0) + (item.template === 'echarts-dataset' ? 30 : item.template === 'single-value' ? 10 : 0) + (/(source|data|rows|items|list|records|result)/i.test(item.path) ? 16 : 0) + Math.min(item.fields.length, 8) * 2;
        return score(b) - score(a);
    });
}

export function responseCandidatePatch(model: AccessDefinition, candidate: ResponseCandidate, template: ResponseTemplate, includeFields: boolean): Partial<AccessDefinition> {
    const httpConfig = { ...model.httpConfig, method: model.httpConfig?.method || 'GET', url: model.httpConfig?.url || '', responsePath: candidate.path };
    if (!includeFields) return { httpConfig };
    const outputFields: AccessField[] = candidate.fields.map(field => ({ name: field.name, type: field.type, alias: '', description: '' }));
    let sourceFields = candidate.fields.map(field => ({ sourceKey: field.name, resultKey: field.name }));
    let dimensions = template === 'echarts-dataset' ? candidate.fields.map(field => field.name) : template === 'tree' ? candidate.fields.slice(0, 1).map(field => field.name) : [];
    if (template === 'single-value') {
        const value = candidate.fields.find(field => /^value$/i.test(field.name)) || candidate.fields.find(field => field.type === 'number') || candidate.fields[0];
        const label = candidate.fields.find(field => /^(name|label|title)$/i.test(field.name) && field !== value) || candidate.fields.find(field => field !== value);
        sourceFields = [...value ? [{ sourceKey: value.name, resultKey: 'value' }] : [], ...label ? [{ sourceKey: label.name, resultKey: label.name }] : [], ...candidate.fields.filter(field => field !== value && field !== label).map(field => ({ sourceKey: field.name, resultKey: field.name }))];
        dimensions = label ? [label.name] : [];
    }
    const blueprintData = { ...record(model.blueprintData), outputStructure: { ...record(record(model.blueprintData).outputStructure), template, format: template === 'echarts-dataset' ? 'dataset' : 'raw', dimensions, sourceFields } };
    return { httpConfig, outputFields, blueprintData, resultType: template === 'single-value' || candidate.kind === 'object' || candidate.kind === 'value' ? 'object' : 'list' };
}
