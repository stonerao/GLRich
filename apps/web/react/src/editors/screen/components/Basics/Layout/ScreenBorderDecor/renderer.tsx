import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutItems } from '../../../../layout/support';

import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const option = () => props.chartConfig.option as any;
const isHorizontal = () => option().direction === 'horizontal';
const splitIndexes = () => Array.from({ length: option().splitCount || 0 }, (_, index) => index);
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    position: 'relative' as const,
    opacity: option().opacity
});
const lineStyle = () => ({
    width: isHorizontal() ? '100%' : `${option().thickness}px`,
    height: isHorizontal() ? `${option().thickness}px` : '100%',
    background: option().color,
    boxShadow: option().showGlow ? `0 0 8px ${option().glowColor}` : 'none'
});
const innerStyle = () => ({
    width: isHorizontal() ? '100%' : `${option().innerThickness}px`,
    height: isHorizontal() ? `${option().innerThickness}px` : '100%',
    background: option().innerColor
});
const glowStyle = () => ({
    width: isHorizontal() ? `${option().glowWidth}px` : `${option().thickness * 8}px`,
    height: isHorizontal() ? `${option().thickness * 8}px` : `${option().glowWidth}px`,
    opacity: option().glowOpacity,
    background: isHorizontal() ? `radial-gradient(ellipse at center, ${option().glowColor} 0%, rgba(255,255,255,0) 72%)`
        : `radial-gradient(ellipse at center, ${option().glowColor} 0%, rgba(255,255,255,0) 72%)`
});
const tailStartStyle = () => ({
    width: isHorizontal() ? `${option().tailLength}px` : `${option().tailThickness}px`,
    height: isHorizontal() ? `${option().tailThickness}px` : `${option().tailLength}px`,
    background: isHorizontal() ? `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${option().tailColor} 100%)`
        : `linear-gradient(180deg, rgba(255,255,255,0) 0%, ${option().tailColor} 100%)`
});
const tailEndStyle = () => ({
    width: isHorizontal() ? `${option().tailLength}px` : `${option().tailThickness}px`,
    height: isHorizontal() ? `${option().tailThickness}px` : `${option().tailLength}px`,
    background: isHorizontal() ? `linear-gradient(90deg, ${option().tailColor} 0%, rgba(255,255,255,0) 100%)`
        : `linear-gradient(180deg, ${option().tailColor} 0%, rgba(255,255,255,0) 100%)`
});
const getSplitStyle = (index: number) => {
    const order = index + 1;
    if (isHorizontal()) {
        return {
            width: `${option().splitWidth}px`,
            height: `${option().splitThickness}px`,
            left: `${order * option().splitGap}px`,
            background: option().color,
            boxShadow: option().showGlow ? `0 0 8px ${option().glowColor}` : 'none'
        };
    }
    return {
        width: `${option().splitThickness}px`,
        height: `${option().splitWidth}px`,
        top: `${order * option().splitGap}px`,
        background: option().color,
        boxShadow: option().showGlow ? `0 0 8px ${option().glowColor}` : 'none'
    };
};

return <div data-layout-kind="ScreenBorderDecor" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-border-decor",([`dir-${option().direction}`, `align-${option().align}`]))}><div style={((lineStyle())) as CSSProperties} className={layoutClass("screen-border-decor__line")}>{((option().showInnerLine)) ? (<span style={((innerStyle())) as CSSProperties} className={layoutClass("screen-border-decor__inner")}></span>) : (null)}{((option().showGlow)) ? (<span style={((glowStyle())) as CSSProperties} className={layoutClass("screen-border-decor__glow")}></span>) : (null)}{((option().showTail)) ? (<span style={((tailStartStyle())) as CSSProperties} className={layoutClass("screen-border-decor__tail screen-border-decor__tail--start")}></span>) : (null)}{((option().showTail)) ? (<span style={((tailEndStyle())) as CSSProperties} className={layoutClass("screen-border-decor__tail screen-border-decor__tail--end")}></span>) : (null)}{layoutItems((splitIndexes())).map((index: any)=>(<span key={String(index)} style={((getSplitStyle(index))) as CSSProperties} className={layoutClass("screen-border-decor__split")}></span>))}</div></div></div>;
}
