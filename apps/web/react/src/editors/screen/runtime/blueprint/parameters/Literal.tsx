import type { BlueprintScalar } from '@w3d/screen-core/blueprint';
import { FieldRow, Select, ValueField } from '@w3d/ui';

const literals = {
    string: { label: '文本', value: '' },
    number: { label: '数字', value: 0 },
    boolean: { label: '布尔', value: false },
    null: { label: '空值', value: null }
};

export function BlueprintLiteralInput({ label, value, change, disabled }: {
    label: string;
    value: BlueprintScalar;
    change: (value: BlueprintScalar) => void;
    disabled?: boolean;
}) {
    const type = value === null ? 'null' : typeof value;
    return <>
        <FieldRow label={label + '类型'}>
            <Select label={label + '类型'} value={type} disabled={disabled}
                options={Object.entries(literals).map(([value, item]) => ({ value, label: item.label }))}
                onValueChange={(next) => change(literals[next as keyof typeof literals].value)} />
        </FieldRow>
        {type === 'null' ? <FieldRow label={label}><code>null</code></FieldRow> :
            <FieldRow label={label}>
                <ValueField definition={{ label, kind: type === 'string' ? 'text' : type as 'number' | 'boolean' }}
                    value={value} disabled={disabled} onValueCommit={next => change(next as BlueprintScalar)} />
            </FieldRow>}
    </>;
}
