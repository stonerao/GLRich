import { FieldRow, PaintPicker, type ColorValue } from '@w3d/ui';

export function GradientColorSetting({ value, disabled, onCommit }: {
    value: ColorValue;
    disabled?: boolean;
    onCommit(value: ColorValue): void;
}) {
    return <FieldRow label="渐变颜色">
        <PaintPicker label="渐变颜色" title="渐变颜色" value={value} mode="full" display="modal" disabled={disabled} onValueChange={onCommit} />
    </FieldRow>;
}
