import { useRef, useState } from 'react';
import { Button, FieldRow, NumericField, Textarea } from '@w3d/ui';
import { analysisNumeric, record, readPath, writePath, type DataRecord } from '@w3d/screen-core';
import { ChartSection, CommitInput, type EditOption } from '../Fields';
import { useDataDraftPending } from '../pending';

export function NativeJson({ option, edit, disabled = false }: { option: DataRecord; edit: EditOption; disabled?: boolean }) {
    const [raw, setRaw] = useState<string | null>(null), [error, setError] = useState('');
    useDataDraftPending(raw !== null);
    const rawBase = useRef('');
    return <ChartSection title="数据 JSON"><Textarea aria-label="数据集 JSON" className="chart-json-editor" value={raw ?? JSON.stringify(option.dataset ?? null, null, 2)} spellCheck={false} disabled={disabled} onChange={event => { if (raw === null) rawBase.current = JSON.stringify(option.dataset ?? null); setRaw(event.target.value); setError(''); }} />
        <Button disabled={raw === null || disabled} onClick={() => { try { if (JSON.stringify(option.dataset ?? null) !== rawBase.current) throw Error('数据集在 JSON 编辑期间已改变，请取消 JSON 编辑后重新输入'); const value: unknown = JSON.parse(raw || 'null'); edit(draft => { draft.dataset = value; }); setRaw(null); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '数据 JSON 无效'); } }}>更新数据预览</Button>
        <Button variant="secondary" disabled={raw === null} onClick={() => { setRaw(null); setError(''); }}>取消数据 JSON 编辑</Button>
        {error && <p className="form-error" role="alert">{error}</p>}
    </ChartSection>;
}
export function GaugeData({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <><ChartSection title="仪表静态数值"><FieldRow label="当前数值"><NumericField aria-label="仪表当前数值" nullable value={analysisNumeric(option.dataset)} onValueCommit={value => edit(draft => { draft.dataset = value; })} /></FieldRow>
        <p className="muted">空值显示暂无数据；0 表示真实数值。映射数据结构可在 JSON 中保留。</p></ChartSection><NativeJson option={option} edit={edit} /></>;
}
export function RadarData({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const dataset = record(option.dataset), indicators = Array.isArray(dataset.radarIndicator) ? dataset.radarIndicator : [], series = Array.isArray(dataset.seriesData) ? dataset.seriesData : [];
    const update = (change: (data: DataRecord) => void) => edit(draft => { const next = structuredClone(record(draft.dataset)); change(next); draft.dataset = next; });
    return <><ChartSection title="雷达指标">
        {indicators.map((item, index) => <div key={index} className="chart-native-row"><CommitInput label={'雷达指标 ' + (index + 1) + ' 名称'} value={record(item).name} onCommit={name => update(next => { (next.radarIndicator as unknown[])[index] = { ...record(item), name }; })} />
            <NumericField aria-label={'雷达指标 ' + (index + 1) + ' 最大值'} min={0} nullable value={analysisNumeric(record(item).max)} onValueCommit={max => update(next => { (next.radarIndicator as unknown[])[index] = { ...record(item), max }; })} />
            <Button variant="ghost" aria-label={'删除雷达指标 ' + (index + 1)} onClick={() => update(next => { next.radarIndicator = indicators.filter((_, i) => i !== index); next.seriesData = series.map(row => ({ ...record(row), value: (Array.isArray(record(row).value) ? record(row).value as unknown[] : []).filter((_, i) => i !== index) })); })}>×</Button></div>)}
        <Button onClick={() => update(next => { next.radarIndicator = [...indicators, { name: '指标 ' + (indicators.length + 1), max: 100 }]; next.seriesData = series.map(row => ({ ...record(row), value: [...(Array.isArray(record(row).value) ? record(row).value as unknown[] : []), null] })); })}>添加雷达指标</Button>
    </ChartSection><ChartSection title="雷达系列">
        {series.map((row, index) => <div key={index} className="chart-native-series"><CommitInput label={'雷达系列 ' + (index + 1) + ' 名称'} value={record(row).name} onCommit={name => update(next => { (next.seriesData as unknown[])[index] = { ...record(row), name }; })} />
            {indicators.map((item, column) => <FieldRow key={column} label={String(record(item).name || '指标 ' + (column + 1))}><NumericField aria-label={'雷达系列 ' + (index + 1) + ' 指标 ' + (column + 1)} nullable
                value={analysisNumeric((record(row).value as unknown[] | undefined)?.[column])} onValueCommit={value => update(next => { const values = [...(Array.isArray(record(row).value) ? record(row).value as unknown[] : [])]; values[column] = value; (next.seriesData as unknown[])[index] = { ...record(row), value: values }; })} /></FieldRow>)}
            <Button variant="ghost" onClick={() => update(next => { next.seriesData = series.filter((_, i) => i !== index); })}>删除雷达系列 {index + 1}</Button></div>)}
        <Button onClick={() => update(next => { next.seriesData = [...series, { name: '系列 ' + (series.length + 1), value: indicators.map(() => null) }]; })}>添加雷达系列</Button>
    </ChartSection><NativeJson option={option} edit={edit} /></>;
}
export function TreeData({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const base: (string | number)[] = Array.isArray(option.dataset) ? ['dataset'] : ['dataset', 'source'];
    const roots = readPath(option, base), nodes = Array.isArray(roots) ? roots : [];
    const change = (path: (string | number)[], update: (value: unknown) => unknown) => edit(draft => writePath(draft, path, update(readPath(draft, path))));
    const render = (values: unknown[], path: (string | number)[], depth: number) => values.map((item, index) => {
        const node = record(item), current = [...path, index], children = Array.isArray(node.children) ? node.children : [];
        return <div key={index} className="chart-tree-node" style={{ marginLeft: depth ? 12 : 0 }}><div className="chart-native-row"><CommitInput label={'树节点 ' + current.join('.') + ' 名称'} value={node.name} onCommit={name => change(current, before => ({ ...record(before), name }))} />
            <NumericField aria-label={'树节点 ' + current.join('.') + ' 数值'} nullable value={analysisNumeric(Array.isArray(node.value) ? node.value[0] : node.value)} onValueCommit={value => change(current, before => ({ ...record(before), value: Array.isArray(record(before).value) ? [value, ...(record(before).value as unknown[]).slice(1)] : value }))} />
            <Button variant="ghost" aria-label={'删除树节点 ' + current.join('.')} onClick={() => change(path, before => (before as unknown[]).filter((_, i) => i !== index))}>×</Button></div>
            <Button variant="ghost" onClick={() => change([...current, 'children'], before => [...(Array.isArray(before) ? before : []), { name: '子节点', value: null }])}>添加子节点</Button>
            {render(children, [...current, 'children'], depth + 1)}</div>;
    });
    return <><ChartSection title="层级数据">{render(nodes, base, 0)}<Button onClick={() => change(base, before => [...(Array.isArray(before) ? before : []), { name: '节点', value: null }])}>添加根节点</Button></ChartSection><NativeJson option={option} edit={edit} /></>;
}
