import { useState, type KeyboardEvent } from 'react';
import { columnLetter, type DataTable } from './model';

export function DistributorTable({ table, maxRows, active, choose }: { table: DataTable; maxRows: number; active: boolean; choose: (row: number, column: number) => void }) {
    const [focus, setFocus] = useState('0:0'), rows = table.rows.slice(0, maxRows), [focusRow, focusColumn] = focus.split(':').map(Number), validFocus = focusRow < rows.length && focusColumn < table.columns.length;
    const move = (event: KeyboardEvent<HTMLButtonElement>, row: number, column: number) => {
        const delta = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -column], End: [0, table.columns.length - 1 - column] }[event.key];
        if (!delta) return; event.preventDefault();
        const nextRow = Math.max(0, Math.min(rows.length - 1, row + delta[0])), nextColumn = Math.max(0, Math.min(table.columns.length - 1, column + delta[1]));
        const key = nextRow + ':' + nextColumn; setFocus(key); event.currentTarget.closest('table')?.querySelector<HTMLButtonElement>('[data-cell="' + key + '"]')?.focus();
    };
    return <div className="distributor-table-scroll"><table className="distributor-table" aria-label="数据源单元格预览"><thead><tr><th scope="col">行</th>{table.columns.map((column, index) => <th key={column} scope="col"><strong>{columnLetter(index)}</strong><span>{column}</span></th>)}</tr></thead><tbody>{rows.map((row, r) => <tr key={r}><th scope="row">{r}</th>{table.columns.map((column, c) => {
        const value = row[column], text = value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value), key = r + ':' + c;
        return <td key={column}><button type="button" data-cell={key} aria-label={columnLetter(c) + r + ' · ' + text} title={value === null ? 'null' : text} tabIndex={focus === key || !validFocus && key === '0:0' ? 0 : -1} onFocus={() => setFocus(key)} onKeyDown={event => move(event, r, c)} onClick={() => { if (active) choose(r, c); }}>{text || '空文本'}</button></td>;
    })}</tr>)}</tbody></table>{!rows.length && <p className="muted">暂无数据。远程来源可点击“读取数据预览”。</p>}</div>;
}
