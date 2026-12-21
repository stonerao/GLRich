import { FieldRow, InlineColorPicker } from '@w3d/ui';

export function InlineTextColor({ value, disabled, onCommit }: {
    value: string | null;
    disabled?: boolean;
    onCommit(value: string): void;
}) {
    return (
        <FieldRow label="文字颜色">
            <InlineColorPicker label="文字颜色" value={value} disabled={disabled} onValueChange={onCommit} />
        </FieldRow>
    );
}
