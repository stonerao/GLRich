import { collectFieldOptions, getRowsInfo, getValueByPath } from '@w3d/model';
import { Textarea } from '@w3d/ui';
import { transformJson } from './state.js';

export function TransformPreview({ title, value }: { title: string; value: unknown }) {
    const rows = getRowsInfo(value).rows as unknown[], columns = collectFieldOptions(rows).slice(0, 8).map((field: { value: string }) => field.value);
    const cell = (value: unknown) => value === null ? 'null' : value === undefined ? '—' : typeof value === 'object' ? transformJson(value) : String(value);
    return <section className="w3dr-transform-preview"><h4>{title}</h4>{rows.length && columns.length ? <><p className="w3dr-property-message">共 {rows.length} 行；最多显示 20 行、8 列。</p><div className="w3dr-transform-table-wrap"><table><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{rows.slice(0, 20).map((row, index) => <tr key={index}>{columns.map(column => { const text = cell(getValueByPath(row, column)); return <td key={column} title={text}>{text.length > 80 ? text.slice(0, 77) + '…' : text}</td>; })}</tr>)}</tbody></table></div></> : <Textarea aria-label={title} readOnly rows={6} value={transformJson(value)} />}<details><summary>{title} JSON</summary><Textarea aria-label={title + ' JSON'} readOnly rows={8} value={transformJson(value)} /></details></section>;
}
