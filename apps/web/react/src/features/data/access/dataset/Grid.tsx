import { useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, Dialog, DialogContent, EmptyState, Textarea } from '@w3d/ui';
import { JsonTree } from './JsonTree';
import { applyTablePaste, pageSize, sameValue, typedCell } from './values';

export function DatasetPager({ page, total, setPage }: { page: number; total: number; setPage: (page: number) => void }) {
    const pages = Math.max(1, Math.ceil(total / pageSize));
    if (pages <= 1) return null;
    return <div className="project-pagination">
        <span>第 {page} / {pages} 页 · {total} 行</span>
        <div>
            <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>上一页</Button>
            <Button size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>下一页</Button>
        </div>
    </div>;
}

export function DatasetGrid({ rows, sourceRows, fields, primaryKey, origins, disabled, change }: {
    rows: DataRecord[]; sourceRows: DataRecord[]; fields: string[]; primaryKey: string; disabled?: boolean;
    origins: Map<string, string[]>;
    change: (rows: DataRecord[]) => void;
}) {
    const [page, setPage] = useState(1), [pasteOpen, setPasteOpen] = useState(false), [error, setError] = useState('');
    const [complex, setComplex] = useState<{ index: number; field: string }>();
    const activePage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
    const base = new Map(sourceRows.map(row => [row[primaryKey], row]));
    const visible = new Set(rows.map(row => row[primaryKey]));
    const removed = sourceRows.filter(row => !visible.has(row[primaryKey]));
    const examples = new Map(fields.map(field => [field, rows.find(row => row[field] != null)?.[field]]));
    const offset = (activePage - 1) * pageSize;
    const origin = (field: string) => {
        const matches = origins.get(field) ?? [...origins].find(([name]) => name.endsWith('.') && field.startsWith(name))?.[1];
        return matches?.length ? (matches.length === 1 ? '来源 ' : '候选来源 ') + matches.join('、') : undefined;
    };
    const setCell = (index: number, field: string, value: unknown) => {
        setError('');
        change(rows.map((row, at) => {
            if (at !== index) return row;
            const next = { ...row, [field]: value };
            if (value === undefined) delete next[field];
            return next;
        }));
    };
    return <>
        <div className="access-actions access-dataset-grid-toolbar">
            <Button size="sm" disabled={disabled} onClick={() => {
                change([...rows, Object.fromEntries(fields.map(name => [name, null]))]);
                setPage(Math.ceil((rows.length + 1) / pageSize));
            }}>新增行</Button>
            <Button size="sm" disabled={disabled} onClick={() => setPasteOpen(true)}>粘贴表格</Button>
            {removed.length > 0 && <Button size="sm" disabled={disabled}
                onClick={() => change([...rows, ...removed])}>恢复已移除的 {removed.length} 行</Button>}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!rows.length ? <EmptyState title="当前没有记录" /> : <div className="access-table-scroll">
            <table className="project-table access-dataset-grid">
                <thead><tr>{fields.map(field => <th key={field} title={origin(field)}>
                    {field}{field === primaryKey && <small className="access-code">主键</small>}
                </th>)}<th>行操作</th></tr></thead>
                <tbody>{rows.slice(offset, offset + pageSize).map((row, i) => {
                    const index = offset + i;
                    const original = base.get(row[primaryKey]);
                    return <tr key={index}>
                        {fields.map(field => {
                            const value = row[field];
                            const edited = original && !sameValue(original[field], value);
                            const locked = disabled || (field === primaryKey && Boolean(original));
                            const label = '第 ' + (index + 1) + ' 行 ' + field;
                            return <td key={field} title={original ? origin(field) : '手工添加'}>
                                {value && typeof value === 'object' ? <Button size="sm" variant="ghost" disabled={disabled}
                                    onClick={() => setComplex({ index, field })}>{Array.isArray(value) ? '编辑数组' : '编辑对象'}</Button>
                                    : <CommitTextField label={label} value={value} disabled={locked} onValueCommit={text => {
                                        try { setCell(index, field, typedCell(text, value ?? examples.get(field))); }
                                        catch (reason) { setError(label + ' ' + (reason instanceof Error ? reason.message : '值无效')); }
                                    }} />}
                                {edited && <div className="access-dataset-cell-meta">
                                    <span className="access-code">人工修改</span>
                                    <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setCell(index, field, original[field])}>恢复来源值</Button>
                                </div>}
                            </td>;
                        })}
                        <td>
                            {!original && <small className="access-code">手工添加</small>}
                            <Button size="sm" variant="ghost" disabled={disabled}
                                aria-label={'移除第 ' + (index + 1) + ' 行'}
                                onClick={() => change(rows.filter((_, at) => at !== index))}>移除行</Button>
                        </td>
                    </tr>;
                })}</tbody>
            </table>
        </div>}
        <DatasetPager page={activePage} total={rows.length} setPage={setPage} />
        {pasteOpen && <PasteDialog close={() => setPasteOpen(false)}
            apply={text => change(applyTablePaste(text, rows, fields, primaryKey))} />}
        {complex && <Dialog open onOpenChange={open => { if (!open) setComplex(undefined); }}>
            <DialogContent title={complex.field} description="编辑所选单元格的 JSON 值。" className="access-wide-dialog">
                <JsonTree name={complex.field} value={rows[complex.index]?.[complex.field]} disabled={disabled}
                    change={value => setCell(complex.index, complex.field, value)} />
            </DialogContent>
        </Dialog>}
    </>;
}

function PasteDialog({ close, apply }: { close: () => void; apply: (text: string) => void }) {
    const [text, setText] = useState(''), [error, setError] = useState('');
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title="粘贴表格" description="从电子表格复制带表头的区域。主键相同的行会更新，其余会新增。">
            <Textarea aria-label="粘贴带表头的表格" rows={8} value={text} onChange={event => setText(event.target.value)} />
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="dialog-actions">
                <Button variant="ghost" onClick={close}>取消</Button>
                <Button variant="primary" disabled={!text.trim()} onClick={() => {
                    try { apply(text); close(); }
                    catch (reason) { setError(reason instanceof Error ? reason.message : '表格内容无效'); }
                }}>应用到草稿</Button>
            </div>
        </DialogContent>
    </Dialog>;
}
