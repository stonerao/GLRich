import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Button } from '@w3d/ui';
import { filterInsightRows, filterTimeRows, isCanonicalModelDataset, recordIdentities, type AnalysisSelection, type AnalysisRow } from '@w3d/screen-core';
import { useAssetUrls } from '../../../api/assets/provider';
import type { ScreenRendererProps } from '../types';
import { useComponentEvent } from '../data/provider';
import { sourceMode } from '../data/request';
import { useInsightScope, useInsightValue } from '../charts/analysis/scope';
import { StatusBadge } from '../monitor/Frame';
import { entityKey } from '../monitor/data';
import { LayoutImage } from '../layout/support';
import { useRenderStatus } from '../runtime/health';
import { IconGlyph } from '../icons/Glyph';
import { tableComponent } from './defaults';
import { background, conditionalRule, tableData } from './model';
import { TableSourceStatus, useTableSourceIdentity } from './SourceStatus';
import { scrollAnchor, scrollWindow } from './scroll';
import { useContinuousScroll, usePagedScroll, useTableViewport } from './playback';
import type { CellConditionalRule, ColumnConfig, ScrollTableOption } from './types';
import './style.css';

function RuleIcon({ rule }: { rule: CellConditionalRule }) {
    const style = { width: rule.iconSize, height: rule.iconSize, color: rule.iconColor, flexShrink: 0 };
    if (rule.iconType === 'upload') return rule.iconUrl ? <LayoutImage src={rule.iconUrl} alt="" style={style} /> : null;
    if (rule.iconType === 'iconify') return rule.iconifyName ? <IconGlyph icon={rule.iconifyName} size={rule.iconSize} color={rule.iconColor} /> : null;
    if (rule.iconType !== 'default') return null;
    return <svg viewBox="0 0 24 24" style={style} fill="currentColor" aria-hidden="true"><path d={rule.defaultIcon === 'up' ? 'M7 14l5-5 5 5H7z' : 'M7 10l5 5 5-5H7z'} /></svg>;
}
function displayCell(value: unknown) {
    return value == null ? null : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : String(value);
}
function cellText(value: unknown, column: ColumnConfig) {
    const text = value == null ? '—' : String(value);
    if (column.ellipsis === false) return text;
    const maxChars = Math.floor(((column.width || 100) - 16) / ((column.fontSize || 14) * .7));
    return text.length <= maxChars ? text : text.slice(0, maxChars - 1) + '...';
}
export function ConditionalCell({ value, column, index, rules }: { value: unknown; column: ColumnConfig; index: number; rules: CellConditionalRule[] }) {
    const display = displayCell(value), rule = conditionalRule(display, index, rules), style: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: column.align === 'right' ? 'flex-end' : column.align === 'left' ? 'flex-start' : 'center', gap: 4, maxWidth: '100%' };
    if (rule?.bgColor) Object.assign(style, { background: rule.bgColorEnd ? `linear-gradient(90deg,${rule.bgColor},${rule.bgColorEnd})` : rule.bgColor, padding: '2px 6px', borderRadius: 4 });
    const textStyle: CSSProperties = rule?.textColor && rule.textColorEnd ? { background: `linear-gradient(90deg,${rule.textColor},${rule.textColorEnd})`, WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' } : { color: rule?.textColor || column.textColor };
    return <span style={style}>{rule?.iconEnabled && rule.iconPosition === 'left' && <RuleIcon rule={rule} />}<span className={column.ellipsis === false ? undefined : 'screen-table-ellipsis'} style={textStyle}>{cellText(display, column)}</span>{rule?.iconEnabled && rule.iconPosition === 'right' && <RuleIcon rule={rule} />}</span>;
}
export function ProTableRenderer(input: ScreenRendererProps) {
    const component = tableComponent(input.component), option = component.option as unknown as ScrollTableOption, scope = useInsightScope(), events = useComponentEvent(component), interactive = !input.editing || Boolean(input.interacting), sample = option.dataMode === 'sample', group = option.interactionScope || '', filterGroup = option.filterScope || '';
    const backgrounds = useAssetUrls([option.headerBgImage || '', option.rowBgImage || '', option.rowBgImageAlt || '']);
    useRenderStatus(backgrounds.error);
    const selection = useInsightValue(scope.channel(group, sample)), filters = useInsightValue(scope.filters(filterGroup, sample)), time = useInsightValue(scope.timeChannel(option.timeScope || '')), viewport = useTableViewport(component.attr.h), identity = useTableSourceIdentity(component, input.dataState);
    const updatedAt = input.dataState?.remote ? input.dataState.updatedAt || '' : String(component.option.updatedAt || ''), live = input.dataState?.remote ?? (sourceMode(component.request) !== 0);
    const canonical = isCanonicalModelDataset(option.dataset);
    const fresh = useMemo(() => tableData({ ...component, option: { ...component.option, dataset: option.dataMode === 'pending' || input.dataState?.error ? null : option.dataset } }, option.columns), [JSON.stringify(option.dataset), canonical, JSON.stringify(option.columns), option.dataMode, component.option.tableSourcePaused, JSON.stringify(component.request), input.dataState?.error]), [cached, setCached] = useState({ identity, data: fresh, updatedAt });
    useEffect(() => { if (identity !== cached.identity || !input.dataState?.loading && !input.dataState?.error) setCached({ identity, data: fresh, updatedAt }); }, [identity, fresh, updatedAt, input.dataState?.loading, input.dataState?.error]);
    const retained = Boolean(input.dataState?.loading || input.dataState?.error) && identity === cached.identity, data = retained ? cached.data : fresh, sourceUpdatedAt = retained ? cached.updatedAt : updatedAt, columns = data.columns;
    const filtered = useMemo(() => { if (!option.filterFields) return { rows: data.rows, error: '' }; const timed = filterTimeRows(data.rows, { time: option.filterFields.time || '', start: '', end: '' }, time?.sample && !sample ? null : time, option.timeFilter || 'none'); return timed.error ? timed : filterInsightRows(timed.rows, option.filterFields, filters); }, [data.rows, JSON.stringify(option.filterFields), time, filters, sample, option.timeFilter]);
    const cells = useMemo(() => option.filterFields ? filtered.rows.map(row => columns.map(column => row[column.key])) : data.cells, [data, filtered.rows, columns, Boolean(option.filterFields)]);
    const [offset, setOffset] = useState(0), [paused, setPaused] = useState(false), [hovered, setHovered] = useState(false), [anchorError, setAnchorError] = useState(''), [selectionError, setSelectionError] = useState(''), [local, setLocal] = useState<AnalysisSelection | null>(null), height = Math.max(1, option.rowHeight + option.rowGap);
    const [before, setBefore] = useState({ cells, columns, identity, height });
    useEffect(() => {
        const hold = option.readingControls && (paused || hovered && option.pauseOnHover);
        const fits = cells.length * height <= viewport.height;
        const anchored = identity === before.identity && !fits ? scrollAnchor(before.cells, cells, offset / before.height * height, height, hold ? before.columns.findIndex(column => column.key === option.rowKeyField) : -1, hold ? columns.findIndex(column => column.key === option.rowKeyField) : -1) : { offset: 0, error: '' };
        setOffset(anchored.offset); setAnchorError(anchored.error); setBefore({ cells, columns, identity, height });
    }, [cells, columns, identity, height, viewport.height, option.visibleRows]);
    useEffect(() => { scope.setFilterSource(filterGroup, component.id, option.filterFields ? { rows: data.rows, fields: option.filterFields, diagnostics: { title: String(component.chartConfig?.title || '滚动表格'), mode: option.dataMode || 'bound', status: input.dataState?.error ? 'error' : input.dataState?.loading ? 'loading' : data.rows.length ? 'ok' : 'empty', message: input.dataState?.error || '', live, updatedAt: sourceUpdatedAt, timeField: option.filterFields.time, requiredFields: [] } } : null, sample); return () => scope.setFilterSource(filterGroup, component.id, null, sample); }, [scope, component.id, component.chartConfig?.title, filterGroup, data.rows, option.filterFields, option.dataMode, sample, live, sourceUpdatedAt, input.dataState?.error, input.dataState?.loading]);
    const release = () => { setLocal(null); setSelectionError(''); const channel = scope.channel(group, sample); if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null; };
    useEffect(() => { setLocal(null); setSelectionError(''); return () => { const channel = scope.channel(group, sample); if ((channel.value?.ownerId || channel.value?.sourceId) === component.id) channel.value = null; }; }, [scope, component.id, group, sample, option.entityField, option.rowKeyField, option.selectionMode, identity]);
    const selected = group ? selection?.selection : local, ownsSelection = Boolean(selected && (!group || (selection?.ownerId || selection?.sourceId) === component.id));
    const rowKeys = new Set((option.selectionMode === 'records' ? selected?.recordValues : selected?.entityValues)?.map(entityKey)), duration = cells.length * height;
    const scrolling = Boolean(!input.editing && events.enabled && option.autoScroll && viewport.visible && !paused && !(hovered && option.pauseOnHover) && !input.dataState?.error && cells.length * height > viewport.height);
    const advance = (pixels: number, complete = false) => setOffset(value => {
        const next = ((value + pixels) % duration + duration) % duration;
        return complete ? Math.round(next * 1e6) / 1e6 % duration : next;
    });
    useContinuousScroll(scrolling && option.carousel !== 'page', option.scrollSpeed, height, cells.length, option.scrollDirection, advance);
    const resetPageScroll = usePagedScroll({ enabled: scrolling && option.carousel === 'page', seconds: option.scrollSpeed, rowHeight: height, length: cells.length, direction: option.scrollDirection, pageRows: Math.max(1, Math.min(Math.floor(Number(option.visibleRows) || 1), Math.floor(viewport.height / height) || 1)), identity, mode: option.carousel, advance });
    const choose = (row: { cells: unknown[]; _originalIndex: number }, cellIndex?: number) => {
        if (!interactive) return;
        const record = Object.fromEntries(columns.map((column, index) => [column.key, row.cells[index]])), entity = option.entityField ? record[option.entityField] : undefined;
        if (option.rowClick.enabled && option.entityField && ['bound', 'sample'].includes(option.dataMode || '') && entityKey(entity) !== null) {
            const identities = option.selectionMode === 'records' ? recordIdentities(data.rows, option.rowKeyField || '') : { error: '' };
            setSelectionError(identities.error); if (!identities.error) { const next: AnalysisSelection = { kind: 'rows', label: String(entity), rows: [record], entityValues: [entity], ...(option.selectionMode === 'records' ? { recordValues: [record[option.rowKeyField!]] } : {}) }; setLocal(next); scope.publish(group, { sourceId: component.id, ownerId: component.id, selection: next, sample }); }
        }
        if (!input.editing) void events.emit('rowClick', cellIndex === undefined ? { rowData: row, rowIndex: row._originalIndex, cells: row.cells } : { cellValue: row.cells[cellIndex], cellIndex, rowIndex: row._originalIndex, cells: row.cells });
    };
    const step = (direction: number) => { resetPageScroll(); setPaused(true); if (cells.length) setOffset(value => ((Math.floor(value / height) + direction + cells.length) % cells.length) * height); }, windowed = scrollWindow(cells, offset, height, viewport.height), grid = [...(option.showIndex ? [`${option.indexWidth}px`] : []), ...columns.map(column => `${column.width || 100}px`)].join(' '), minWidth = columns.reduce((sum, column) => sum + (column.width || 100), option.showIndex ? option.indexWidth : 0);
    return <div ref={viewport.root} className="screen-table-pro screen-monitor" aria-busy={input.dataState?.loading || undefined} style={{ color: option.rowTextColor, fontSize: option.rowFontSize, border: option.borderShow ? `${option.borderWidth}px solid ${option.borderColor}` : undefined, '--table-row-hover': option.rowHoverColor } as CSSProperties} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
        {option.readingControls && <div className="screen-table-reading" data-runtime-control><Button size="sm" disabled={!interactive || !option.autoScroll} onClick={() => setPaused(value => !value)}>{!option.autoScroll ? '自动滚动已关闭' : paused ? '继续滚动' : '暂停滚动'}</Button><Button size="sm" disabled={!interactive || !cells.length} onClick={() => step(-1)}>上一行</Button><Button size="sm" disabled={!interactive || !cells.length} onClick={() => step(1)}>下一行</Button><span role="status">{anchorError || `${sample ? '示例数据 · ' : ''}${cells.length} 条 · 循环阅读`}</span></div>}
        <TableSourceStatus dataState={input.dataState} mode={option.dataMode} hasData={data.cells.length > 0} visibleData={cells.length > 0} interactive={interactive} retained={retained} emptyText="暂无记录" />
        {backgrounds.error && <p role="status">表格背景图加载失败 · {backgrounds.error}</p>}
        {(filtered.error || selectionError) && <p role="status">{filtered.error || selectionError}</p>}
        {ownsSelection && <Button size="sm" disabled={!interactive} onClick={release}>清除选择</Button>}
        <div className="screen-table-scroll-x" tabIndex={interactive ? 0 : -1} aria-label="横向滚动表格" onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation(); }}><div className="screen-table-pro-content" role="table" aria-label={component.chartConfig?.title || '增强滚动表格'} style={{ minWidth }}>
            {option.headerShow && <div className="screen-table-row" role="row" style={{ gridTemplateColumns: grid, height: option.headerWrap ? 'auto' : option.headerHeight, minHeight: option.headerHeight, marginBottom: option.headerGap, background: background(option.headerBgColor, backgrounds.urls[0] || ''), color: option.headerTextColor, fontSize: option.headerFontSize, fontWeight: option.headerFontWeight, borderBottom: option.borderShow && !option.headerGap ? `${option.borderWidth}px solid ${option.borderColor}` : undefined }}>{option.showIndex && <span role="columnheader" style={{ textAlign: 'center' }}>{option.indexHeader}</span>}{columns.map(column => <span role="columnheader" key={column.key} style={{ textAlign: column.align, whiteSpace: option.headerWrap ? 'normal' : 'nowrap', wordBreak: option.headerWrap ? 'break-all' : 'normal', lineHeight: option.headerWrap ? 1.3 : 'normal', overflow: option.headerWrap ? 'visible' : 'hidden', textOverflow: option.headerWrap ? 'clip' : 'ellipsis' }}>{column.title}</span>)}</div>}
            <div ref={viewport.body} className="screen-table-loop-body" aria-label="滚动记录窗口"><div style={{ transform: `translateY(-${windowed.offset}px)` }}>{windowed.rows.map(row => { const record: AnalysisRow = Object.fromEntries(columns.map((column, index) => [column.key, row.cells[index]])), selected = rowKeys.has(entityKey(record[option.selectionMode === 'records' ? option.rowKeyField || '' : option.entityField || ''])); return <div key={row._key} role="row" tabIndex={interactive ? 0 : -1} aria-selected={selected} className="screen-table-row" style={{ gridTemplateColumns: grid, height: option.rowHeight, marginBottom: option.rowGap, borderBottom: option.borderShow ? `${option.borderWidth}px solid ${option.borderColor}` : undefined, background: selected && option.rowClick.enabled ? option.rowClick.highlightColor : background(row._originalIndex % 2 ? option.rowBgColorAlt : option.rowBgColor, row._originalIndex % 2 ? backgrounds.urls[2] || '' : backgrounds.urls[1] || '') }} onClick={() => choose(row)} onKeyDown={event => { if (['Enter', ' '].includes(event.key)) { event.preventDefault(); event.stopPropagation(); choose(row); } }}>{option.showIndex && <span role="cell" style={{ textAlign: 'center', color: option.indexTextColor }}><i className="screen-table-index" style={{ background: option.indexBgColor }}>{row._originalIndex + 1}</i></span>}{row.cells.map((value, index) => { const column = columns[index]; if (!column) return null; return <span role="cell" key={column.key} title={value == null ? '—' : String(value)} style={{ textAlign: column.align, fontSize: column.fontSize, color: column.textColor, overflow: column.ellipsis === false ? 'visible' : undefined }} onClick={event => { event.stopPropagation(); choose(row, index); }}>{column.key === option.statusField ? <StatusBadge value={value} rules={option.statusRules || []} /> : <ConditionalCell value={value} column={column} index={index} rules={option.conditionalRules} />}</span>; })}</div>; })}</div></div>
        </div></div>
    </div>;
}
