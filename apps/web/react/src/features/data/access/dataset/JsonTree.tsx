import { Button, CommitTextField } from '@w3d/ui';

export function JsonTree({ name, value, disabled, change }: {
    name: string; value: unknown; disabled?: boolean;
    change: (value: unknown) => void;
}) {
    if (value && typeof value === 'object') {
        const entries = Object.entries(value);
        return <details className="access-json-node" open>
            <summary><code>{name}</code> <span className="muted">{Array.isArray(value) ? '数组' : '对象'} · {entries.length}</span></summary>
            <div className="access-json-children">
                {entries.map(([key, child]) => <JsonTree key={key} name={key} value={child} disabled={disabled}
                    change={next => {
                        if (Array.isArray(value)) change(value.map((item, index) => String(index) === key ? next : item));
                        else change({ ...value, [key]: next });
                    }} />)}
                {Array.isArray(value) && !disabled && <Button size="sm" variant="ghost" onClick={() => change([...value, null])}>追加元素</Button>}
            </div>
        </details>;
    }
    return <div className="access-json-leaf">
        <code>{name}</code>
        <JsonLeaf name={name} value={value} disabled={disabled} change={change} />
    </div>;
}

function JsonLeaf({ name, value, disabled, change }: {
    name: string; value: unknown; disabled?: boolean; change: (value: unknown) => void;
}) {
    const commit = (text: string) => {
        if (text === '') { change(null); return; }
        try { change(JSON.parse(text) as unknown); }
        catch { change(text); }
    };
    return <CommitTextField label={'JSON 字段 ' + name} value={JSON.stringify(value ?? null)} disabled={disabled}
        onValueCommit={commit} />;
}
