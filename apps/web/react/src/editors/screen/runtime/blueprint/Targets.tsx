import { useState } from 'react';
import { Checkbox, Input } from '@w3d/ui';

export function ActionTargets({ options, selected, disabled, change }: {
    options: Array<{ id: string; label: string }>;
    selected: string[];
    disabled: boolean;
    change: (ids: string[]) => void;
}) {
    const [query, setQuery] = useState('');
    const keyword = query.trim().toLocaleLowerCase();
    const targets = options.filter((target) => (target.label + ' ' + target.id).toLocaleLowerCase().includes(keyword));
    return (
        <fieldset className="blueprint-targets">
            <legend>动作目标组件</legend>
            <Input aria-label="搜索动作目标" data-staged-draft-ignore value={query} disabled={disabled}
                placeholder="搜索名称或组件 ID" onChange={(event) => setQuery(event.target.value)} />
            {targets.map((target) => (
                <label key={target.id}>
                    <Checkbox aria-label={'目标组件 ' + target.label} checked={selected.includes(target.id)} disabled={disabled}
                        onCheckedChange={(value) => change(value === true ? [...new Set([...selected, target.id])] : selected.filter((id) => id !== target.id))} />
                    <span>{target.label}</span>
                </label>
            ))}
            {!targets.length && <p role="status" className="muted">没有匹配的组件。</p>}
        </fieldset>
    );
}
