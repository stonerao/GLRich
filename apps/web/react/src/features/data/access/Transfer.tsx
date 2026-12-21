import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, Checkbox, Dialog, DialogContent, Input, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { exportAccesses, importAccesses, type AccessDefinition, type AccessScope, type TransferPreview } from '../../../api/data-access';
import { assertActor } from '../../organization/authority';
import { useAction } from '../useResource';
import { DraftGuard } from './DraftGuard';

const actionLabels = { create: '新建', overwrite: '覆盖', skip: '跳过', invalid: '无效' };

function toggle<T>(selected: Set<T>, value: T, checked: boolean) {
    const next = new Set(selected);
    if (checked) next.add(value);
    else next.delete(value);
    return next;
}

function canImport(row: TransferPreview['rows'][number]) {
    return row.action === 'create' || row.action === 'overwrite';
}

function download(payload: DataRecord) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'data-access-export.json';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TransferDialog({ scope, accesses, close, changed }: {
    scope: AccessScope; accesses: AccessDefinition[]; close: () => void; changed: () => void;
}) {
    const action = useAction(), [actor] = useState(readToken);
    const [query, setQuery] = useState(''), [exportSelection, setExportSelection] = useState(() => new Set<string>());
    const [includeDependencies, setIncludeDependencies] = useState(true);
    const [items, setItems] = useState<DataRecord[] | null>(null), [fileName, setFileName] = useState('');
    const [overwrite, setOverwrite] = useState(false), [preview, setPreview] = useState<TransferPreview | null>(null);
    const [importSelection, setImportSelection] = useState(() => new Set<number>());
    const exportable = accesses.filter((item): item is AccessDefinition & { id: string } => Boolean(item.id));
    const selectedIds = exportable.filter(item => exportSelection.has(item.id)).map(item => item.id);
    const search = query.trim().toLowerCase();
    const matchingExport = exportable.filter(item => (item.accessName + ' ' + item.accessCode).toLowerCase().includes(search));
    const run = <T,>(request: () => Promise<T>, complete: (data: T) => void) => {
        void action.run(async () => {
            assertActor(actor, Boolean(actor));
            const data = await request();
            assertActor(actor, Boolean(actor));
            return data;
        }, complete);
    };
    const load = (file: File) => {
        setItems(null);
        setPreview(null);
        setImportSelection(new Set());
        setFileName(file.name);
        run(async () => {
            const value: unknown = JSON.parse(await file.text()), rows = Array.isArray(value) ? value : record(value).items;
            if (!Array.isArray(rows) || rows.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
                throw Error('文件应包含接入配置 items 数组');
            }
            return rows as DataRecord[];
        }, setItems);
    };
    const inspect = () => {
        if (!items?.length) return;
        run(async () => {
            const result = await importAccesses(scope, items, overwrite, true);
            if (!result.dryRun || result.rows.length !== items.length) throw Error('预检查回执与当前配置不一致，请重新检查');
            return result;
        }, result => {
            setPreview(result);
            setImportSelection(new Set(result.rows.flatMap((row, index) => canImport(row) ? [index] : [])));
        });
    };
    const apply = () => {
        if (!preview?.dryRun || !items) return;
        const selected = items.filter((_, index) => importSelection.has(index) && canImport(preview.rows[index]));
        if (!selected.length) return;
        run(() => importAccesses(scope, selected, overwrite, false), result => { setPreview(result); changed(); });
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
        <DialogContent title="接入配置导入 / 导出" description="在当前来源内选择要导出的接入，或预检查并导入配置。" className="access-wide-dialog">
            <section className="access-section" aria-labelledby="access-export-heading">
                <h2 id="access-export-heading">导出当前来源</h2>
                <div className="access-actions">
                    <Input aria-label="搜索可导出的接入" value={query} disabled={action.busy} placeholder="搜索接入名称或编码…" onChange={event => setQuery(event.target.value)} />
                    <Button size="sm" disabled={action.busy || !matchingExport.length} onClick={() => setExportSelection(current => new Set([...current, ...matchingExport.map(item => item.id)]))}>全选匹配项</Button>
                    <Button size="sm" disabled={action.busy || !selectedIds.length} onClick={() => setExportSelection(new Set())}>清空导出选择</Button>
                </div>
                {matchingExport.length ? <div className="access-table-scroll"><table className="project-table">
                    <thead><tr><th>选择</th><th>名称</th><th>编码</th></tr></thead>
                    <tbody>{matchingExport.map(item => <tr key={item.id}>
                        <td><Checkbox aria-label={'导出 ' + item.accessName} checked={exportSelection.has(item.id)} disabled={action.busy} onCheckedChange={value => setExportSelection(current => toggle(current, item.id, value === true))} /></td>
                        <td>{item.accessName}</td><td>{item.accessCode}</td>
                    </tr>)}</tbody>
                </table></div> : <p className="muted">没有匹配的接入。</p>}
                <div className="access-actions">
                    <span className="muted">已选择 {selectedIds.length} 项</span>
                    {scope.sourceType !== 'http' && <label className="access-check-label"><Checkbox aria-label="附带脱敏来源信息" checked={includeDependencies} disabled={action.busy} onCheckedChange={value => setIncludeDependencies(value === true)} />附带脱敏来源信息</label>}
                    <Button disabled={action.busy || !selectedIds.length} onClick={() => run(() => exportAccesses(scope, selectedIds, includeDependencies), download)}>下载 JSON 配置</Button>
                </div>
            </section>
            <section className="access-section" aria-labelledby="access-import-heading">
                <h2 id="access-import-heading">导入到当前来源</h2>
                <Input aria-label="选择接入配置 JSON" type="file" accept=".json,application/json" disabled={action.busy} onChange={event => { const file = event.target.files?.[0]; if (file) load(file); }} />
                <label className="access-check-label"><Checkbox aria-label="覆盖同编码接入" checked={overwrite} disabled={action.busy} onCheckedChange={value => { setOverwrite(value === true); setPreview(null); setImportSelection(new Set()); }} />覆盖同编码接入</label>
                <div className="access-actions">
                    <span className="muted">{fileName}{items ? ' · ' + items.length + ' 项' : ''}</span>
                    <Button disabled={action.busy || !items?.length} onClick={inspect}>{action.busy && <Spinner />}执行预检查</Button>
                </div>
                {preview && <>
                    <p role="status">{preview.dryRun ? '预检查' : '导入结果'} · 新建 {preview.summary.create} / 覆盖 {preview.summary.overwrite} / 跳过 {preview.summary.skip} / 无效 {preview.summary.invalid}</p>
                    <div className="access-table-scroll"><table className="project-table">
                        <thead><tr>{preview.dryRun && <th>选择</th>}<th>接入编码</th><th>名称</th><th>处理</th><th>原因</th></tr></thead>
                        <tbody>{preview.rows.map((row, index) => <tr key={index}>
                            {preview.dryRun && <td>{canImport(row) && <Checkbox aria-label={'导入 ' + row.accessName} checked={importSelection.has(index)} disabled={action.busy} onCheckedChange={value => setImportSelection(current => toggle(current, index, value === true))} />}</td>}
                            <td>{row.accessCode}</td><td>{row.accessName}</td><td>{actionLabels[row.action]}</td><td>{row.reason}</td>
                        </tr>)}</tbody>
                    </table></div>
                    {preview.dryRun && <div className="dialog-actions"><Button variant="primary" disabled={action.busy || !importSelection.size} onClick={apply}>导入选中项{overwrite ? '并覆盖同编码配置' : ''}</Button></div>}
                </>}
            </section>
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>关闭</Button></div>
            <DraftGuard dirty={Boolean(items && preview?.dryRun !== false)} busy={action.busy} />
        </DialogContent>
    </Dialog>;
}
