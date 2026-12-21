import { useEffect, useState } from 'react';
import { datasetHeaderCount, record, type ScreenComponent } from '@w3d/screen-core';
import { FieldRow, Select } from '@w3d/ui';
import { TableDataEditor } from '../../../../charts/DataEditor';
import { NativeJson } from '../../../../charts/families/Data';
import type { EditOption } from '../../../../charts/Fields';
import { screenTableData } from './data';

type RowShape = 'array' | 'object';

export function ScreenTableStaticData({ component, edit, disabled }: { component: ScreenComponent; edit: EditOption; disabled?: boolean }) {
    const dataset = component.option.dataset, metadata = record(dataset), direct = Array.isArray(dataset);
    const source: unknown[] = direct ? dataset : Array.isArray(metadata.source) ? metadata.source : [];
    const headerCount = datasetHeaderCount(dataset, Number(record(component.request).requestDataType) === 3);
    const prefix = source.slice(0, headerCount), rows = source.slice(headerCount);
    const first = rows.find(row => row !== null && typeof row === 'object');
    const detected: RowShape | undefined = first ? Array.isArray(first) ? 'array' : 'object' : headerCount ? 'array' : undefined;
    const [emptyRowShape, setEmptyRowShape] = useState<RowShape>(detected || 'object');
    useEffect(() => { if (detected) setEmptyRowShape(detected); }, [detected]);
    const rowShape = detected || emptyRowShape;
    const dimensions = Array.isArray(metadata.dimensions) ? metadata.dimensions : headerCount === 1 && Array.isArray(source[0]) ? source[0] : [];
    const dimensionNames = dimensions.map((item, index) => typeof item === 'string' ? item : String(record(item).name ?? record(item).key ?? index));
    const configured = screenTableData(component).columns.map(column => column.key);
    const aliases = record(record(record(component.request).dataModelConfig).fieldAliasMap);
    const rawKeys = new Set(rows.flatMap(row => row && typeof row === 'object' && !Array.isArray(row) ? Object.keys(row) : []));
    const preferred = (name: string) => typeof aliases[name] === 'string' && !rawKeys.has(name) && rawKeys.has(String(aliases[name])) ? String(aliases[name]) : name;
    const names = rowShape === 'array' ? Array.from({ length: Math.max(dimensionNames.length, configured.length, rows.reduce<number>((width, row) => Math.max(width, Array.isArray(row) ? row.length : 0), 0)) }, (_, index) => dimensionNames[index] || configured[index] || String(index))
        : [...new Set([...dimensionNames, ...configured].map(preferred).concat([...rawKeys]))];
    const cellTypes = Object.fromEntries(names.map((name, index) => {
        const samples = rows.map(row => Array.isArray(row) ? row[index] : record(row)[name]).filter(value => value !== null && value !== undefined);
        return [name, samples.length && samples.every(value => typeof value === 'number') ? 'number' as const : 'preserve' as const];
    }));
    return <fieldset className="screen-table-static-fields" disabled={disabled}>
        <p className="muted">编辑本地静态记录；接入远程数据时，运行画面使用接入结果。列配置和未编辑的来源字段会保留。</p>
        {!detected && <FieldRow label="新增数据行格式"><Select label="新增数据行格式" value={rowShape} options={[{ value: 'object', label: '对象行' }, { value: 'array', label: '数组行' }]} onValueChange={value => setEmptyRowShape(value as RowShape)} /></FieldRow>}
        <TableDataEditor option={{ dataset: rows }} datasetMode="rows" fieldNames={names} rowShape={rowShape} cellTypes={cellTypes} allowColumnEditing={false} showJsonEditor={false} edit={update => {
            const next = { dataset: structuredClone(rows) }; update(next);
            edit(draft => {
                const nextSource = [...prefix, ...next.dataset];
                draft.dataset = direct || draft.dataset == null ? nextSource : { ...record(draft.dataset), source: nextSource };
            });
        }} />
        <details><summary>导入或编辑 JSON</summary><NativeJson option={component.option} edit={edit} /></details>
    </fieldset>;
}
