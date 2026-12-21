import { useEffect, useRef, useState } from 'react';
import { Archive, BookOpen, Box, Check, CircleDashed, ClipboardCopy, Cpu, FilePlus2, GitBranch, GitFork, MessageSquarePlus,
    Paperclip, PanelLeft, Plug, PlugZap, Puzzle, Settings2, SquarePen, Workflow, X } from 'lucide-react';
import { IconButton } from '@w3d/ui';
import { branchAgentConversation, compactAgentConversation, updateAgentConversation } from '../../../api/agent';
import { archiveChat, branchChat, compactChat } from '../../../api/agent/chat';
import { desktopCommandsAvailable, desktopTabs, workspaceHref } from '../../../desktop/tabs';
import { extensionRequest, type Connection } from '../../../desktop/extensions/api';
import type { AgentClient } from '@w3d/agent-react/core/client';
import type { AgentHost } from '@w3d/agent-react/core/types';
import type { ChatClient, ChatSnapshot } from '@w3d/agent-react/chat/client';
import type { MenuItem } from '@w3d/agent-react/composer/menu';
import { Instructions } from './Instructions';

interface CommandProps {
    client: AgentClient;
    chat: { client: ChatClient | null; state: ChatSnapshot };
    chatMode: boolean;
    host: AgentHost;
    models: { value: string; label: string; disabled: boolean }[];
    modelId: string;
    selectModel: (id: string) => void;
    managing: boolean;
    setManaging: (busy: boolean) => void;
    newConversation: () => void;
    conversationChanged: (id: string) => void;
    activeProjectView: () => void;
    sidebar: boolean;
    toggleSidebar: () => void;
    planOnly: boolean;
    togglePlan: () => void;
    attach: () => void;
    connections: Connection[];
    refreshConnections: () => void;
}

const openSettings = (path: string, title: string) => desktopTabs()?.open(workspaceHref('/glrich/desktop/' + path), title);
const report = (item: Connection) => {
    if (!item.enabled) return '已停用 · 前往管理';
    if (!item.checkedAt) return '尚未测试 · 点击测试';
    if (!item.connected) return '上次连接失败 · 重新测试';
    if (item.profile === 'blender' && !item.sceneReady) return '上次已连接 · 场景不可读 · 重新测试';
    return '上次已连接 · ' + (item.tools?.length || 0) + ' 个工具 · 重新测试';
};

export function useCommands(props: CommandProps) {
    const { client, host, chat, chatMode, setManaging, managing } = props;
    const [editInstructions, setEditInstructions] = useState(false);
    const [notice, setNotice] = useState<{ error?: boolean; text: string }>();
    const pending = useRef<AbortController | null>(null);
    const projectId = host.projectId || host.pageTarget?.projectId;
    useEffect(() => {
        setEditInstructions(false); setNotice(undefined);
        return () => { pending.current?.abort(); pending.current = null; };
    }, [client, host.key, projectId, chatMode]);
    useEffect(() => {
        if (!notice || notice.error) return;
        const timer = setTimeout(() => setNotice(undefined), 5500);
        return () => clearTimeout(timer);
    }, [notice]);

    const commands: MenuItem[] = [];
    if (!desktopCommandsAvailable()) return { commands, feedback: null, dialog: null };
    const state = chatMode ? chat.state : client.getSnapshot();
    const { conversationId, messages } = state;
    const hasReply = Boolean(conversationId && messages.some(row => row.role === 'assistant' && !row.failed));
    const perform = (work: (signal: AbortSignal) => Promise<string>) => {
        if (pending.current || managing) return;
        const controller = new AbortController();
        pending.current = controller; setManaging(true); setNotice(undefined);
        void work(controller.signal).then(text => {
            if (text && !controller.signal.aborted) setNotice({ text });
        }).catch(error => {
            if (!controller.signal.aborted) setNotice({ text: error instanceof Error ? error.message : '命令执行失败', error: true });
        }).finally(() => {
            if (pending.current === controller) pending.current = null;
            setManaging(false);
        });
    };
    const branch = (activate: boolean, throughMessageId?: string) => perform(async signal => {
        const row = await (chatMode ? branchChat : branchAgentConversation)(conversationId!, signal, throughMessageId);
        signal.throwIfAborted();
        if (chatMode) {
            if (activate) await chat.client?.load(row.id);
            if (chat.client?.getSnapshot().error) throw new Error(chat.client.getSnapshot().error);
            await chat.client?.list();
        } else {
            props.conversationChanged(row.id);
            if (activate && !await client.switchConversation(row.id)) return '分支已创建，可从最近会话打开';
            props.activeProjectView();
        }
        return (activate ? '已切换到「' : '已创建「') + row.title + '」';
    });
    const compact = () => perform(async signal => {
        const { before, after } = await (chatMode ? compactChat : compactAgentConversation)(conversationId!, signal);
        if (before <= after) return '当前上下文已足够精简，聊天记录已保留';
        return '上下文从 ' + before.toLocaleString() + ' 字符压缩至 ' + after.toLocaleString() + ' 字符，聊天记录已保留';
    });
    const archive = () => perform(async signal => {
        if (chatMode) {
            await archiveChat(conversationId!, true, signal);
            signal.throwIfAborted(); chat.client?.newConversation(); await chat.client?.list();
            return '已在本机归档，可在「历史 → 已归档」中恢复';
        }
        const row = await updateAgentConversation(conversationId!, { archived: true });
        signal.throwIfAborted(); client.conversationUpdated(row);
        props.conversationChanged(row.id); props.newConversation();
        return '会话已归档，可在「已归档」中恢复';
    });
    const managePlugins = () => {
        if (chatMode && conversationId) sessionStorage.setItem('glrich.desktop.extension-conversation', conversationId);
        else sessionStorage.removeItem('glrich.desktop.extension-conversation');
        openSettings('extensions', '插件扩展');
    };
    const servers = props.connections.filter(item => item.profile !== 'cli');
    const test = (item: Connection) => perform(async signal => {
        const rows = await extensionRequest<Connection[]>('/' + encodeURIComponent(item.id) + '/test', 'POST', {}, signal);
        const result = rows.find(row => row.id === item.id);
        props.refreshConnections();
        if (!result?.connected || result.error) throw new Error(result?.error || item.name + ' 连接失败');
        return item.name + ' 已连接，发现 ' + (result.tools?.length || 0) + ' 个工具';
    });
    const model = props.models.find(item => item.value === (props.modelId || 'site-default'));
    commands.push(
        { key: 'mcp', icon: PlugZap, label: 'MCP', detail: '显示 MCP 服务器状态', aliases: 'servers', onOpen: props.refreshConnections,
            children: [...servers.map(item => ({
                key: 'server-' + item.id, icon: item.profile === 'blender' ? Box : Plug, label: item.name, detail: report(item),
                run: () => item.enabled ? test(item) : managePlugins(),
            })), { key: 'configure-mcp', icon: Settings2, label: '管理 MCP', detail: '添加服务器、配置工具与授权', run: managePlugins }] },
        { key: 'models', icon: Cpu, label: '模型', detail: model?.label || '切换当前模型', aliases: 'model provider',
            children: props.models.map(item => ({ key: item.value, label: item.label, icon: item === model ? Check : item.value === 'manage-providers' ? Settings2 : Cpu,
                detail: item === model ? '当前模型' : undefined, disabled: item.disabled, run: () => props.selectModel(item.value) })) },
        { key: 'branch', icon: GitBranch, label: '创建聊天分支', detail: hasReply ? '从当前聊天继续，保留原会话' : '完成一轮对话后可用', aliases: 'branch fork', disabled: !hasReply,
            children: [
                { key: 'switch-branch', icon: GitFork, label: '创建并切换', detail: '复制对话文本，独立继续', run: () => branch(true) },
                { key: 'keep-branch', icon: GitBranch, label: '仅创建分支', detail: '保持当前会话打开', run: () => branch(false) },
            ] },
        { key: 'init', icon: FilePlus2, label: '初始化', detail: '创建或编辑' + (projectId ? '项目' : '工作台') + '指令 AGENTS.md', aliases: 'init instructions', run: () => setEditInstructions(true) },
        { key: 'compact', icon: CircleDashed, label: '压缩', detail: hasReply ? '精简模型上下文，保留聊天记录' : '完成一轮对话后可用', aliases: 'compact compress', disabled: !hasReply, run: compact },
        { key: 'copy', icon: ClipboardCopy, label: '复制聊天', detail: '复制已加载的对话正文', aliases: 'copy share', disabled: !messages.length, run: () => perform(async () => {
            await navigator.clipboard.writeText(messages.map(row => (row.role === 'user' ? '我' : 'AI 助手') + '\n' + row.content).join('\n\n'));
            return '已复制对话正文';
        }) },
        { key: 'archive', icon: Archive, label: '归档', detail: chatMode ? '在本机归档当前问答' : '归档当前会话', aliases: 'archive', disabled: !conversationId, run: archive },
        { key: 'new', icon: MessageSquarePlus, label: '新建会话', detail: '开始一段空白对话', aliases: 'new clear', run: () => chatMode ? chat.client?.newConversation() : props.newConversation() },
    );
    if (!chatMode) commands.push(
        { key: 'plan', icon: Workflow, label: props.planOnly ? '执行' : '仅规划', detail: props.planOnly ? '恢复正常执行模式' : '生成计划后等待手动执行', aliases: 'plan execute', run: props.togglePlan },
        { key: 'attach', icon: Paperclip, label: '添加附件', detail: '选择本地图片、文档或数据', aliases: 'attach file', run: props.attach },
        { key: 'sidebar', icon: PanelLeft, label: '会话列表', detail: props.sidebar ? '收起左侧会话列表' : '显示最近与已归档会话', aliases: 'history sidebar', run: props.toggleSidebar },
    );
    commands.push(
        { key: 'manage-skills', icon: BookOpen, label: '技能库', detail: '安装与管理本机技能', aliases: 'skills', run: () => openSettings('skills', '技能库') },
        { key: 'manage-plugins', icon: Puzzle, label: '插件扩展', detail: '管理应用、MCP 和 CLI', aliases: 'extensions plugins', run: managePlugins },
    );
    if (!chatMode && host.choosePageData) commands.push({ key: 'data', label: '选择数据源', icon: Box, detail: '引用当前页的数据', run: host.choosePageData });
    if (!chatMode) for (const shortcut of host.shortcuts || []) {
        commands.push({ key: 'shortcut-' + shortcut.input, icon: SquarePen, label: shortcut.label,
            detail: '填入操作建议，可编辑后发送', aliases: shortcut.input, insert: shortcut.input });
    }
    return {
        commands,
        branchAt: hasReply ? (id: string) => branch(true, id) : undefined,
        compact: hasReply ? compact : undefined,
        feedback: notice && <div className="agent-command-feedback" role={notice.error ? 'alert' : 'status'}>
            <span>{notice.text}</span><IconButton size="sm" variant="ghost" label="关闭命令提示" onClick={() => setNotice(undefined)}><X size={14} /></IconButton>
        </div>,
        dialog: editInstructions && <Instructions projectId={projectId} close={text => { setEditInstructions(false); if (text) setNotice({ text }); }} />,
    };
}
