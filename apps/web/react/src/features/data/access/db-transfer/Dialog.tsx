import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input, Select } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import type { DbSource } from '../../../../api/data-access';
import {
    exportDatabaseSources, importDatabaseSources, previewDatabaseSources,
    type SourceTransferPlan, type SourceTransferResult, type SourceTransferRow, type TransferStrategy,
} from '../../../../api/db-transfer';
import { assertActor } from '../../../organization/authority';
import { useAction } from '../../useResource';
import { DraftGuard } from '../DraftGuard';
import { downloadDatabaseSourceArchive, readDatabaseSourceArchive } from './archive';

const actions = { create: '新建', rename: '改名导入', overwrite: '覆盖', skip: '跳过' };

function useSourceTransfer() {
    const [actor] = useState(readToken), action = useAction();
    const run = <T,>(request: () => Promise<T>, complete: (value: T) => void) => {
        void action.run(async () => {
            assertActor(actor, Boolean(actor));
            const value = await request();
            assertActor(actor, Boolean(actor));
            return value;
        }, complete);
    };
    return { ...action, run };
}

export function ExportSourcesDialog({ sources, close }: { sources: DbSource[]; close: () => void }) {
    const transfer = useSourceTransfer(), [selected, setSelected] = useState<string[]>([]), [query, setQuery] = useState('');
    const [includeModels, setIncludeModels] = useState(true);
    const matches = query.trim().toLowerCase();
    const shown = sources.filter(source => (source.dbName + ' ' + source.dbCode).toLowerCase().includes(matches));
    const ids = sources.filter(source => selected.includes(source.id)).map(source => source.id);
    const select = (id: string, checked: boolean) => setSelected(before => checked ? [...before, id] : before.filter(value => value !== id));
    return <Dialog open onOpenChange={open => { if (!open && !transfer.busy) close(); }}>
        <DialogContent className="access-wide-dialog" title="导出数据库来源" description="ZIP 包包含连接配置。导入时需填写各来源的连接密码。">
            <div className="access-actions">
                <Input aria-label="搜索要导出的数据库来源" placeholder="按名称或编码搜索…" value={query} disabled={transfer.busy} onChange={event => setQuery(event.target.value)} />
                <Button size="sm" disabled={transfer.busy || !shown.length} onClick={() => setSelected(before => [...new Set([...before, ...shown.map(source => source.id)])])}>全选匹配项</Button>
            </div>
            {shown.length ? <div className="access-table-scroll"><table className="project-table">
                <thead><tr><th>选择</th><th>名称</th><th>编码</th><th>类型</th></tr></thead>
                <tbody>{shown.map(source => <tr key={source.id}>
                    <td><Checkbox aria-label={'导出来源 ' + source.dbName} checked={selected.includes(source.id)} disabled={transfer.busy} onCheckedChange={checked => select(source.id, checked === true)} /></td>
                    <td>{source.dbName}</td><td>{source.dbCode}</td><td>{source.dbType.toUpperCase()}</td>
                </tr>)}</tbody>
            </table></div> : <p className="muted">没有匹配的数据库来源。</p>}
            <label className="access-check-label"><Checkbox aria-label="包含模型和分组" checked={includeModels} disabled={transfer.busy} onCheckedChange={checked => setIncludeModels(checked === true)} />包含模型和分组</label>
            {transfer.error && <p role="alert" className="form-error">{transfer.error}</p>}
            <div className="dialog-actions"><span className="muted">已选择 {ids.length} 个来源</span>
                <Button disabled={transfer.busy} onClick={close}>关闭</Button>
                <Button variant="primary" loading={transfer.busy} disabled={!ids.length || transfer.busy}
                    onClick={() => transfer.run(() => exportDatabaseSources(ids, includeModels), downloadDatabaseSourceArchive)}>下载 ZIP</Button>
            </div>
            <DraftGuard dirty={false} busy={transfer.busy} />
        </DialogContent>
    </Dialog>;
}

function ModelsSummary({ row }: { row: SourceTransferRow }) {
    if (!row.models.length) return <span>{row.groupCount} 个分组</span>;
    return <details><summary>{row.groupCount} 个分组 · {row.models.length} 个模型</summary>
        <ul>{row.models.map(model => <li key={model.code}>{model.name} · {actions[model.action]}
            {model.targetCode !== model.code && ' · ' + model.targetCode}</li>)}</ul>
    </details>;
}

export function ImportSourcesDialog({ close }: { close: (sourceId?: string) => void }) {
    const transfer = useSourceTransfer(), [file, setFile] = useState<{ data: unknown } | null>(null);
    const [strategy, setStrategy] = useState<TransferStrategy>('SKIP'), [plan, setPlan] = useState<SourceTransferPlan | null>(null);
    const [passwords, setPasswords] = useState(() => new Map<string, string>()), [result, setResult] = useState<SourceTransferResult | null>(null);
    const actionable = plan?.rows.filter(row => row.action !== 'skip') || [];
    const ready = !transfer.busy && Boolean(plan && actionable.length && actionable.every(row => passwords.get(row.sourceRef)?.length));
    const load = (input: File) => {
        setFile(null); setPlan(null); setResult(null); setPasswords(new Map());
        transfer.run(async () => ({ data: await readDatabaseSourceArchive(input) }), setFile);
    };
    const apply = () => {
        if (!ready || !file || !plan) return;
        const credentials = actionable.map(row => ({ sourceRef: row.sourceRef, password: passwords.get(row.sourceRef)! }));
        transfer.run(() => importDatabaseSources(file.data, strategy, plan.fingerprint, credentials), receipt => {
            setResult(receipt); setPasswords(new Map());
        });
    };
    const dismiss = () => close(result?.imported[0]?.id);
    return <Dialog open onOpenChange={open => { if (!open && !transfer.busy) dismiss(); }}>
        <DialogContent className="access-wide-dialog" title="导入数据库来源" description="选择来源 ZIP，检查目标编码，然后填写连接密码。">
            {!result && <div className="access-form-grid">
                <FieldRow label="来源 ZIP"><Input type="file" aria-label="选择数据库来源 ZIP" accept=".zip,application/zip" disabled={transfer.busy}
                    onChange={event => { const input = event.target.files?.[0]; if (input) load(input); }} /></FieldRow>
                <FieldRow label="同编码处理"><Select label="数据库来源导入冲突策略" value={strategy} disabled={transfer.busy}
                    options={[{ value: 'SKIP', label: '跳过' }, { value: 'RENAME', label: '改名导入' }, { value: 'OVERWRITE', label: '覆盖当前账号的同编码来源' }]}
                    onValueChange={value => { setStrategy(value as TransferStrategy); setPlan(null); }} /></FieldRow>
                {file && <Button disabled={transfer.busy} onClick={() => transfer.run(() => previewDatabaseSources(file.data, strategy), setPlan)}>预检查配置</Button>}
            </div>}
            {plan && <div className="access-table-scroll"><table className="project-table">
                <thead><tr><th>来源</th><th>目标编码</th><th>处理</th><th>模型与分组</th>{!result && <th>连接密码</th>}</tr></thead>
                <tbody>{plan.rows.map(row => <tr key={row.sourceRef}>
                    <td>{row.dbName}<small className="access-code">{row.dbCode} · {row.dbType}</small></td>
                    <td>{row.targetCode}</td><td>{actions[row.action]}</td><td><ModelsSummary row={row} /></td>
                    {!result && <td>{row.action !== 'skip' && <Input type="password" autoComplete="new-password"
                        aria-label={row.dbName + '连接密码'} value={passwords.get(row.sourceRef) ?? ''} maxLength={255} disabled={transfer.busy}
                        onChange={event => { const value = event.target.value; setPasswords(before => new Map(before).set(row.sourceRef, value)); }} />}</td>}
                </tr>)}</tbody>
            </table></div>}
            {result && <p role="status">已导入 {result.imported.length} 个来源，跳过 {result.rows.length - result.imported.length} 个。</p>}
            {transfer.error && <p role="alert" className="form-error">{transfer.error}</p>}
            <div className="dialog-actions"><Button disabled={transfer.busy} onClick={dismiss}>{result?.imported.length ? '返回并选中来源' : '关闭'}</Button>
                {plan && !result && <Button variant="primary" loading={transfer.busy} disabled={!ready} onClick={apply}>导入配置</Button>}
            </div>
            <DraftGuard dirty={Boolean(file && !result)} busy={transfer.busy} />
        </DialogContent>
    </Dialog>;
}
