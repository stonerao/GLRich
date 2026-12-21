import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Dialog, DialogContent, Select, Textarea } from '@w3d/ui';
import { codeEditBlocks, codeEditRequestSchema, codeEditResultSchema, type CodeEditRequest } from '@w3d/contracts/schemas';
import { readToken, requestData } from '../../api/client';
import { CodeDiff } from './diff';

export type CodeAIOptions = Pick<CodeEditRequest, 'block' | 'event' | 'references'> & { onApply?: () => void };
export type CodeEditSnapshot = { source: string; version: number; uri: string; start: number; end: number; cursor: number };
type Scope = CodeEditRequest['scope'];
type Proposal = { replacement: string; explanation: string; start: number; end: number };
type EditTarget = { snapshot: CodeEditSnapshot; token: string; context: string };

export function CodeAI({ options, disabled, capture, apply }: { options: CodeAIOptions; disabled: boolean;
    capture: () => CodeEditSnapshot | null; apply: (snapshot: CodeEditSnapshot, proposal: Proposal) => boolean;
}) {
    const { block, event, references } = options, rule = codeEditBlocks[block];
    const context = JSON.stringify([block, event, references]);
    const latest = useRef({ context, disabled }); latest.current = { context, disabled };
    const active = useRef<AbortController | null>(null);
    const [target, setTarget] = useState<EditTarget | null>(null);
    const [scope, setScope] = useState<Scope>('document'), [prompt, setPrompt] = useState('');
    const [proposal, setProposal] = useState<Proposal | null>(null), [notice, setNotice] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    useEffect(() => () => { active.current?.abort(); }, []);
    const close = () => { active.current?.abort(); active.current = null; setBusy(false); setTarget(null); };
    const open = () => {
        const snapshot = capture();
        if (!snapshot) return;
        setTarget({ snapshot, token: readToken(), context });
        setScope(snapshot.end > snapshot.start ? 'selection' : 'document');
        setPrompt(''); setProposal(null); setNotice(''); setError('');
    };
    const isCurrent = (owner: EditTarget) => {
        const current = capture();
        return !latest.current.disabled && owner.token === readToken() && owner.context === latest.current.context &&
            current?.uri === owner.snapshot.uri && current.version === owner.snapshot.version && current.source === owner.snapshot.source;
    };
    const ask = async () => {
        if (!target || active.current) return;
        if (!isCurrent(target)) { setError('代码或编辑区块已变化，请关闭后重新打开 AI 编辑'); return; }
        const { snapshot } = target;
        const start = scope === 'selection' ? snapshot.start : scope === 'insert' ? snapshot.cursor : 0;
        const end = scope === 'selection' ? snapshot.end : scope === 'insert' ? snapshot.cursor : snapshot.source.length;
        const parsed = codeEditRequestSchema.safeParse({ block, event, references, scope, prompt, source: snapshot.source, start, end,
            previousReplacement: proposal?.replacement });
        if (!parsed.success) { setError('请输入提示词。代码最多支持 16000 字符，请缩短后重试。'); return; }
        const controller = new AbortController(); active.current = controller;
        setBusy(true); setProposal(null); setNotice(''); setError('');
        try {
            const response = await requestData<unknown>('/ai/edit/code', { method: 'POST', data: parsed.data, signal: controller.signal, timeout: 120000 });
            if (active.current !== controller) return;
            if (!isCurrent(target)) throw Error('代码或编辑区块已变化，请关闭后重新打开 AI 编辑');
            const result = codeEditResultSchema.parse(response);
            if (result.status === 'clarify') setNotice(result.question);
            else if (result.replacement === snapshot.source.slice(start, end)) setNotice('当前代码已经符合本次要求。');
            else { setProposal({ ...result, start, end }); setPrompt(''); }
        } catch (reason) {
            if (active.current === controller) setError(reason instanceof Error ? reason.message : 'AI 编辑失败');
        } finally {
            if (active.current === controller) { active.current = null; setBusy(false); }
        }
    };
    const commit = () => {
        if (!target || !proposal) return;
        if (!isCurrent(target) || !apply(target.snapshot, proposal)) { setError('代码或编辑区块已变化，请关闭后重新生成'); return; }
        options.onApply?.(); close();
    };
    return <div className="mogl-code-ai">
        <div className="mogl-code-ai-bar"><span className="muted">{rule.format}</span>
            <Button size="sm" variant="secondary" aria-haspopup="dialog" disabled={disabled} onClick={open}><Sparkles size={14} aria-hidden="true" />AI 编辑</Button></div>
        <details><summary>格式说明</summary><p>{rule.parameters}</p><p>{rule.result}</p><pre>{rule.example}</pre></details>
        {target && <Dialog open onOpenChange={value => { if (!value) close(); }}><DialogContent title={'AI 编辑 · ' + rule.title}
            description={rule.format + (event ? ' 当前事件为 ' + event + '。' : '')} className="mogl-code-ai-dialog" onInteractOutside={e => e.preventDefault()}>
            <div className="mogl-code-ai-input"><Textarea aria-label="AI 编辑提示词" placeholder={proposal ? '补充修改要求' : '例如，保留现有行为，给选中的逻辑加上判空处理'} rows={3} maxLength={2000}
                value={prompt} disabled={busy} onChange={e => { setPrompt(e.target.value); setNotice(''); setError(''); }} />
                <div className="mogl-code-ai-bar"><Select label="AI 编辑范围" value={scope} disabled={busy} onValueChange={value => { setScope(value as Scope); setProposal(null); setNotice(''); }} options={[
                    { value: 'selection', label: '修改选区', disabled: target.snapshot.start === target.snapshot.end },
                    { value: 'insert', label: '在光标处插入' }, { value: 'document', label: target.snapshot.source.trim() ? '修改全文' : '生成代码' },
                ]} /><Button size="sm" loading={busy} disabled={!prompt.trim() || disabled} onClick={() => { void ask(); }}>{busy ? '生成中…' : '生成建议'}</Button></div></div>
            {notice && <p role="status">{notice}</p>}
            {proposal && <><p role="status">{proposal.explanation}</p><CodeDiff before={target.snapshot.source}
                after={target.snapshot.source.slice(0, proposal.start) + proposal.replacement + target.snapshot.source.slice(proposal.end)} /></>}
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="dialog-actions"><Button onClick={close}>{busy ? '停止生成' : '关闭'}</Button>
                {proposal && <Button variant="primary" onClick={commit}>应用到草稿</Button>}</div>
        </DialogContent></Dialog>}
    </div>;
}
