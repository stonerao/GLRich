import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { copyCommunity, type CommunityItem } from '../../../api/project-community';
import { projectMutationUncertain } from '../mutation';
import { clearPending, readPending, savePending, type PendingCommunityCopy } from '../pendingCreation';

export type CommunityCopySource = Pick<CommunityItem, 'id' | 'title' | 'description'>;
type CopyReceipt = { projectId: string; projectType: '2d' | '3d' };

export function CommunityCopyDialog({ item, actorId, pendingChanged, close, created, showProjects }: {
    item: CommunityCopySource; actorId: string; pendingChanged(value: PendingCommunityCopy | null): void;
    close(): void; created(result: CopyReceipt): Promise<void>; showProjects(): void;
}) {
    const token = useRef(readToken()), active = useRef(false), pending = useRef(false);
    const [saved] = useState(() => {
        try { return { request: actorId ? readPending(actorId, 'community-copy') : null, error: '' }; }
        catch (reason) { return { request: null, error: reason instanceof Error ? reason.message : '无法读取待确认的复制请求' }; }
    });
    const [request, setRequest] = useState<PendingCommunityCopy | null>(saved.request);
    const [name, setName] = useState(saved.request?.projectName ?? (item.title + '-副本').slice(0, 100));
    const [description, setDescription] = useState(saved.request?.description ?? item.description ?? '');
    const [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(Boolean(saved.request)), [error, setError] = useState(saved.error);
    const [receipt, setReceipt] = useState<CopyReceipt | null>(null);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const open = async (value: CopyReceipt, current: PendingCommunityCopy) => {
        if (token.current !== readToken()) throw Error('登录身份已变化，请切回原账号打开项目');
        await created(value);
        if (token.current !== readToken()) throw Error('登录身份已变化，请切回原账号核对项目');
        clearPending(current);
        if (active.current) { pendingChanged(readPending(actorId, 'community-copy')); close(); }
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault(); if (pending.current) return;
        if (!actorId || !token.current || token.current !== readToken()) { setError('登录身份已变化，请切回原账号重新操作'); return; }
        pending.current = true; setBusy(true); setError('');
        let sent = false;
        try {
            if (receipt && request) { await open(receipt, request); return; }
            const current = request ?? savePending({ kind: 'community-copy', actorId, requestId: crypto.randomUUID(), communityId: item.id,
                sourceTitle: item.title, projectName: name.trim(), description: description.trim() });
            setRequest(current); pendingChanged(current);
            if (!request && (current.communityId !== item.id || current.projectName !== name.trim() || current.description !== description.trim())) {
                setName(current.projectName); setDescription(current.description); setUncertain(true);
                setError('存在另一条待确认的社区复制请求，请先确认该请求。'); return;
            }
            sent = true;
            const result = await copyCommunity({ communityId: current.communityId, projectName: current.projectName, description: current.description }, current.requestId);
            if (!active.current) return;
            if (token.current !== readToken() || !result?.projectId || !['2d', '3d'].includes(result.projectType)) {
                setUncertain(true); setError('复制结果尚未确认，可继续确认同一次请求。'); return;
            }
            const confirmed = { projectId: result.projectId, projectType: result.projectType as '2d' | '3d' }; setReceipt(confirmed); setUncertain(false);
            try { await open(confirmed, current); }
            catch (reason) { if (active.current) setError(reason instanceof Error ? '项目已复制，打开或清除待确认记录失败：' + reason.message : '项目已复制，可再次打开或前往项目中枢。'); }
        } catch (reason) {
            if (!active.current) return;
            if (!sent) setError(reason instanceof Error ? reason.message : '无法保存待确认记录');
            else if (token.current !== readToken() || projectMutationUncertain(reason)) { setUncertain(true); setError('复制结果尚未确认，可继续确认同一次请求。'); }
            else { setUncertain(true); setError(reason instanceof Error ? reason.message : '复制社区作品失败'); }
        } finally { pending.current = false; if (active.current) setBusy(false); }
    };
    const discard = () => {
        if (!request) return;
        if (!actorId || !token.current || token.current !== readToken()) { setError('登录身份已变化，请切回原账号重新操作'); return; }
        try {
            clearPending(request); setRequest(null); setName((item.title + '-副本').slice(0, 100)); setDescription(item.description ?? '');
            setUncertain(false); setError(''); pendingChanged(readPending(actorId, 'community-copy'));
        }
        catch (reason) { setError(reason instanceof Error ? reason.message : '无法清除待确认记录'); }
    };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}><DialogContent title="复制到我的项目" description="将固定发布快照复制为独立项目。">
        <form onSubmit={event => { void submit(event); }}><p className="muted">来源作品「{request?.sourceTitle ?? item.title}」</p>
            <FormField label="项目名称">{props => <Input {...props} required autoFocus maxLength={100} disabled={busy || Boolean(request) || Boolean(receipt)} value={name} onChange={event => setName(event.target.value)} />}</FormField>
            <FormField label="项目说明">{props => <Input {...props} maxLength={300} disabled={busy || Boolean(request) || Boolean(receipt)} value={description} onChange={event => setDescription(event.target.value)} />}</FormField>
            {error && <p role="alert" className="form-error">{error}</p>}
            {request && <p role="status">此请求保存在本机，继续确认会复用原请求。清除记录前请先核对项目中枢。</p>}
            <div className="dialog-actions"><Button type="button" disabled={busy} onClick={close}>关闭</Button>
                {request && !receipt && <Button type="button" disabled={busy} onClick={discard}>清除待确认记录</Button>}
                {request && <Button type="button" disabled={busy} onClick={showProjects}>前往项目中枢</Button>}
                <Button type="submit" variant="primary" disabled={busy || !name.trim()}>{busy && <Spinner />}{receipt ? '打开项目' : uncertain ? '继续确认复制' : '复制并打开'}</Button></div>
        </form>
    </DialogContent></Dialog>;
}
