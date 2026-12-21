import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input } from '@w3d/ui';
import { record, recordIdentities, type AnalysisRow } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { AnalysisFrame, useAnalysisStale } from '../../charts/analysis/Frame';
import { useAnalysisInteraction } from '../../charts/analysis/interaction';
import { useInsightValue } from '../../charts/analysis/scope';
import { orderRecords, recordCell, searchRecords } from '../../charts/analysis/records/model';
import { recordColumns } from '../model';
import { useTableSourceIdentity } from '../SourceStatus';
import type { BasicOption } from './types';
import { RecordCell, RecordRow, useRecordActivation } from './RecordCells';

export function RowDetails({ row, fields, summary = '明细' }: { row: AnalysisRow; fields?: { name: string; label: string }[]; summary?: string }) {
    const entries = fields || Object.keys(row).map(name => ({ name, label: name }));
    return <details><summary>{summary}</summary><dl>{entries.map(field => <div key={field.name}><dt>{field.label}</dt><dd>{recordCell(row[field.name])}</dd></div>)}</dl></details>;
}
function rowIdentity(field: string, value: unknown) {
    return field && (typeof value === 'string' && value !== '' || typeof value === 'number' && Number.isFinite(value)) ? JSON.stringify([typeof value, value]) : null;
}
function hasUniqueRowKey(rows: AnalysisRow[], field: string, value: unknown) {
    if (!field || (typeof value !== 'string' || !value) && (typeof value !== 'number' || !Number.isFinite(value))) return false;
    let count = 0;
    for (const row of rows) if (row[field] === value && ++count > 1) return false;
    return count === 1;
}
export function LoadedRecords(props: ScreenRendererProps) {
    const sourceIdentity = useTableSourceIdentity(props.component, props.dataState);
    return <LoadedRecordsSession key={sourceIdentity} {...props} sourceIdentity={sourceIdentity} />;
}
function LoadedRecordsSession({ component, editing, interacting, dataState, sourceIdentity }: ScreenRendererProps & { sourceIdentity: string }) {
    const option = component.option as unknown as BasicOption, interactive = !editing || Boolean(interacting);
    const data = useAnalysisInteraction(component, interactive, !editing, { dataState, preserveSelectionSource: sourceIdentity });
    const activateRecord = useRecordActivation({ component, editing });
    const stale = useAnalysisStale({ ...option, updatedAt: data.updatedAt });
    const [search, setSearch] = useState(''), [sort, setSort] = useState(''), [descending, setDescending] = useState(false);
    const [pageState, setPage] = useState({ basis: '', page: 0 });
    const [selected, setSelected] = useState<{ basis: string; source: string; value: unknown; row: AnalysisRow; keyed: boolean; dataset: unknown; snapshot: string } | null>(null);
    const fallbackKeys = useRef(new WeakMap<AnalysisRow, number>()), nextFallbackKey = useRef(0);
    const columns = useMemo(() => recordColumns(option.recordColumns), [option.recordColumns]);
    const sample = option.dataMode === 'sample', group = String(option.filterScope || '');
    const channel = useInsightValue(data.scope.channel(option.interactionScope, sample));
    const filters = useInsightValue(data.scope.filters(group, sample)), time = useInsightValue(data.scope.timeChannel(String(option.timeScope || '')));
    const activeFilters = option.selectionMode === 'records' ? Object.fromEntries(Object.entries(filters).filter(([id]) => id !== component.id)) : filters;
    const recordFilter = channel?.selection?.recordValues !== undefined && channel.selection.filterScope === group && filters[channel.sourceId]?.field === 'record';
    const externalSelection = (channel?.ownerId || channel?.sourceId) === component.id || recordFilter ? null : channel?.selection;
    const selectionValues = option.selectionMode === 'records' && externalSelection?.recordValues !== undefined ? externalSelection.recordValues : externalSelection?.entityValues;
    const effectiveTime = time && !(time.sample && !sample) && time.mode !== 'live' && option.timeFilter && option.timeFilter !== 'none' ? [time.mode, time.range, option.timeFilter === 'cursor' ? time.cursor : null] : null;
    const rows = useMemo(() => orderRecords(searchRecords(data.rows, columns.map(column => String(column.field)), search), sort, descending, option.fields.time), [data.rows, columns, search, sort, descending, option.fields.time]);
    const rowKeyCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const row of data.source) { const key = rowIdentity(option.rowKey, row[option.rowKey]); if (key) counts.set(key, (counts.get(key) || 0) + 1); }
        return counts;
    }, [data.source, option.rowKey]);
    const size = Math.max(1, Math.min(200, option.pageSize)), pages = Math.max(1, Math.ceil(rows.length / size));
    // 数据内容更新不改变分页依据；筛选、排序或来源变化才重置页码。
    const basis = JSON.stringify([
        data.selectionReset, search, sort, descending, size, columns.map(column => column.field), option.fields, option.filterFields,
        option.rowKey, option.selectionMode, option.intervalRows, option.timeFilter, option.timeScope, option.interactionScope,
        activeFilters, effectiveTime, selectionValues
    ]);
    const page = pageState.basis === basis ? Math.min(pageState.page, pages - 1) : 0, currentSelection = selected?.basis === data.selectionReset && selected.source === sourceIdentity ? selected : null;
    const renderRowKey = (row: AnalysisRow, index: number) => {
        const key = rowIdentity(option.rowKey, row[option.rowKey]);
        if (key && rowKeyCounts.get(key) === 1) return 'record:' + key;
        let fallback = fallbackKeys.current.get(row);
        if (fallback === undefined) { fallback = nextFallbackKey.current++; fallbackKeys.current.set(row, fallback); }
        return `row:${fallback}:${page}:${index}`;
    };
    useEffect(() => setPage(current => {
        if (current.basis !== basis) return { basis, page: 0 };
        if (!dataState?.loading && !dataState?.error && current.page >= pages) return { basis, page: pages - 1 };
        return current;
    }), [basis, pages, dataState?.loading, dataState?.error]);
    const keyed = useMemo(() => Boolean(currentSelection?.keyed && hasUniqueRowKey(data.source, option.rowKey, currentSelection.value)), [currentSelection, data.source, option.rowKey]);
    const selectionDataset = dataState?.remote ? null : option.dataset;
    useEffect(() => setSelected(null), [component.id, data.selectionReset, sourceIdentity, selectionDataset, option.rowKey, option.selectionMode, option.interactionScope, option.analysisMode, option.fields.entity]);
    useEffect(() => {
        if (!dataState?.remote || !currentSelection) return;
        if (option.interactionScope && (channel?.ownerId || channel?.sourceId) !== component.id) { setSelected(null); data.releaseSelection(); return; }
        if (dataState.loading && !dataState.error) return;
        if (!dataState.error && !currentSelection.keyed && option.dataset === currentSelection.dataset) return;
        const row = !dataState.error && currentSelection.keyed && hasUniqueRowKey(data.source, option.rowKey, currentSelection.value) &&
            (option.selectionMode !== 'records' || !recordIdentities(data.source, option.rowKey).error)
            ? data.source.find(item => Object.is(item[option.rowKey], currentSelection.value)) : undefined;
        if (!row) { setSelected(null); data.synchronizeSelection(null); return; }
        const snapshot = JSON.stringify(data.publicRow(row));
        if (snapshot === currentSelection.snapshot) return;
        if (!data.synchronizeSelection({ kind: 'rows', label: String(row[option.rowKey] ?? '记录'), rows: [row] })) { setSelected(null); data.synchronizeSelection(null); return; }
        setSelected({ ...currentSelection, row, snapshot });
    }, [dataState?.remote, dataState?.loading, dataState?.error, currentSelection, channel, component.id, data.source, option.dataset, option.rowKey, option.selectionMode, option.interactionScope]);
    const choose = (row: AnalysisRow) => { if (data.select({ kind: 'rows', label: String(row[option.rowKey] ?? '记录'), rows: [row] })) setSelected({ basis: data.selectionReset, source: sourceIdentity, value: row[option.rowKey], row, keyed: hasUniqueRowKey(data.source, option.rowKey, row[option.rowKey]), dataset: option.dataset, snapshot: dataState?.remote ? JSON.stringify(data.publicRow(row)) : '' }); };
    const message = dataState?.error || data.message;
    return <AnalysisFrame option={option} subtitle={option.dataMode === 'sample' ? '示例数据' : stale ? '数据已过期' : ''} toolbar={<><Input aria-label="检索明细" placeholder="检索当前结果" value={search} disabled={!interactive} onChange={event => setSearch(event.target.value)} /><span>{rows.length} 条</span>{currentSelection !== null && <Button size="sm" disabled={!interactive} onClick={() => { setSelected(null); data.select(null); }}>清除行选择</Button>}</>}
        footer={<><Button size="sm" disabled={!interactive || !page} onClick={() => setPage({ basis, page: page - 1 })}>上一页</Button><span>{page + 1} / {pages}</span><Button size="sm" disabled={!interactive || page + 1 >= pages} onClick={() => setPage({ basis, page: page + 1 })}>下一页</Button>{data.updatedAt && <span>更新 {data.updatedAt}</span>}</>}>
        {message ? <p role="status">{message}</p> : <div className="screen-table-record-scroll" tabIndex={0} aria-label="原始记录明细"><table>
            <thead><tr>{columns.map((column, index) => <th scope="col" key={String(column.field) + ':' + index} aria-sort={sort === column.field ? descending ? 'descending' : 'ascending' : 'none'}><Button size="sm" variant="ghost" disabled={!interactive} onClick={() => { setDescending(sort === column.field ? !descending : false); setSort(String(column.field)); }}>{String(column.title || column.field)}{column.unit ? ` (${column.unit})` : ''}</Button></th>)}<th scope="col">操作</th></tr></thead>
            <tbody>{rows.slice(page * size, (page + 1) * size).map((row, index) => {
                const activate = activateRecord && (() => activateRecord(data.originalRow(row), index));
                return <RecordRow key={renderRowKey(row, index)} activate={activate}>
                    {columns.map((column, columnIndex) => {
                        const field = String(column.field), value = row[field];
                        return <RecordCell key={field + ':' + columnIndex} field={field} settings={component.option.columnPresentation} value={value}
                            text={recordCell(value, field === option.fields.time, option.timeZone)} interactive={interactive} activate={activate} />;
                    })}
                    <td><Button size="sm" data-runtime-control disabled={!interactive} aria-pressed={currentSelection !== null && (keyed ? Object.is(currentSelection.value, row[option.rowKey]) : currentSelection.row === row)} onClick={() => choose(row)}>选择</Button><RowDetails row={record(row)} /></td>
                </RecordRow>;
            })}</tbody>
        </table></div>}
    </AnalysisFrame>;
}
