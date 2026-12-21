import { record, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, NumericField } from '@w3d/ui';
import { earthRows, replaceEarthRows } from './model';

export type EditEarth = (update: (draft: DataRecord) => void) => void;
const rowsOf = (value: unknown): unknown[] => Array.isArray(value) ? value : Array.isArray(record(value).source) ? record(value).source as unknown[] : [];
const displayedCoordinate = (value: unknown) => { const parsed = typeof value === 'number' || typeof value === 'string' && value.trim() ? Number(value) : NaN; return Number.isFinite(parsed) ? parsed : null; };
function PointFields({ value, label, change }: { value: unknown; label: string; change: (patch: DataRecord) => void }) {
    const point = record(value);
    return <><FieldRow label="名称"><CommitTextField label={label + '名称'} value={point.name} onValueCommit={name => change({ name })} /></FieldRow>
        <FieldRow label="经度"><NumericField aria-label={label + '经度'} nullable value={displayedCoordinate(point.E)} onValueCommit={E => change({ E })} /></FieldRow>
        <FieldRow label="纬度"><NumericField aria-label={label + '纬度'} min={-90} max={90} nullable value={displayedCoordinate(point.N)} onValueCommit={N => change({ N })} /></FieldRow></>;
}
export function EarthRouteFields({ option, edit }: { option: DataRecord; edit: EditEarth }) {
    const rows = earthRows(option.dataset), updateRows = (update: (rows: unknown[]) => unknown[]) => edit(draft => { draft.dataset = replaceEarthRows(draft.dataset, update(rowsOf(draft.dataset))); });
    const change = (index: number, update: (row: DataRecord) => DataRecord) => updateRows(items => items.map((row, i) => i === index ? update(record(row)) : row));
    return <><div className="earth-actions"><h3>始发地与目的地</h3><Button size="sm" onClick={() => updateRows(items => [...items, { startArray: { name: '', E: null, N: null }, endArray: [] }])}>添加始发地</Button></div><p className="muted">经度支持跨周，纬度范围为 -90～90。新点位保持未配置，数字 0 是有效坐标。</p>
        {rows.map((row, index) => <section className="earth-route" key={index}><div className="earth-actions"><h3>始发地 {index + 1}</h3><Button size="sm" onClick={() => updateRows(items => items.filter((_, i) => i !== index))}>移除始发地 {index + 1}</Button></div>
            <PointFields label={'始发地 ' + (index + 1) + ' '} value={row.startArray} change={patch => change(index, current => ({ ...current, startArray: { ...record(current.startArray), ...patch } }))} />
            {(Array.isArray(row.endArray) ? row.endArray : []).map((point, destination) => <section className="earth-destination" key={destination}><div className="earth-actions"><h4>目的地 {destination + 1}</h4><Button size="sm" onClick={() => change(index, current => ({ ...current, endArray: (current.endArray as unknown[]).filter((_, i) => i !== destination) }))}>移除目的地 {index + 1}-{destination + 1}</Button></div><PointFields label={'目的地 ' + (index + 1) + '-' + (destination + 1) + ' '} value={point} change={patch => change(index, current => ({ ...current, endArray: (current.endArray as unknown[]).map((value, i) => i === destination ? { ...record(value), ...patch } : value) }))} /></section>)}
            <Button size="sm" onClick={() => change(index, current => ({ ...current, endArray: [...Array.isArray(current.endArray) ? current.endArray : [], { name: '', E: null, N: null }] }))}>添加目的地 {index + 1}</Button>
        </section>)}{!rows.length && <p className="muted">尚无航线。地球与卫星仍正常显示。</p>}</>;
}
