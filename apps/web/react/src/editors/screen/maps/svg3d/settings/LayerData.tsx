import { useState } from 'react';
import { FieldRow, Select } from '@w3d/ui';
import { ChartSection } from '../../../charts/Fields';
import { mockLayerDataset } from '../data/mock';
import { layerFields, layerTypes } from '../data/schema';
import type { LayerType } from '../layers/types';
import { layerSourceMode, type MapLayer } from '../model';
import type { MapArea } from '../regions';

export function LayerFieldTable({ type }: { type: LayerType }) {
    return <div className="svg3d-data-preview svg3d-data-schema">
        <table>
            <thead><tr><th scope="col">字段</th><th scope="col">类型</th><th scope="col">说明</th></tr></thead>
            <tbody>{layerFields(type).map(({ key, label, type, usage }) => <tr key={key}>
                <th scope="row">{label} <code>{key}</code></th><td>{type}</td><td>{usage}</td>
            </tr>)}</tbody>
        </table>
    </div>;
}

export function LayerRows({ label, fields, rows, limit = rows.length, empty = '暂无数据' }: {
    label: string; fields: string[]; rows: unknown[][]; limit?: number; empty?: string;
}) {
    const count = rows.length;
    return <div className="svg3d-data-preview">
        <table>
            <caption>{label} · {count > limit ? '前 ' + limit + ' 行，共 ' : ''}{count} 行</caption>
            {fields.length > 0 && <>
                <thead><tr>{fields.map((field, i) => <th key={i} scope="col">{field}</th>)}</tr></thead>
                <tbody>{rows.slice(0, limit).map((row, i) => <tr key={i}>{fields.map((_, column) => {
                    const value = row[column];
                    return <td key={column}>{value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</td>;
                })}</tr>)}</tbody>
            </>}
        </table>
        {!count && <p className="muted">{empty}</p>}
    </div>;
}

export function MockLayerPreview({ type, areas, active }: { type: LayerType; areas: MapArea[]; active: boolean }) {
    const { dimensions, source } = mockLayerDataset(type, areas);
    const empty = type === 'migrateMap' ? '迁徙线需要至少两个可定位区域。' : '地图加载出可定位区域后将生成数据。';
    return <LayerRows label={active ? '当前模拟数据' : '结构示例'} fields={dimensions} rows={source} empty={empty} />;
}

export function LayerDataStructure({ layers, areas }: { layers: MapLayer[]; areas: MapArea[] }) {
    const [selected, setSelected] = useState('');
    const choices = layers.length ? layers.map(layer => ({
        value: layer.id, label: layer.name, type: layer.layerType, mock: layerSourceMode(layer.dataBinding) === 'mock'
    })) : layerTypes.map(({ value, label }) => ({ value, label, type: value, mock: false }));
    const current = choices.find(choice => choice.value === selected) ?? choices[0];
    return <ChartSection title="图层数据结构">
        <FieldRow label={layers.length ? '图层' : '图层类型'}>
            <Select label="查看图层数据结构" value={current.value} options={choices} onValueChange={setSelected} />
        </FieldRow>
        <LayerFieldTable type={current.type} />
        <MockLayerPreview type={current.type} areas={areas} active={current.mock} />
    </ChartSection>;
}
