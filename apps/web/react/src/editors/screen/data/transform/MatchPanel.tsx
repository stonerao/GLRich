import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@w3d/ui';
import type { DataRecord, ScreenComponent } from '@w3d/screen-core';
import { Sparkles } from 'lucide-react';
import { readToken } from '../../../../api/client';
import type { useRequestPreview } from '../preview/useRequestPreview';
import type { DataResponse } from '../runtime';
import { matchComponentData } from './match';

export function TransformMatchPanel({ component, projectId, pageUid, preview, currentSource, staticMode, disabled, prepare, change }: {
    component: ScreenComponent; projectId: string; pageUid: string;
    preview: ReturnType<typeof useRequestPreview>; currentSource?: DataResponse; staticMode: boolean; disabled?: boolean;
    prepare: () => boolean; change: (config: DataRecord) => void;
}) {
    const [prompt, setPrompt] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const [receipt, setReceipt] = useState<{ matched: number; warnings: string[] }>();
    const controller = useRef<AbortController | null>(null);
    const owner = JSON.stringify([preview.key, component.request, projectId, pageUid, disabled]);
    const current = useRef(owner);
    current.current = owner;
    useEffect(() => () => controller.current?.abort(), [owner]);

    async function run() {
        if (controller.current || disabled || !prepare()) return;
        const pending = new AbortController(), token = readToken();
        controller.current = pending;
        setBusy(true); setReceipt(undefined); setError('');
        const fresh = () => !pending.signal.aborted && owner === current.current && token === readToken();
        try {
            let sample = staticMode ? currentSource : preview.result || currentSource;
            if (staticMode && !sample) throw Error('请先在组件的数据内容中填写静态数据。');
            if (!staticMode && sample && !preview.result) preview.remember(sample);
            if (!sample) {
                const sent = await preview.send();
                if (!fresh()) return;
                if (!sent?.result) throw Error(sent?.error || '请求配置已变化，请重新匹配。');
                sample = sent.result;
            }
            const result = await matchComponentData(component, sample, { projectId, pageUid }, prompt.trim(), pending.signal);
            if (!fresh()) return;
            if (result.config) change(result.config);
            setReceipt(result);
        } catch (reason) {
            if (fresh()) setError(reason instanceof Error ? reason.message : '数据匹配失败');
        } finally {
            if (controller.current === pending) {
                controller.current = null;
                setBusy(false);
            }
        }
    }
    return <section className="screen-request-section" aria-label="一键匹配数据">
        <div className="screen-transform-match">
            <Input aria-label="匹配提示词（选填）" data-staged-draft-ignore placeholder="匹配提示词（选填），例如：将今日告警数填到指标值" value={prompt}
                disabled={busy || disabled} maxLength={1000} onChange={event => setPrompt(event.target.value)}
                onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void run(); } }} />
            <Button type="button" size="sm" variant="primary" disabled={disabled || busy || preview.loading} onClick={() => void run()}>
                <Sparkles size={14} aria-hidden="true" />{busy ? (preview.loading ? '正在读取数据…' : '正在匹配…') : '一键匹配'}
            </Button>
            {busy && <Button type="button" size="sm" variant="ghost" onClick={() => { controller.current?.abort(); if (preview.loading) preview.cancel(); }}>停止</Button>}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {receipt && <div role="status">
            <p>{receipt.matched ? '已匹配 ' + receipt.matched + ' 项，可预览后确认应用。' : '没有新增匹配。'}</p>
            {receipt.warnings.length > 0 && <ul className="muted">{receipt.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
        </div>}
    </section>;
}
