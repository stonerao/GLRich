import type { CSSProperties } from 'react';
import type { CardListOption } from './types';
import { background } from '../model';

export function cardStyle(index: number, option: CardListOption, backgroundImage: string): CSSProperties {
    const style = option.cardStyle, active = option.activeConfig, selected = active.enabled && index === active.position - 1, difference = index - (active.position - 1), result: CSSProperties = { position: 'relative', width: option.cardWidth === 'auto' ? '100%' : option.cardWidth, maxWidth: '100%', height: option.cardHeight || '100%', maxHeight: '100%', background: background(style.backgroundColorEnd ? `linear-gradient(${style.backgroundAngle}deg,${style.backgroundColor},${style.backgroundColorEnd})` : style.backgroundColor, backgroundImage), border: `${style.borderWidth}px ${style.borderStyle} ${style.borderColor}`, borderRadius: style.borderRadius, padding: style.padding, boxSizing: 'border-box', transition: 'transform .6s, opacity .6s, box-shadow .6s', transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' };
    if (!active.enabled) return result;
    if (active.effect === 'scale' && selected) result.transform = `scale(${active.scale})`;
    if (active.effect === 'border' && selected) result.border = `${active.borderWidth}px solid ${active.borderColor}`;
    if (active.effect === 'glow' && selected) result.boxShadow = `0 0 ${active.glowSize}px ${active.glowColor},0 0 ${active.glowSize * 2}px ${active.glowColor}`;
    if (active.effect === 'shadow' && selected) result.boxShadow = `0 4px ${active.shadowSize}px ${active.shadowColor}`;
    if (active.effect === 'pulse' && selected) Object.assign(result, { animation: 'screen-card-pulse 1.5s ease-in-out infinite', '--card-pulse-color': active.glowColor });
    if (['scale3d', 'carousel3d'].includes(active.effect)) {
        if (selected) Object.assign(result, { transform: `scale(${active.scale}) translateZ(${active.translateZ}px)`, zIndex: 10 });
        else Object.assign(result, { transform: active.effect === 'carousel3d' ? `scale(${active.sideScale}) rotateY(${difference < 0 ? active.rotateY : -active.rotateY}deg) translateZ(-${active.translateZ}px)` : `scale(${active.sideScale})`, opacity: active.sideOpacity, zIndex: Math.max(0, 5 - Math.abs(difference)) });
    }
    return result;
}
