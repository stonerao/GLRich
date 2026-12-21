import { findComponent, readPath, record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { basicFields, legendFields, titleFields, tooltipFields, type ChartField } from '../charts/schema';
import { earthRows } from '../earth/model';
import { customAgentProperties } from '../custom/capabilities';
import { pathField, type SettingField } from './model';

export const settingsComponentType = (component: ScreenComponent) => String(component.key || component.chartConfig?.key || '');

export function customInstanceFields(option: DataRecord) {
    const style = (key: string, label: string, kind: 'color' | 'number', max?: number) =>
        pathField(option, [key], label, kind, { min: 0, max });
    return [
        style('backgroundColor', '背景色', 'color'), style('borderColor', '边框颜色', 'color'),
        style('borderWidth', '边框宽度', 'number', 20), style('borderRadius', '边框圆角', 'number', 100),
        style('paddingX', '水平内边距', 'number', 100), style('paddingY', '垂直内边距', 'number', 100),
        ...customAgentProperties(option).flatMap(property => {
            if (!property.writable || /(?:secret|password|token|url|(?:Id|Uid)$)/u.test(property.path)) return [];
            const kind = property.valueType === 'string' ? 'text' : property.valueType === 'number' || property.valueType === 'boolean' ? property.valueType : undefined;
            return kind ? [pathField(option, property.path.split('.').slice(1), property.label, kind)] : [];
        }),
    ];
}

export function catalogFields(component: ScreenComponent, option: DataRecord, allowDataset = false) {
    const items = findComponent(settingsComponentType(component))?.capability?.configuration;
    if (!Array.isArray(items)) return [];
    return items.flatMap((value: unknown) => {
        const field = record(value), path = String(field.path).split('.');
        if (path[0] !== 'option' || path.length < 2 || (!allowDataset && path[1] === 'dataset') ||
            /(?:script|secret|password|token|url|dataMode|sourceInterval)/i.test(path.slice(1).join('.')) ||
            /(?:^id$|Id$|Uid$|ID$|UID$)/u.test(path.at(-1)!)) return [];
        const kind = field.type === 'enum' ? 'choice' : field.type === 'boolean' ? 'boolean' : field.type === 'string' ? 'text' : null;
        if (!kind) return [];
        const valueType = typeof readPath(option, path.slice(1));
        if (valueType !== 'undefined' && valueType !== (kind === 'boolean' ? 'boolean' : 'string')) return [];
        const label = typeof field.description === 'string' ? field.description.split(/[。；]/u)[0] : '';
        if (!label || label.length > 110) return [];
        const options = Array.isArray(field.values) ? field.values.filter((value): value is string => typeof value === 'string')
            .map(value => ({ label: value, value })) : undefined;
        return [pathField(option, path.slice(1), label, kind, { options })];
    });
}

export function chartSettingsFields(component: ScreenComponent, option: DataRecord, sections: string[], canEditData: boolean) {
    const groups: { tab: string; label: string; key?: string; fields: ChartField[] }[] = [
        { tab: 'basic', label: '', fields: basicFields.filter(field => field.path === 'backgroundColor') },
        { tab: 'title', label: '标题', key: 'title', fields: titleFields },
        { tab: 'legend', label: '图例', key: 'legend', fields: legendFields },
        { tab: 'tooltip', label: '提示框', key: 'tooltip', fields: tooltipFields.filter(field => field.path !== 'formatter') },
    ];
    const fields = groups.filter(group => sections.includes(group.tab)).flatMap(({ key, label, fields }) => fields.flatMap(field => {
        const kind = field.kind === 'switch' ? 'boolean' : field.kind === 'select' ? 'choice' : field.kind;
        if (kind === 'unit' || kind === 'padding' || field.numericString || field.path === 'selectedMode') return [];
        const path = [...(key ? Array.isArray(option[key]) ? [key, 0] : [key] : []), ...field.path.split('.')];
        return [pathField(option, path, label && !field.label.includes(label) ? label + ' · ' + field.label : field.label, kind,
            { options: field.options, min: field.min, max: field.max, fallback: field.fallback })];
    }));
    return [...fields, ...catalogFields(component, option), ...(canEditData ? datasetFields(option, ['dataset']) : [])];
}

export function earthSettingsFields(option: DataRecord) {
    const wrapped = !Array.isArray(option.dataset) && Array.isArray(record(option.dataset).source);
    const parent = wrapped ? ['dataset', 'source'] : ['dataset'];
    const point = (path: (string | number)[], name: string) => [
        pathField(option, [...path, 'name'], name + '名称', 'text'),
        pathField(option, [...path, 'E'], name + '经度', 'number'),
        pathField(option, [...path, 'N'], name + '纬度', 'number', { min: -90, max: 90 }),
    ];
    return earthRows(option.dataset).slice(0, 20).flatMap((route, index) => [
        ...point([...parent, index, 'startArray'], '始发地 ' + (index + 1)),
        ...(Array.isArray(route.endArray) ? route.endArray.slice(0, 20).flatMap((_, destination) =>
            point([...parent, index, 'endArray', destination], '目的地 ' + (index + 1) + '-' + (destination + 1))) : []),
    ]).slice(0, 120);
}

/** 小型静态数据按当前行列编辑，数据结构与其它记录由设置保留。 */
export function datasetFields(draft: DataRecord, root: (string | number)[]): SettingField[] {
    const dataset = readPath(draft, root);
    const fields: SettingField[] = [];
    const add = (path: (string | number)[], label: string, value: unknown) => {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
            fields.push(pathField(draft, path, label.slice(0, 150), typeof value === 'string' ? 'text' : typeof value === 'number' ? 'number' : 'boolean'));
        }
    };
    const wrapped = !Array.isArray(dataset) && Array.isArray(record(dataset).source);
    const rows = wrapped ? record(dataset).source : dataset;
    const safeKey = (key: string) => !/^(?:__proto__|constructor|prototype|id|uid|uuid)$/i.test(key) && !/(?:password|secret|token|api.?key|密码|密钥)/i.test(key);
    if (!Array.isArray(rows)) {
        if (dataset && typeof dataset === 'object') Object.entries(record(dataset)).slice(0, 24).forEach(([key, value]) => {
            if (safeKey(key)) add([...root, key], '静态数据 · ' + key, value);
        });
        else add(root, '静态数据内容', dataset);
        return fields;
    }
    const parent = wrapped ? [...root, 'source'] : root;
    for (const [index, row] of rows.slice(0, 10).entries()) {
        const label = '静态数据第 ' + (index + 1) + ' 行';
        if (Array.isArray(row)) row.slice(0, 8).forEach((cell, column) => add([...parent, index, column], label + '第 ' + (column + 1) + ' 列', cell));
        else if (row && typeof row === 'object') Object.entries(record(row)).slice(0, 8).forEach(([key, cell]) => {
            if (safeKey(key)) add([...parent, index, key], label + ' · ' + key, cell);
        });
        else add([...parent, index], label, row);
    }
    return fields;
}
