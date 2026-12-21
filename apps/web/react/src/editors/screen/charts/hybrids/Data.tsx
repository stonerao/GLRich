import { useRef, useState } from 'react';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import { datasetRows, isCanonicalModelDataset, markCanonicalModelDataset, record, type DataRecord } from '@w3d/screen-core';
import { ChartSection, type EditOption } from '../Fields';
import { TableDataEditor } from '../DataEditor';
import { useDataDraftPending } from '../pending';
import { sameRuntime } from '../../runtime/scripts/clone';
import { heatmapCategoryValue, removeHeatmapAxisCategory, updateHeatmapAxisCategory, withHeatmapCategoryValue, type HeatmapAxis } from './heatmap-axis';
import { removeRelationNode, updateRelationNode, type RelationNodes } from './relation-nodes';
import { removeGraphCategory, syncGraphLegendCategory, updateGraphCategory } from './graph-categories';
import { SankeyLevels } from './SankeyLevels';

interface DataSection { key: string; label: string; fields: string[]; cells?: Record<string, 'identity' | 'number'>; objectFields?: string[]; tuple?: boolean; scalar?: boolean }
export const nativeDatasetSections: Record<string, DataSection[]> = {
    Graph: [
        { key: 'nodes', label: '节点', fields: ['id', 'name', 'value', 'category', 'x', 'y', 'symbolSize'], cells: { id: 'identity', name: 'identity', value: 'number', category: 'identity', x: 'number', y: 'number', symbolSize: 'number' }, objectFields: ['itemStyle', 'label', 'emphasis'] },
        { key: 'links', label: '连线', fields: ['source', 'target', 'value'], cells: { source: 'identity', target: 'identity', value: 'number' }, objectFields: ['lineStyle', 'label', 'emphasis'] },
        { key: 'categories', label: '类别', fields: ['name'], cells: { name: 'identity' }, objectFields: ['itemStyle', 'label', 'emphasis'] }
    ],
    Sankey: [
        { key: 'label', label: '节点', fields: ['name'], cells: { name: 'identity' }, objectFields: ['itemStyle', 'label', 'emphasis'] },
        { key: 'links', label: '流向', fields: ['source', 'target', 'value'], cells: { source: 'identity', target: 'identity', value: 'number' }, objectFields: ['lineStyle', 'label', 'emphasis'] },
        { key: 'levels', label: '层级', fields: ['depth', 'itemStyle', 'lineStyle'], cells: { depth: 'number' }, objectFields: ['itemStyle', 'lineStyle', 'label', 'emphasis'] }
    ],
    Heatmap: [
        { key: 'seriesData', label: '网格数值', fields: ['xIndex', 'yIndex', 'value'], cells: { xIndex: 'number', yIndex: 'number', value: 'number' }, tuple: true },
        { key: 'xAxis', label: '横轴类别', fields: ['value'], cells: { value: 'identity' }, scalar: true },
        { key: 'yAxis', label: '纵轴类别', fields: ['value'], cells: { value: 'identity' }, scalar: true }
    ]
};

export function NativeDataEditor({ componentKey, option, edit, modelSource = false }: { componentKey: string; option: DataRecord; edit: EditOption; modelSource?: boolean }) {
    const sections = nativeDatasetSections[componentKey], [raw, setRaw] = useState<string | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('');
    const [view, setView] = useState<'native' | 'rows'>('native');
    const rawBase = useRef('');
    useDataDraftPending(raw !== null);
    const dataset = record(option.dataset), hasRows = Array.isArray(option.dataset) || Array.isArray(dataset.source);
    const hasNative = Array.isArray(dataset[sections[0].key]), showRows = hasRows && (!hasNative || view === 'rows');
    const projection = hasRows ? datasetRows(option.dataset, modelSource) : null;
    const fields = projection ? [...new Set([...projection.dimensions, ...projection.rows.flatMap(row => Object.keys(row))])] : [];
    const cells = Object.fromEntries(fields.map(field => [field, 'identity' as const]));
    const editNative = (update: (dataset: DataRecord) => DataRecord) => {
        setNotice('');
        edit(draft => {
            const next = update(record(draft.dataset));
            if (isCanonicalModelDataset(option.dataset)) markCanonicalModelDataset(next);
            draft.dataset = next;
        });
    };
    const editChecked = (update: (dataset: DataRecord) => DataRecord, applyOption?: (draft: DataRecord, before: DataRecord, after: DataRecord) => string) => {
        setNotice('');
        try {
            const base = record(option.dataset), result = update(base);
            edit(draft => {
                const dataset = record(draft.dataset);
                if (isCanonicalModelDataset(base)) markCanonicalModelDataset(dataset);
                if (!sameRuntime(base, dataset)) { queueMicrotask(() => setError('图表数据已变化，请重新操作')); return; }
                if (isCanonicalModelDataset(base)) markCanonicalModelDataset(result);
                draft.dataset = result;
                const message = applyOption?.(draft, base, result);
                if (message) queueMicrotask(() => setNotice(message));
            });
            setError('');
        }
        catch (reason) { setError(reason instanceof Error ? reason.message : '图表数据修改失败'); }
    };
    return <>{hasRows && hasNative && <><p className="muted">同时保留图表结构和记录行；当前画面优先使用图表结构。</p><div className="chart-data-actions">
        <Button variant={view === 'native' ? 'primary' : 'secondary'} aria-pressed={view === 'native'} onClick={() => setView('native')}>图表结构</Button>
        <Button variant={view === 'rows' ? 'primary' : 'secondary'} aria-pressed={view === 'rows'} onClick={() => setView('rows')}>记录行</Button>
    </div></>}
        {showRows ? <TableDataEditor option={option} edit={edit} datasetMode="rows" modelSource={modelSource} syncSeries={false} fieldNames={fields} cellTypes={cells} showJsonEditor={false}
            description="按原字段编辑记录；数据映射决定图表展示，文本、数值和空值类型可单独选择。" /> : <><p className="muted">保留原有节点、连线与类别结构。标识可选择文本或数值类型，空值保持 null。</p>
        <Tabs defaultValue={sections[0].key}><TabsList>{sections.map(section => <TabsTrigger key={section.key} value={section.key}>{section.label}</TabsTrigger>)}</TabsList>
            {sections.map(section => {
                const values = Array.isArray(dataset[section.key]) ? dataset[section.key] as unknown[] : [];
                const axis = componentKey === 'Heatmap' && section.scalar ? section.key as HeatmapAxis : undefined;
                const heatmapPoints = componentKey === 'Heatmap' && section.tuple;
                const source = section.scalar ? values.map(value => ({ value: axis ? heatmapCategoryValue(value) : value }))
                    : heatmapPoints ? values.map(value => Array.isArray(record(value).value) ? record(value).value : value) : values;
                const relation = componentKey === 'Graph' && section.key === 'nodes' || componentKey === 'Sankey' && section.key === 'label' ? section.key as RelationNodes : undefined;
                const graphCategories = componentKey === 'Graph' && section.key === 'categories';
                const temporary = { dataset: { dimensions: section.tuple || section.scalar ? section.fields : [...new Set([...section.fields, ...values.flatMap(value => Object.keys(record(value)))])], source, sourceHeader: false } };
                const levelSettings = componentKey === 'Sankey' && section.key === 'levels';
                const table = <TableDataEditor option={temporary} fieldNames={section.fields} cellTypes={section.cells} objectFields={section.objectFields} rowShape={section.tuple ? 'array' : 'auto'} showJsonEditor={false} allowColumnEditing={!axis}
                    description={axis ? '修改类别会同步具名网格；删除类别会删除对应网格并调整后续索引，可撤销。' : relation ? '修改节点标识会同步连线；删除节点会删除相关连线并调整数字索引，可撤销。' : graphCategories ? '修改类别名称会同步节点分类和图例；删除类别会清除所属节点分类并调整后续索引，可撤销。' : undefined}
                    onCellEdit={axis ? (index, _field, value) => editChecked(dataset => updateHeatmapAxisCategory(dataset, axis, index, value)) : relation ? (index, field, value) => {
                        if (!['id', 'name'].includes(field) || Array.isArray(values[index])) { setError(''); return false; }
                        editChecked(dataset => updateRelationNode(dataset, relation, index, field, value)); return true;
                    } : graphCategories ? (index, field, value) => {
                        if (field !== 'name' || Array.isArray(values[index])) { setError(''); return false; }
                        editChecked(dataset => updateGraphCategory(dataset, index, value), (draft, before, after) => syncGraphLegendCategory(draft, before, after, index)); return true;
                    } : undefined}
                    onRowDelete={axis ? index => editChecked(dataset => removeHeatmapAxisCategory(dataset, axis, index)) : relation ? index => editChecked(dataset => removeRelationNode(dataset, relation, index)) : graphCategories ? index => editChecked(dataset => removeGraphCategory(dataset, index), (draft, before, after) => syncGraphLegendCategory(draft, before, after, index)) : heatmapPoints ? index => editChecked(dataset => ({ ...dataset, seriesData: (dataset.seriesData as unknown[]).filter((_, position) => position !== index) })) : undefined} edit={update => {
                    update(temporary);
                    const source = temporary.dataset.source;
                    if (heatmapPoints) {
                        editChecked(dataset => {
                            const previous = Array.isArray(dataset.seriesData) ? dataset.seriesData : [];
                            const seriesData = source.map((value, index) => {
                                const point = record(previous[index]);
                                return Array.isArray(point.value) && Array.isArray(value) ? { ...point, value } : value;
                            });
                            return { ...dataset, seriesData };
                        });
                        return;
                    }
                    editNative(dataset => {
                        const current = Array.isArray(dataset[section.key]) ? dataset[section.key] as unknown[] : [];
                        return { ...dataset, [section.key]: section.scalar ? source.map((value, index) => axis ? withHeatmapCategoryValue(current[index], record(value).value) : record(value).value) : source };
                    });
                }} />;
                return <TabsContent key={section.key} value={section.key}>{levelSettings ? <>
                    <SankeyLevels value={dataset.levels} onChange={update => editNative(current => ({ ...current, levels: update(Array.isArray(current.levels) ? current.levels : []) }))} />
                    <details><summary>层级原始字段</summary>{table}</details>
                </> : table}</TabsContent>;
            })}
        </Tabs>{notice && <p role="status" className="muted">{notice}</p>}</>}
        <ChartSection title="完整数据结构"><Textarea aria-label="原始图表数据 JSON" className="chart-json-editor" value={raw ?? JSON.stringify(option.dataset ?? null, null, 2)} onChange={event => { if (raw === null) rawBase.current = JSON.stringify(option.dataset ?? null); setRaw(event.target.value); setError(''); }} />
            <Button disabled={raw === null} onClick={() => {
                try { if (JSON.stringify(option.dataset ?? null) !== rawBase.current) throw Error('数据集在 JSON 编辑期间已改变，请取消 JSON 编辑后重新输入'); const next: unknown = JSON.parse(raw || 'null'); if (next !== null && typeof next !== 'object') throw Error('数据必须为对象、数组或 null'); edit(draft => { draft.dataset = next; }); setRaw(null); setError(''); }
                catch (reason) { setError(reason instanceof Error ? reason.message : '数据 JSON 无效'); }
            }}>应用完整数据结构</Button> <Button variant="secondary" disabled={raw === null} onClick={() => { setRaw(null); setError(''); }}>取消数据 JSON 编辑</Button>{error && <p role="alert" className="form-error">{error}</p>}
        </ChartSection>
    </>;
}
