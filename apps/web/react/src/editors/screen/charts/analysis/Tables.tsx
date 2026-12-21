import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button } from '@w3d/ui';
import type { BIFilter } from '@w3d/contracts/schemas';
import { completeAggregate, dimensionAxis, dimensionPick, filterDimensionPath, formatNumber, groupRows, labelOf, numeric } from './data';
import type { HierarchyPath } from './charts/hierarchy';
import type { AnalysisOption, AnalysisRow, AnalysisSelection, AnalysisStatistics } from './types';

export interface QueryPick { filters: BIFilter[]; label: string }
export function PivotTableView({ rows, option, interactive, statistics, onSelect, onQuerySelect, navigation }: {
    rows: AnalysisRow[]; option: AnalysisOption; interactive: boolean; statistics?: AnalysisStatistics;
    onSelect?: (value: AnalysisSelection | null) => void; onQuerySelect?: (value: QueryPick | null) => void;
    navigation?: { path: HierarchyPath; setPath: Dispatch<SetStateAction<HierarchyPath>> };
}) {
    const [localPath, setLocalPath] = useState<HierarchyPath>([]), [page, setPage] = useState(0), [descending, setDescending] = useState(true);
    const { path, setPath } = navigation ?? { path: localPath, setPath: setLocalPath };
    const controlled = Boolean(navigation);
    const dimensionKey = JSON.stringify(option.dimensions);
    const dimensions = option.dimensions.length ? option.dimensions : statistics ? [] : [option.fields.category], dimension = dimensions[path.length], canDrill = path.length < dimensions.length - 1;
    const filtered = useMemo(() => filterDimensionPath(rows, path), [rows, path]);
    const columnKey = (row: AnalysisRow) => JSON.stringify(row[option.fields.column] ?? null);
    const columns = option.fields.column ? [...new Map(filtered.map(row => [columnKey(row), { key: columnKey(row), label: labelOf(row[option.fields.column]) }])).values()] : [{ key: 'null', label: option.aggregate === 'count' ? '记录数' : option.labels[option.fields.value] || option.fields.value || '数值' }];
    const total = (values: AnalysisRow[]) => statistics ? statistics.measure(values) : completeAggregate(values, option.fields.value, option.aggregate);
    const cell = (values: AnalysisRow[], key: string) => total(values.filter(row => columnKey(row) === key));
    const groups = dimensionAxis(filtered, dimension).map(group => ({ ...group, label: dimension ? group.label : '汇总' })).sort((a, b) => ((total(a.rows) ?? -Infinity) - (total(b.rows) ?? -Infinity)) * (descending ? -1 : 1));
    const recordsMode = !statistics && option.tableMode === 'records', count = recordsMode ? rows.length : groups.length, pages = Math.max(1, Math.ceil(count / option.pageSize)), current = Math.min(page, pages - 1);
    useEffect(() => setPage(0), [filtered, option.pageSize, recordsMode]);
    useEffect(() => { if (!controlled) setLocalPath([]); }, [controlled, dimensionKey]);
    function queryPick(label: string, items: HierarchyPath) {
        onQuerySelect?.(dimensionPick(label, items));
    }
    function drill(group: typeof groups[number]) {
        if (statistics) queryPick(group.label, dimension ? [...path, { field: dimension, value: group.value }] : path);
        else onSelect?.({ kind: 'rows', label: group.label, rows: group.rows });
        if (canDrill) setPath([...path, { field: dimension, value: group.value }]);
    }
    const recordValue = (value: unknown) => value === null || value === undefined || value === '' ? '--' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return <div className="chart-analysis-table-view" data-runtime-control>
        {!recordsMode && <div className="chart-analysis-toolbar"><Button disabled={!interactive || !path.length} onClick={() => { const next = path.slice(0, -1); setPath(next); if (statistics) queryPick(next.map(item => labelOf(item.value)).join(' / '), next); else onSelect?.(null); }}>返回上层</Button>
            <span>{path.length ? path.map(item => labelOf(item.value)).join(' / ') : '全部'}</span><Button disabled={!interactive} onClick={() => setDescending(value => !value)}>总计{descending ? '降序' : '升序'}</Button></div>}
        <div className="chart-analysis-scroll" tabIndex={0} aria-label={recordsMode ? '原始记录' : '透视交叉表'}><table>
            <thead><tr>{recordsMode ? <>{(option.columns || []).map(column => <th key={column.field} scope="col">{column.title}</th>)}<th scope="col">操作</th></> : <><th scope="col">{option.labels[dimension] || dimension || '汇总'}</th>{columns.map(column => <th key={column.key} scope="col">{column.label}</th>)}<th scope="col">总计</th></>}</tr></thead>
            <tbody>{recordsMode ? rows.slice(current * option.pageSize, (current + 1) * option.pageSize).map((row, index) => <tr key={index}>{(option.columns || []).map(column => <td key={column.field}>{recordValue(row[column.field])}</td>)}<td><Button variant="ghost" disabled={!interactive} onClick={() => onSelect?.({ kind: 'rows', label: String(row[option.rowKey || ''] ?? '第 ' + (current * option.pageSize + index + 1) + ' 条记录'), rows: [row] })}>选择记录</Button></td></tr>) :
                groups.slice(current * option.pageSize, (current + 1) * option.pageSize).map(group => <tr key={group.key}><td><Button variant="ghost" disabled={!interactive} title={canDrill ? '查看下一级' : '选择此组'} onClick={() => drill(group)}>{group.label}{canDrill ? ' ›' : ''}</Button></td>
                    {columns.map(column => <td key={column.key}><Button variant="ghost" disabled={!interactive} onClick={() => {
                        const label = group.label + ' / ' + column.label, values = group.rows.filter(row => columnKey(row) === column.key);
                        if (statistics) queryPick(label, [...path, ...(dimension ? [{ field: dimension, value: group.value }] : []), ...(option.fields.column ? [{ field: option.fields.column, value: JSON.parse(column.key) }] : [])]);
                        else onSelect?.({ kind: 'cell', label, rows: values, value: total(values) });
                    }}>{formatNumber(cell(group.rows, column.key))}</Button></td>)}<td>{formatNumber(total(group.rows))}</td></tr>)}</tbody>
            {!recordsMode && <tfoot><tr><td>总计</td>{columns.map(column => <td key={column.key}>{formatNumber(cell(filtered, column.key))}</td>)}<td>{formatNumber(total(filtered))}</td></tr></tfoot>}
        </table></div>
        <div className="chart-analysis-toolbar"><span>{recordsMode ? rows.length + ' 条记录' : groups.length + ' 组 · ' + (statistics ? statistics.count(filtered) : filtered.length) + ' 条记录'}</span><Button disabled={current === 0} onClick={() => setPage(current - 1)}>上一页</Button><span>{current + 1} / {pages}</span><Button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>下一页</Button></div>
    </div>;
}

export function BulletView({ rows, option, interactive, onSelect }: { rows: AnalysisRow[]; option: AnalysisOption; interactive: boolean; onSelect: (value: AnalysisSelection) => void }) {
    const [page, setPage] = useState(0), list = useRef<HTMLDivElement>(null);
    const items = useMemo(() => {
        const groups = option.groupByEntity ? [...groupRows(rows, [option.fields.entity]).values()].map(group => group.rows) : rows.map(row => [row]);
        return groups.map(values => {
            const row = values[0], metric = (field: string) => option.groupByEntity ? completeAggregate(values, field, option.aggregate) : numeric(row[field]);
            const value = metric(option.fields.value), target = metric(option.fields.target), lower = metric(option.fields.lower), upper = metric(option.fields.upper);
            const points = [0, value, target, lower, upper].filter((point): point is number => point !== null), min = Math.min(...points), max = Math.max(...points);
            return { rows: values, label: labelOf(row[option.fields.category]), value, target, lower, upper, position: (point: number) => (point - min) / (max - min || 1) * 400 };
        });
    }, [rows, option]);
    const pages = Math.max(1, Math.ceil(items.length / option.pageSize)), current = Math.min(page, pages - 1);
    useEffect(() => setPage(0), [items, option.pageSize]);
    useEffect(() => { if (list.current) list.current.scrollTop = 0; }, [current]);
    return <div className="chart-analysis-table-view" data-runtime-control><div className="chart-analysis-scroll" ref={list} role="list" aria-label="实际与目标对比">
        {items.slice(current * option.pageSize, (current + 1) * option.pageSize).map((item, index) => <div key={index} role="listitem"><Button variant="ghost" className="chart-analysis-bullet" disabled={!interactive} onClick={() => onSelect({ kind: 'rows', label: item.label, rows: item.rows, value: item.value })}>
            <span className="chart-analysis-bullet-label" title={item.label}>{item.label}</span><svg viewBox="0 0 400 36" role="img" aria-label={item.label + '，实际 ' + formatNumber(item.value) + '，目标 ' + formatNumber(item.target)}>
                <rect x={0} y={7} width={400} height={22} fill="var(--insight-border)" opacity={.5} />
                {item.lower !== null && item.upper !== null && <rect x={item.position(item.lower)} y={7} width={Math.max(0, item.position(item.upper) - item.position(item.lower))} height={22} fill="var(--insight-muted)" opacity={.25} />}
                {item.value !== null && <rect x={Math.min(item.position(0), item.position(item.value))} y={12} width={Math.abs(item.position(item.value) - item.position(0))} height={12} fill="var(--insight-accent)" />}
                {item.target !== null && <line x1={item.position(item.target)} x2={item.position(item.target)} y1={3} y2={33} stroke="var(--insight-text)" strokeWidth={2} />}
            </svg><span>{formatNumber(item.value)} {option.unit}<small>目标 {formatNumber(item.target)}</small></span>
        </Button></div>)}<p className="chart-analysis-meta">实心条：实际值 · 竖线：目标 · 浅色带：参考区间</p></div>
        <div className="chart-analysis-toolbar"><span>{items.length} 项 · {rows.length} 条记录</span><Button disabled={current === 0} onClick={() => setPage(0)}>首页</Button><Button disabled={current === 0} onClick={() => setPage(current - 1)}>上一页</Button><span>{current + 1} / {pages}</span><Button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>下一页</Button><Button disabled={current + 1 >= pages} onClick={() => setPage(pages - 1)}>末页</Button></div>
    </div>;
}
