import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { Button, Checkbox, Dialog, DialogContent, EmptyState, FormField, IconButton, SearchSelect, Select, Spinner, Textarea } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { addSourceShare, fetchSourceShares, fetchSourceShareTargets, removeSourceShare, setSourceShareStatus, type SourceShareKind, type SourceShareTargetType } from '../../../../api/source-shares';
import { useAction, useResource } from '../../useResource';
import './shares.css';

export function SourceShares({ kind, source, actor, close }: { kind: SourceShareKind; source: { id: string; name: string }; actor: { id: string } | null; close: () => void }) {
    const [type, setType] = useState<SourceShareTargetType>('USER'), [targetIds, setTargetIds] = useState<string[]>([]), [remark, setRemark] = useState('');
    const [selected, setSelected] = useState<string[]>([]), [removing, setRemoving] = useState<string[] | null>(null);
    const action = useAction(), token = readToken(), alive = useRef(false);
    useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
    const resource = useResource(kind + ':' + source.id, async signal => {
        const ownedToken = readToken(), [shares, targets] = await Promise.all([fetchSourceShares(kind, source.id, signal), fetchSourceShareTargets(kind, source.id, signal)]);
        if (readToken() !== ownedToken) throw Error('登录状态已变化，请重新读取分享列表');
        return { token: ownedToken, shares, targets };
    }, Boolean(actor?.id && token), actor || undefined);
    const stale = Boolean(resource.data && resource.data.token !== token), data = stale ? null : resource.data;
    const shares = data?.shares || [];
    const targets = type === 'USER' ? data?.targets.users || [] : data?.targets.roles || [];
    const available = targets.filter(target => !shares.some(share => share.targetType === type && share.targetId === target.id));
    const options = available.filter(target => !targetIds.includes(target.id))
        .map(target => ({ value: target.id, label: target.name + (target.detail && target.detail !== target.name ? ' · ' + target.detail : '') }));
    const chosen = available.filter(target => targetIds.includes(target.id));
    const selectedShares = shares.filter(share => selected.includes(share.id));
    const pendingRemoval = shares.filter(share => removing?.includes(share.id));
    const current = () => Boolean(alive.current && actor?.id && data && data.token === readToken());
    const assertCurrent = () => {
        if (!current()) throw Error('登录状态已变化，请重新读取分享列表');
    };
    const refreshAfter = async <T,>(request: () => Promise<T>) => {
        assertCurrent();
        try {
            const result = await request();
            assertCurrent();
            return result;
        } finally { if (current()) resource.reload(); }
    };
    const perform = (request: () => Promise<unknown>) => { void action.run(() => refreshAfter(request)); };
    const batch = (ids: readonly string[], request: (id: string) => Promise<unknown>, applyCompleted: (ids: string[]) => void) => {
        void action.run(() => refreshAfter(async () => {
            const completed: string[] = [];
            try {
                for (const id of ids) {
                    assertCurrent();
                    await request(id);
                    assertCurrent();
                    completed.push(id);
                }
            } catch (reason) {
                if (!completed.length) throw reason;
                throw Error('已完成 ' + completed.length + ' 项，后续操作暂停。' + (reason instanceof Error ? reason.message : '请核对分享列表'));
            } finally { if (current() && completed.length) applyCompleted(completed); }
        }));
    };
    const without = (items: string[], ids: string[]) => items.filter(id => !ids.includes(id));
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!chosen.length) return;
        batch(chosen.map(item => item.id), targetId => addSourceShare(kind, source.id, { targetType: type, targetId, remark }), completed => {
            setTargetIds(previous => without(previous, completed));
            if (completed.length === chosen.length) setRemark('');
        });
    };
    const remove = () => batch(pendingRemoval.map(share => share.id), id => removeSourceShare(kind, source.id, id), completed => {
        setSelected(previous => without(previous, completed));
        setRemoving(previous => completed.length === pendingRemoval.length ? null : without(previous || [], completed));
    });
    const descriptions: Record<SourceShareKind, { title: string; text: string }> = {
        db: { title: '数据库来源分享', text: '被分享者可用此连接权限创建并分享数据模型；不返回连接密码，也不能修改连接。' },
        file: { title: '文件来源分享', text: '被分享者可读取此文件来源并创建、分享数据模型，不能管理来源。' },
        access: { title: '数据接入分享', text: '被分享者可执行已保存的接入，并可创建、分享数据模型，不能修改定义或读取认证配置。SQL 按读取语句规则校验，数据库函数的效果取决于来源权限；HTTP 请求须固定主机，并按配置的方法执行。请确认接入及其输出适合分享。' }
    };
    return <><Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={descriptions[kind].title} description={source.name + ' · ' + descriptions[kind].text} className="database-shares-dialog">
        {resource.loading ? <Spinner label="读取分享列表" /> : resource.error || stale || !actor?.id || !token ? <EmptyState title="分享列表读取失败" description={resource.error || '登录状态已变化，请重新读取分享列表'} action={<Button disabled={action.busy || !actor?.id || !token} onClick={resource.reload}>重试</Button>} /> : data && <>
            <section aria-label="已有分享"><h3>已有分享</h3>{!shares.length ? <p className="muted">尚未分享给其他用户或角色。</p> : <>
                <div className="database-shares-selection">
                    <label className="database-shares-selection"><Checkbox aria-label="全选分享记录" disabled={action.busy}
                        checked={selectedShares.length === shares.length ? true : selectedShares.length ? 'indeterminate' : false}
                        onCheckedChange={checked => setSelected(checked === true ? shares.map(share => share.id) : [])} />全选</label>
                    <Button size="sm" variant="ghost" disabled={action.busy || !selectedShares.length} onClick={() => { action.setError(''); setRemoving(selectedShares.map(share => share.id)); }}>
                        批量移除{selectedShares.length ? '（' + selectedShares.length + '）' : ''}
                    </Button>
                </div>
                <ul className="database-shares-list">{shares.map(share => <li key={share.id}>
                <Checkbox aria-label={'选择分享 ' + share.targetName} disabled={action.busy} checked={selected.includes(share.id)}
                    onCheckedChange={checked => setSelected(items => checked === true ? [...items, share.id] : without(items, [share.id]))} />
                <div><strong>{share.targetName}</strong><small>{share.targetType === 'USER' ? '用户' : '角色'} · {share.status === 1 ? '已启用' : '已停用'}{share.targetStatus !== 1 ? ' · 目标不可用' : ''}</small>{share.remark && <small>{share.remark}</small>}</div>
                <Button size="sm" variant="ghost" disabled={action.busy} onClick={() => perform(() => setSourceShareStatus(kind, source.id, share.id, share.status === 1 ? 0 : 1))}>{share.status === 1 ? '停用' : '启用'}</Button>
                <Button size="sm" variant="ghost" disabled={action.busy} onClick={() => { action.setError(''); setRemoving([share.id]); }}>移除</Button>
            </li>)}</ul></>}</section>
            <form className="database-shares-form" onSubmit={submit}><h3>添加分享</h3>
                <FormField label="目标类型">{props => <Select {...props} label="分享目标类型" value={type} options={[{ value: 'USER', label: '用户' }, { value: 'ROLE', label: '角色' }]} disabled={action.busy} onValueChange={value => { setType(value as SourceShareTargetType); setTargetIds([]); }} />}</FormField>
                <FormField label="分享目标">{props => <SearchSelect {...props} label="分享目标" value="" options={options} disabled={action.busy || !options.length} placeholder="搜索并选择" emptyMessage="没有匹配的目标" onValueChange={id => setTargetIds(previous => [...previous, id])} />}</FormField>
                {chosen.length > 0 && <ul className="database-shares-targets" aria-label="已选分享目标">{chosen.map(target => <li key={target.id}>{target.name}
                    <IconButton label={'取消选择 ' + target.name} size="sm" variant="ghost" disabled={action.busy} onClick={() => setTargetIds(previous => without(previous, [target.id]))}><X size={14} /></IconButton>
                </li>)}</ul>}
                <FormField label="备注">{props => <Textarea {...props} rows={2} maxLength={500} value={remark} disabled={action.busy} onChange={event => setRemark(event.target.value)} />}</FormField>
                <div className="dialog-actions"><Button type="submit" variant="primary" disabled={action.busy || !chosen.length}>{action.busy && <Spinner />}添加{chosen.length ? '（' + chosen.length + '）' : ''}</Button></div>
            </form>
        </>}
        {!removing && action.error && <p role="alert" className="form-error">{action.error}</p>}
        <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>完成</Button></div>
    </DialogContent></Dialog>
        {removing && <Dialog open onOpenChange={open => { if (!open && !action.busy) setRemoving(null); }}><DialogContent title={kind === 'access' ? '移除接入分享' : '移除来源分享'} description="移除后，依赖此分享的数据模型可能无法继续查询。">
            {resource.loading ? <Spinner label="核对剩余分享" /> : !data ? <p role="alert">{resource.error || '分享列表暂不可用，请关闭后重新读取。'}</p> :
                pendingRemoval.length === 1 ? <p>移除「{pendingRemoval[0].targetName}」的分享？</p> :
                    pendingRemoval.length > 1 ? <p>移除选中的 {pendingRemoval.length} 条分享记录？</p> : <p role="status">选中的分享记录已移除。</p>}
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={() => setRemoving(null)}>取消</Button>
                <Button variant="danger" disabled={action.busy || resource.loading || !pendingRemoval.length} onClick={remove}>确认移除</Button></div>
        </DialogContent></Dialog>}
    </>;
}
