import { useMemo, useRef } from 'react';
import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, Checkbox, FieldRow, Select } from '@w3d/ui';
import { ChartSection, type EditOption } from '../../../charts/Fields';
import { ModelFields } from '../../../data/model/Fields';
import { layerFields } from '../data/schema';
import { datasetTable, layerSourceMode, modelLayerEncoding, svgConfig } from '../model';
import type { MapArea } from '../regions';
import { LayerFieldTable, LayerRows, MockLayerPreview } from './LayerData';

const sources = [
    { value: 'dataset', label: '组件数据集' },
    { value: 'model', label: '真实数据模型' },
    { value: 'mock', label: '模拟数据' }
];
export type LayerSourceDrafts = Map<string, Record<string, DataRecord>>;
export interface LayerDatasetView { value: unknown; available: boolean; remote: boolean; modelSource: boolean }
export function MapLayerBinding({ option, edit, index, component, preview, sourceDrafts, datasetView, areas, prepare }: { option: DataRecord; edit: EditOption; index: number; component: ScreenComponent; preview: (id: string) => void; sourceDrafts: LayerSourceDrafts; datasetView?: LayerDatasetView; areas: MapArea[]; prepare: () => boolean }) {
    const data = datasetView ? datasetView.value : option.dataset, rows = Array.isArray(data) ? data : record(data).source;
    const config = svgConfig(option), layer = config.layers[index], binding = record(layer.dataBinding), table = datasetTable(data, datasetView?.modelSource), roles = layerFields(layer.layerType);
    const namedFields = Array.isArray(record(data).dimensions) && (record(data).dimensions as unknown[]).length > 0 || table.headerCount > 0 || Array.isArray(rows) && rows.some(row => row && typeof row === 'object' && !Array.isArray(row));
    const fieldValue = (field: string, index: number) => datasetView?.remote && namedFields && field && table.fields.indexOf(field) === table.fields.lastIndexOf(field) ? field : index;
    const fieldLabel = (field: string, index: number) => field + ' · 列 ' + (index + 1);
    const currentLabel = (value: unknown) => typeof value === 'number' && table.fields[value] !== undefined ? fieldLabel(table.fields[value], value) + '（按列序绑定）' : '当前引用：' + String(value);
    const change = (value: DataRecord) => edit(draft => { const layers = record(draft.svgMap3D).layers as DataRecord[]; layers[index].dataBinding = value; });
    const modelComponent = useMemo<ScreenComponent>(() => ({ ...component, chartConfig: { ...component.chartConfig, visualChannels: layerFields(layer.layerType).map(({ key, label, type }) => ({ key, name: label, type: type === '数字' ? 'metric' : 'any', multiple: key === 'measure', required: false })) } }), [component, layer.layerType]);
    const mode = layerSourceMode(binding), relation = record(binding.relation), modelConfig = { ...binding, encodeMapping: modelLayerEncoding(binding.encodeMapping) };
    const latest = useRef({ binding, relation, id: layer.id }); latest.current = { binding, relation, id: layer.id };
    return <ChartSection title="图层数据绑定"><FieldRow label="数据来源"><Select label="图层数据来源" value={mode} options={sources} onValueChange={sourceType => {
        if (!prepare()) return;
        const current = latest.current;
        if (sourceType === 'mock') {
            change({ ...current.binding, useMockData: true });
            return;
        }
        const liveBinding = { ...current.binding };
        delete liveBinding.useMockData;
        const liveMode = layerSourceMode(liveBinding);
        if (sourceType === liveMode) {
            change(liveBinding);
            return;
        }
        const drafts = sourceDrafts.get(current.id) || {};
        drafts[liveMode] = structuredClone(current.relation);
        sourceDrafts.set(current.id, drafts);
        change({ ...liveBinding, sourceType, relation: structuredClone(drafts[sourceType] || {}) });
    }} /></FieldRow>
        <details className="svg3d-schema-details"><summary>查看图层数据结构</summary><LayerFieldTable type={layer.layerType} /></details>
        {mode === 'mock' ? <>
            <p className="muted">字段自动绑定，数据随当前地图区域更新。</p>
            <MockLayerPreview type={layer.layerType} areas={areas} active />
        </> : mode === 'model' ? <><ModelFields component={modelComponent} config={modelConfig} queryOptions={{ labelPrefix: '图层模型', allowFilters: true, allowManualFields: true }} change={next => {
            const mapped = { ...relation };
            const encoding = modelLayerEncoding(next.encodeMapping);
            for (const { key: role } of roles) if (next.modelId !== binding.modelId || JSON.stringify(modelConfig.encodeMapping[role]) !== JSON.stringify(encoding[role])) mapped[role] = encoding[role] ?? null;
            change({ ...next, sourceType: 'model', encodeMapping: encoding, relation: mapped });
        }} /><Button size="sm" disabled={!binding.modelId} onClick={() => preview(layer.id)}>读取图层模型预览</Button><p className="muted">预览独立读取当前绑定，不写入父页面输出；配置改变后需重新读取。</p></> : <>{roles.map(({ key, label }) => {
            const value = relation[key];
            if (key === 'measure') {
                const selected = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
                const choices = table.fields.map((field, i) => ({ value: fieldValue(field, i) as unknown, label: fieldLabel(field, i) }));
                choices.push(...selected.filter(entry => !choices.some(choice => Object.is(choice.value, entry))).map(entry => ({ value: entry, label: currentLabel(entry) })));
                return <FieldRow key={key} label={label}><div className="svg3d-measures">{choices.map((choice, i) => <label key={i}><Checkbox aria-label={'度量字段 ' + choice.label} checked={selected.some(entry => Object.is(entry, choice.value))} onCheckedChange={checked => change({ ...binding, relation: { ...relation, measure: checked === true ? [...selected, choice.value] : selected.filter(entry => !Object.is(entry, choice.value)) } })} />{choice.label}</label>)}<Button size="sm" variant="ghost" disabled={!selected.length} onClick={() => change({ ...binding, relation: { ...relation, measure: [] } })}>清除度量</Button></div></FieldRow>;
            }
            const selected = typeof value === 'number' ? 'index:' + value : typeof value === 'string' ? 'field:' + value : '', options = table.fields.map((field, i) => { const ref = fieldValue(field, i); return { value: typeof ref === 'number' ? 'index:' + ref : 'field:' + ref, label: fieldLabel(field, i) }; });
            if (selected && !options.some(item => item.value === selected)) options.push({ value: selected, label: currentLabel(value) });
            return <FieldRow key={key} label={label}><div className="svg3d-actions"><Select label={'图层' + label + '字段'} value={selected} placeholder="未配置" options={options} onValueChange={next => change({ ...binding, relation: { ...relation, [key]: next.startsWith('index:') ? Number(next.slice(6)) : next.slice(6) } })} /><Button size="sm" variant="ghost" disabled={!selected} onClick={() => change({ ...binding, relation: { ...relation, [key]: null } })}>清除</Button></div></FieldRow>;
        })}<p className="muted">{datasetView?.remote ? '远程数据优先按字段名绑定；原有列序绑定保持不变。' : '列索引 0 是有效绑定。'}度量可多选，新增图层不自动推断业务坐标。</p>
            {datasetView && !datasetView.available ? <p className="muted" role="status">组件数据尚未就绪，已有字段绑定会保留。</p> : <LayerRows label="组件数据预览" fields={table.fields} rows={table.rows} limit={5} />}</>}
    </ChartSection>;
}
