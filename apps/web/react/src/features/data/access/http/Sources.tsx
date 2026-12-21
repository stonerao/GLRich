import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, EmptyState, FieldRow, Input, Spinner, Switch, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { deleteHttpSource, fetchHttpSourceDependencies, fetchHttpSources, saveHttpSource, type HttpSource } from '../../../../api/http-sources';
import { assertActor } from '../../../organization/authority';
import { useAction, useResource } from '../../useResource';
import { DraftGuard } from '../DraftGuard';
import { useDataPermissions } from '../permissions';
import { HttpAuthEditor } from './Auth';

type Guard = (dirty: boolean, busy: boolean) => void;
type InformationLimits = { nameMinLength: number; nameMaxLength: number; remarkMaxLength: number };
export function HttpSourceInformation({ source, writable, guard, saved, nameMinLength = 1, nameMaxLength = 100, remarkMaxLength }: { source?: HttpSource; writable: boolean; guard: Guard; saved: (id: string) => void; nameMinLength?: number; nameMaxLength?: number; remarkMaxLength?: number }) {
    const [form, setForm] = useState({ sourceName: source?.sourceName || '', remark: source?.remark || '', status: source?.status ?? 1 }), [initial] = useState(form), action = useAction(), dirty = JSON.stringify(form) !== JSON.stringify(initial), disabled = !writable || action.busy;
    const [actor] = useState(readToken), sourceName = form.sourceName.trim();
    useEffect(() => { guard(dirty, action.busy); return () => guard(false, false); }, [dirty, action.busy, guard]);
    const canSubmit = !disabled && sourceName.length >= nameMinLength && (!source || dirty);
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!canSubmit) return;
        const changed = Object.fromEntries(Object.entries({ ...form, sourceName }).filter(([key, value]) => !source || initial[key as keyof typeof initial] !== value));
        void action.run(async () => {
            assertActor(actor, writable);
            const result = await saveHttpSource(changed, source?.id);
            assertActor(actor, writable);
            return result;
        }, result => saved(result.id));
    };
    return <form onSubmit={submit}><FieldRow label="来源名称" required><Input aria-label="HTTP来源名称" value={form.sourceName} disabled={disabled} minLength={nameMinLength} maxLength={nameMaxLength} required onChange={event => setForm({ ...form, sourceName: event.target.value })} /></FieldRow><FieldRow label="备注"><Textarea aria-label="HTTP来源备注" disabled={disabled} value={form.remark} rows={3} maxLength={remarkMaxLength} onChange={event => setForm({ ...form, remark: event.target.value })} /></FieldRow>{source && <FieldRow label="启用来源"><Switch aria-label="启用HTTP来源" disabled={disabled} checked={form.status === 1} onCheckedChange={enabled => setForm({ ...form, status: enabled ? 1 : 0 })} /></FieldRow>}{action.error && <p role="alert" className="form-error">{action.error}</p>}<div className="dialog-actions"><Button type="submit" variant="primary" loading={action.busy} disabled={!canSubmit}>{source ? '保存来源信息' : '创建HTTP来源'}</Button></div></form>;
}

export function HttpSourcesDialog({ initialSourceId, close, informationLimits }: { initialSourceId?: string; close: () => void; informationLimits?: InformationLimits }) {
    const permissions = useDataPermissions(), resource = useResource('http-sources', fetchHttpSources), [selected, setSelected] = useState(initialSourceId || ''), [tab, setTab] = useState('info'), [work, setWork] = useState({ dirty: false, busy: false }), [pending, setPending] = useState<(() => void) | null>(null), [discardNext, setDiscardNext] = useState<(() => void) | null>(null), [removing, setRemoving] = useState(false), action = useAction();
    const guard = useCallback((dirty: boolean, busy: boolean) => setWork(before => before.dirty === dirty && before.busy === busy ? before : { dirty, busy }), []), source = resource.data?.find(item => item.id === selected), writable = permissions.canManage && (!source || permissions.owns(source.ownerId)), busy = work.busy || action.busy;
    const sourceLimits = informationLimits && source ? {
        nameMinLength: Math.min(informationLimits.nameMinLength, Math.max(1, source.sourceName.trim().length)),
        nameMaxLength: Math.max(informationLimits.nameMaxLength, source.sourceName.length),
        remarkMaxLength: Math.max(informationLimits.remarkMaxLength, (source.remark || '').length)
    } : informationLimits;
    const dependencies = useResource(selected, signal => fetchHttpSourceDependencies(selected, signal), Boolean(source));
    useEffect(() => { if (!selected && resource.data?.[0]) setSelected(resource.data[0].id); }, [selected, resource.data]);
    useEffect(() => { if (discardNext && !work.dirty && !work.busy) { setDiscardNext(null); discardNext(); } }, [discardNext, work.dirty, work.busy]);
    const request = (next: () => void) => { if (busy) return; if (work.dirty) setPending(() => next); else next(); }, choose = (id: string) => request(() => { setSelected(id); setTab('info'); });
    const saved = (id: string) => { guard(false, false); setSelected(id); resource.reload(); };
    return <><Dialog open onOpenChange={open => { if (!open) request(close); }}><DialogContent title="HTTP来源与认证" description="创建可复用来源，让多个HTTP接入共用认证配置。" className="access-wide-dialog"><div className="http-source-layout"><aside className="http-source-list"><div className="section-heading"><h3>HTTP来源</h3>{permissions.canManage && <Button size="sm" disabled={busy} onClick={() => choose('new')}>新建来源</Button>}</div>{resource.loading ? <Spinner label="读取HTTP来源" /> : resource.error ? <EmptyState title="来源读取失败" description={resource.error} action={<Button onClick={() => request(resource.reload)}>重试</Button>} /> : resource.data?.map(item => <Button key={item.id} variant={selected === item.id ? 'secondary' : 'ghost'} aria-pressed={selected === item.id} disabled={busy} onClick={() => choose(item.id)}>{item.sourceName}<small>{item.status === 1 ? '已启用' : '已停用'} · {item.authConfigured ? '已配置认证' : '无需认证'}</small></Button>)}</aside><section className="http-source-detail">
        {selected === 'new' ? <HttpSourceInformation key="new" writable={permissions.canManage} guard={guard} saved={saved} {...(informationLimits || {})} /> : source ? <><Tabs value={tab} onValueChange={next => request(() => setTab(next))}><TabsList aria-label="HTTP来源设置"><TabsTrigger value="info" disabled={busy}>来源信息</TabsTrigger><TabsTrigger value="auth" disabled={busy}>认证配置</TabsTrigger></TabsList><TabsContent value="info"><HttpSourceInformation key={source.id + source.updatedAt} source={source} writable={writable} guard={guard} saved={saved} {...(sourceLimits || {})} /><p className="muted">{dependencies.loading ? '读取引用…' : dependencies.error || '当前有 ' + (dependencies.data?.accesses ?? 0) + ' 个接入、' + (dependencies.data?.models ?? 0) + ' 个模型，以及 ' + ((dependencies.data?.groups ?? 0) + (dependencies.data?.modelGroups ?? 0)) + ' 个文件夹引用。'}</p>{writable && <Button variant="danger" disabled={busy || work.dirty || dependencies.loading || Boolean(dependencies.error) || Boolean(dependencies.data?.accesses || dependencies.data?.groups || dependencies.data?.models || dependencies.data?.modelGroups)} onClick={() => setRemoving(true)}>删除HTTP来源</Button>}</TabsContent><TabsContent value="auth"><HttpAuthEditor source={source} writable={writable} guard={guard} saved={() => resource.reload()} /></TabsContent></Tabs></> : <EmptyState title="选择或新建HTTP来源" description="现有未绑定来源的独立HTTP接入会继续使用原请求配置。" />}
        </section></div><div className="dialog-actions"><Button disabled={busy} onClick={() => request(resource.reload)}>刷新来源</Button><Button disabled={busy} onClick={() => request(close)}>关闭</Button></div></DialogContent></Dialog>
        {pending && <Dialog open onOpenChange={open => { if (!open) setPending(null); }}><DialogContent title="放弃未保存的来源配置？" description="继续编辑可保留当前修改。"><div className="dialog-actions"><Button onClick={() => setPending(null)}>继续编辑</Button><Button variant="danger" onClick={() => { setDiscardNext(() => pending); setPending(null); guard(false, false); }}>放弃并继续</Button></div></DialogContent></Dialog>}
        {removing && source && <Dialog open onOpenChange={open => { if (!open && !action.busy) setRemoving(false); }}><DialogContent title="删除HTTP来源" description="来源和认证配置会被移除。"><p>确认删除「{source.sourceName}」？</p>{action.error && <p role="alert" className="form-error">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={() => setRemoving(false)}>取消</Button><Button variant="danger" disabled={action.busy} onClick={() => { void action.run(() => deleteHttpSource(source.id), () => { setRemoving(false); setSelected(''); resource.reload(); }); }}>确认删除来源</Button></div></DialogContent></Dialog>}
        <DraftGuard dirty={work.dirty} busy={busy} />
    </>;
}
