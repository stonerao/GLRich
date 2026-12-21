import { useEffect, useId, useRef, useState } from 'react';
import { Badge, Button, Textarea } from '@w3d/ui';
import { variableDraftPromptLimit, variableDraftRequestSchema, variableDraftResultSchema, type VariableDraft, type VariableDraftResult } from '@w3d/contracts/schemas';
import { readToken, requestData } from '../../../api/client';
import { VariableDraftReview } from './DraftReview';

export function VariablePromptDraft({ existingNames, disabled, apply, saveSelected }: {
    existingNames: ReadonlySet<string>; disabled?: boolean; apply: (draft: VariableDraft) => void; saveSelected: (drafts: VariableDraft[]) => void;
}) {
    const [prompt, setPrompt] = useState('');
    const [result, setResult] = useState<VariableDraftResult | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const promptId = useId();
    const active = useRef<AbortController | null>(null);
    useEffect(() => () => { active.current?.abort(); active.current = null; }, []);

    const clearResult = () => { setResult(null); setError(''); };
    const parse = async () => {
        if (disabled || active.current) return;
        const request = variableDraftRequestSchema.safeParse({ prompt });
        if (!request.success) { setError('请检查提示词内容和长度。'); return; }
        const controller = new AbortController(), token = readToken();
        active.current = controller;
        clearResult(); setBusy(true);
        try {
            const response = await requestData<unknown>('/ai/parse/variable', { method: 'POST', data: request.data, signal: controller.signal, timeout: 120000 });
            if (active.current !== controller) return;
            if (token !== readToken()) throw Error('登录身份已变化，请重新解析。');
            const parsed = variableDraftResultSchema.safeParse(response);
            if (!parsed.success) throw Error('变量草稿格式有误，请重试。');
            setResult(parsed.data);
        } catch (reason) {
            if (active.current === controller) setError(reason instanceof Error ? reason.message : '提示词解析失败');
        } finally {
            if (active.current === controller) { active.current = null; setBusy(false); }
        }
    };

    const drafts = result?.status === 'draft' ? result.variables : [];
    return <div className="page-variable-prompt">
        <div className="page-variable-prompt-input">
            <label htmlFor={promptId}>提示词</label>
            <Textarea id={promptId} aria-label="变量提示词" placeholder="粘贴数据并说明要提取的内容。可在数据前后填写说明，也可要求一次提取多个变量。"
                rows={12} maxLength={variableDraftPromptLimit} value={prompt} disabled={disabled || busy} onChange={event => { setPrompt(event.target.value); clearResult(); }} />
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="page-variable-parse-actions">
                {busy && <Button size="sm" onClick={() => { active.current?.abort(); active.current = null; setBusy(false); }}>停止解析</Button>}
                <Button size="sm" variant="primary" loading={busy} disabled={disabled || !prompt.trim()} onClick={() => { void parse(); }}>{busy ? '正在解析…' : '解析提示词'}</Button>
            </div>
        </div>
        <section className="page-variable-prompt-result" aria-label="解析结果" aria-busy={busy}>
            <header><h3>解析结果</h3>{drafts.length > 1 && <Badge>{drafts.length} 个变量</Badge>}</header>
            {busy && <p role="status" className="muted">正在解析提示词…</p>}
            {!busy && !result && <p className="muted">解析后的变量数据将在这里显示。</p>}
            {result?.status === 'clarify' && <p role="status" className="muted">{result.question}</p>}
            {drafts.length > 0 && <VariableDraftReview drafts={drafts} existingNames={existingNames} disabled={disabled} apply={apply} saveSelected={saveSelected} />}
        </section>
    </div>;
}
