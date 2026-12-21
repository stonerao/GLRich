import { useEffect, useRef, useState } from 'react';
import { Archive, ArchiveRestore, Ellipsis, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Input, Menu, MenuContent, MenuItem, MenuTrigger, Spinner } from '@w3d/ui';
import { ApiError } from '../../api/client';
import { deleteAgentConversation, fetchAgentConversations, updateAgentConversation } from '../../api/agent';
import type { AgentConversationResponse as Conversation } from '../../api/agent/types';
import type { ConversationDraft } from '@w3d/agent-react/core/types';
import type { AgentClient } from '@w3d/agent-react/core/client';

interface Props {
    client: AgentClient;
    projectId?: string;
    drafts: Record<string, ConversationDraft>;
    activeId: string | null;
    visible: boolean;
    blocked: boolean;
    newBlocked: boolean;
    managing: boolean;
    revision: string;
    view: 'recent' | 'archived';
    setView: (view: 'recent' | 'archived') => void;
    onNew: () => void;
    onDelete: (id: string) => void;
    onBusy: (busy: boolean) => void;
    onChanged: (id: string) => void;
    onSelect: () => void;
}
export function ConversationList({ client, projectId, activeId, drafts, visible, blocked, newBlocked, managing, revision, view, setView, onNew, onDelete, onBusy, onSelect, onChanged }: Props) {
    const [unassigned, setUnassigned] = useState(false);
    const [rows, setRows] = useState<Conversation[]>([]), [offset, setOffset] = useState(0), [more, setMore] = useState(false);
    const [refresh, setRefresh] = useState(0), [loading, setLoading] = useState(false), [error, setError] = useState('');
    const [menu, setMenu] = useState(''), [undo, setUndo] = useState<Conversation | null>(null);
    const [dialog, setDialog] = useState<{ row: Conversation; kind: 'rename' | 'delete' } | null>(null), [title, setTitle] = useState('');
    const [taskTarget, setTaskTarget] = useState<Conversation | null>(null);
    const cancel = useRef<HTMLButtonElement>(null), edit = useRef<HTMLInputElement>(null);
    const reload = () => { setOffset(0); setRefresh(value => value + 1); };
    useEffect(() => { setOffset(0); setRefresh(value => value + 1); }, [revision, activeId]);
    useEffect(() => {
        if (!visible) { setMenu(''); return; }
        const request = new AbortController();
        setLoading(true); setError('');
        if (!offset) { setMenu(''); setRows([]); setMore(false); }
        void fetchAgentConversations(request.signal, { ...(unassigned || !projectId ? { scope: 'unassigned' } : { projectId }), view, offset })
            .then(page => {
                if (request.signal.aborted) return;
                setRows(previous => offset ? [...previous, ...page.filter(row => !previous.some(item => item.id === row.id))] : page);
                setMore(page.length === 50);
                const active = page.find(row => row.id === client.getSnapshot().conversationId);
                if (active) client.conversationUpdated(active);
            }).catch(reason => { if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : '读取会话失败'); })
            .finally(() => { if (!request.signal.aborted) setLoading(false); });
        return () => request.abort();
    }, [client, projectId, unassigned, view, offset, refresh, visible]);
    const select = async (row: Conversation) => {
        setMenu('');
        if (await client.switchConversation(row.id)) onSelect();
    };
    const managementBlocked = (row: Conversation) => managing || row.id === activeId && blocked;
    const mutate = async (row: Conversation, action: 'archive' | 'restore' | 'rename' | 'delete') => {
        if (managementBlocked(row)) return;
        onBusy(true); setMenu(''); setError(''); setTaskTarget(null);
        try {
            if (action === 'delete') await deleteAgentConversation(row.id);
            else {
                const result = await updateAgentConversation(row.id, action === 'rename' ? { title: title.trim() } : { archived: action === 'archive' });
                client.conversationUpdated(result);
            }
            const current = client.getSnapshot().conversationId === row.id;
            if ((action === 'delete' || action === 'archive') && current) { onNew(); setView('recent'); }
            if (action === 'delete') onDelete(row.id);
            if (action === 'restore' && current) setView('recent');
            setUndo(action === 'archive' ? row : null); setDialog(null); onChanged(row.id); reload();
        } catch (reason) {
            if (reason instanceof ApiError && reason.status === 409) { setDialog(null); setTaskTarget(row); }
            setError(reason instanceof Error ? reason.message : '会话操作失败');
        }
        finally { onBusy(false); }
    };
    return <aside className="agent-conversations" aria-label="会话管理">
        <Button size="sm" disabled={newBlocked} onClick={() => { onNew(); setView('recent'); setUnassigned(false); setMenu(''); }}><Plus size={15} />新建会话</Button>
        {projectId && <select aria-label="会话所属工程" value={unassigned ? 'unassigned' : 'project'} onChange={event => { setUnassigned(event.target.value === 'unassigned'); setOffset(0); setMenu(''); }}><option value="project">当前工程</option><option value="unassigned">未关联项目</option></select>}
        <div className="agent-conversation-tabs">{(['recent', 'archived'] as const).map(tab => <Button key={tab} size="sm" variant="ghost" aria-pressed={view === tab} onClick={() => { setView(tab); setOffset(0); setMenu(''); }}>{tab === 'recent' ? '最近' : '已归档'}</Button>)}</div>
        <div className="agent-conversation-rows">
            {view === 'recent' && !unassigned && Object.entries(drafts).map(([key, draft]) => <div className="agent-conversation-row" key={key}>
                <Button size="sm" variant="ghost" disabled={blocked} onClick={() => { client.resumeDraft(key); onSelect(); }}><span>草稿 · {draft.text.trim() || draft.componentReference?.name || draft.selectedData?.name || '附件'}</span></Button>
            </div>)}
            {rows.map(row => <div key={row.id} className="agent-conversation-row" data-current={row.id === activeId || undefined}>
                <Button size="sm" variant="ghost" title={row.title} aria-current={row.id === activeId || undefined} disabled={blocked} onClick={() => void select(row)}><span>{row.title}</span></Button>
                <Menu modal={false} open={visible && !managementBlocked(row) && menu === row.id}
                    onOpenChange={open => setMenu(current => open ? row.id : current === row.id ? '' : current)}>
                    <MenuTrigger asChild>
                        <IconButton size="sm" variant="ghost" label={'管理会话 ' + row.title} disabled={managementBlocked(row)}><Ellipsis size={15} /></IconButton>
                    </MenuTrigger>
                    <MenuContent className="agent-conversation-menu" align="end" collisionPadding={8} hideWhenDetached
                        onCloseAutoFocus={event => { if (dialog) event.preventDefault(); }}>
                        <MenuItem onSelect={() => { setTitle(row.title); setDialog({ kind: 'rename', row }); }}>
                            <Pencil size={16} aria-hidden="true" />重命名
                        </MenuItem>
                        <MenuItem onSelect={() => void mutate(row, row.archivedAt ? 'restore' : 'archive')}>
                            {row.archivedAt ? <><ArchiveRestore size={16} aria-hidden="true" />恢复会话</> : <><Archive size={16} aria-hidden="true" />归档</>}
                        </MenuItem>
                        <MenuItem danger onSelect={() => setDialog({ kind: 'delete', row })}>
                            <Trash2 size={16} aria-hidden="true" />永久删除
                        </MenuItem>
                    </MenuContent>
                </Menu>
            </div>)}
            {loading ? <Spinner label="读取会话" /> : !error && !rows.length && (view === 'archived' || unassigned || !Object.keys(drafts).length) && <small>{view === 'recent' ? '暂无最近会话' : '暂无已归档会话'}</small>}
            {more && <Button size="sm" disabled={loading} onClick={() => setOffset(offset + 50)}>加载更多</Button>}
        </div>
        {undo && <div role="status">已归档 <Button size="sm" disabled={managementBlocked(undo)} onClick={() => void mutate(undo, 'restore')}>撤销归档</Button></div>}
        {error && taskTarget && <Button size="sm" disabled={blocked} onClick={() => { void select(taskTarget); setTaskTarget(null); }}>查看任务</Button>}
        {error && !dialog && <div role="alert">{error}<Button size="sm" onClick={reload}>刷新列表</Button></div>}
        <Dialog open={Boolean(dialog)} onOpenChange={open => { if (!open && !managing) setDialog(null); }}>
            {dialog && <DialogContent title={dialog.kind === 'delete' ? '永久删除「' + dialog.row.title + '」？' : '重命名会话'} onOpenAutoFocus={event => { event.preventDefault(); if (dialog.kind === 'delete') cancel.current?.focus(); else edit.current?.select(); }} description={dialog.kind === 'delete' ? '此会话的聊天记录和输入草稿将被永久删除，删除后无法恢复。已保存的页面修改由编辑器管理。' : undefined}>
                <form onSubmit={event => { event.preventDefault(); if (dialog.kind === 'delete' || title.trim()) void mutate(dialog.row, dialog.kind); }}>
                    {dialog.kind === 'rename' && <Input ref={edit} aria-label="会话名称" value={title} maxLength={255} onChange={event => setTitle(event.target.value)} />}
                    {error && <p role="alert">{error}</p>}
                    <div className="react-agent-actions"><Button ref={cancel} type="button" disabled={managing} onClick={() => setDialog(null)}>取消</Button><Button type="submit" variant={dialog.kind === 'delete' ? 'danger' : 'primary'} disabled={managementBlocked(dialog.row) || dialog.kind === 'rename' && !title.trim()}>{dialog.kind === 'delete' ? '永久删除' : '保存名称'}</Button></div>
                </form>
            </DialogContent>}
        </Dialog>
    </aside>;
}
