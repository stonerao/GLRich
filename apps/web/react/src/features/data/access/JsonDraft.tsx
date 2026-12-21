import { useEffect, useState } from 'react';
import { Button, Textarea } from '@w3d/ui';

export function JsonDraft({ label, value, change, shape = 'object', disabled }: { label: string; value: unknown; change: (value: unknown) => void; shape?: 'object' | 'array'; disabled?: boolean }) {
    const committed = JSON.stringify(value ?? (shape === 'array' ? [] : {}), null, 2), [draft, setDraft] = useState(committed), [error, setError] = useState('');
    useEffect(() => { setDraft(committed); setError(''); }, [committed]);
    return <div className="access-json"><Textarea aria-label={label} value={draft} disabled={disabled} rows={10} spellCheck={false} onChange={event => { setDraft(event.target.value); setError(''); }} />
        {draft !== committed && <div className="access-actions"><span className="muted">修改尚未应用</span><Button size="sm" disabled={disabled} onClick={() => { setDraft(committed); setError(''); }}>取消修改</Button><Button size="sm" disabled={disabled} onClick={() => {
            try { const next: unknown = JSON.parse(draft); if (!next || typeof next !== 'object' || Array.isArray(next) !== (shape === 'array')) throw Error(shape === 'array' ? '需要 JSON 数组' : '需要 JSON 对象'); change(next); setError(''); }
            catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 无效'); }
        }}>应用配置</Button></div>}{error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
