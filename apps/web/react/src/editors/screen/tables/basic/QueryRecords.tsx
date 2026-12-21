import { Button } from '@w3d/ui';
import type { AnalysisRow } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { AnalysisFrame, useAnalysisStale } from '../../charts/analysis/Frame';
import { useBIQuery } from '../../charts/analysis/query/useQuery';
import { queryRecordCell, type BIRecordsResult } from '../../charts/analysis/query/model';
import { useCliAnalysisControl } from '../../charts/analysis/query/cli-control';
import { recordCell } from '../../charts/analysis/records/model';
import { recordColumns } from '../model';
import { RowDetails } from './Records';
import { RecordCell, RecordRow, useRecordActivation } from './RecordCells';

export function QueryRecords(input: ScreenRendererProps) {
    const query = useBIQuery(input.component, 'TablesBasic', !input.editing || Boolean(input.interacting), true, !input.editing), { option, records } = query;
    const activateRecord = useRecordActivation(input);
    const stale = useAnalysisStale({ ...option, updatedAt: records?.asOf || '' }, 1000);
    const columns = recordColumns(option.recordColumns).flatMap(column => {
        const field = records?.fields.find(item => item.name === column.field);
        return field ? [{ field: field.name, type: field.type, title: String(column.title || option.labels?.[field.name] || field.label || field.name), unit: column.unit ? String(column.unit) : '' }] : [];
    });
    const identity = option.selectionMode === 'records' ? option.rowKey : option.fields.entity;
    function selectRecord(row: BIRecordsResult['rows'][number]) {
        if (identity) query.choose({ label: `${option.labels?.[identity] || identity}: ${row[identity] === '' ? '空文本' : String(row[identity])}`,
            filters: [{ field: identity, operator: 'values', values: [row[identity]] }] }, row);
    }
    useCliAnalysisControl(input.component.id, 'TablesBasic', query, { selectRecord, clear: () => query.choose(null) });
    const selected = (row: AnalysisRow) => { const filter = query.selection?.filters[0]; return filter?.operator === 'values' && Object.is(row[filter.field], filter.values[0]); };
    const sorting = query.recordOrder[0];
    return <AnalysisFrame option={option} subtitle={'服务端明细' + (records ? ` · 匹配 ${records.total} 条` : '')}
        toolbar={<>
            <Button size="sm" disabled={!query.interactive || query.recordsLoading} onClick={query.refresh}>刷新</Button>
            {query.selection && <><Button size="sm" disabled={!query.interactive} onClick={() => query.choose(null)}>清除行选择</Button><span>{query.selection.label}</span></>}
            {query.selectionChecking && <span role="status">正在核对所选记录…</span>}
            {query.selectionCheckError && <span role="alert">无法核对所选记录：{query.selectionCheckError}</span>}
            <span>接收同组筛选，点击列名排序</span>
        </>}
        footer={<><span>{option.biQuery?.accessCode}</span>{records && <>
            <Button size="sm" disabled={!query.interactive || query.page <= 1} onClick={() => query.setPage(query.page - 1)}>上一页</Button>
            <span>{query.page} / {Math.max(1, Math.ceil(records.total / records.pageSize))}</span>
            <Button size="sm" disabled={!query.interactive || query.page * records.pageSize >= records.total} onClick={() => query.setPage(query.page + 1)}>下一页</Button>
            <span>已加载 {records.rows.length} 条 / 匹配 {records.total} 条</span>
            <span>查询于 {records.asOf}{stale ? ' · 已过期' : ''}</span>
        </>}</>}>
        {query.recordsLoading || query.recordsError ? <p role="status">{query.recordsLoading ? '正在查询完整来源…' : query.recordsError}</p> : records &&
            <div className="screen-table-record-scroll" tabIndex={0} aria-label="完整来源分页明细">
                <table><thead><tr>{columns.map((column, index) => <th scope="col" key={column.field + ':' + index} aria-sort={sorting?.field === column.field ? sorting.direction === 'desc' ? 'descending' : 'ascending' : 'none'}>
                    <Button size="sm" variant="ghost" disabled={!query.interactive} onClick={() => query.setRecordOrder([{ field: column.field, direction: sorting?.field === column.field && sorting.direction === 'asc' ? 'desc' : 'asc' }])}>
                        {column.title}{column.unit ? ` (${column.unit})` : ''}{sorting?.field === column.field && <span aria-hidden="true">{sorting.direction === 'desc' ? ' ↓' : ' ↑'}</span>}
                    </Button>
                </th>)}<th scope="col">操作</th></tr></thead><tbody>{records.rows.map((row, index) => {
                    const activate = activateRecord && (() => activateRecord(row, index));
                    return <RecordRow key={JSON.stringify([typeof row[records.rowKey], row[records.rowKey]])} activate={activate}>
                        {columns.map((column, columnIndex) => {
                            const value = row[column.field];
                            return <RecordCell key={column.field + ':' + columnIndex} field={column.field} settings={input.component.option.columnPresentation} value={value}
                                text={queryRecordCell(value, column.type, option.timeZone, column.field === option.fields.time)} tooltip={recordCell(value)} interactive={query.interactive} activate={activate} />;
                        })}
                        <td><Button size="sm" data-runtime-control disabled={!query.interactive || !identity || row[identity] === null || row[identity] === undefined} aria-pressed={Boolean(selected(row))}
                            onClick={() => selectRecord(row)}>
                            {option.selectionMode === 'records' ? '选择记录' : '选择实体'}
                        </Button><RowDetails row={row} fields={records.fields} summary="字段详情" /></td>
                    </RecordRow>;
                })}</tbody></table>
                {!records.rows.length && <p role="status">当前条件下暂无记录</p>}
            </div>}
    </AnalysisFrame>;
}
