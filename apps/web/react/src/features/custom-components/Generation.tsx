import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, FormField, Spinner, Textarea } from '@w3d/ui';
import { useAction } from '../data/useResource';
import { customAccountRequest, generateCustomSource, type GeneratedCustomSource } from './api';
import type { CustomSource } from './source';

export function useComponentGeneration(actor: string) {
    const [prompt, setPrompt] = useState(''), [result, setResult] = useState<GeneratedCustomSource | null>(null);
    const action = useAction(), pending = useRef<AbortController | null>(null);
    useEffect(() => () => pending.current?.abort(), []);

    const generate = (apply: (source: CustomSource) => void, currentCode?: CustomSource, previewError?: string) => {
        if (!prompt.trim() || pending.current) return;
        const controller = new AbortController();
        pending.current = controller;
        void action.run(async () => {
            try {
                return await customAccountRequest(actor, () => generateCustomSource({
                    requirement: prompt.trim(), currentCode, previewError: previewError?.slice(0, 500),
                }, controller.signal));
            } catch (error) {
                if (!controller.signal.aborted) throw error;
                return null;
            } finally {
                pending.current = null;
            }
        }, generated => {
            if (!generated || controller.signal.aborted) return;
            const { template, script, style, manifest } = generated;
            apply({ template, script, style, manifest });
            setResult(generated);
            setPrompt('');
        });
    };
    return { prompt, setPrompt, result, busy: action.busy, error: action.error, generate, stop: () => pending.current?.abort() };
}

export function GenerationPanel({ generation, disabled, hasSource, submit }: {
    generation: ReturnType<typeof useComponentGeneration>; disabled: boolean; hasSource: boolean; submit: () => void;
}) {
    const { prompt, setPrompt, busy, stop, error, result } = generation;
    return <form className="custom-generation-panel" onSubmit={event => { event.preventDefault(); submit(); }}>
        <FormField label="组件提示词">{props => <Textarea {...props} rows={7} maxLength={4000}
            placeholder={hasSource ? '例如：保留现有布局，增加背景色设置和点击事件。' : '例如：制作一张温度状态卡，显示标题、读数和状态，允许修改强调色与阈值。'}
            value={prompt} disabled={disabled || busy} onChange={event => setPrompt(event.target.value)} />}</FormField>
        <div className="custom-library-actions">
            <Button type="submit" variant="primary" disabled={disabled || busy || !prompt.trim()}><Sparkles size={16} />{hasSource ? '生成修改' : 'AI 生成组件'}</Button>
            {busy && <Button onClick={stop}>停止生成</Button>}
        </div>
        {busy && <div className="custom-generation-status" role="status"><Spinner label="正在生成" />正在生成组件，完成后会刷新预览。</div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {result && <div className="custom-generation-result" role="status">
            <strong>已更新组件草稿</strong>
            {result.summary && <p>{result.summary}</p>}
            {result.warnings.length > 0 && <ul>{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
        </div>}
    </form>;
}
