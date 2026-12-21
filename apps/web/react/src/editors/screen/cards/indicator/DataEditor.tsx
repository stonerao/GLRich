import { record, type DataRecord } from '@w3d/screen-core';
import { TableDataEditor } from '../../charts/DataEditor';
import type { EditOption } from '../../charts/Fields';

export function IndicatorDataEditor({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const array = Array.isArray(option.dataset), dataset = record(option.dataset), fields = record(option.fields), period = option.comparisonMode === 'period';
    const names = period ? ['entity', 'time', 'value', 'target', 'year', 'previous'].map(key => String(fields[key] || key)) : ['name', 'value', 'previousValue', 'absoluteChange', 'percentChange', 'trend'];
    const wrapper = { dataset: { ...dataset, source: array ? option.dataset as unknown[] : Array.isArray(dataset.source) ? dataset.source : [], dimensions: names, sourceHeader: false } };
    const cellTypes: Record<string, 'identity' | 'number'> = Object.fromEntries(names.map((name, index) => [name, period ? index < 2 ? 'identity' : 'number' : index === 0 || index === 5 ? 'identity' : 'number']));
    return <><p className="muted">0 是有效值；清空保留 null。原有记录的其它字段保持。原有展示读取首行，明确基期模式按当前筛选范围聚合。</p>
        <TableDataEditor option={wrapper} cellTypes={cellTypes} showJsonEditor={false} edit={update => { const next = structuredClone(wrapper); update(next); edit(draft => { draft.dataset = array ? next.dataset.source : { ...record(draft.dataset), source: next.dataset.source }; }); }} />
    </>;
}
