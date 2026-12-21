import { useState } from 'react';
import { Button, Checkbox, CommitTextField, Select } from '@w3d/ui';
import type { FileColumn, FileTable, ParsedSheet } from '../../../../api/data-access';
import { FileColumnOptions } from './ColumnOptions';

export interface UpdateSheet extends ParsedSheet { included: boolean; tableName: string; dropColumns: string[]; changeColumnTypes: string[]; columns: (FileColumn & { included: boolean })[] }
function inheritType(column: FileColumn, existing?: FileColumn) {
    return existing ? { ...column, dataType: existing.dataType, maxLength: existing.maxLength, precision: existing.precision, scale: existing.scale } : column;
}
function matchColumn(column: FileColumn, table?: FileTable) {
    const named = table?.columns.filter(field => field.originalColumnName === column.originalColumnName) || [];
    return named.length === 1 ? named[0] : table?.columns.find(field => field.dbColumnName === column.dbColumnName);
}
function mapColumn(column: FileColumn, target?: FileTable) {
    const existing = matchColumn(column, target);
    return { ...inheritType(column, existing), dbColumnName: existing?.dbColumnName || column.dbColumnName, included: true };
}
export function matchedSheets(sheets: ParsedSheet[], tables: FileTable[]): UpdateSheet[] {
    return sheets.map(sheet => { const target = tables.find(table => table.sheetName === sheet.originalName) || (tables.length === 1 && sheets.length === 1 ? tables[0] : undefined);
        return { ...sheet, included: Boolean(target), tableName: target?.tableName || '', dropColumns: [], changeColumnTypes: [], columns: sheet.columns.map(column => mapColumn(column, target)) };
    });
}
export function UpdateMapping({ sheets, tables, change, disabled, adapt }: { sheets: UpdateSheet[]; tables: FileTable[]; change: (sheets: UpdateSheet[]) => void; disabled: boolean; adapt: boolean }) {
    const [active, setActive] = useState(sheets[0]?.sheetIndex), current = sheets.find(sheet => sheet.sheetIndex === active);
    const patch = (index: number, value: Partial<UpdateSheet>) => change(sheets.map(sheet => sheet.sheetIndex === index ? { ...sheet, ...value } : sheet));
    return <section className="access-section"><div className="access-sheet-tabs" role="group" aria-label="更新工作表">{sheets.map(sheet => <div className="access-sheet-choice" key={sheet.sheetIndex}><Checkbox aria-label={'更新工作表 ' + sheet.originalName} checked={sheet.included} disabled={disabled} onCheckedChange={value => patch(sheet.sheetIndex, { included: value === true })} /><Button size="sm" disabled={disabled} variant={active === sheet.sheetIndex ? 'secondary' : 'ghost'} onClick={() => setActive(sheet.sheetIndex)}>{sheet.originalName}<small>{sheet.totalRows} 行</small></Button></div>)}</div>
        {current && <><div className="section-heading"><h3>{current.originalName}</h3><Select label="更新目标工作表" value={current.tableName} placeholder="选择目标工作表" disabled={disabled} options={tables.map(table => ({ value: table.tableName, label: table.sheetName + ' · ' + table.rowCount + ' 行' }))} onValueChange={tableName => { const target = tables.find(table => table.tableName === tableName); patch(current.sheetIndex, { tableName, included: true, dropColumns: [], changeColumnTypes: [], columns: current.columns.map(column => mapColumn(column, target)) }); }} /></div>
            <div className="access-table-scroll"><table className="project-table"><thead><tr><th>导入</th><th>文件字段</th><th>目标字段</th><th>目标类型</th></tr></thead><tbody>{current.columns.map((column, index) => { const edit = (value: Partial<typeof column>) => patch(current.sheetIndex, { columns: current.columns.map((item, i) => i === index ? { ...item, ...value } : item) }), target = tables.find(table => table.tableName === current.tableName), existing = target?.columns.find(field => field.dbColumnName === column.dbColumnName);
                const typeEdit = (value: Partial<typeof column>) => patch(current.sheetIndex, { columns: current.columns.map((item, i) => i === index ? { ...item, ...value } : item), changeColumnTypes: existing ? [...new Set([...current.changeColumnTypes, column.dbColumnName])] : current.changeColumnTypes });
                return <tr key={index}><td><Checkbox aria-label={'更新导入字段 ' + column.originalColumnName} checked={column.included} disabled={disabled} onCheckedChange={included => { edit({ included: included === true }); if (included === true && current.dropColumns.includes(column.dbColumnName)) patch(current.sheetIndex, { columns: current.columns.map((item, i) => i === index ? { ...item, included: true } : item), dropColumns: current.dropColumns.filter(name => name !== column.dbColumnName) }); }} /></td><td>{column.originalColumnName}</td><td><CommitTextField label={'更新目标字段 ' + column.originalColumnName} value={column.dbColumnName} disabled={disabled} onValueCommit={dbColumnName => { const next = inheritType({ ...column, dbColumnName }, target?.columns.find(field => field.dbColumnName === dbColumnName)); patch(current.sheetIndex, { columns: current.columns.map((item, i) => i === index ? { ...next, included: column.included } : item), dropColumns: current.dropColumns.filter(name => name !== dbColumnName), changeColumnTypes: current.changeColumnTypes.filter(name => name !== column.dbColumnName && name !== dbColumnName) }); }} /><small className="muted">{existing ? '现有类型 ' + existing.dataType : '新字段'}</small></td><td><Select label={'更新目标类型 ' + column.originalColumnName} value={existing && (!adapt || !current.changeColumnTypes.includes(column.dbColumnName)) ? existing.dataType : column.dataType} disabled={disabled || Boolean(existing && !adapt)} options={['VARCHAR', 'TEXT', 'INT', 'BIGINT', 'DECIMAL', 'DATE', 'DATETIME'].map(value => ({ value, label: value }))} onValueChange={dataType => typeEdit({ dataType })} /><FileColumnOptions column={existing && (!adapt || !current.changeColumnTypes.includes(column.dbColumnName)) ? existing : column} disabled={disabled || Boolean(existing && !adapt)} change={typeEdit} /></td></tr>;
            })}</tbody></table></div><details className="access-section"><summary>文件预览 · 前 {current.previewData.length} 行</summary><div className="access-table-scroll"><table className="project-table"><thead><tr>{current.columns.map(column => <th key={column.columnIndex}>{column.originalColumnName}</th>)}</tr></thead><tbody>{current.previewData.map((row, index) => <tr key={index}>{current.columns.map(column => <td key={column.columnIndex}>{row[column.columnIndex] === null || row[column.columnIndex] === undefined ? '—' : String(row[column.columnIndex])}</td>)}</tr>)}</tbody></table></div></details></>}
        {current && adapt && tables.find(table => table.tableName === current.tableName) && <SchemaFields sheet={current} table={tables.find(table => table.tableName === current.tableName)!} disabled={disabled} change={dropColumns => patch(current.sheetIndex, { dropColumns })} />}
    </section>;
}

function SchemaFields({ sheet, table, disabled, change }: { sheet: UpdateSheet; table: FileTable; disabled: boolean; change: (names: string[]) => void }) {
    return <fieldset className="access-section file-schema-fields"><legend>现有字段保留与删除</legend><p className="muted">未映射字段默认保留；勾选后才会删除。结构变更会影响使用这些字段的模型与接入，请核对预检查。</p><div className="access-form-grid">{table.columns.map(column => {
        const mapped = sheet.columns.some(input => input.included && input.dbColumnName === column.dbColumnName), checked = sheet.dropColumns.includes(column.dbColumnName);
        return <label key={column.dbColumnName} className="access-sheet-choice"><Checkbox aria-label={'删除现有字段 ' + column.dbColumnName} checked={checked} disabled={disabled || mapped} onCheckedChange={value => change(value === true ? [...sheet.dropColumns, column.dbColumnName] : sheet.dropColumns.filter(name => name !== column.dbColumnName))} /><span>{column.dbColumnName} · {column.dataType}<small className="muted">{mapped ? '已映射，将保留' : checked ? '将删除' : '未映射，将保留'}{table.primaryKey === column.dbColumnName ? ' · 业务主键（仅覆盖时可删除）' : ''}</small></span></label>;
    })}</div></fieldset>;
}
