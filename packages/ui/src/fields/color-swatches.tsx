import { Check } from 'lucide-react';
import { cx } from '../utils.js';

export interface ColorSwatch {
    hex: string;
    name: string;
    pinyin?: string;
    RGB?: readonly number[];
}

export interface ColorSwatchListProps<T extends ColorSwatch = ColorSwatch> {
    colors: readonly T[];
    value?: string;
    onValueChange(color: T): void;
    label: string;
    disabled?: boolean;
    className?: string;
    emptyMessage?: string;
}

export function ColorSwatchList<T extends ColorSwatch>({ colors, value, onValueChange, label, disabled, className, emptyMessage = '暂无颜色' }: ColorSwatchListProps<T>) {
    return <div className={cx('mogl-named-colors', className)} role="group" aria-label={label}>
        {colors.map((color, index) => <button key={color.hex + '-' + index} type="button" className="mogl-named-color" disabled={disabled}
            aria-label={color.name + ' ' + color.hex} aria-pressed={color.hex.toLowerCase() === value?.toLowerCase()} onClick={() => onValueChange(color)}>
            <span className="mogl-named-color-chip" style={{ backgroundColor: color.hex }} aria-hidden="true" />
            <span className="mogl-named-color-detail"><strong>{color.name}</strong>{color.pinyin && <small>{color.pinyin.toUpperCase()}</small>}
                <span>{color.hex}{color.RGB && <small>rgb({color.RGB.join(', ')})</small>}</span></span>
            {color.hex.toLowerCase() === value?.toLowerCase() && <Check size={16} aria-hidden="true" />}
        </button>)}
        {!colors.length && <p className="mogl-field-hint" role="status">{emptyMessage}</p>}
    </div>;
}
