import { record, type DataRecord } from '@w3d/screen-core';
import type { CSSProperties } from 'react';
import { previewFilter } from '../preview/layout';
import './style.css';

export function componentAppearance(input?: DataRecord): CSSProperties {
    const styles = record(input), axes = ['rotateZ', 'rotateX', 'rotateY', 'skewX', 'skewY'];
    const angles = axes.map(axis => Number(styles[axis] || 0));
    const opacity = typeof styles.opacity === 'number' ? styles.opacity : 1, filter = previewFilter(styles), effect = styles.displayEffect;
    return {
        opacity,
        ...filter,
        transform: angles.some(Boolean) ? axes.map((axis, index) => `${axis}(${angles[index]}deg)`).join(' ') : undefined,
        mixBlendMode: (styles.blendMode === 'color-burn;' ? 'color-burn' : styles.blendMode) as CSSProperties['mixBlendMode'],
        ...(effect === 'highlight' ? { filter: (String(filter.filter || '') + ' brightness(1.2)').trim(), boxShadow: '0 0 0 2px rgba(45, 212, 191, 0.8)' } : {}),
        ...(['blink', 'pulse'].includes(String(effect)) ? { animation: effect === 'blink' ? 'glrich-event-blink 1s step-end infinite' : 'glrich-event-pulse 1.2s ease-in-out infinite', '--glrich-event-opacity': opacity, '--glrich-event-min-opacity': opacity * 0.4 } : {})
    };
}

export function componentAnimation(styles?: DataRecord) {
    const value = Array.isArray(styles?.animations) ? styles.animations[0] : undefined;
    return typeof value === 'string' ? value : '';
}
