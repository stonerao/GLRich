import { Fragment, useCallback, useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode, type TdHTMLAttributes } from 'react';
import { Button, Input } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { legacyFieldValue } from '@w3d/screen-core/data';
import { ChevronRight } from 'lucide-react';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { paginationItems } from '../../controls/pagination';
import { QuickJump } from '../../controls/QuickJump';
import { tableData, tableText } from '../model';
import { TableSourceStatus, useTableSourceDataset, useTableSourceIdentity } from '../SourceStatus';
import { activeColumnFilter, ColumnFilter, matchesColumnFilters, type ColumnFilters } from './ColumnFilter';
import { activeColumnSort, initialColumnSort, nextColumnSort, sortColumnRows, type ColumnSortOrder } from './column-sorting';
import { ColumnResize } from './ColumnResize';
import { HeaderControl } from './HeaderControl';
import { useFixedColumns } from './fixed-columns';
import { basicColumnLayout } from './column-layout';
import { basicColumnSort, basicColumnSortIcon } from './column-sort-mode';
import { basicColumnFilter, basicColumnFilterMode, type BasicColumnFilterMode } from './column-filter-mode';
import { basicColumnRowSpan } from './column-row-span';
import { basicColumnTitle, basicTitleFallback } from './column-titles';
import { basicHeaderRows } from './columns';
import { runTableRender, tableCellNode, tableCellText, tableColumnTitle, tableDomProps, tableRenderFailed, unsupportedLegacyTableRender } from './cell-render';
import { basicSavedLegacyRender, inferBasicLegacyRender } from './legacy-render-migration';
import { renderBasicAutomaticCell } from './AutomaticElement';
import { LegacyCell } from './LegacyCell';
import { PresentationCell } from './PresentationCell';
import { basicColumnPresentation, formatBasicPresentation } from './presentation';
import { basicRowExpansion, withBasicAutoExpansion } from './row-expansion';
import { evaluateBasicRowRule, readBasicRowRule } from './row-rule';
import { basicCellSpans } from './cell-spans';
import { BasicSelectionHeader, BasicSpecialCell } from './RowControls';
import { useBasicRowControls } from './row-controls';
import { basicTreeRows } from './tree-rows';
import type { BasicOption } from './types';
import '../../controls/style.css';

function columnLength(value: unknown) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') return /^\d+(?:\.\d+)?$/.test(value) ? `${value}px` : value;
    return undefined;
}

function columnSize(dimension: DataRecord): CSSProperties {
    const width = columnLength(dimension.width);
    return { width, minWidth: columnLength(dimension.minWidth) ?? width, maxWidth: columnLength(dimension.maxWidth) };
}

function columnEllipsis(dimension: DataRecord) {
    const configured = dimension.ellipsis, options = record(configured), lines = options.lineClamp;
    const clamp: CSSProperties | undefined = typeof lines === 'number' || typeof lines === 'string'
        ? { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: lines, whiteSpace: 'normal' } : undefined;
    return { enabled: Boolean(configured), headerTooltip: Boolean(options.tooltip), bodyTooltip: configured != null && typeof configured === 'object' && options.tooltip !== false, clamp };
}

function HeaderSort({ dimension, label, content, rich, ellipsis, order, interactive, sort }: {
    dimension: DataRecord; label: string; content: ReactNode; rich: boolean; ellipsis: boolean;
    order?: ColumnSortOrder; interactive: boolean; sort: () => void;
}) {
    if (dimension.sorter === false) return rich ? <>{content}</> : <span className={ellipsis ? 'screen-table-basic-heading-ellipsis' : undefined}>{content}</span>;
    const renderer = typeof dimension.renderSorter === 'function' ? dimension.renderSorter : dimension.renderSorterIcon;
    if (dimension.sorter !== undefined && typeof renderer === 'function') {
        const icon = tableCellNode(runTableRender(() => renderer({ order: order ?? false })));
        return <>{rich ? content : <Button variant="ghost" className={ellipsis ? 'screen-table-basic-heading-ellipsis' : undefined} disabled={!interactive} onClick={sort}>{content}</Button>}
            <HeaderControl label={'排序 ' + label} disabled={!interactive} activate={sort}>{icon}</HeaderControl></>;
    }
    if (rich) return <>{content}<Button variant="ghost" className="screen-table-basic-sort" aria-label={'排序 ' + label} data-sort={order} disabled={!interactive} onClick={sort}>{order ? '' : '↕'}</Button></>;
    return <Button variant="ghost" className={'screen-table-basic-sort' + (ellipsis ? ' screen-table-basic-heading-ellipsis' : '')} data-sort={order} disabled={!interactive} onClick={sort}>{content}</Button>;
}

export function LegacyBasicTable(props: ScreenRendererProps) {
    const source = useTableSourceIdentity(props.component, props.dataState);
    return <LegacyBasicTableContent key={source} {...props} />;
}

function LegacyBasicTableContent({ component, editing, interacting, dataState }: ScreenRendererProps) {
    const option = component.option as unknown as BasicOption, interactive = !editing || Boolean(interacting), events = useComponentEvent(component), source = useTableSourceDataset(component, dataState);
    const sourceData = useMemo(() => tableData(source.dataset === option.dataset ? component : { ...component, option: { ...component.option, dataset: source.dataset } }, [], legacyFieldValue), [source.dataset, component.option.dataMode, component.option.tableSourcePaused, JSON.stringify(component.request)]);
    const data = useMemo(() => withBasicAutoExpansion(sourceData, component.option), [sourceData, component.option.rowExpansion, component.option.columnLayout, component.option.columnTitles, component.option.columnPresentation]);
    const [search, setSearch] = useState(''), [page, setPage] = useState(Math.max(0, Number(option.pagination.page) - 1)), [sorts, setSorts] = useState(() => initialColumnSort(data.columns, data.dimensionMetadata));
    const mapped = record(record(record(component.request).dataModelConfig).encodeMapping).columns;
    const selected = Number(record(component.request).requestDataType) === 3 && (Array.isArray(mapped) ? mapped : [mapped]).some(value => typeof value === 'string' && value.length > 0);
    const sourceRows = useMemo(() => dataState?.remote && selected ? data.rows.map(row => Object.fromEntries(data.columns.flatMap((column, index) => ['selection', 'expand'].includes(String(data.dimensionMetadata[index].type)) ? [] : [[column.key, row[column.key]]]))) : data.rows, [data, dataState?.remote, selected]);
    const sourceRecords = useMemo(() => new WeakMap(data.rows.map((row, index) => [row, data.sourceRecords[index]] as const)), [data]);
    const sourceIdentities = useMemo(() => new WeakMap(sourceRows.map((row, index) => [row, data.sourceRecords[index]] as const)), [sourceRows, data]);
    const [filterStates, setFilterStates] = useState<Record<string, { mode: BasicColumnFilterMode; values: ColumnFilters[string] }>>({}), [resized, setResized] = useState<Map<string, { width: number; signature: string }>>(() => new Map());
    const filters: ColumnFilters = Object.fromEntries(Object.entries(filterStates).filter(([key, state]) => state.mode === basicColumnFilterMode(component.option.columnFilter, key)).map(([key, state]) => [key, state.values]));
    const baseDimensions = useMemo(() => data.dimensionMetadata.map((dimension, index) => {
        const key = data.columns[index].key, layout = basicColumnLayout(key, dimension, component.option.columnLayout);
        return basicColumnRowSpan(key, basicColumnFilter(key, basicColumnSortIcon(key, basicColumnSort(key, layout, component.option.columnSort, component.option.columnMigratedSort), component.option.columnSortIcon), component.option.columnFilter, sourceRows), component.option.columnRowSpan);
    }), [data.columns, data.dimensionMetadata, component.option.columnLayout, component.option.columnSort, component.option.columnMigratedSort, component.option.columnSortIcon, component.option.columnFilter, component.option.columnRowSpan, sourceRows]);
    const automaticRenderers = useMemo(() => baseDimensions.map((dimension, index) => basicSavedLegacyRender(component.option.columnMigratedRender, data.columns[index].key) || inferBasicLegacyRender(dimension.render)), [baseDimensions, component.option.columnMigratedRender, data.columns]);
    const resizeSignatures = baseDimensions.map(dimension => JSON.stringify([dimension.width, dimension.minWidth, dimension.maxWidth, Boolean(dimension.resizable)]));
    const resizeIdentity = JSON.stringify(data.columns.map((column, index) => [column.key, resizeSignatures[index]]));
    useEffect(() => {
        const signatures = new Map<string, string>(JSON.parse(resizeIdentity) as [string, string][]);
        setResized(current => {
            const next = new Map(current);
            for (const [key, value] of current) if (signatures.has(key) && signatures.get(key) !== value.signature) next.delete(key);
            return next.size === current.size ? current : next;
        });
    }, [resizeIdentity]);
    const dimensions = baseDimensions.map((dimension, index) => {
        const current = resized.get(data.columns[index].key), width = current?.signature === resizeSignatures[index] ? current.width : undefined;
        return width === undefined ? dimension : { ...dimension, width, minWidth: width, maxWidth: width };
    });
    const configuredDimensions = record(option.dataset).dimensions, headerRows = basicHeaderRows(Array.isArray(configuredDimensions) ? configuredDimensions : [], data.columns, data.dimensionMetadata);
    const columnAlign = data.columns.map((_, index) => headerRows[0].some(cell => cell.kind === 'leaf' && cell.index === index) ? option.align : dimensions[index].align);
    const activeSort = activeColumnSort(data.columns, dimensions, sorts), original = useCallback((row: DataRecord) => sourceRecords.get(row) ?? row, [sourceRecords]), identity = useCallback((row: DataRecord) => sourceIdentities.get(row) ?? row, [sourceIdentities]);
    const query = search.toLowerCase(), searchedRows = useMemo(() => sourceRows.filter(row => Object.values(original(row)).some(value => String(value).toLowerCase().includes(query))), [sourceRows, original, query]);
    const rows = sortColumnRows(searchedRows.filter(row => matchesColumnFilters(original(row), data.columns, dimensions, filters, row)), data.columns, dimensions, activeSort, original), size = Math.max(1, option.pagination.pageSize), pages = Math.max(1, Math.ceil(rows.length / size)), current = Math.min(page, pages - 1), style = option.style;
    const selectionRule = useMemo(() => readBasicRowRule(component.option.rowControl, 'selection'), [component.option.rowControl]);
    const expansionRule = useMemo(() => readBasicRowRule(component.option.rowControl, 'expand'), [component.option.rowControl]);
    const visibleRows = rows.slice(current * size, (current + 1) * size), controls = useBasicRowControls(sourceRows, searchedRows, visibleRows, dimensions, original, identity, selectionRule), radioName = useId(), expand = dimensions.find(column => column.type === 'expand'), renderExpand = expand?.renderExpand, expansionFields = basicRowExpansion(component.option.rowExpansion);
    const canExpand = (row: DataRecord, column: DataRecord) => expansionRule ? evaluateBasicRowRule(expansionRule, original(row), row, legacyFieldValue) : typeof column.expandable !== 'function' || Boolean(column.expandable(original(row)));
    const widthRevision = useMemo(() => ({}), [sourceRows, current, sorts, filters, search]);
    const fixed = useFixedColumns(data.columns, dimensions, headerRows.map(row => row.map(cell => cell.kind === 'group' ? [cell.id, cell.colSpan] : [cell.id, cell.rowSpan, cell.colSpan, cell.hidden])), widthRevision);
    const displayedRows = basicTreeRows(visibleRows, controls.tree, controls.expanded), hasTree = displayedRows.some(item => !item.node.isLeaf), configuredTreeColumn = dimensions.findIndex(column => column.tree === true), firstDataColumn = dimensions.findIndex(column => column.type !== 'selection' && column.type !== 'expand'), treeColumn = configuredTreeColumn >= 0 ? configuredTreeColumn : Math.max(0, firstDataColumn);
    const expandedRows = displayedRows.map(({ row }) => Boolean(expand && (expansionFields || typeof expand.renderExpand === 'function') && controls.expanded.has(controls.key(row)) && canExpand(row, expand))), spans = basicCellSpans(displayedRows.map(item => item.row), dimensions, original, expandedRows, displayedRows.map(item => item.index), displayedRows.map(item => item.node.level));
    useEffect(() => setPage(Math.max(0, Number(option.pagination.page) - 1)), [option.pagination.page]);
    useEffect(() => {
        if (option.dataMode !== 'pending' && !dataState?.loading && !dataState?.error && page >= pages) setPage(pages - 1);
    }, [option.dataMode, dataState?.loading, dataState?.error, page, pages]);
    return <div className="screen-table-basic" aria-busy={dataState?.loading || undefined} data-striped={style.striped === 'on'} data-columns={style.singleLine === 'off'} data-lines={style.singleColumn === 'off'} data-bottom-bordered={style.bottomBordered === 'on'} style={{ fontSize: style.fontSize, border: style.border === 'on' ? `${style.borderWidth}px ${style.borderStyle} ${style.borderColor}` : undefined }}>
        {option.inputShow !== 'none' && <Input aria-label="检索表格" placeholder="请输入信息" disabled={!interactive} value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} />}
        <TableSourceStatus dataState={dataState} mode={option.dataMode} hasData={data.rows.length > 0} visibleData={rows.length > 0} interactive={interactive} retained={source.retained} emptyText="当前条件下暂无数据" />
        <div className="screen-table-record-scroll" tabIndex={interactive ? 0 : -1} aria-label="普通表格"><table ref={fixed.table} inert={!interactive || undefined}
            onClickCapture={event => { if (!interactive) { event.preventDefault(); event.stopPropagation(); } }}
            onKeyDownCapture={event => { if (!interactive) { event.preventDefault(); event.stopPropagation(); } }}
            style={{ tableLayout: dimensions.some(column => column.width != null || column.minWidth != null || column.maxWidth != null || column.ellipsis) ? 'fixed' : undefined }}>
            <colgroup>{data.columns.map((column, index) => <col key={column.key} style={columnSize(['selection', 'expand'].includes(String(dimensions[index].type)) ? { width: 40, ...dimensions[index] } : dimensions[index])} />)}</colgroup>
            <thead data-grouped={headerRows.length > 1 || undefined}>{headerRows.map((cells, rowIndex) => <tr key={rowIndex}>{cells.map(cell => {
                if (cell.kind === 'group') {
                    const side = fixed.columns[cell.start]?.side, sameSide = side && fixed.columns.slice(cell.start, cell.end).every(column => column.side === side), edge = side === 'right' ? cell.end - 1 : cell.start;
                    const title = tableColumnTitle(cell.column, basicTitleFallback(cell.column.title, ''), false, cell.topLevel, option.align);
                    return <th key={cell.id} scope="colgroup" colSpan={cell.colSpan} data-fixed={sameSide ? side : undefined} className={typeof cell.column.className === 'string' ? cell.column.className : undefined} style={{ textAlign: (cell.align || (cell.topLevel ? option.align : cell.column.align)) as CSSProperties['textAlign'], ...(sameSide ? fixed.columns[edge]?.style : {}) }}>{title.node}</th>;
                }
                if (cell.hidden) return null;
                const index = cell.index, column = data.columns[index], dimension = dimensions[index], ellipsis = columnEllipsis(dimension), currentSort = activeSort.find(item => item.key === column.key)?.order, title = basicColumnTitle(column.key, column.title, component.option.columnTitles);
                if (dimension.type === 'selection') return <th key={cell.id} scope="col" rowSpan={cell.rowSpan} colSpan={cell.colSpan} data-column-key={column.key} data-fixed={fixed.columns[index]?.side} className={typeof dimension.className === 'string' ? dimension.className : undefined} style={{ textAlign: (dimension.titleAlign || columnAlign[index]) as CSSProperties['textAlign'], ...fixed.columns[index]?.style }}><BasicSelectionHeader column={dimension} controls={controls} page={visibleRows} original={original} interactive={interactive} /></th>;
                const titles = record(component.option.columnTitles), overridden = Object.hasOwn(titles, column.key) && typeof titles[column.key] === 'string';
                const rendered = tableColumnTitle(dimension, dimension.type === 'expand' && !overridden ? basicTitleFallback(dimension.title, '') : title, overridden, cell.topLevel, option.align);
                const resizedColumn = resized.get(column.key);
                const resize = Boolean(dimension.resizable) && <ColumnResize key={resizeSignatures[index]} label={rendered.text || column.key} column={baseDimensions[index]} index={index} table={fixed.table} value={resizedColumn?.signature === resizeSignatures[index] ? resizedColumn.width : undefined} disabled={!interactive} change={width => setResized(current => new Map(current).set(column.key, { width, signature: resizeSignatures[index] }))} />;
                if (dimension.type === 'expand') return <th key={cell.id} scope="col" rowSpan={cell.rowSpan} colSpan={cell.colSpan} data-column-key={column.key} data-fixed={fixed.columns[index]?.side} className={typeof dimension.className === 'string' ? dimension.className : undefined} style={{ textAlign: (dimension.titleAlign || columnAlign[index]) as CSSProperties['textAlign'], ...fixed.columns[index]?.style }}>{rendered.node}{resize}</th>;
                const sort = () => { setSorts(nextColumnSort(data.columns, dimensions, activeSort, column.key)); setPage(0); };
                const content = <span className={ellipsis.enabled ? 'screen-table-basic-ellipsis' : undefined} style={ellipsis.headerTooltip ? ellipsis.clamp : undefined} title={ellipsis.headerTooltip ? rendered.text : undefined}>{rendered.node}</span>;
                return <th key={cell.id} scope="col" rowSpan={cell.rowSpan} colSpan={cell.colSpan} data-column-key={column.key} data-fixed={fixed.columns[index]?.side} className={typeof dimension.className === 'string' ? dimension.className : undefined} aria-sort={currentSort === 'descend' ? 'descending' : currentSort === 'ascend' ? 'ascending' : 'none'} style={{ textAlign: (dimension.titleAlign || columnAlign[index]) as CSSProperties['textAlign'], ...fixed.columns[index]?.style }}>
                    <div className="screen-table-basic-heading"><HeaderSort dimension={dimension} label={rendered.text} content={content} rich={rendered.rich} ellipsis={ellipsis.enabled} order={currentSort} interactive={interactive} sort={sort} />
                        {Boolean(dimension.filter) && (Array.isArray(dimension.filterOptions) || typeof dimension.renderFilterMenu === 'function') && <ColumnFilter key={basicColumnFilterMode(component.option.columnFilter, column.key)} label={rendered.text} column={dimension} selected={activeColumnFilter(dimension, column.key, filters)} disabled={!interactive} change={values => { const mode = basicColumnFilterMode(component.option.columnFilter, column.key); setFilterStates(current => ({ ...current, [column.key]: { mode, values } })); setPage(0); }} />}
                    </div>{resize}
                </th>;
            })}</tr>)}</thead><tbody>{displayedRows.map(({ row, node, index }, displayedIndex) => <Fragment key={typeof node.key + ':' + String(node.key) + ':' + index}><tr data-row-striped={node.level === 0 && index % 2 === 1 || undefined} tabIndex={interactive ? 0 : -1} onClick={() => { if (!editing) void events.emit('rowClick', { rowData: original(row), rowIndex: index }); }} onKeyDown={event => { if (event.target === event.currentTarget && !editing && ['Enter', ' '].includes(event.key)) { event.preventDefault(); void events.emit('rowClick', { rowData: original(row), rowIndex: index }); } }}>{data.columns.map((column, columnIndex) => {
                const span = spans[displayedIndex][columnIndex];
                if (!span) return null;
                const dimension = dimensions[columnIndex], source = original(row), special = dimension.type === 'selection' || dimension.type === 'expand', presentation = special ? null : basicColumnPresentation(component.option.columnPresentation, column.key), render = dimension.render, automatic = special ? null : automaticRenderers[columnIndex], serialized = !special && typeof render === 'string' && render.trim() !== '', custom = !presentation && Boolean(automatic || typeof render === 'function' || serialized), raw = legacyFieldValue(row, column.key);
                const value = !custom ? tableText(raw) : automatic ? runTableRender(() => renderBasicAutomaticCell(automatic, source)) : typeof render === 'function' ? runTableRender(() => render(source, index)) : unsupportedLegacyTableRender(), ellipsis = columnEllipsis(dimension);
                const getCellProps = dimension.cellProps, attributeResult = typeof getCellProps === 'function' ? runTableRender(() => getCellProps.call(dimension, source, index)) : {}, originalAttributes = record(attributeResult), attributes = presentation ? Object.fromEntries(Object.entries(originalAttributes).filter(([key]) => key !== 'textContent' && key !== 'innerHTML')) : originalAttributes, props = tableDomProps(attributes, true);
                const { className, dangerouslySetInnerHTML, children: _children, ...rest } = props;
                const hasText = attributes.textContent !== undefined, content = hasText ? String(attributes.textContent ?? '')
                    : special ? <BasicSpecialCell column={dimension} row={row} controls={controls} interactive={interactive} radioName={radioName} rowIndex={index} canExpand={canExpand} />
                    : presentation ? <PresentationCell value={raw} presentation={presentation} interactive={interactive}
                        activate={!editing && events.enabled ? () => { void events.emit('rowClick', { rowData: source, rowIndex: index }); } : undefined} />
                    : tableCellNode(value);
                const cellContent = special || hasText || custom && !ellipsis.enabled ? content : <span className={ellipsis.enabled ? 'screen-table-basic-ellipsis' : undefined} style={ellipsis.clamp} title={ellipsis.bodyTooltip ? presentation ? formatBasicPresentation(raw, presentation, tableText(raw)) : tableCellText(value) : undefined}>{content}</span>;
                const treeControl = hasTree && columnIndex === treeColumn ? <span className="screen-table-basic-tree-prefix" style={{ marginInlineStart: node.level * 16 }}>{node.isLeaf ? <span className="screen-table-basic-tree-placeholder" /> : <Button data-runtime-control data-tree-trigger size="sm" variant="ghost" className="screen-table-basic-expand" aria-label={controls.expanded.has(node.key) ? '收起子行' : '展开子行'} aria-expanded={controls.expanded.has(node.key)} disabled={!interactive} onClick={() => controls.toggleExpanded(row)}><ChevronRight size={16} aria-hidden="true" /></Button>}</span> : null;
                const cellProps = { ...rest as TdHTMLAttributes<HTMLTableCellElement>, 'data-col-key': column.key, 'data-fixed': fixed.columns[columnIndex]?.side, rowSpan: span.rowSpan, colSpan: span.colSpan,
                    className: [dimension.className, className].filter(Boolean).join(' ') || undefined, style: { textAlign: columnAlign[columnIndex] as CSSProperties['textAlign'], ...fixed.columns[columnIndex]?.style },
                    dangerouslySetInnerHTML: dangerouslySetInnerHTML as { __html: string } | undefined };
                const children = dangerouslySetInnerHTML ? undefined : <>{treeControl ? <span className="screen-table-basic-tree-cell">{treeControl}{cellContent}</span> : cellContent}{tableRenderFailed(attributeResult) && tableCellNode(attributeResult)}</>;
                return typeof getCellProps === 'function' ? <LegacyCell key={column.key} {...cellProps} attributes={attributes}>{children}</LegacyCell> : <td key={column.key} {...cellProps}>{children}</td>;
            })}</tr>{expandedRows[displayedIndex] && <tr className="screen-table-basic-expanded"><td colSpan={data.columns.length}>{expansionFields ? <dl>{expansionFields.map(field => { const columnIndex = data.columns.findIndex(item => item.key === field), column = data.columns[columnIndex], dataField = column && !['selection', 'expand'].includes(String(dimensions[columnIndex].type)); return <div key={field}><dt>{dataField ? basicColumnTitle(field, column.title, component.option.columnTitles) : field}</dt><dd>{tableText(dataField ? legacyFieldValue(row, field) : undefined)}</dd></div>; })}</dl> : typeof renderExpand === 'function' && tableCellNode(runTableRender(() => renderExpand.call(expand, original(row), index)))}</td></tr>}</Fragment>)}</tbody></table></div>
        <nav className="screen-table-reading screen-table-basic-pagination" aria-label="表格分页" data-runtime-control>
            <Button size="sm" disabled={!interactive || !current} onClick={() => setPage(current - 1)}>上一页</Button>
            {paginationItems(current + 1, pages).map(item => item.kind === 'page'
                ? <Button key={item.value} size="sm" variant={item.value === current + 1 ? 'primary' : 'ghost'} aria-label={`第 ${item.value} 页`} aria-current={item.value === current + 1 ? 'page' : undefined} disabled={!interactive} onClick={() => setPage(item.value - 1)}>{item.value}</Button>
                : <QuickJump key={item.kind} direction={item.kind} target={item.value} count={pages} disabled={!interactive} change={value => setPage(value - 1)} />)}
            <Button size="sm" disabled={!interactive || current + 1 >= pages} onClick={() => setPage(current + 1)}>下一页</Button>
            <span>{current + 1} / {pages}</span><span>{rows.length} 条</span>
        </nav>
    </div>;
}
