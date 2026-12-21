import { ArrowUpRight, Box, Layers, MessageSquareText } from 'lucide-react';
import { Button } from '@w3d/ui';
import type { AgentHost, AgentMessage } from '../core/types';
import { AgentMarkdown } from '../messages/Markdown';
import { MessageActions } from './Controls';

interface MessageProps {
    message: AgentMessage;
    edit?: (text: string) => void;
    branch?: (id: string) => void;
    regenerate?: () => void;
    report: (error: unknown) => void;
    inspect?: () => void;
}

export function ThreadMessage({ message, edit, branch, regenerate, report, inspect }: MessageProps) {
    const user = message.role === 'user';
    return <article data-message-id={message.id} className={'react-agent-message is-' + message.role + (message.failed ? ' is-error' : '')}
        aria-label={user ? '你' : '助手'}>
        {message.content && (user ? <p>{message.content}</p> : <AgentMarkdown content={message.content} />)}
        {message.parts?.map((part, index) => part.type === 'image' && (part.dataUrl || part.url)
            ? <img key={index} src={part.dataUrl || part.url} alt={'附件图像 ' + (index + 1)} loading="lazy" /> : null)}
        <div className="agent-message-end">
            {!!message.content && <MessageActions text={message.content} edit={user && edit ? () => edit(message.content) : undefined}
                branch={!user && branch ? () => branch(message.id) : undefined} regenerate={regenerate} error={report} />}
            {inspect && <Button size="sm" variant="ghost" onClick={inspect}>查看任务</Button>}
        </div>
    </article>;
}

export function Welcome({ host, chat, fill, blocked }: { host: AgentHost; chat: boolean; fill: (text: string) => void; blocked: boolean }) {
    const target = host.caption || host.label;
    const examples = chat ? [
        { label: '查看当前工作区的功能', input: '在' + target + '中可以完成哪些操作？' },
        { label: '如何使用技能和插件？', input: '在 GLRich 中如何选择技能、连接并授权插件？' },
        { label: '如何保存并预览项目？', input: '在 GLRich 中如何保存并预览项目？' },
    ] : host.key === 'project-hub' ? [
        { label: '浏览模板市场', input: '打开模板市场' },
        { label: '导入已有项目', input: '打开导入项目窗口' },
        { label: '查看发布管理', input: '打开发布管理' },
    ] : host.pageTarget && !host.runtimeOnly ? [
        { label: '列出项目中的页面', input: '当前项目有哪些页面？' },
        { label: '在本页添加桑基图', input: '在当前页面添加一个桑基图' },
        { label: '检查本页的数据绑定', input: '检查当前页面中哪些组件还需要绑定数据源。' },
    ] : host.shortcuts?.length ? host.shortcuts.slice(0, 3) : [
        { label: '了解当前工作区', input: '介绍' + target + '的常用功能。' },
        { label: '查看可用操作', input: '在' + target + '中可以完成哪些操作？' },
        { label: '选择技能和插件', input: '在 GLRich 中如何为当前任务选择技能和插件？' },
    ];
    return <div className="react-agent-welcome">
        <h2>{chat ? '想了解什么？' : host.runtimeOnly ? '需要查看哪些场景信息？' : '想在这里做什么？'}</h2>
        <section className="react-agent-shortcuts" aria-label="当前工作区快捷操作">
            {examples.map((item, index) => {
                const Icon = [Box, Layers, MessageSquareText][index];
                return <Button key={item.input} variant="ghost" disabled={blocked} onClick={() => fill(item.input)}>
                    <Icon size={16} /><span>{item.label}</span><ArrowUpRight size={14} />
                </Button>;
            })}
        </section>
    </div>;
}
