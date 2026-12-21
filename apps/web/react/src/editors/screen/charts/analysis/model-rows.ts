import { isCanonicalModelDataset, modelFieldName, record, type DataRecord } from '@w3d/screen-core';

export function analysisModelRows(dataset: unknown, source: DataRecord[], aliases: DataRecord, enabled: boolean) {
    const links = record(dataset).links;
    const mappings = Object.entries(aliases).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1]) && entry[0] !== entry[1]);
    const linkRows = Array.isArray(links) ? links.filter((row): row is DataRecord => row !== null && typeof row === 'object' && !Array.isArray(row)) : [];
    const all = [...source, ...linkRows];
    if (!enabled || isCanonicalModelDataset(dataset) || !mappings.some(([, alias]) => all.some(row => Object.hasOwn(row, alias)))) {
        return { source, links, originalRow: (row: DataRecord) => row, publicRow: (row: DataRecord) => row };
    }
    const used = new Set([...all.flatMap(row => Object.keys(row)), ...mappings.flat()]);
    let origin = '__w3d_analysis_origin', index = 1;
    while (used.has(origin)) origin = '__w3d_analysis_origin' + index++;
    // 随图表数据复制保留来源，事件对外仍返回原记录。
    const project = (row: DataRecord) => ({ ...row, ...Object.fromEntries(mappings.flatMap(([field, alias]) => {
        const key = modelFieldName(dataset, field, alias, name => Object.hasOwn(row, name));
        return Object.hasOwn(row, key) ? [[field, row[key]]] : [];
    })), [origin]: row });
    const originalRow = (row: DataRecord) => row[origin] && typeof row[origin] === 'object' && !Array.isArray(row[origin]) ? row[origin] as DataRecord : row;
    const publicRow = (row: DataRecord) => {
        if (!Object.hasOwn(row, origin)) return row;
        const result = { ...row }; delete result[origin]; return result;
    };
    return { source: source.map(project), links: Array.isArray(links) ? links.map(row => row && typeof row === 'object' && !Array.isArray(row) ? project(row as DataRecord) : row) : links, originalRow, publicRow };
}
