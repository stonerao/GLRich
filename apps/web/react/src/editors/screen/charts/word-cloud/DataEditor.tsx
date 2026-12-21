import { record, writePath, type DataRecord } from '@w3d/screen-core';
import type { EditOption } from '../Fields';
import { TableDataEditor } from '../DataEditor';

export function WordCloudDataEditor({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const array = Array.isArray(option.dataset), dataset = record(option.dataset), ownDataset = Object.hasOwn(option, 'dataset'), first = record(Array.isArray(option.series) ? option.series[0] : null);
    const wrapper = { dataset: { ...dataset, source: array ? option.dataset as unknown[] : Array.isArray(dataset.source) ? dataset.source : !ownDataset && Array.isArray(first.data) ? first.data : [], dimensions: ['name', 'value'], sourceHeader: false } };
    return <><p className="muted">名称与权重分别编辑。0与空值原样保存，只绘制有名称且权重大于0的词项；清空数据不会保留旧词项。</p><TableDataEditor option={wrapper} cellTypes={{ name: 'identity', value: 'number' }} showJsonEditor={false} edit={update => { const next = structuredClone(wrapper); update(next); edit(draft => { if (array) draft.dataset = next.dataset.source; else if (ownDataset) draft.dataset = { ...record(draft.dataset), source: next.dataset.source }; else writePath(draft, ['series', 0, 'data'], next.dataset.source); }); }} /></>;
}
