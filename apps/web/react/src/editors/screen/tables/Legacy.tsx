import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import { record } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import type { ScreenRendererProps } from '../types';
import { useComponentEvent } from '../data/provider';
import { tableComponent } from './defaults';
import { rankRows, tableData, tableText } from './model';
import { TableSourceStatus, useTableSourceDataset } from './SourceStatus';
import { legacyCycleLength, legacyTableWindow } from './scroll';
import { useTableStep } from './playback';
import './style.css';

function LegacyHtml({ value }: { value: unknown }) {
    return typeof value === 'string' ? <span dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(value, { FORBID_TAGS: ['style'] }) }} /> : <>{tableText(value)}</>;
}
const rankText = (value: unknown) => typeof value === 'string' && !value.trim() ? '—' : tableText(value);

export function LegacyTableRenderer(input: ScreenRendererProps) {
    const component = tableComponent(input.component), option = component.option, rank = (component.key || component.chartConfig?.key) === 'TableList', interactive = !input.editing || Boolean(input.interacting), events = useComponentEvent(component), count = Math.max(1, Math.floor(Number(option.rowNum) || 1)), page = option.carousel === 'page';
    const source = useTableSourceDataset(component, input.dataState), visibleComponent = source.dataset === option.dataset ? component : { ...component, option: { ...option, dataset: source.dataset } };
    const rows = useMemo(() => rank ? rankRows(visibleComponent) : [], [rank, source.dataset, option.dataMode, option.tableSourcePaused, option.sort, JSON.stringify(component.request)]);
    const data = useMemo(() => rank ? null : tableData(visibleComponent), [rank, source.dataset, option.dataMode, option.tableSourcePaused, JSON.stringify(component.request)]), cells = rank ? rows.map(row => [row.name, row.value]) : data!.cells, playback = useTableStep({ length: legacyCycleLength(cells.length, count), count, seconds: Number(option.waitTime), page, enabled: !input.editing && events.enabled && !input.dataState?.error, identity: source.identity });
    const names = !data ? [] : input.dataState?.remote && data.columns.length ? data.columns.map(column => column.title) : Array.isArray(option.header) && option.header.length ? option.header.map(String) : data.header ? data.columns.map(column => column.title) : [];
    const headers = names.length && option.index ? [String(option.indexHeader ?? '#'), ...names] : names;
    const headerHeight = !rank && headers.length ? Number(option.headerHeight) : 0, rowHeight = Math.max(1, (component.attr.h - headerHeight) / count), windowed = legacyTableWindow(cells, playback.index, count, page), widths = (Array.isArray(option.columnWidth) ? option.columnWidth : []) as number[], aligns = (Array.isArray(option.align) ? option.align : []) as string[];
    const columns = (rank ? 2 : data!.cells[0]?.length || names.length) + (!rank && option.index ? 1 : 0), grid = Array.from({ length: columns }, (_, index) => widths[index] ? `${widths[index]}px` : 'minmax(0,1fr)').join(' ');
    const boardCells = (index: number) => option.index ? [`<span class="index" style="background-color: ${option.headerBGC};border-radius: 3px;padding: 0px 3px;">${index + 1}</span>`, ...cells[index]] : cells[index];
    const choose = (index: number, scroll: number) => { if (!interactive || input.editing) return; const row = rank ? { ...rows[index], scroll } : { ceils: boardCells(index), rowIndex: index, scroll };
        void events.emit('rowClick', rank ? { rowData: row, rowIndex: index, name: rows[index].name, value: rows[index].value, ranking: rows[index].ranking } : { rowData: row, rowIndex: index, ceils: record(row).ceils }); };
    return <div className={'screen-table-legacy' + (rank ? '' : ' dv-scroll-board')} data-table-kind={rank ? 'rank' : 'board'} role="table" aria-label={component.chartConfig?.title || (rank ? '排名列表' : '滚动表格')} aria-busy={input.dataState?.loading || undefined} style={{ color: String(option.textColor || '#fff') }}>
        {!rank && headers.length > 0 && <div role="row" className="screen-table-row" style={{ gridTemplateColumns: grid, height: headerHeight, background: String(option.headerBGC) }}>{headers.map((header, index) => <span role="columnheader" key={index} style={{ textAlign: (aligns[index] || 'left') as 'left' }}><LegacyHtml value={header} /></span>)}</div>}
        <TableSourceStatus dataState={input.dataState} mode={option.dataMode} hasData={cells.length > 0} interactive={interactive} retained={source.retained} />
        {cells.length > 0 && <div className="screen-table-loop-body"><div className="screen-table-loop-track" data-moving={playback.moving || undefined} style={{ transform: `translateY(-${playback.moving ? rowHeight * (page ? count : 1) : 0}px)` }}>{windowed.map(item => rank ? <Button key={item._key} className="screen-rank-row" variant="ghost" disabled={!interactive} aria-hidden={item._position >= count || undefined} tabIndex={item._position >= count ? -1 : undefined} style={{ height: rowHeight }} onClick={() => choose(item._originalIndex, item._scroll)}>
            <span className="screen-rank-info" style={{ color: String(option.textColor) }}><span style={{ color: String(option.color), fontSize: option.indexFontSize === null ? undefined : Number(option.indexFontSize) }}>No.{rows[item._originalIndex].ranking}</span><strong style={{ fontSize: option.leftFontSize === null ? undefined : Number(option.leftFontSize) }}><LegacyHtml value={item.cells[0]} /></strong><span style={{ fontSize: option.rightFontSize === null ? undefined : Number(option.rightFontSize) }}>{typeof option.valueFormatter === 'function' ? tableText(option.valueFormatter({ ...rows[item._originalIndex], scroll: item._scroll })) : rankText(item.cells[1])} {tableText(option.unit)}</span></span><span className="screen-rank-bar" style={{ borderColor: String(option.borderColor) }} {...(rows[item._originalIndex].percent === null ? { role: 'img', 'aria-label': '数值缺失或无效' } : {})}>{rows[item._originalIndex].percent !== null && <i style={{ width: rows[item._originalIndex].percent + '%', background: String(option.color) }} />}</span>
        </Button> : <div key={item._key} role="row" aria-hidden={item._position >= count || undefined} tabIndex={interactive && item._position < count ? 0 : -1} onKeyDown={event => { if (interactive && ['Enter', ' '].includes(event.key)) { event.preventDefault(); choose(item._originalIndex, item._scroll); } }} onClick={() => choose(item._originalIndex, item._scroll)} className="screen-table-row" style={{ height: rowHeight, gridTemplateColumns: grid, background: String(item._originalIndex % 2 === 0 ? option.evenRowBGC : option.oddRowBGC) }}>{boardCells(item._originalIndex).map((cell, index) => <span role="cell" key={index} style={{ textAlign: (aligns[index] || 'left') as 'left' }}><LegacyHtml value={cell} /></span>)}</div>)}</div></div>}
    </div>;
}
