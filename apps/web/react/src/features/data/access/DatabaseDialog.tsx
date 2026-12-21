import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FieldRow, FormField, Input, Select, Spinner, Switch, Textarea } from '@w3d/ui';
import { databaseTypes, saveDatabase, testDatabase, type DbDefinition, type DbSource } from '../../../api/data-access';
import { useAction } from '../useResource';
import { DraftGuard } from './DraftGuard';

export function DatabaseDialog({ source, close, saved }: { source?: DbSource; close: () => void; saved: (source: DbSource) => void }) {
    const [form, setForm] = useState<DbDefinition>(() => source ? { dbName: source.dbName, dbType: source.dbType, host: source.host, port: source.port, username: source.username, database: source.database, remark: source.remark || '', password: '', status: source.status } :
        { dbCode: '', dbName: '', dbType: 'mysql', host: '', port: 3306, username: '', password: '', database: '', remark: '' });
    const [baseline] = useState(() => JSON.stringify(form)), action = useAction(), [test, setTest] = useState('');
    const dirty = baseline !== JSON.stringify(form), change = (patch: Partial<DbDefinition>) => { setForm(before => ({ ...before, ...patch })); setTest(''); action.setError(''); };
    const submit = (event: FormEvent) => { event.preventDefault(); const data = { ...form }; if (source && !data.password) delete data.password;
        void action.run(() => saveDatabase(data, source?.id), saved); };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={source ? '编辑数据库连接' : '新建数据库连接'} description="配置连接后，在接入定义中选择表或使用 SQL。" className="access-database-dialog">
        <form onSubmit={submit}><div className="access-form-grid">
            <FormField label="连接名称">{props => <Input {...props} aria-label="连接名称" value={form.dbName} required maxLength={100} disabled={action.busy} onChange={event => change({ dbName: event.target.value })} />}</FormField>
            <FormField label="连接编码">{props => <Input {...props} aria-label="连接编码" value={source?.dbCode || form.dbCode || ''} required maxLength={100} disabled={Boolean(source) || action.busy} onChange={event => change({ dbCode: event.target.value })} />}</FormField>
            <FormField label="数据库类型">{props => <Select {...props} label="数据库类型" disabled={action.busy} value={form.dbType} options={databaseTypes.map(([value, label]) => ({ value, label }))} onValueChange={dbType => change({ dbType, port: databaseTypes.find(([type]) => type === dbType)![2] })} />}</FormField>
            <FormField label="数据库名">{props => <Input {...props} aria-label="数据库名" required maxLength={100} value={form.database} disabled={action.busy} onChange={event => change({ database: event.target.value })} />}</FormField>
            <FormField label="主机">{props => <Input {...props} aria-label="数据库主机" required maxLength={255} value={form.host} disabled={action.busy} onChange={event => change({ host: event.target.value })} />}</FormField>
            <FormField label="端口">{props => <Input {...props} aria-label="数据库端口" type="number" required min={1} max={65535} value={form.port} disabled={action.busy} onChange={event => change({ port: Number(event.target.value) })} />}</FormField>
            <FormField label="用户名">{props => <Input {...props} aria-label="数据库用户名" required maxLength={100} value={form.username} autoComplete="off" disabled={action.busy} onChange={event => change({ username: event.target.value })} />}</FormField>
            <FormField label={source ? '新密码（留空保留）' : '密码'}>{props => <Input {...props} aria-label="数据库密码" type="password" required={!source} maxLength={255} value={form.password} autoComplete="new-password" disabled={action.busy} onChange={event => change({ password: event.target.value })} />}</FormField>
        </div>{source && <FieldRow label="启用连接"><Switch aria-label="启用数据库连接" checked={form.status === 1} disabled={action.busy} onCheckedChange={enabled => change({ status: enabled ? 1 : 0 })} /></FieldRow>}<FormField label="备注">{props => <Textarea {...props} value={form.remark} rows={2} disabled={action.busy} onChange={event => change({ remark: event.target.value })} />}</FormField>
            {test && <p role="status">{test}</p>}{action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button><Button disabled={action.busy || !form.host || !form.database || !form.username || (!form.password && !source?.passwordConfigured)} onClick={() => { void action.run(() => testDatabase(form, source?.id), result => setTest(result.message)); }}>测试连接</Button><Button type="submit" variant="primary" disabled={action.busy}>{action.busy && <Spinner />}保存连接</Button></div>
        </form><DraftGuard dirty={dirty} busy={action.busy} />
    </DialogContent></Dialog>;
}
