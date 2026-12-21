import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { ArchiveRestore, Blocks, History, Send, Square, Trash2, X } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Spinner } from '@w3d/ui';
import type { AgentHost } from '../core/types';
import { AgentMarkdown } from '../messages/Markdown';
import { SelectionContext } from '../messages/Selection';
import type { ChatClient, ChatSnapshot } from './client';
import { AgentComposerInput } from '../composer/Input';
import type { MenuItem } from '../composer/menu';
import type { ReferenceAssetRequest } from '../composer/assets';
import { ComposerBar } from '../desktop/Controls';
import { ThreadMessage, Welcome } from '../desktop/Thread';

interface Skill { id: string; name: string; description?: string }
interface Connection { id: string; name: string; profile?: string; enabled: boolean; allowedTools?: string[] }
export interface ChatTools {
    desktop: boolean;
    commands: boolean;
    openExtensions?: (conversationId: string | null) => void;
    WindowActivity?: React.ComponentType<{ conversationId: string; projectId?: string; stopChat: () => void }>;
    list?: (signal: AbortSignal) => Promise<Connection[]>;
    enable?: (id: string) => Promise<Connection[]>;
}

export const chatQuestions = [
    { label: '如何加载模型？', text: '请问如何在场景中加载 3D 模型？' },
    { label: '如何添加光照？', text: '请问如何设置场景光照？' },
    { label: '组件有哪些？', text: '请介绍一下编辑器有哪些可用组件？' },
    { label: '如何数据绑定？', text: '请问如何将组件与数据源进行绑定？' }
];
interface ChatViewProps {
    tools?: ChatTools;
    client: ChatClient | null;
    state: ChatSnapshot;
    projectId?: string;
    modelId?: string;
    modelBlocked?: boolean;
    managing?: boolean;
    desktopHistory?: boolean;
    closeHistory?: () => void;
    host?: AgentHost;
    edit?: (text: string) => void;
    branchAt?: (id: string) => void;
    report?: (error: unknown) => void;
}
export function ChatBody({ tools, client, state, projectId, modelId, modelBlocked, managing, desktopHistory, closeHistory, host, edit, branchAt, report }: ChatViewProps) {
    const [localHistory, setHistoryOpen] = useState(false), [deleting, setDeleting] = useState<string | null>(null), [archived, setArchived] = useState(false);
    const historyOpen = desktopHistory ?? localHistory, desktop = desktopHistory != null;
    const busy = state.busy || state.listing || Boolean(managing);
    const scoped = tools?.commands, WindowActivity = tools?.WindowActivity;
    const rows = state.conversations.filter(item => !scoped ||
        (item.metadata?.projectId || item.projectId || null) === (projectId || null) && Boolean(item.archived) === archived);
    useEffect(() => { setHistoryOpen(false); }, [state.conversationId]);
    if (!client) return <Spinner label="准备普通问答" />;
    return <>
        {!desktop && <div className="react-agent-controls"><Button size="sm" disabled={busy} onClick={client.newConversation}>新对话</Button><Button size="sm" disabled={busy} onClick={() => { if (!historyOpen) void client.list(); setHistoryOpen(value => !value); }}><History size={14} />历史</Button>
            {tools?.openExtensions && <Button size="sm" disabled={busy} onClick={() => tools.openExtensions?.(state.conversationId)}>插件扩展</Button>}
            {(state.busy || state.listing) && <Button size="sm" onClick={client.stop}><Square size={12} />停止</Button>}</div>}
        {WindowActivity && state.conversationId && <div hidden={desktopHistory}><WindowActivity key={state.conversationId} conversationId={state.conversationId}
            projectId={projectId} stopChat={() => { if (state.busy) client.stop(); }} /></div>}
        {historyOpen && <section className="react-agent-history" aria-label="普通问答历史">
            {scoped && <div className="agent-conversation-tabs">{['最近', '已归档'].map((name, index) =>
                <Button key={name} size="sm" variant="ghost" aria-pressed={archived === Boolean(index)} onClick={() => setArchived(Boolean(index))}>{name}</Button>)}</div>}
            {state.listing ? <Spinner label="读取普通问答历史" /> : rows.length ? rows.map(row => {
                const title = row.title || '未命名对话';
                return <div className="react-chat-history-row" key={row.id}>
                    <Button size="sm" variant="ghost" disabled={busy || row.archived} onClick={() => { void client.load(row.id).then(() => { if (!client.getSnapshot().error) { setHistoryOpen(false); closeHistory?.(); } }); }}>
                        {title}<small>{new Date(row.updatedAt).toLocaleDateString('zh-CN')}</small>
                    </Button>
                    {row.archived && <IconButton label={'恢复对话 ' + title} disabled={busy} onClick={() => void client.restore(row.id).then(() => setArchived(false))}><ArchiveRestore size={14} /></IconButton>}
                    <IconButton label={'删除对话 ' + title} disabled={busy} onClick={() => setDeleting(row.id)}><Trash2 size={14} /></IconButton>
                </div>;
            }) : <p className="muted">{archived ? '暂无已归档对话' : '暂无最近对话'}</p>}
        </section>}
        {!desktopHistory && <>
        {desktop && host && edit && !state.messages.length && !busy && <Welcome host={host} chat fill={edit} blocked={busy} />}
        {!desktop && !state.messages.length && !busy && <div className="react-agent-welcome"><h2>关于当前场景，你想了解什么？</h2><p>询问组件配置或编辑方法。</p><section className="react-agent-shortcuts" aria-label="普通问答快捷问题">{chatQuestions.map(question => <Button key={question.text} size="sm" disabled={modelBlocked} onClick={() => { void client.send(question.text, { modelId }); }}>{question.label}</Button>)}</section></div>}
        <div role="log" aria-live="polite" aria-relevant="additions text" className="react-agent-messages">{state.messages.map((message, index) => desktop && report ?
            <ThreadMessage key={message.id} message={message} edit={busy ? undefined : edit} report={report} branch={!busy && message.role === 'assistant' && !message.failed ? branchAt : undefined}
                regenerate={!busy && !modelBlocked && index === state.messages.length - 1 && message.role === 'assistant' && state.messages[index - 1]?.role === 'user'
                    ? () => { void client.send(state.messages[index - 1].content, { modelId, extensionId: null }); } : undefined} />
            : <article key={message.id} className={'react-agent-message is-' + message.role}><small>{message.role === 'user' ? '你' : 'AI 助手'}</small>{message.content && <AgentMarkdown content={message.content} />}</article>)}</div>
        </>}
        {busy && (!historyOpen || !state.listing) && <p className="react-agent-progress" role="status"><Spinner />{state.listing ? '正在读取历史…' : '正在读取或生成回复…'}</p>}
        {state.error && <p className="form-error" role="alert">{state.error}</p>}
        <Dialog open={Boolean(deleting)} onOpenChange={open => { if (!open && !busy) setDeleting(null); }}><DialogContent title="删除普通问答" description="该对话及其消息将被删除。"><div className="react-agent-actions"><Button disabled={busy} onClick={() => setDeleting(null)}>取消</Button><Button variant="danger" disabled={busy} onClick={() => { if (deleting) void client.remove(deleting).then(() => setDeleting(null)); }}>确认删除</Button></div></DialogContent></Dialog>
    </>;
}
export function ChatComposer({ tools, client, state, host, input, onInput, enabled, requestAssets, modelId, picker, skills, modelBlocked, commands, inputRef, selectMode }: { tools?: ChatTools; inputRef?: RefObject<HTMLTextAreaElement | null>; selectMode?: (value: string) => void; client: ChatClient | null; state: ChatSnapshot; host: AgentHost; input: string; onInput: (value: string) => void; enabled?: boolean; requestAssets: ReferenceAssetRequest; modelId?: string; picker?: ReactNode; skills?: Skill[]; modelBlocked?: boolean; commands?: MenuItem[] }) {
    const busy = !client || modelBlocked === true || state.busy || state.listing;
    const [entries, setEntries] = useState<Connection[]>([]), [choice, setChoice] = useState(''), [ticket, setTicket] = useState(0), [error, setError] = useState('');
    const desktop = Boolean(tools?.list), last = useRef(state.conversationId);
    useEffect(() => {
        if (last.current && last.current !== state.conversationId) setChoice('');
        last.current = state.conversationId;
        if (!tools?.list || enabled === false) return;
        const controller = new AbortController();
        void tools.list(controller.signal).then(setEntries).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
        return () => controller.abort();
    }, [tools, enabled, state.conversationId]);
    const entry = entries.find(item => item.id === choice);
    const choices = desktop ? [...(skills || [{ id: 'glrich', name: 'GLRich CLI', description: '项目命令与操作指南' }])
        .map(item => ({ key: item.id, label: item.name, detail: '技能 · ' + item.description, select: () => setChoice(item.id) })),
        ...entries.map(item => ({ key: item.id, kind: 'plugin' as const, label: item.name, detail: '插件 · ' + (item.profile === 'computer' ? '所选窗口' : item.profile === 'blender' ? '读取场景' : item.profile === 'cli' ? '固定命令' : item.allowedTools?.length ? '已授权工具' : '读取工具目录') + (item.enabled ? '' : ' · 已关闭'), select: () => setChoice(item.id) }))] : [];
    const submit = (event?: FormEvent) => {
        event?.preventDefault();
        if (!client || busy || !input.trim() || entry && !entry.enabled) return;
        if (desktop) onInput('');
        void client.send(input, desktop ? { extensionId: entry?.id ?? (choice ? null : undefined), skillId: !entry && choice || undefined, modelId } : undefined)
            .then(sent => {
                if (sent) { if (!desktop) onInput(''); setChoice(''); }
                else if (desktop && !inputRef?.current?.value) onInput(input);
            });
    };
    return <form className="react-agent-composer" onSubmit={submit}>
        {host.selection && <SelectionContext selection={host.selection} disabled={busy} onAsk={question => { void client?.send(question, { modelId }); }} />}
        {desktop && choice && <div className="agent-skill-chips"><span>{entry?.name || skills?.find(item => item.id === choice)?.name || choice}</span>
            {entry && !entry.enabled && tools?.enable && <Button type="button" size="sm" onClick={() => void tools.enable?.(entry.id).then(setEntries).catch(reason => setError(reason.message))}>启用插件</Button>}
            <IconButton type="button" size="sm" label="移除选择" onClick={() => setChoice('')}><X size={14} /></IconButton></div>}
        {error && <small className="form-error" role="alert">{error}</small>}
        <AgentComposerInput desktop={tools?.desktop} inputRef={inputRef} key={state.conversationId ?? 'new'} host={host} label="普通问答输入" commands={commands} choices={choices} menuTicket={ticket} placeholder="输入问题，可用 / 选择上下文或技能，@ 引用组件或资源…"
            value={input} disabled={desktop ? !client || state.listing : busy} enabled={enabled !== false && !busy} requestAssets={requestAssets} onInput={onInput} onSubmit={submit} />
        {desktop && selectMode ? <ComposerBar mode="chat" selectMode={selectMode} picker={picker} menu={() => setTicket(value => value + 1)}
            canChoose={!!client && !state.busy && !state.listing} disabled={busy || !input.trim() || Boolean(entry && !entry.enabled)}
            stop={state.busy || state.listing ? client?.stop : undefined} />
        : <div className="react-agent-composer-actions">{desktop && <IconButton type="button" label="技能与插件" disabled={busy} onClick={() => setTicket(value => value + 1)}><Blocks size={16} /></IconButton>}{picker || <small className="muted">使用平台默认模型</small>}<Button type="submit" variant="primary" size="sm" disabled={busy || !input.trim() || Boolean(entry && !entry.enabled)}><Send size={14} />发送</Button></div>}
    </form>;
}
