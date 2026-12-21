import { useEffect, useState } from 'react';
import { Box, ChevronDown, Monitor, Plug, Plus, RefreshCw, Search } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Input, Spinner, Switch } from '@w3d/ui';
import { fetchChatConversations, type ChatConversation } from '../../api/agent/chat';
import { readToken } from '../../api/client';
import { Configure } from './Configure';
import { extensionRequest, type Connection } from './api';
import { desktopAgentAvailable, desktopBuiltinsAvailable } from '../tabs';
import { notifyLibraryChanged } from '../library/api';
import './style.css';

type DialogState = { kind: 'config'; entry?: Connection } | { kind: 'use' | 'remove' | 'details'; entry: Connection };

export function ExtensionsPage() {
    const [entries, setEntries] = useState<Connection[]>([]), [query, setQuery] = useState(''), [dialog, setDialog] = useState<DialogState | null>(null);
    const [busy, setBusy] = useState(''), [loading, setLoading] = useState(true), [error, setError] = useState(''), [notice, setNotice] = useState('');
    const [chats, setChats] = useState<ChatConversation[]>([]), [chatId, setChatId] = useState('');
    const builtins = desktopBuiltinsAvailable();
    const advanced = desktopAgentAvailable();
    const [tab, setTab] = useState(builtins ? 'apps' : 'mcp'), [port, setPort] = useState('');
    const [lifetime, setLifetime] = useState<AbortController | null>(null);
    useEffect(() => {
        const controller = new AbortController(), actor = readToken();
        setLifetime(controller);
        const identity = () => { if (actor !== readToken()) controller.abort(); };
        window.addEventListener('storage', identity);
        void extensionRequest<Connection[]>('', 'GET', undefined, controller.signal).then(result => {
            if (!controller.signal.aborted) setEntries(result);
        }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => { controller.abort(); window.removeEventListener('storage', identity); };
    }, []);
    async function run(label: string, work: (signal: AbortSignal) => Promise<void>) {
        if (!lifetime || lifetime.signal.aborted || busy) return;
        setBusy(label); setError(''); setNotice('');
        try { await work(lifetime.signal); }
        catch (reason) { if (!lifetime.signal.aborted) setError(reason instanceof Error ? reason.message : '操作失败'); }
        finally { if (!lifetime.signal.aborted) setBusy(''); }
    }
    function refresh(path = '', method = 'GET', body?: unknown, close = false, success = '') {
        return run(path || 'list', async signal => {
            const result = await extensionRequest<Connection[]>(path, method, body, signal);
            if (signal.aborted) return;
            setEntries(result);
            if (advanced) notifyLibraryChanged();
            if (close) setDialog(null);
            setNotice(success);
        });
    }
    function show(next: DialogState) { setError(''); setNotice(''); setDialog(next); }
    function chooseChat(entry: Connection) {
        show({ kind: 'use', entry }); setChats([]); setChatId('');
        void run('chats', async signal => {
            const conversations = await fetchChatConversations(signal);
            setChats(conversations);
            const recent = sessionStorage.getItem('glrich.desktop.extension-conversation');
            setChatId(conversations.find(item => item.id === recent)?.id || conversations[0]?.id || '');
        });
    }
    const apps = entries.filter(entry => entry.source === 'builtin'), custom = entries.filter(entry => entry.source !== 'builtin');
    const filtered = (tab === 'apps' ? apps : custom).filter(item => (item.name + ' ' + item.program).toLowerCase().includes(query.trim().toLowerCase()));
    const blocked = Boolean(busy || loading);
    return <main className="desktop-extensions">
        <div className="extension-heading"><div><h1>插件扩展</h1><p>管理这台电脑上供 Agent 使用的外部连接。</p></div>
            {tab === 'mcp' && <Button variant="primary" disabled={blocked} onClick={() => show({ kind: 'config' })}><Plus size={16} />{advanced ? '添加连接' : '添加 MCP'}</Button>}</div>
        <div className="extension-toolbar">{builtins ? <div className="extension-categories" aria-label="扩展分类">
            <Button aria-pressed={tab === 'apps'} size="sm" variant={tab === 'apps' ? 'secondary' : 'ghost'} onClick={() => setTab('apps')}>应用 {apps.length}</Button>
            <Button aria-pressed={tab === 'mcp'} size="sm" variant={tab === 'mcp' ? 'secondary' : 'ghost'} onClick={() => setTab('mcp')}>{advanced ? 'MCP 与 CLI' : 'MCP'} {custom.length}</Button></div>
            : <h2>MCP 服务器 <span>{entries.length}</span></h2>}<label className="extension-search"><Search size={15} />
            <Input aria-label="搜索连接" placeholder="搜索连接" value={query} onChange={event => setQuery(event.target.value)} /></label>
            <IconButton label="刷新连接列表" disabled={blocked} onClick={() => { void refresh(); }}><RefreshCw size={15} /></IconButton></div>
        {error && !dialog && <p className="form-error" role="alert">{error}</p>}
        {notice && <p role="status" className="extension-notice">{notice}</p>}
        {loading ? <Spinner label="正在读取连接" /> : filtered.length ? <ul className="extension-list">{filtered.map(entry => <li key={entry.id}>
            <div className="extension-row"><span className="extension-glyph">{entry.profile === 'blender' ? <Box size={23} /> : entry.profile === 'computer' ? <Monitor size={23} /> : <Plug size={23} />}</span>
                <div className="extension-info"><strong>{entry.name}</strong><small>{entry.source === 'builtin' && '内置 · '}{entry.profile === 'computer' ? '读取窗口控件，点击按钮或填写输入框' : entry.program + ' · ' + (entry.profile === 'blender' ? '127.0.0.1:' + entry.port : entry.profile === 'http' ? 'Streamable HTTP' : entry.profile === 'cli' ? '固定命令' : 'STDIO')}</small></div>
                <span className="extension-status" data-ready={entry.enabled && entry.connected || undefined}>
                    {!entry.enabled ? '已停用' : !entry.checkedAt ? '待测试' : entry.connected ? entry.profile === 'cli' ? '已登记' : 'MCP 已连接' : '连接失败'}
                    {entry.enabled && entry.connected && entry.profile === 'blender' && (entry.sceneReady ? ' · 场景可读' : ' · 场景不可读')}</span>
                <Switch aria-label={'启用 ' + entry.name} checked={entry.enabled} disabled={blocked} onCheckedChange={enabled => { void refresh('/' + entry.id + '/enable', 'POST', { enabled }); }} /></div>
            <div className="extension-actions"><Button size="sm" disabled={blocked || !entry.enabled} onClick={() => { void refresh('/' + entry.id + '/test', 'POST', {}); }}>
                {busy === '/' + entry.id + '/test' ? '正在测试…' : '测试连接'}</Button>
                {['blender', 'computer'].includes(entry.profile) && <Button size="sm" disabled={blocked || !entry.enabled || (entry.profile === 'blender' && !entry.sceneReady)} onClick={() => chooseChat(entry)}>使用</Button>}
                {entry.source === 'builtin' ? <Button size="sm" variant="ghost" disabled={blocked} onClick={() => { setPort(String(entry.port ?? '')); show({ kind: 'details', entry }); }}>详情</Button> :
                    <><Button size="sm" variant="ghost" disabled={blocked} onClick={() => show({ kind: 'config', entry })}>重新配置</Button>
                    <Button size="sm" variant="ghost" disabled={blocked} onClick={() => show({ kind: 'remove', entry })}>移除</Button></>}</div>
            {entry.error && <p role="status" className="form-error">{entry.error}</p>}
            {entry.receipt && <small>{entry.receipt}</small>}
            {advanced && entry.source !== 'builtin' && entry.profile !== 'blender' && entry.enabled && entry.tools ?
                <ToolSelection key={entry.checkedAt} entry={entry} disabled={blocked} save={names => void refresh('/' + entry.id + '/tools', 'POST', { names }, false, '工具权限已更新。请从聊天框选择此插件，每次调用前需确认。')} /> :
            entry.tools && <details><summary><ChevronDown size={13} />发现的工具（{entry.tools.length}）</summary>
                <div className="extension-tools">{entry.tools.map(tool => <code key={tool}>{tool}</code>)}</div></details>}
            {entry.sessions > 0 && <small className="muted">已授权 {entry.sessions} 段对话</small>}
        </li>)}</ul> : <p className="extension-empty">{query ? '没有匹配的连接' : '尚未添加 MCP 服务器'}</p>}
        <Dialog open={Boolean(dialog)} onOpenChange={open => { if (!open && !busy) { setDialog(null); setError(''); } }}><DialogContent
            title={dialog?.kind === 'details' ? dialog.entry.name + ' · ' + dialog.entry.version : dialog?.kind === 'use' ? '在聊天中使用' : dialog?.kind === 'remove' ? '移除连接' : dialog?.entry ? '重新配置连接' : '添加连接'}>
            {dialog?.kind === 'config' && lifetime && <Configure entry={dialog.entry} busy={Boolean(busy)} signal={lifetime.signal}
                save={config => refresh(dialog.entry ? '/' + dialog.entry.id : '', dialog.entry ? 'PUT' : 'POST', config, true, '连接已保存，可以测试连接。')} />}
            {dialog?.kind === 'details' && <div className="extension-form">{dialog.entry.profile === 'blender' ? <>
                <p>在自己的 Blender 中安装并启用匹配的侧插件，在侧栏的 Blender MCP 面板启动连接，再点击「测试连接」。</p>
                <p>侧插件可从 mcp-for-blender 2.5.0 发行包的 blender_mcp/bundled/addon.py 取得。<a href="https://pypi.org/project/mcp-for-blender/2.5.0/#files" target="_blank" rel="noreferrer">查看上游发行包</a></p>
                <label>本机 Blender 端口<Input type="number" min={1} max={65535} value={port} onChange={event => setPort(event.target.value)} /></label>
                <Button disabled={Boolean(busy) || !Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535} onClick={() => { void refresh('/' + dialog.entry.id + '/port', 'POST', { port: Number(port) }, true, '端口已保存。'); }}>保存端口</Button>
                </> : <p>选择电脑操控并授权一个 Windows 应用窗口。Agent 可以读取具名控件，每次点击、填写、选择和滚动都在本机确认。可随时在聊天中停止。</p>}</div>}
            {dialog?.kind === 'use' && <div className="extension-form"><p>{dialog.entry.name}{dialog.entry.profile === 'computer' ? ' · 将打开 Windows 窗口选择器' : ' · 127.0.0.1:' + dialog.entry.port}</p>
                {busy === 'chats' ? <Spinner label="读取会话" /> : chats.length ? <label>授权给这段对话<select value={chatId} onChange={event => setChatId(event.target.value)}>
                    {chats.map(chat => <option value={chat.id} key={chat.id}>{chat.title} · {chat.metadata?.projectId || chat.projectId || '工作区'} · {new Date(chat.updatedAt).toLocaleString('zh-CN')}</option>)}</select></label> :
                    <p>先在项目的 Agent「普通问答」中发送一条消息，即可在这里选择该会话。</p>}
                <Button variant="primary" disabled={Boolean(busy) || !chatId} onClick={() => { void refresh('/' + dialog.entry.id + '/use', 'POST', { conversationId: chatId }, true,
                    dialog.entry.profile === 'computer' ? '窗口已授权。回到所选普通问答可读取控件或停止操控。' : '已授权。回到所选普通问答，可发送“列出当前 Blender 场景的网格对象”。'); }}>{dialog.entry.profile === 'computer' ? '选择窗口' : '授权使用'}</Button></div>}
            {dialog?.kind === 'remove' && <div className="extension-form"><p>移除「{dialog.entry.name}」并撤销所有已授予的会话权限？</p>
                <Button variant="danger" disabled={Boolean(busy)} onClick={() => { void refresh('/' + dialog.entry.id, 'DELETE', undefined, true); }}>确认移除</Button></div>}
            {dialog && error && <p className="form-error" role="alert">{error}</p>}
        </DialogContent></Dialog>
    </main>;
}

function ToolSelection({ entry, disabled, save }: { entry: Connection; disabled: boolean; save: (names: string[]) => void }) {
    const [names, setNames] = useState(entry.allowedTools?.filter(name => entry.tools?.includes(name)) || []);
    return <details open><summary>选择允许申请调用的工具（{names.length} / {entry.tools?.length}）</summary>
        <div className="extension-tools">{entry.tools?.map(name => <label key={name}>
            <input type="checkbox" checked={names.includes(name)} disabled={disabled || !names.includes(name) && names.length >= 12}
                onChange={event => setNames(event.target.checked ? [...names, name] : names.filter(value => value !== name))} /> {name}</label>)}</div>
        <Button size="sm" disabled={disabled} onClick={() => save(names)}>保存工具权限</Button></details>;
}
