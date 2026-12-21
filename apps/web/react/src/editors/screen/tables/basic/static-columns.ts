import { datasetHeaderCount, datasetRows, isCanonicalModelDataset, markCanonicalModelDataset, modelFieldName, record, type DataRecord } from '@w3d/screen-core';
import { legacyFieldPath, updateLegacyFieldValue } from '@w3d/screen-core/data';
import { basicColumnKey, basicLeafColumns } from './columns';
import { basicTitleFallback } from './column-titles';

interface NestedShape { field: string; path: string[]; arrays: boolean[] }

// 只沿用现有记录中一致的路径和容器类型，混合结构继续使用平面字段。
function nestedShape(field: string, rows: DataRecord[]): NestedShape | null {
    let shape: NestedShape | null = null;
    for (const row of rows) {
        const path = legacyFieldPath(row, field);
        if (!path) continue;
        if (path.length < 2) return null;
        let current: Record<string, unknown> = row;
        const arrays = path.slice(0, -1).map(part => { current = current[part] as Record<string, unknown>; return Array.isArray(current); });
        if (shape && (JSON.stringify(shape.path) !== JSON.stringify(path) || JSON.stringify(shape.arrays) !== JSON.stringify(arrays))) return null;
        shape = { field, path, arrays };
    }
    if (!shape) return null;
    for (const row of rows) {
        let current = row;
        for (let index = 0; index < shape.path.length - 1; index++) {
            const part = shape.path[index];
            if (!Object.hasOwn(current, part) || current[part] == null) break;
            const child = current[part];
            if (typeof child !== 'object' || Array.isArray(child) !== shape.arrays[index]) return null;
            current = child as DataRecord;
        }
    }
    return shape;
}

export function basicNewRecord(fields: string[], input: unknown[]): DataRecord {
    const rows = input.filter((row): row is DataRecord => Boolean(row && typeof row === 'object' && !Array.isArray(row)));
    const result: DataRecord = Object.fromEntries(fields.map(field => [field, null]));
    const shapes = fields.flatMap(field => { const shape = nestedShape(field, rows); return shape ? [shape] : []; }).sort((a, b) => b.path.length - a.path.length);
    for (const shape of shapes) {
        let current = result, valid = true;
        for (let index = 0; index < shape.path.length - 1; index++) {
            const part = shape.path[index];
            if (!Object.hasOwn(current, part)) break;
            const child = current[part];
            if (child == null) break;
            if (typeof child !== 'object' || Array.isArray(child) !== shape.arrays[index]) { valid = false; break; }
            current = child as DataRecord;
        }
        if (!valid) continue;
        delete result[shape.field]; current = result;
        for (let index = 0; index < shape.path.length - 1; index++) {
            const part = shape.path[index];
            if (!Object.hasOwn(current, part) || current[part] === null) Object.defineProperty(current, part, { value: shape.arrays[index] ? [] : {}, configurable: true, enumerable: true, writable: true });
            current = current[part] as DataRecord;
        }
        const leaf = shape.path[shape.path.length - 1];
        if (!Object.hasOwn(current, leaf)) Object.defineProperty(current, leaf, { value: null, configurable: true, enumerable: true, writable: true });
    }
    return result;
}

function dimensions(dataset: unknown, modelSource: boolean): unknown[] {
    const configured = record(dataset).dimensions;
    return Array.isArray(configured) && configured.length ? [...configured] : datasetRows(dataset, modelSource).dimensions;
}

export function basicStaticColumns(dataset: unknown, modelSource: boolean) {
    return basicLeafColumns(dimensions(dataset, modelSource)).map((column, index) => {
        const key = basicColumnKey(column, index);
        return { key, title: basicTitleFallback(typeof column === 'string' ? column : record(column).title, key), width: record(column).width, fixed: record(column).fixed, resizable: record(column).resizable, type: record(column).type };
    });
}

function sourceAndMetadata(dataset: unknown, modelSource: boolean) {
    const metadata: DataRecord = Array.isArray(dataset) ? { sourceHeader: false } : { ...record(dataset) };
    const source: unknown[] = Array.isArray(dataset) ? dataset : Array.isArray(metadata.source) ? metadata.source : [];
    const headerCount = datasetHeaderCount(dataset, modelSource);
    if (metadata.sourceHeader == null && source.some(Array.isArray)) metadata.sourceHeader = headerCount;
    return { metadata, source, headerCount };
}

export function addBasicStaticColumn(dataset: unknown, modelSource: boolean, key: string) {
    const existing = dimensions(dataset, modelSource);
    const leaves = basicLeafColumns(existing);
    if (!key || leaves.some((column, index) => basicColumnKey(column, index) === key)) return dataset;
    const { metadata, source, headerCount } = sourceAndMetadata(dataset, modelSource), index = leaves.length;
    const next = source.map((row, rowIndex) => {
        if (!Array.isArray(row)) return row;
        const values = [...row];
        if (headerCount && rowIndex === 0) { while (values.length < index) values.push(null); values.splice(index, 0, key); }
        else if (values.length > index) values.splice(index, 0, null);
        return values;
    });
    const result = { ...metadata, dimensions: [...existing, { key, title: key }], source: next };
    if (isCanonicalModelDataset(dataset)) markCanonicalModelDataset(result);
    return result;
}

export function removeBasicStaticColumn(dataset: unknown, modelSource: boolean, key: string, aliases: DataRecord = {}) {
    const existing = dimensions(dataset, modelSource), leaves = basicLeafColumns(existing), index = leaves.findIndex((column, position) => basicColumnKey(column, position) === key);
    if (index < 0 || leaves.length <= 1) return dataset;
    const special = ['selection', 'expand'].includes(String(record(leaves[index]).type));
    const remainingFields = leaves.flatMap((column, position) => position === index || ['selection', 'expand'].includes(String(record(column).type)) ? [] : [basicColumnKey(column, position)]);
    const { metadata, source, headerCount } = sourceAndMetadata(dataset, modelSource);
    if (special && source.some((row, rowIndex) => rowIndex >= headerCount && Array.isArray(row) && row[index] != null)) throw Error('该控制列对应的数组位置仍有数据，请先保留并处理这些数据后再删除。');
    const next = source.map(row => {
        if (Array.isArray(row)) { const values = [...row]; values.splice(index, 1); return values; }
        if (!row || typeof row !== 'object' || special) return row;
        const data = record(row), fieldName = (name: string) => modelSource ? modelFieldName(dataset, name, String(aliases[name] ?? name), candidate => Object.hasOwn(data, candidate)) : name;
        const field = fieldName(key), path = legacyFieldPath(data, field);
        // 父子列或别名可能引用同一份数据，删除其中一列不能破坏仍显示的列。
        if (path && remainingFields.some(name => {
            const other = legacyFieldPath(data, fieldName(name));
            return other && path.slice(0, Math.min(path.length, other.length)).every((part, position) => part === other[position]);
        })) return row;
        return updateLegacyFieldValue(data, field, undefined);
    });
    let position = 0;
    const remove = (columns: unknown[]): unknown[] => columns.flatMap(column => {
        const value = record(column), children = value.children;
        if (Array.isArray(children) && children.length) {
            const remaining = remove(children);
            return remaining.length ? [{ ...value, children: remaining }] : [];
        }
        return position++ === index ? [] : [column];
    });
    const result = { ...metadata, dimensions: remove(existing), source: next };
    if (isCanonicalModelDataset(dataset)) markCanonicalModelDataset(result);
    return result;
}
