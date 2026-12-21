import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Input, Select, Textarea, ValueField } from '@w3d/ui';
import { isCanonicalModelDataset, markCanonicalModelDataset, record, type DataRecord } from '@w3d/screen-core';
import { numeric } from '@w3d/screen-core/analysis';
import { datasetHeaderCount, isDatasetCollection } from '../data/rows';
import { ChartSection, CommitInput, type EditOption } from './Fields';
import { GaugeData, RadarData, TreeData } from './families/Data';
import { syncDatasetSeries } from './settings/series';
import { useDataDraftPending } from './pending';

function IdentityCell({ label, value, onChange, onError }: { label: string; value: unknown; onChange: (value: unknown) => void; onError: (error: string) => void }) {
    const kind = value === null || value === undefined ? 'null' : typeof value === 'number' ? 'number' : 'text';
    return <div className="chart-identity-cell"><Select label={label + '类型'} value={kind} options={[{ value: 'text', label: '文本' }, { value: 'number', label: '数值' }, { value: 'null', label: '空值' }]} onValueChange={next => {
        const result = next === 'null' ? null : next === 'number' ? Number(value ?? 0) : String(value ?? '');
        if (typeof result === 'number' && !Number.isFinite(result)) { onError('标识不能转换为有限数值，原值未修改'); return; }
        onChange(result);
    }} />{kind === 'null' ? <span className="muted">null</span> : <ValueField definition={{ label, kind, nullable: true }} value={value} onValueCommit={onChange} />}</div>;
}

const dimensionName = (dimension: unknown, index: number) => typeof dimension === 'string' ? dimension : String(record(dimension).name ?? record(dimension).key ?? index);

interface RowEditIdentity { scope: object; row: unknown; count: number; field: string; index: number }

function TableEditCell({ identity, label, isCurrent, onStale, onPending, children }: { identity: RowEditIdentity; label: string; isCurrent?: () => boolean; onStale: (value: string | undefined, reason: 'stale' | 'rejected', label: string) => void; onPending?: (field: string, active: boolean) => void; children: (commit: (action: () => boolean | void) => boolean) => ReactNode }) {
    const id = useId(), pending = useRef<{ identity: RowEditIdentity; value: string; label: string } | null>(null), stale = useRef(onStale), notify = useRef(onPending); stale.current = onStale; notify.current = onPending;
    const clear = () => { if (pending.current) notify.current?.('cell:' + id, false); pending.current = null; };
    useEffect(() => () => { const draft = pending.current; if (draft) queueMicrotask(() => { stale.current(draft.value, 'stale', draft.label); clear(); }); }, []);
    const commit = (action: () => boolean | void) => {
        const draft = pending.current, previous = draft?.identity;
        if (previous && (previous.scope !== identity.scope || previous.row !== identity.row || previous.count !== identity.count || previous.field !== identity.field || previous.index !== identity.index) || isCurrent && !isCurrent()) { onStale(draft?.value, 'stale', draft?.label || label); clear(); return false; }
        if (action() === false) { onStale(draft?.value, 'rejected', draft?.label || label); clear(); return false; }
        clear(); return true;
    };
    return <td onChangeCapture={event => {
        const target: EventTarget = event.target, value = 'value' in target && typeof target.value === 'string' ? target.value : '';
        if (pending.current) pending.current.value = value; else { pending.current = { identity, value, label }; notify.current?.('cell:' + id, true); }
    }}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) clear(); }}
        onKeyDownCapture={event => { if (event.key === 'Escape') clear(); }}>{children(commit)}</td>;
}

export function TableDataEditor({ option, edit, componentKey = '', fieldNames = [], recordFields, recordFieldKey, readRecordValue, writeRecordValue, createRecord, pageSize = 20, structuredFields = [], objectFields = [], cellTypes = {}, showJsonEditor = true, rowShape = 'auto', allowColumnEditing = true, datasetMode = 'auto', modelSource = false, syncSeries = true, title = '静态数据', description, disabledJson = false, onCellEdit, onRowDelete, rowEditScope, rowEditGuard, rowDraftPending, compact = false, readOnly = false }: {
    option: DataRecord; edit: (update: Parameters<EditOption>[0]) => boolean | void; fieldNames?: string[]; recordFields?: string[]; pageSize?: number; structuredFields?: string[]; objectFields?: string[]; cellTypes?: Record<string, 'identity' | 'number' | 'text' | 'preserve'>; showJsonEditor?: boolean;
    recordFieldKey?: (row: DataRecord, field: string) => string;
    readRecordValue?: (row: DataRecord, field: string) => unknown;
    writeRecordValue?: (row: DataRecord, field: string, value: unknown) => DataRecord;
    createRecord?: (fields: string[]) => DataRecord;
    rowShape?: 'auto' | 'array' | 'object'; allowColumnEditing?: boolean; datasetMode?: 'auto' | 'rows'; modelSource?: boolean; syncSeries?: boolean;
    componentKey?: string; title?: string; description?: string; disabledJson?: boolean; compact?: boolean; readOnly?: boolean;
    onCellEdit?: (sourceIndex: number, field: string, value: unknown) => boolean | void; onRowDelete?: (sourceIndex: number) => void;
    rowEditScope?: object; rowEditGuard?: () => boolean; rowDraftPending?: (field: string, active: boolean) => void;
}) {
    const [datasetIndex, setDatasetIndex] = useState('0'), [page, setPage] = useState(0), [newColumn, setNewColumn] = useState('');
    const [raw, setRaw] = useState<string | null>(null), [error, setError] = useState(''), [conflictDrafts, setConflictDrafts] = useState<{ id: number; value: string; label: string }[]>([]), conflictId = useRef(0), descriptions = useId();
    const keepDraft = (value: string | undefined, reason: 'stale' | 'rejected', label: string) => {
        if (reason === 'stale') setError('表格记录、字段或来源已变化，刚才的输入未保存');
        else setError(current => current || '当前页面未接受修改，刚才的输入未保存');
        if (value !== undefined) { const id = ++conflictId.current; rowDraftPending?.('conflict:' + id, true); setConflictDrafts(current => [...current, { id, value, label }]); }
    };
    const clearDraft = (id: number) => { rowDraftPending?.('conflict:' + id, false); setConflictDrafts(current => current.filter(item => item.id !== id)); };
    useDataDraftPending(raw !== null);
    const rawBase = useRef('');
    const [emptyRowShape, setEmptyRowShape] = useState<'array' | 'object'>('object'), [emptyFields, setEmptyFields] = useState<string[]>([]);
    const index = Number(datasetIndex), recordMode = recordFields !== undefined, multiple = !recordMode && datasetMode === 'auto' && isDatasetCollection(option.dataset);
    const rawArray = !recordMode && Array.isArray(option.dataset) && !multiple;
    const sourceDataset = multiple ? (option.dataset as unknown[])[index] : option.dataset, dataset = record(sourceDataset);
    const source = (recordMode || rawArray) && Array.isArray(option.dataset) ? option.dataset : Array.isArray(dataset.source) ? dataset.source : [];
    const recordIndexes = recordMode || rawArray ? source.flatMap((row, index) => row && typeof row === 'object' && (rawArray || !Array.isArray(row)) ? [index] : []) : [];
    const offset = !recordMode && !rawArray ? datasetHeaderCount(dataset, modelSource) : 0, header = offset > 0;
    const rows = recordMode || rawArray ? recordIndexes.map(index => source[index]) : source.slice(offset);
    const sourceIndex = (rowIndex: number) => recordMode || rawArray ? recordIndexes[rowIndex] : rowIndex + offset;
    const recordValue = (row: DataRecord, field: string) => { const key = recordFieldKey ? recordFieldKey(row, field) : field; return readRecordValue ? readRecordValue(row, key) : row[key]; };
    const rawShape = rowShape !== 'auto' ? rowShape : rows.length ? Array.isArray(rows[0]) ? 'array' : 'object' : emptyRowShape;
    const rawDimensions = rawShape === 'array' ? Array.from({ length: Math.max(fieldNames.length, rows.length ? 0 : emptyFields.length, rows.reduce<number>((width, row) => Math.max(width, Array.isArray(row) ? row.length : 0), 0)) }, (_, i) => fieldNames[i] || emptyFields[i] || String(i))
        : [...new Set([...fieldNames, ...rows.flatMap(row => !Array.isArray(row) ? Object.keys(record(row)) : []), ...(rows.length ? [] : emptyFields)])];
    const definedDimensions = recordFields ?? (rawArray ? rawDimensions : Array.isArray(dataset.dimensions) ? dataset.dimensions : offset === 1 ? source[0] as unknown[] : [...new Set([...fieldNames, ...Object.keys(record(rows[0]))])]);
    const arrayWidth = !rawArray && Array.isArray(rows[0]) ? rows.reduce<number>((width, row) => Math.max(width, Array.isArray(row) ? row.length : 0), Math.max(definedDimensions.length, fieldNames.length)) : 0;
    const objectDimensions = [...definedDimensions];
    if (!recordMode && !rawArray && !Array.isArray(rows[0])) {
        const names = new Set(objectDimensions.map(dimensionName));
        for (const field of fieldNames) if (!names.has(field)) { objectDimensions.push(field); names.add(field); }
    }
    const dimensions = arrayWidth > definedDimensions.length ? Array.from({ length: arrayWidth }, (_, i) => definedDimensions[i] || fieldNames[i] || ['X', 'Y', '大小'][i] || '字段' + (i + 1)) : objectDimensions;
    const columns = dimensions.map((dimension, i) => ({ key: dimensionName(dimension, i), index: i }));
    const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
    const currentPage = Math.min(page, pageCount - 1);
    useEffect(() => { setPage(before => Math.min(before, Math.max(0, Math.ceil(rows.length / pageSize) - 1))); }, [rows.length, pageSize]);
    const updateDataset = (update: (next: DataRecord) => void) => edit(draft => {
        const direct = (recordMode || rawArray) && Array.isArray(option.dataset);
        const next: DataRecord = structuredClone(direct ? { source: option.dataset } : dataset); update(next);
        if (multiple) { const list = [...draft.dataset as unknown[]]; list[index] = next; draft.dataset = list; }
        else draft.dataset = direct ? next.source : next;
        if (isCanonicalModelDataset(sourceDataset)) markCanonicalModelDataset(multiple ? (draft.dataset as unknown[])[index] : draft.dataset);
        if (syncSeries && !recordMode && !multiple) syncDatasetSeries(draft, next.dimensions, columns.length, componentKey);
    });
    const writeCell = (rowIndex: number, column: typeof columns[number], nextValue: unknown) => {
        if (onCellEdit && onCellEdit(sourceIndex(rowIndex), column.key, nextValue) !== false) { setError(''); return; }
        const list = [...source], index = sourceIndex(rowIndex), row = list[index];
        if (Array.isArray(row)) { const values = [...row]; values[column.index] = nextValue; list[index] = values; }
        else { const value = record(row), key = recordFieldKey ? recordFieldKey(value, column.key) : column.key; list[index] = writeRecordValue ? writeRecordValue(value, key, nextValue) : { ...value, [key]: nextValue }; }
        setError(''); return updateDataset(next => { next.source = list; });
    };
    const updateCell = (rowIndex: number, column: typeof columns[number], value: string) => {
        const row = source[sourceIndex(rowIndex)];
        const object = record(row), before = Array.isArray(row) ? row[column.index] : recordValue(object, column.key);
        const isNumeric = cellTypes[column.key] !== 'text' && (typeof before === 'number' || before == null && cellTypes[column.key] !== 'preserve' && (column.index > 0 || ['float', 'int', 'number'].includes(String(record(dimensions[column.index]).type))));
        let nextValue: unknown = value === '' ? null : isNumeric && Number.isFinite(Number(value)) ? Number(value) : value;
        const arrayField = structuredFields.includes(column.key), objectField = objectFields.includes(column.key);
        if (value !== '' && (arrayField || objectField || before !== null && typeof before === 'object')) {
            try { nextValue = JSON.parse(value); if (arrayField && !Array.isArray(nextValue) || objectField && (!nextValue || typeof nextValue !== 'object' || Array.isArray(nextValue))) throw Error(); }
            catch { setError(column.key + ' 需要有效 JSON' + (arrayField ? ' 数组' : objectField ? ' 对象' : '') + '，原记录未修改'); return false; }
        }
        if (rowEditScope && !onCellEdit && (Object.is(before, nextValue) || before !== null && nextValue !== null && typeof before === 'object' && typeof nextValue === 'object' && JSON.stringify(before) === JSON.stringify(nextValue))) { setError(''); return true; }
        return writeCell(rowIndex, column, nextValue);
    };
    const grid = <>
            {(!compact || description) && <p className="muted">{description ?? (recordMode ? '按分析映射编辑来源记录，保留数值和文本类型；空白保存为 null。时间使用带时区的 ISO 格式，任务资源和依赖使用 JSON 数组。大数据请使用数据接入面板。' : '直接编辑当前静态数据集；空值保留为 null。')}</p>}
            {!readOnly && rawArray && !rows.length && rowShape === 'auto' && <Select label="新增数据行格式" value={rawShape} options={[{ value: 'object', label: '对象行' }, { value: 'array', label: '数组行' }]} onValueChange={value => { setEmptyRowShape(value as 'array' | 'object'); setEmptyFields([]); }} />}
            {!readOnly && rawArray && !rows.length && emptyFields.length > 0 && <p className="muted">空数据中的新增字段将在添加数据行后保存。</p>}
            <div className="chart-data-table" {...(compact ? { role: 'region', 'aria-label': '数据表格', tabIndex: 0 } : {})}><table><thead><tr><th scope="col">行</th>{columns.map(column => <th key={column.index} scope="col">{column.key}</th>)}{!readOnly && <th scope="col">操作</th>}</tr></thead><tbody>
                {compact && !rows.length && <tr><td className="chart-data-empty" colSpan={columns.length + (readOnly ? 1 : 2)}>暂无数据</td></tr>}
                {rows.slice(currentPage * pageSize, currentPage * pageSize + pageSize).map((row, position) => {
                    const rowIndex = currentPage * pageSize + position;
                    return <tr key={rowIndex}><th scope="row">{rowIndex + 1}</th>{columns.map(column => {
                        const label = '数据 ' + (rowIndex + 1) + ' ' + column.key, object = record(row), value = Array.isArray(row) ? row[column.index] : recordValue(object, column.key);
                        if (readOnly) return <td key={column.index}>{value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</td>;
                        const identity = rowEditScope ? { scope: rowEditScope, row, count: rows.length, field: column.key, index: column.index } : undefined;
                        const content = (commit: (action: () => boolean | void) => boolean) => cellTypes[column.key] === 'identity' && (value == null || typeof value === 'string' || typeof value === 'number') ?
                                <IdentityCell label={label} value={value} onChange={next => commit(() => writeCell(rowIndex, column, next))} onError={setError} /> :
                                (recordMode || rawArray || cellTypes[column.key] === 'identity') && typeof value === 'boolean' ? <ValueField definition={{ label, kind: 'boolean' }} value={value} onValueCommit={next => commit(() => writeCell(rowIndex, column, next))} /> :
                                    (recordMode && typeof value === 'number' || cellTypes[column.key] === 'number' && (value == null || !recordMode && numeric(value) !== null)) ? <ValueField definition={{ label, kind: 'number', nullable: true }} value={numeric(value)} onValueCommit={next => commit(() => writeCell(rowIndex, column, next))} /> :
                                        <CommitInput label={label} value={value !== null && typeof value === 'object' ? JSON.stringify(value) : value} onCommit={next => commit(() => updateCell(rowIndex, column, next))} />;
                        return identity ? <TableEditCell key={column.index} identity={identity} label={label} isCurrent={rowEditGuard} onStale={keepDraft} onPending={rowDraftPending}>{content}</TableEditCell> : <td key={column.index}>{content(action => action() !== false)}</td>;
                    })}
                        {!readOnly && <td><Button variant="ghost" size={compact ? 'sm' : 'md'} aria-label={'删除数据行 ' + (rowIndex + 1)} onClick={() => { if (onRowDelete) { onRowDelete(sourceIndex(rowIndex)); return; } if (rawArray && rows.length === 1) { setEmptyRowShape(rawShape); setEmptyFields(columns.map(column => column.key)); } updateDataset(next => { next.source = source.filter((_, i) => i !== sourceIndex(rowIndex)); }); }}>×</Button></td>}</tr>;
                })}
            </tbody></table></div>
            <div className="chart-data-actions">{!readOnly && <Button size={compact ? 'sm' : 'md'} onClick={() => { updateDataset(next => {
                const arrayRow = rawArray ? rawShape === 'array' : rowShape === 'array' || rowShape === 'auto' && (Array.isArray(rows[0]) || header);
                const row = arrayRow ? columns.map(() => null) : createRecord ? createRecord(columns.map(column => column.key)) : Object.fromEntries(columns.map(column => [column.key, null]));
                next.source = [...source, row];
                if (!recordMode && !next.dimensions) next.dimensions = columns.map(column => column.key);
            }); setPage(Math.floor(rows.length / pageSize)); }}>添加数据行</Button>}<span className="muted">{rows.length} 行</span>
                {(!compact || pageCount > 1) && <><Button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>上一页</Button>
                <span>{currentPage + 1} / {pageCount}</span><Button disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}>下一页</Button></>}
            </div>
            {!readOnly && !recordMode && allowColumnEditing && (rawArray && rawShape === 'array' ? <div className="chart-data-actions"><Button onClick={() => {
                const key = String(columns.length);
                if (!rows.length) setEmptyFields([...columns.map(column => column.key), key]);
                else updateDataset(next => { next.dimensions = [...dimensions, key]; next.source = source.map(row => Array.isArray(row) ? [...row, null] : row && typeof row === 'object' ? { ...record(row), [key]: null } : row); });
            }}>添加一列</Button><span className="muted">数组行按列序号保存。</span></div> : <div className="chart-data-actions"><Input aria-label="新数据字段名称" value={newColumn} onChange={event => setNewColumn(event.target.value)} placeholder="新字段名称" />
                <Button disabled={!newColumn.trim() || columns.some(column => column.key === newColumn.trim())} onClick={() => {
                    const key = newColumn.trim();
                    if (rawArray && !rows.length) setEmptyFields([...columns.map(column => column.key), key]);
                    else updateDataset(next => { next.dimensions = [...dimensions, key]; next.source = source.map((row, i) => Array.isArray(row) ? [...row, header && i === 0 ? key : null] : rawArray && (!row || typeof row !== 'object') ? row : { ...record(row), [key]: null }); });
                    setNewColumn('');
                }}>添加字段</Button></div>)}
    </>;
    return <>
        {multiple && <Select label="数据集" value={datasetIndex} disabled={raw !== null} options={(option.dataset as unknown[]).map((item, i) => ({ value: String(i), label: String(record(item).id || '数据集 ' + (i + 1)) }))}
            onValueChange={value => { setDatasetIndex(value); setPage(0); setRaw(null); setError(''); }} />}
        {compact ? grid : <ChartSection title={title}>{grid}</ChartSection>}
        {showJsonEditor && !readOnly && <ChartSection title="数据集 JSON"><p className="muted">可编辑 dimensions、source、transform 等原有数据集字段。</p>
            <Textarea aria-label="数据集 JSON" className="chart-json-editor" value={raw ?? JSON.stringify(option.dataset ?? null, null, 2)} disabled={disabledJson}
                onChange={event => { if (raw === null) rawBase.current = JSON.stringify(option.dataset ?? null); setRaw(event.target.value); setError(''); }} spellCheck={false} />
            <Button disabled={raw === null || disabledJson} onClick={() => {
                try { if (JSON.stringify(option.dataset ?? null) !== rawBase.current) throw Error('数据集在 JSON 编辑期间已改变，请取消 JSON 编辑后重新输入'); const next: unknown = JSON.parse(raw || 'null'); if (next !== null && (typeof next !== 'object')) throw Error('数据集必须为对象、数组或 null'); edit(draft => {
                    draft.dataset = next;
                    if (syncSeries && !recordMode && !multiple && ['BarLine', 'BarCommon', 'BarCrossrange', 'BarStacked', 'LineGradientSingle'].includes(componentKey)) syncDatasetSeries(draft, record(next).dimensions, columns.length, componentKey);
                    if (isDatasetCollection(next) && multiple && next.length !== (option.dataset as unknown[]).length && Array.isArray(draft.series) && draft.series.every(item => ['scatter', 'effectScatter'].includes(String(record(item).type)))) {
                        const previous = draft.series; draft.series = next.map((_, i) => ({ ...structuredClone(record(previous[i] || previous[0])), datasetIndex: i }));
                    }
                }); setDatasetIndex('0'); setEmptyFields([]); setEmptyRowShape('object'); setRaw(null); setError(''); }
                catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 格式错误'); }
            }}>更新数据预览</Button> <Button variant="secondary" disabled={raw === null} onClick={() => { setRaw(null); setError(''); }}>取消数据 JSON 编辑</Button>{error && <p role="alert" className="form-error">{error}</p>}
        </ChartSection>}
        {!showJsonEditor && error && <p role="alert" className="form-error">{error}</p>}
        {conflictDrafts.map(draft => <div key={draft.id} className="chart-config-section"><p id={descriptions + '-' + draft.id}>原位置：{draft.label}。输入未保存，请核对当前数据后复制填写。</p><Textarea aria-label="未保存的输入" aria-describedby={descriptions + '-' + draft.id} value={draft.value} readOnly data-mogl-pending-input="" data-mogl-escape-cancel="" onKeyDown={event => { if (event.key === 'Escape') { clearDraft(draft.id); event.stopPropagation(); } }} /><Button size="sm" variant="secondary" aria-label="清除未保存输入" aria-describedby={descriptions + '-' + draft.id} onClick={() => clearDraft(draft.id)}>清除未保存输入</Button></div>)}
    </>;
}
export function DataEditor({ componentKey = '', ...props }: { option: DataRecord; edit: EditOption; componentKey?: string; fieldNames?: string[]; structuredFields?: string[]; cellTypes?: Record<string, 'identity' | 'number'> }) {
    if (['Process', 'PieCircle', 'WaterPolo'].includes(componentKey) && (props.option.dataset === null || typeof props.option.dataset !== 'object')) return <ChartSection title="静态数值"><ValueField definition={{ label: '静态数值', kind: 'number', nullable: true }} value={numeric(props.option.dataset)} onValueCommit={value => props.edit(draft => { draft.dataset = value; })} /><p className="muted">空值保持缺测。水球使用 0–1 的比例；大于 1 的数值按百分比换算。</p></ChartSection>;
    return componentKey === 'Dial' ? <GaugeData {...props} /> : componentKey === 'Radar' ? <RadarData {...props} /> : componentKey === 'TreeMap' ? <TreeData {...props} /> : <TableDataEditor {...props} componentKey={componentKey} />;
}
