import { record, type DataRecord } from '@w3d/screen-core';
import { TableDataEditor } from '../charts/DataEditor';
import type { EditOption } from '../charts/Fields';

export function ProcessDataEditor({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const fields = record(option.fields), names = [...new Set(['entity', 'name', 'status'].map(key => String(fields[key] || key)))], array = Array.isArray(option.dataset), dataset = record(option.dataset);
    const wrapper = { dataset: { ...dataset, source: array ? option.dataset as unknown[] : Array.isArray(dataset.source) ? dataset.source : [], dimensions: names, sourceHeader: false } };
    return <><p className="muted">每个实体只有一条当前状态，数字 0 与文本“0”分别保留。编辑状态不会改动结构；其它字段保持，空值保存为 null。</p><TableDataEditor option={wrapper} cellTypes={Object.fromEntries(names.map(name => [name, 'identity']))} showJsonEditor={false} edit={update => { const next = structuredClone(wrapper); update(next); edit(draft => { draft.dataset = array ? next.dataset.source : { ...record(draft.dataset), source: next.dataset.source }; }); }} /></>;
}
