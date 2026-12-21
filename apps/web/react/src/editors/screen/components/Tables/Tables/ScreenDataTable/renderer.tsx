import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutItems, layoutText, LayoutImage } from '../../../../layout/support';
import { type ScreenDataTableOption, type ScreenTableColumn } from './defaults'
import { screenTableData } from './data';
import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

type TableRow = Record<string, any>;
const option = () => component.option as unknown as ScreenDataTableOption;
const componentWidth = () => component.attr?.w || 260;
const isCompact = () => componentWidth() <= 320;
const isUltraCompact = () => componentWidth() <= 280;
const data = screenTableData(component);
const normalizedRows = () => data.rows;
const resolvedColumns = (() => {
    const baseColumns = data.columns;
    if (!baseColumns.length)
        return [];
    const totalWidth = baseColumns.reduce((sum, column) => sum + (column.width || 140), 0);
    const availableWidth = Math.max(componentWidth() - option().bodyPaddingX * 2, 120);
    if (totalWidth <= availableWidth) {
        return baseColumns;
    }
    const ratio = availableWidth / totalWidth;
    return baseColumns.map((column) => ({
        ...column,
        width: Math.max(56, Math.floor((column.width || 140) * ratio))
    }));
})();
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    background: option().tableBackground,
    display: 'flex',
    flexDirection: 'column' as const
});
const titleBarStyle = () => ({
    position: 'relative' as const,
    height: `${option().titleHeight}px`,
    background: option().titleBackground
});
const titleIconStyle = () => ({
    width: `${option().titleIconSize}px`,
    height: `${option().titleIconSize}px`,
    border: '1px solid rgba(255,255,255,0.7)'
});
const titleTextStyle = () => ({
    color: option().titleColor,
    fontSize: `${Math.max(isUltraCompact() ? option().titleFontSize - 3 : isCompact() ? option().titleFontSize - 2 : option().titleFontSize, 12)}px`,
    letterSpacing: `${Math.max(isUltraCompact() ? option().titleLetterSpacing - 1 : option().titleLetterSpacing, 0)}px`,
    fontWeight: 600
});
const tableWrapStyle = () => ({
    flex: 1,
    padding: `${Math.max(isCompact() ? option().bodyPaddingTop - 6 : option().bodyPaddingTop, 8)}px ${Math.max(isCompact() ? option().bodyPaddingX - 4 : option().bodyPaddingX, 6)}px ${option().bodyPaddingBottom}px`,
    boxSizing: 'border-box' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    overflow: 'hidden'
});
const headerStyle = () => ({
    minHeight: `${option().rowHeight}px`,
    marginBottom: `${option().bodyPaddingTop}px`,
    display: 'grid',
    gridTemplateColumns: resolvedColumns.map((column) => `${column.width || 140}px`).join(' ')
});
const getHeaderCellStyle = (column: ScreenTableColumn) => ({
    justifyContent: column.align === 'right' ? 'flex-end' : column.align === 'center' ? 'center' : 'flex-start',
    color: option().headerColor,
    fontSize: `${Math.max(isUltraCompact() ? option().headerFontSize - 2 : isCompact() ? option().headerFontSize - 1 : option().headerFontSize, 11)}px`,
    letterSpacing: `${Math.max(isCompact() ? option().headerLetterSpacing - 1 : option().headerLetterSpacing, 0)}px`,
    padding: `0 ${Math.max(isCompact() ? option().cellHorizontalPadding - 4 : option().cellHorizontalPadding, 4)}px`
});
const getRowStyle = (index: number) => ({
    minHeight: `${option().rowHeight}px`,
    display: 'grid',
    gridTemplateColumns: resolvedColumns.map((column) => `${column.width || 140}px`).join(' '),
    background: index % 2 === 0 ? option().rowOddBackground : option().rowEvenBackground,
    marginBottom: `${option().rowGap}px`,
    '--row-hover-bg': option().rowHoverBackground,
    transition: 'background 0.2s ease'
});
const getBodyCellStyle = (column: ScreenTableColumn, rowIndex: number) => ({
    justifyContent: column.align === 'right' ? 'flex-end' : column.align === 'center' ? 'center' : 'flex-start',
    padding: `0 ${Math.max(isCompact() ? option().cellHorizontalPadding - 4 : option().cellHorizontalPadding, 4)}px`,
    color: option().rowTextColor,
    fontSize: `${Math.max(isUltraCompact() ? option().rowFontSize - 2 : isCompact() ? option().rowFontSize - 1 : option().rowFontSize, 11)}px`,
    fontWeight: option().rowFontWeight,
    borderBottom: rowIndex === normalizedRows().length - 1 ? 'none' : '1px solid rgba(255, 255, 255, 0.03)'
});
const getCellValue = (row: TableRow, key: string) => {
    const value = data.value(row, key);
    if (value === undefined || value === null || value === '')
        return '--';
    return value;
};
const getValueColor = (row: TableRow, column: ScreenTableColumn) => {
    const rules = option().statusRules || [];
    const currentValue = getCellValue(row, column.key);
    const hit = rules.find((rule) => rule.field === column.key && String(rule.matchValue) === String(currentValue));
    return hit?.color || column.valueColor || option().rowTextColor;
};
const getValueStyle = (row: TableRow, column: ScreenTableColumn, _rowIndex: number) => {
    const isFirstColumn = resolvedColumns[0]?.key === column.key;
    return {
        color: getValueColor(row, column),
        fontWeight: isFirstColumn ? 700 : option().rowFontWeight,
        letterSpacing: isFirstColumn ? '0.5px' : '1px',
        fontSize: isFirstColumn
            ? `${Math.max((isUltraCompact() ? option().rowFontSize - 1 : option().rowFontSize), 12)}px`
            : `${Math.max(isUltraCompact() ? option().rowFontSize - 2 : isCompact() ? option().rowFontSize - 1 : option().rowFontSize, 11)}px`
    };
};
const getUnitStyle = (column: ScreenTableColumn) => ({
    color: column.unitColor || option().unitColor,
    fontSize: `${Math.max(isUltraCompact() ? option().rowFontSize - 4 : isCompact() ? option().rowFontSize - 3 : option().rowFontSize - 2, 10)}px`,
    marginLeft: isCompact() ? '0' : '2px'
});
const getCellContentLayout = (column: ScreenTableColumn): CSSProperties => ({
    display: 'flex',
    flexDirection: isUltraCompact() && !!column.unit ? 'column' : 'row',
    alignItems: column.align === 'right' ? 'flex-end' : column.align === 'center' ? 'center' : 'baseline',
    justifyContent: column.align === 'right' ? 'flex-end' : column.align === 'center' ? 'center' : 'flex-start',
    gap: isUltraCompact() && !!column.unit ? '0' : '4px',
    width: '100%',
    overflow: 'hidden'
});

return <div data-layout-kind="ScreenDataTable" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-data-table")}><div style={((titleBarStyle())) as CSSProperties} className={layoutClass("title-bar")}><div style={(({ background: option().titleBorderColor })) as CSSProperties} className={layoutClass("title-bar__line title-bar__line--top")}></div><div style={(({ background: option().titleBorderColor })) as CSSProperties} className={layoutClass("title-bar__line title-bar__line--bottom")}></div><div style={(({ padding: `0 ${option().titlePaddingX}px` })) as CSSProperties} className={layoutClass("title-bar__inner")}>{((option().showTitleIcon)) ? (<div style={((titleIconStyle())) as CSSProperties} className={layoutClass("title-icon")}>{((option().titleIconType === 'image' && option().titleIconUrl)) ? (<LayoutImage src={(option().titleIconUrl)} alt="" className={layoutClass("title-icon__image")} />) : (<span style={(({ background: option().titleAccentColor })) as CSSProperties} className={layoutClass("title-icon__core")}></span>)}</div>) : (null)}<div style={((titleTextStyle())) as CSSProperties} className={layoutClass("title-text")}>{layoutText((option().title))}</div></div></div><div style={((tableWrapStyle())) as CSSProperties} className={layoutClass("table-wrap")}><div style={((headerStyle())) as CSSProperties} className={layoutClass("table-header")}>{layoutItems((resolvedColumns)).map((column: any)=>(<div key={(column.key)} style={((getHeaderCellStyle(column))) as CSSProperties} className={layoutClass("table-cell table-cell--header")}>{layoutText((column.title))}</div>))}</div><div className={layoutClass("table-body")}>{layoutItems((normalizedRows())).map((row: any,rowIndex: number)=>(<div key={(`row-${rowIndex}`)} style={((getRowStyle(rowIndex))) as CSSProperties} className={layoutClass("table-row")}>{layoutItems((resolvedColumns)).map((column: any)=>(<div key={(`${rowIndex}-${column.key}`)} style={((getBodyCellStyle(column, rowIndex))) as CSSProperties} className={layoutClass("table-cell")}><div style={((getCellContentLayout(column))) as CSSProperties} className={layoutClass("cell-content")}><span style={((getValueStyle(row, column, rowIndex))) as CSSProperties} className={layoutClass("cell-value")}>{layoutText((getCellValue(row, column.key)))}</span>{((column.unit)) ? (<span style={((getUnitStyle(column))) as CSSProperties} className={layoutClass("cell-unit")}>{layoutText((column.unit))}</span>) : (null)}</div></div>))}</div>))}</div></div></div></div>;
}
