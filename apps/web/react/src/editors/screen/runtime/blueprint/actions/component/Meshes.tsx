import { useState } from 'react';
import { Checkbox, CommitTextField, Input } from '@w3d/ui';
import { componentMeshes, meshArgumentNames, type SceneActionComponent } from './model';

export function MeshArguments({ label, value, component, components, disabled, change }: {
    label: string;
    value: unknown;
    component?: SceneActionComponent;
    components: SceneActionComponent[];
    disabled: boolean;
    change: (value: string[]) => void;
}) {
    const [query, setQuery] = useState('');
    const selected = meshArgumentNames(value), keyword = query.trim().toLocaleLowerCase();
    const options = componentMeshes(component, components).filter((item) => item.label.toLocaleLowerCase().includes(keyword));
    return (
        <div className="blueprint-fields">
            <CommitTextField label={label} multiline rows={3} value={selected.join('\n')} disabled={disabled}
                onValueCommit={(text) => change(text.split('\n').filter(Boolean))} />
            <Input aria-label={'搜索' + label} data-staged-draft-ignore value={query} disabled={disabled}
                placeholder="搜索模型节点" onChange={(event) => setQuery(event.target.value)} />
            <div className="blueprint-targets" aria-label={label + '可选模型节点'}>
                {options.map((option) => (
                    <label key={option.value}>
                        <Checkbox aria-label={option.label} checked={selected.includes(option.value)} disabled={disabled}
                            onCheckedChange={(checked) => change(checked === true ? [...new Set([...selected, option.value])] : selected.filter((value) => value !== option.value))} />
                        {option.label}
                    </label>
                ))}
                {!options.length && <p role="status" className="muted">没有匹配的模型节点，可在上方填写名称。</p>}
            </div>
        </div>
    );
}
