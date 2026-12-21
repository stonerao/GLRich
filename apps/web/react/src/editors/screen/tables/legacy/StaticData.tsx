import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';
import { datasetHeaderCount, findComponentById, isCanonicalModelDataset, markCanonicalModelDataset, modelFieldName, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { legacyFieldValue, updateLegacyFieldValue } from '@w3d/screen-core/data';
import { Button, FieldRow, Modal, Select } from '@w3d/ui';
import { TableDataEditor } from '../../charts/DataEditor';
import type { EditOption } from '../../charts/Fields';
import { usePageControlContext } from '../../data/provider';
import { resolvePondRequest, sourceMode } from '../../data/request';
import { isPausedTableSample } from '../../data/source-state';
import { BasicStaticColumns } from '../basic/StaticColumns';
import { basicLeafColumns } from '../basic/columns';
import { basicNewRecord } from '../basic/static-columns';
import { tableComponent } from '../defaults';

type TableKind = 'TableList' | 'TableScrollBoard' | 'TableScrollBoardPro' | 'DataCardList' | 'TablesBasic';
type RowShape = 'array' | 'object';

export function LegacyTableData({ component, kind, edit, session, disabled, pending, actions, status, error }: {
    component: ScreenComponent; kind: TableKind; edit: (update: Parameters<EditOption>[0]) => boolean | void;
    session?: ScreenSession; disabled?: boolean; pending?(field: string, active: boolean): void;
    actions?: ReactNode; status?: string; error?: string;
}) {
    const dataset = component.option.dataset, metadata = record(dataset), array = Array.isArray(dataset);
    const source: unknown[] = array ? dataset : Array.isArray(metadata.source) ? metadata.source : [];
    const sample = isPausedTableSample(component), context = usePageControlContext(), activeSession = session || context?.session;
    const global = context?.document.requestGlobalConfig ?? activeSession?.getSnapshot().document.requestGlobalConfig;
    const [editConflict, setEditConflict] = useState('');
    const [open, setOpen] = useState(false), [closeError, setCloseError] = useState(false);
    const pendingRows = useRef(new Set<string>());
    const trackRowDraft = (field: string, active: boolean) => {
        if (active) pendingRows.current.add(field);
        else {
            pendingRows.current.delete(field);
            if (!pendingRows.current.size) setCloseError(false);
        }
        pending?.(field, active);
    };
    let request = record(component.request);
    try { request = resolvePondRequest(request, record(global)); } catch { /* 静态数据仍可独立编辑。 */ }
    const modelSource = sourceMode(request) === 3 && !sample, headerCount = datasetHeaderCount(dataset, modelSource);
    const editScope = useMemo(() => ({}), [kind, component.request, component.option.dataMode, component.option.tableSourcePaused, global, modelSource, sample]);
    const prefix = source.slice(0, headerCount), rows = source.slice(headerCount);
    const first = rows.find(row => Array.isArray(row) || row !== null && typeof row === 'object');
    const detected: RowShape | undefined = first ? Array.isArray(first) ? 'array' : 'object' : headerCount ? 'array' : undefined;
    const [emptyRowShape, setEmptyRowShape] = useState<RowShape>(detected || (kind === 'TableScrollBoard' || kind === 'TableScrollBoardPro' ? 'array' : 'object'));
    useEffect(() => { if (detected) setEmptyRowShape(detected); }, [detected]);
    const rowShape = detected || emptyRowShape;
    const configuredDimensions = Array.isArray(metadata.dimensions) ? metadata.dimensions : headerCount === 1 && Array.isArray(source[0]) ? source[0] : [];
    const dimensions = kind === 'TablesBasic' ? basicLeafColumns(configuredDimensions) : configuredDimensions;
    const labels = Array.isArray(component.option.header) ? component.option.header : [];
    const columns = Array.isArray(component.option.columns) ? component.option.columns.map(column => String(record(column).key || '')).filter(Boolean) : [];
    const slots = Array.isArray(component.option.slots) ? component.option.slots.map(record) : [];
    const slotFields = slots.map(slot => String(slot.field || '')).filter(Boolean);
    const dataModel = sample ? {} : modelSource ? record(request.dataModelConfig) : kind === 'DataCardList' ? record(record(component.request).dataModelConfig) : {}, mapping = record(dataModel.encodeMapping), aliases = record(dataModel.fieldAliasMap);
    const mapped = (field: string) => { const value = mapping[field]; return String((Array.isArray(value) ? value[0] : value) || field); };
    const configured = kind === 'TableList' ? [mapped('name'), mapped('value')] : kind === 'DataCardList' ? slotFields : columns;
    const rawKeys = [...new Set(rows.flatMap(row => row && typeof row === 'object' && !Array.isArray(row) ? Object.keys(row) : []))];
    const preferred = (field: string) => {
        const alias = typeof aliases[field] === 'string' ? String(aliases[field]) : '';
        if (!alias) return field;
        if (modelSource) return modelFieldName(dataset, field, alias, name => rawKeys.includes(name));
        if (kind === 'DataCardList') return rawKeys.includes(field) || !rawKeys.includes(alias) ? field : alias;
        return field;
    };
    const dimensionField = (dimension: unknown) => {
        if (typeof dimension === 'string') return dimension;
        const value = record(dimension);
        return kind === 'TablesBasic' && !['selection', 'expand'].includes(String(value.type)) ? value.key ?? value.name : value.name ?? value.key;
    };
    const width = Math.max(dimensions.length, labels.length, configured.length, rows.reduce<number>((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0), 1);
    const names = rowShape === 'array' ? Array.from({ length: width }, (_, index) => {
        const value = dimensionField(dimensions[index]);
        return String(value ?? labels[index] ?? (kind === 'DataCardList' ? String(index) : configured[index]) ?? '列' + (index + 1));
    }) : [...new Set([...dimensions.map(dimension => String(dimensionField(dimension) ?? '')).filter(Boolean), ...configured].map(preferred).concat(rawKeys))];
    if (!names.length) names.push('列1');
    const numericSlots = new Set(slots.filter(slot => slot.type === 'number' || slot.type === 'progress').flatMap(slot => { const field = String(slot.field || ''); return [field, preferred(field), String(aliases[field] || '')]; }));
    const cellTypes = Object.fromEntries(names.map((name, index) => [name, kind === 'TableList' && (rowShape === 'array' ? index === 1 : name === preferred(mapped('value'))) || kind === 'DataCardList' && numericSlots.has(name) ? 'number' as const : 'preserve' as const]));
    const wrapper = { dataset: rows };
    const currentEdit = () => {
        if (!activeSession) return true;
        const document = activeSession.getSnapshot().document, saved = findComponentById(document, component.id), current = saved && tableComponent(saved), expected = tableComponent(component);
        return Boolean(current && (current.option.dataset ?? null) === (dataset ?? null) && current.request === component.request && current.option.dataMode === expected.option.dataMode && current.option.tableSourcePaused === component.option.tableSourcePaused && document.requestGlobalConfig === global);
    };
    const commitBasicEdit = (update: (draft: DataRecord) => void) => {
        if (!currentEdit()) { setEditConflict('表格数据或来源已变化，刚才的修改未保存，请重新操作'); return false; }
        let conflict = false, applied = false;
        const committed = edit(draft => {
            if (!activeSession && JSON.stringify(draft.dataset ?? null) !== JSON.stringify(dataset ?? null)) { conflict = true; return; }
            update(draft); applied = true;
        });
        if (conflict) setEditConflict('表格数据已变化，刚才的修改未保存，请重新操作');
        else if (applied && committed !== false) setEditConflict('');
        return applied && committed !== false;
    };
    const rowCount = rows.filter(row => row && typeof row === 'object').length;
    return <>
        <div className="screen-table-data-summary">
            <div className="screen-table-data-count"><strong>静态数据</strong><small>{rowCount} 行 · {names.length} 列</small></div>
            <Button size="sm" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setEditConflict(''); setOpen(true); }}>
                <Maximize2 size={14} aria-hidden="true" />{disabled ? '放大查看' : '放大编辑'}
            </Button>
            {actions}
            {status && <small className="screen-table-data-status" role="status">{status}</small>}
        </div>
        {kind === 'TablesBasic' && <fieldset className="screen-table-settings" disabled={disabled}><BasicStaticColumns component={component} modelSource={modelSource} edit={edit} session={activeSession} disabled={disabled} pending={pending} changeDataset={update => commitBasicEdit(draft => {
            if (isCanonicalModelDataset(dataset)) markCanonicalModelDataset(draft.dataset);
            draft.dataset = update(draft.dataset);
        })} /></fieldset>}
        {!open && editConflict && <p role="alert" className="form-error">{editConflict}</p>}
        <Modal open={open} onOpenChange={next => {
            if (!next && pendingRows.current.size) { setCloseError(true); return; }
            setOpen(next);
        }} title="静态数据" width="min(1120px, calc(100vw - 48px))" closeOnClickOutside={false} className="screen-table-data-dialog"
            description={!sample && sourceMode(request) !== 0 ? '远程来源启用时，画面使用接入结果。' : undefined}>
            {!disabled && !detected && <FieldRow label="新增数据行格式"><Select label="新增数据行格式" value={rowShape} options={[{ value: 'array', label: '数组行' }, { value: 'object', label: '对象行' }]} onValueChange={value => setEmptyRowShape(value as RowShape)} /></FieldRow>}
            {!disabled && kind === 'DataCardList' && rowShape === 'array' && !dimensions.length && <p className="muted">数组行按列序号绑定卡片字段。</p>}
            {kind === 'TableScrollBoardPro' && component.option.dataMode === 'pending' && rowCount > 0 && sourceMode(component.request) === 0 && <p className="muted">当前为待接入，启用数据后才会显示这些记录。</p>}
            <TableDataEditor compact readOnly={disabled} option={wrapper} rowShape={rowShape} fieldNames={names} datasetMode="rows" cellTypes={cellTypes} allowColumnEditing={false} showJsonEditor={false}
                readRecordValue={kind === 'TablesBasic' ? legacyFieldValue : undefined} writeRecordValue={kind === 'TablesBasic' ? updateLegacyFieldValue : undefined}
                createRecord={kind === 'TablesBasic' ? fields => basicNewRecord(fields, rows) : undefined} rowEditScope={kind === 'TablesBasic' ? editScope : undefined}
                rowEditGuard={kind === 'TablesBasic' ? currentEdit : undefined} rowDraftPending={kind === 'TablesBasic' ? trackRowDraft : undefined} edit={update => {
                    const next = structuredClone(wrapper); update(next);
                    const commit = (draft: DataRecord) => {
                        const nextSource = [...prefix, ...next.dataset];
                        draft.dataset = array || dataset == null ? nextSource : { ...record(draft.dataset ?? dataset), source: nextSource };
                        if (isCanonicalModelDataset(dataset)) markCanonicalModelDataset(draft.dataset);
                        if (kind === 'TableScrollBoardPro' && draft.dataMode === 'pending' && !rows.length && sourceMode(component.request) === 0) draft.dataMode = 'bound';
                    };
                    return kind === 'TablesBasic' ? commitBasicEdit(commit) : edit(commit);
                }} />
            {(editConflict || error) && <p role="alert" className="form-error">{editConflict || error}</p>}
            {closeError && <p role="alert" className="form-error">请先处理未保存的输入。</p>}
        </Modal>
    </>;
}
