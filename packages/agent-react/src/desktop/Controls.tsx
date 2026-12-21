import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, CircleDashed, Copy, Crosshair, GitBranch, Pencil, Plus, RotateCcw, Square } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Popover, PopoverContent, PopoverAnchor, Select } from '@w3d/ui';

export function ComposerBar({ mode, selectMode, picker, menu, stop, stopping, disabled, sendLabel = '发送', canChoose }: {
    mode: string; selectMode: (mode: string) => void; picker?: ReactNode; menu: () => void; stop?: () => void;
    stopping?: boolean; disabled: boolean; sendLabel?: string; canChoose: boolean;
}) {
    return <div className="agent-composer-bar">
        <IconButton type="button" label="添加附件、技能或插件" variant="ghost" disabled={!canChoose} onClick={menu}><Plus size={19} /></IconButton>
        <Select label="发送方式" className="agent-mode-select" options={[
            { value: 'execute', label: '执行' }, { value: 'plan', label: '仅规划' }, { value: 'chat', label: '问答与插件' },
        ]} value={mode} onValueChange={selectMode} disabled={!canChoose} />
        {picker}
        {stop ? <IconButton type="button" className="agent-submit" label={stopping ? '停止中' : '停止'} disabled={stopping} onClick={stop}>
            <Square size={14} fill="currentColor" /></IconButton>
            : <IconButton type="submit" className="agent-submit" disabled={disabled} label={sendLabel}><ArrowUp size={19} /></IconButton>}
    </div>;
}

export function ContextLine({ target, pending, jump, away, unread, latest, messages, windowTokens, tokens, compact }: {
    target: string; pending?: string; jump: () => void; away: boolean; unread: boolean; latest: () => void;
    messages: readonly {content: string}[]; windowTokens?: number; tokens?: number; compact?: () => void;
}) {
    const [open, setOpen] = useState(false);
    return <div className="agent-context-line">
        <Crosshair size={14} /><span className="agent-context-target" title={target}>{target}</span>
        {away && <Button type="button" variant="ghost" size="sm" onClick={latest}><ArrowDown size={13} />{unread ? '新消息' : '最新'}</Button>}
        {pending && <Button type="button" variant="ghost" size="sm" onClick={jump}><ArrowUp size={13} />{pending}</Button>}
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverAnchor asChild><Button type="button" size="sm" variant="ghost" aria-label="查看上下文用量" aria-expanded={open} onClick={() => setOpen(!open)}>
                <CircleDashed size={14} />{tokens != null ? tokens.toLocaleString() : '上下文'}</Button></PopoverAnchor>
            <PopoverContent className="agent-context-info" side="top" align="end" sideOffset={6}>
                <strong>上下文用量</strong>
                {tokens != null && <p>上轮输入 {tokens.toLocaleString()} Token</p>}
                {windowTokens != null && <p>当前模型窗口 {windowTokens.toLocaleString()} Token</p>}
                <p>已加载 {messages.length} 条消息 · {messages.reduce((total, item) => total + item.content.length, 0).toLocaleString()} 个字符</p>
                <small>{tokens == null ? '暂无上轮 Token 数据。' : ''}可见正文不含场景、工具和系统指令。压缩只精简历史，不删除原消息。</small>
                {compact && <Button size="sm" type="button" onClick={() => { setOpen(false); compact(); }}>压缩上下文</Button>}
            </PopoverContent>
        </Popover>
    </div>;
}

export function MessageActions({ text, edit, branch, regenerate, error }: {
    text: string; edit?: () => void; branch?: () => void; regenerate?: () => void; error: (error: unknown) => void;
}) {
    const [copied, setCopied] = useState(false);
    const [confirm, setConfirm] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true); window.setTimeout(() => setCopied(false), 1600);
        } catch (reason) { error(reason); }
    };
    return <div className="agent-message-actions">
        <IconButton label={copied ? '已复制' : '复制消息'} size="sm" variant="ghost" onClick={() => void copy()}>
            {copied ? <Check size={14} /> : <Copy size={14} />}</IconButton>
        {edit && <IconButton label="编辑原问题" size="sm" variant="ghost" onClick={edit}><Pencil size={14} /></IconButton>}
        {branch && <IconButton label="从此处创建分支" size="sm" variant="ghost" onClick={branch}><GitBranch size={14} /></IconButton>}
        {regenerate && <IconButton label="重新生成" size="sm" variant="ghost" onClick={() => setConfirm(true)}><RotateCcw size={14} /></IconButton>}
        {confirm && <Dialog open onOpenChange={setConfirm}><DialogContent title="重新生成回复？"
            description="将原问题作为新一轮发送，保留原回复。使用当前模型，不重复附加文件或调用已选插件。涉及编辑时只生成计划。">
            <div className="react-agent-actions">
                <Button onClick={() => setConfirm(false)}>取消</Button>
                <Button disabled={!regenerate} variant="primary" onClick={() => { setConfirm(false); regenerate?.(); }}>重新生成</Button>
            </div>
        </DialogContent></Dialog>}
    </div>;
}
