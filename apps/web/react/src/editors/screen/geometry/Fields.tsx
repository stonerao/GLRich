import type { Alignment, LayoutItem, Rect } from '@w3d/screen-core';
import { FieldRow, IconButton, NumericField } from '@w3d/ui';
import { Maximize, Minus, Plus } from 'lucide-react';
import { AlignmentButtons, DistributionButtons } from '../SelectionActions';

const fields = {
    w: { caption: '宽度', label: '宽度', min: 1 },
    h: { caption: '高度', label: '高度', min: 1 },
    y: { caption: '上', label: '位置 Y', min: undefined },
    x: { caption: '左', label: '位置 X', min: undefined }
};

export function GeometryFields({ rect, disabled, positionLocked, alignToCanvas, onAlign, onDistribute, onChange, onFitCanvas, anchors, hideAlignment }: {
    rect: Rect;
    disabled: boolean;
    positionLocked: boolean;
    alignToCanvas: boolean;
    onAlign: (alignment: Alignment) => void;
    onDistribute?: (axis: 'x' | 'y') => void;
    onChange: (key: keyof Rect, value: number) => void;
    onFitCanvas?: () => void;
    anchors?: LayoutItem;
    hideAlignment?: boolean;
}) {
    const positionDisabled = disabled || positionLocked;
    const pair = (keys: readonly (keyof Rect)[]) => <div className="screen-property-pair">{keys.map(key => {
        const { caption, label, min } = fields[key], value = rect[key], id = 'component-' + key;
        const displayCaption = key === 'x' && anchors?.horizontalAnchor === 'right' ? '右' : key === 'y' && anchors?.verticalAnchor === 'bottom' ? '下' : caption;
        const fieldDisabled = key === 'x' || key === 'y' ? positionDisabled : disabled;
        return <div className="screen-geometry-value" key={key}>
            <label htmlFor={id}>{displayCaption}</label>
            <NumericField id={id} aria-label={label} title={label + ' ' + value + ' px'} value={value} min={min} disabled={fieldDisabled}
                onValueCommit={next => { if (next !== null) onChange(key, next); }} />
            <IconButton size="sm" variant="ghost" label={'减小' + label} disabled={fieldDisabled || value === min}
                onClick={() => onChange(key, Math.max(min ?? -Infinity, value - 1))}><Minus size={12} aria-hidden="true" /></IconButton>
            <IconButton size="sm" variant="ghost" label={'增大' + label} disabled={fieldDisabled}
                onClick={() => onChange(key, value + 1)}><Plus size={12} aria-hidden="true" /></IconButton>
        </div>;
    })}</div>;

    return <>
        <FieldRow className="screen-property-row" label="尺寸">{pair(['w', 'h'])}</FieldRow>
        {!hideAlignment && <div className="screen-geometry-align" role="group" aria-label={alignToCanvas ? '对齐画布' : '对齐选中对象'}>
            <AlignmentButtons disabled={positionDisabled} onAlign={onAlign} size="sm" />
            {onDistribute && <DistributionButtons disabled={positionDisabled} onDistribute={onDistribute} size="sm" />}
            {onFitCanvas && <IconButton size="sm" variant="secondary" label="铺满画布" disabled={positionDisabled} onClick={onFitCanvas}>
                <Maximize size={15} aria-hidden="true" />
            </IconButton>}
        </div>}
        <FieldRow className="screen-property-row" label="位置">{pair(['y', 'x'])}</FieldRow>
    </>;
}
