import { useId, useRef, useState } from 'react';
import { Button, Input } from '@w3d/ui';

export interface EditSnapshot { available: boolean; parts: readonly unknown[] }
export interface EditFailure { message: string; retry: boolean }

export function sameEditSnapshot(left: EditSnapshot, right: EditSnapshot) {
    return left.available && right.available && left.parts.length === right.parts.length && left.parts.every((value, index) => Object.is(value, right.parts[index]));
}

export function GuardedInput({ label, value, rendered, current, commit, pending, disabled, placeholder, numeric = false }: {
    label: string; value: string; rendered: EditSnapshot; current: () => EditSnapshot;
    commit(value: string, expected: EditSnapshot): EditFailure | null; pending?(active: boolean): void;
    disabled?: boolean; placeholder?: string; numeric?: boolean;
}) {
    const [text, setText] = useState<string | null>(null), [failure, setFailure] = useState<EditFailure | null>(null), errorId = useId();
    const draft = useRef<string | null>(null), start = useRef<{ value: string; snapshot: EditSnapshot } | null>(null);
    const clear = () => { draft.current = null; start.current = null; setText(null); setFailure(null); pending?.(false); };
    const attempt = (snapshot: EditSnapshot, confirmed: boolean) => {
        if (draft.current === null) return;
        if (!confirmed && draft.current === start.current?.value) { clear(); return; }
        const result = commit(draft.current, snapshot);
        if (result) setFailure(result); else clear();
    };
    return <div>
        <Input aria-label={label} type={numeric ? 'number' : 'text'} inputMode={numeric ? 'decimal' : undefined} min={numeric ? 1 : undefined} step={numeric ? 1 : undefined}
            value={text ?? value} disabled={disabled && text === null} placeholder={placeholder} aria-invalid={Boolean(failure)} aria-describedby={failure ? errorId : undefined} data-mogl-escape-cancel="" data-mogl-commit-field=""
            data-mogl-pending-input={text !== null ? '' : undefined}
            onFocus={() => { if (draft.current === null) start.current = { value, snapshot: rendered }; }}
            onChange={event => {
                if (!start.current) start.current = { value, snapshot: rendered };
                if (draft.current === null) pending?.(true);
                draft.current = event.target.value; setText(event.target.value); setFailure(null);
            }}
            onBlur={() => { if (draft.current !== null && start.current) attempt(start.current.snapshot, false); else start.current = null; }}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); else if (event.key === 'Escape') { clear(); event.stopPropagation(); } }} />
        {failure && <div><p id={errorId} role="alert" className="form-error">{failure.message}</p>{failure.retry && <><p className="muted">当前值：{rendered.available ? value || '（空）' : '字段不可用'}</p><Button size="sm" variant="secondary" disabled={!rendered.available} aria-label={'按当前配置保存 ' + label} onClick={() => attempt(current(), true)}>按当前配置保存</Button></>}
            <Button size="sm" variant="ghost" aria-label={'放弃输入 ' + label} onClick={clear}>放弃输入</Button></div>}
    </div>;
}
