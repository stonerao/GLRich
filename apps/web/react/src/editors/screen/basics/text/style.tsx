import type { CSSProperties } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { assetFontFamily } from '../../../../api/assets/access';
import type { ScreenRendererProps } from '../../types';

export function TextStatus({ dataState }: Pick<ScreenRendererProps, 'dataState'>) {
    return dataState?.remote && dataState.error ? (
        <span className="screen-basic-warning" role="status">
            文本来源不可用
        </span>
    ) : null;
}

export function textColor(start: unknown, end?: unknown, angle: unknown = 90): CSSProperties {
    return end
        ? {
              backgroundImage: `linear-gradient(${Number(angle)}deg, ${String(start)}, ${String(end)})`,
              backgroundClip: 'text',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent'
          }
        : { color: String(start || '#ffffff') };
}
export function textFontFamily(option: DataRecord, fallback = 'inherit') {
    return option.fontId
        ? assetFontFamily(String(option.fontId)) + ', ' + String(option.fontFamily || 'sans-serif')
        : String(option.fontFamily || fallback);
}
export function Affix({ option, side }: { option: DataRecord; side: 'prefix' | 'suffix' }) {
    if (!option[side + 'Text']) return null;
    return (
        <span
            style={{
                ...textColor(
                    option[side + 'Color'],
                    option[side + 'ColorEnd'],
                    option[side + 'ColorAngle']
                ),
                fontSize: Number(option[side + 'Size']),
                fontWeight: option[side + 'Bold'] ? 'bold' : 'normal',
                fontStyle: option[side + 'Italic'] ? 'italic' : 'normal',
                marginRight: side === 'prefix' ? Number(option.prefixGap) : undefined,
                marginLeft: side === 'suffix' ? Number(option.suffixGap) : undefined,
                position: 'relative',
                top: Number(option[side + 'OffsetY'])
            }}
        >
            {String(option[side + 'Text'])}
        </span>
    );
}
