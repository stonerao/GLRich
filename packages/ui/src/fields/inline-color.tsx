import { ColorPicker, type ColorPickerProps } from './color.js';
import { DEFAULT_PRESETS, getCssGradientFirstColor, type ColorPickerSize } from './paint-value.js';

export interface InlineColorPickerProps extends Omit<ColorPickerProps, 'value' | 'format' | 'compact' | 'allowInvalidText' | 'commitOnClose'> {
    value?: string | null;
    size?: ColorPickerSize;
    format?: 'hex' | 'hexa' | 'rgb' | 'rgba' | 'hsl' | 'hsla';
}

const presets = DEFAULT_PRESETS.slice(0, 12);

export function InlineColorPicker({ value, size = 'small', format = 'hexa', ...props }: InlineColorPickerProps) {
    const colorFormat = format.startsWith('rgb') ? 'rgb' : format.startsWith('hsl') ? 'hsl' : 'hex';
    return (
        <span className="mogl-inline-color-picker" data-size={size}>
            <ColorPicker
                {...props}
                value={getCssGradientFirstColor(value, '#1890ff')}
                presets={props.presets ?? presets}
                format={colorFormat}
                compact
            />
        </span>
    );
}
