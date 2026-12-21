import { datasetHeaderCount, isCanonicalModelDataset, record, walkComponents, type DataRecord, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';
import { modelColumnAliases, resolveSourceColumn } from '../model/columns';

export { modelColumnAliases, resolveSourceColumn } from '../model/columns';
export type { ModelColumnAlias } from '../model/columns';

export interface DataBinding extends DataRecord { id: string; targetComponentId: string; sourceRow: number | 'first' | 'last'; sourceCol: string; sourceColOrigin?: 'model-field' | 'column'; cellRef: string; enabled: boolean }
export interface DataTable { rows: DataRecord[]; columns: string[] }
export const componentKey = (component: ScreenComponent) => String(component.key || component.chartConfig?.key || String(component.chartConfig?.chartKey || '').replace(/^V/, ''));
export const supportedTarget = (component: ScreenComponent) => ['TextCommon', 'Image', 'Number', 'FlipperNumber'].includes(componentKey(component));
export const bindingsOf = (option: DataRecord): DataBinding[] => Array.isArray(option.dataBindings) ? option.dataBindings.map(record) as DataBinding[] : [];

export function dataTable(dataset: unknown): DataTable {
    const value = record(dataset), dimensions = Array.isArray(value.dimensions) ? value.dimensions.map((item, index) => String(typeof item === 'object' && item !== null ? record(item).name ?? record(item).key ?? index : item)) : [];
    let source: unknown[] = Array.isArray(dataset) ? dataset : Array.isArray(value.source) ? value.source : dataset && typeof dataset === 'object' ? [dataset] : [];
    const headerCount = datasetHeaderCount(dataset, true);
    if (headerCount === 1 && !dimensions.length && Array.isArray(source[0])) dimensions.push(...source[0].map(item => item == null ? '' : String(item)));
    source = source.slice(headerCount);
    const rows = source.map(row => Array.isArray(row) ? Object.fromEntries(row.map((value, i) => [dimensions[i] ?? String(i), value])) : record(row));
    return { rows, columns: [...new Set([...dimensions, ...rows.flatMap(Object.keys)])] };
}

export function columnLetter(index: number): string {
    let value = index + 1, label = '';
    while (value > 0) { value--; label = String.fromCharCode(65 + value % 26) + label; value = Math.floor(value / 26); }
    return label;
}
export function resolveCell(reference: string, columns: string[]) {
    const match = /^([A-Z]+)(\d+)$/i.exec(reference.trim());
    if (!match) throw Error('单元格引用格式应为 A0、B1 等，行号从 0 开始');
    const row = Number(match[2]), column = [...match[1].toUpperCase()].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1;
    if (!Number.isSafeInteger(row) || !Number.isSafeInteger(column) || row < 0 || column < 0) throw Error('单元格引用超出支持范围');
    if (column >= columns.length) throw Error('单元格列不在当前数据中，请先读取预览或重新选择列');
    return { sourceRow: row, sourceCol: columns[column] };
}
export function targetClaims(document: ScreenDocument, sourceId?: string) {
    const claims = new Map<string, string[]>();
    for (const source of walkComponents(document.componentList)) if (componentKey(source) === 'DataSourceNew' && source.id !== sourceId) {
        for (const binding of bindingsOf(source.option)) if (binding.enabled === true && binding.targetComponentId) claims.set(binding.targetComponentId, [...claims.get(binding.targetComponentId) || [], source.id]);
    }
    return claims;
}
export function distributionPlan(component: ScreenComponent, document: ScreenDocument, table: DataTable, aliases = modelColumnAliases(component.request)) {
    const targets = new Map([...walkComponents(document.componentList)].filter(supportedTarget).map(item => [item.id, item]));
    const bindings = bindingsOf(component.option), claimed = targetClaims(document, component.id), patches = new Map<string, unknown>(), warnings: string[] = [];
    for (const binding of bindings) {
        if (binding.enabled !== true || !binding.targetComponentId) continue;
        if (!targets.has(binding.targetComponentId)) { warnings.push('绑定目标不存在或类型不受支持：' + binding.targetComponentId); continue; }
        const duplicates = bindings.filter(item => item.enabled === true && item.targetComponentId === binding.targetComponentId).length > 1;
        if (claimed.has(binding.targetComponentId) || duplicates) { warnings.push('同一组件被多个有效绑定占用，请调整绑定'); patches.set(binding.targetComponentId, null); continue; }
        const index = binding.sourceRow === 'first' ? 0 : binding.sourceRow === 'last' ? table.rows.length - 1 : binding.sourceRow;
        const row = Number.isInteger(index) && index >= 0 ? table.rows[index] : undefined, resolved = resolveSourceColumn(binding.sourceCol, table.columns, aliases, isCanonicalModelDataset(component.option.dataset), binding.sourceColOrigin);
        if (!resolved.column && table.rows.length && binding.sourceCol) warnings.push(resolved.ambiguous ? '来源列别名不唯一，请重新选择：' + binding.sourceCol : '来源列不存在：' + binding.sourceCol);
        patches.set(binding.targetComponentId, row && Object.hasOwn(row, resolved.column) && row[resolved.column] !== undefined ? row[resolved.column] : null);
    }
    return { patches, warnings: [...new Set(warnings)] };
}
export function prepareBindings(option: DataRecord, document: ScreenDocument, sourceId: string, columns: string[], previousOption: DataRecord, canonical = false): DataRecord {
    const ids = new Set<string>(), targets = new Set<string>(), claimed = targetClaims(document, sourceId), components = new Map([...walkComponents(document.componentList)].map(item => [item.id, item]));
    const previous = new Map(bindingsOf(previousOption).map(binding => [binding.id, binding]));
    const dataBindings = bindingsOf(option).map(binding => {
        if (!binding.id || ids.has(binding.id)) throw Error('绑定标识不能为空或重复'); ids.add(binding.id);
        if (binding.enabled !== true) return { ...binding };
        const keepSource = Boolean(binding.sourceCol && previous.get(binding.id)?.cellRef === binding.cellRef);
        const resolved = binding.cellRef?.trim() && !keepSource ? { ...binding, ...resolveCell(binding.cellRef, columns), sourceColOrigin: canonical ? 'model-field' : 'column' } : { ...binding };
        if (resolved.sourceRow !== 'first' && resolved.sourceRow !== 'last' && (!Number.isInteger(resolved.sourceRow) || resolved.sourceRow < 0)) throw Error('来源行号需要是从 0 开始的整数');
        if (resolved.enabled === true) {
            const target = components.get(resolved.targetComponentId); if (!target || !supportedTarget(target)) throw Error('请选择文字、图片、数字或翻牌组件');
            if (targets.has(target.id) || claimed.has(target.id)) throw Error('目标组件已有其它有效数据源绑定'); targets.add(target.id);
            if (!resolved.sourceCol) throw Error('请选择来源列或单元格');
        }
        return resolved;
    });
    return { ...structuredClone(option), dataBindings };
}
