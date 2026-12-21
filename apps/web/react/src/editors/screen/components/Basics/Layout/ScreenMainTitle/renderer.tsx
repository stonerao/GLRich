import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutText } from '../../../../layout/support';

import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };
const rootRef = useRef<HTMLDivElement>(null); const [renderedHeight,setRenderedHeight] = useState(0); useEffect(()=>{const element=rootRef.current;if(!element)return;setRenderedHeight(element.clientHeight);const observer=new ResizeObserver(entries=>setRenderedHeight(entries[0]?.contentRect.height||element.clientHeight));observer.observe(element);return()=>observer.disconnect();},[]);

const option = () => props.chartConfig.option as any;
const DEFAULT_BASE_HEIGHT = 110;
const toFiniteNumber = (value: unknown, fallback: number) => {
    const next = Number(value);
    return Number.isFinite(next) ? next : fallback;
};
const clamp = (value: number, min: number, max: number) => {
    return Math.min(Math.max(value, min), max);
};
const baseHeight = () => {
    return Math.max(1, toFiniteNumber(props.chartConfig.attr?.h, DEFAULT_BASE_HEIGHT));
};
const heightScale = () => {
    if (option().autoScaleFontByHeight === false)
        return 1;
    const minScale = Math.max(0.1, toFiniteNumber(option().fontHeightScaleMin, 0.5));
    const maxScale = Math.max(minScale, toFiniteNumber(option().fontHeightScaleMax, 1.8));
    const currentHeight = renderedHeight || baseHeight();
    return clamp(currentHeight / baseHeight(), minScale, maxScale);
};
const scaleSize = (value: unknown, fallback: number) => {
    return toFiniteNumber(value, fallback) * heightScale();
};
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    position: 'relative' as const,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'flex-start'
});
const glowStyle = () => ({
    width: `${option().glowWidth}px`,
    height: `${option().glowHeight}px`,
    background: `radial-gradient(ellipse at center, ${option().glowColor} 0%, rgba(43, 155, 255, 0) 72%)`,
    opacity: option().glowOpacity,
    filter: 'blur(2px)'
});
const textStyle = () => ({
    marginTop: `${scaleSize(6, 6)}px`
});
const titleStyle = () => ({
    color: option().titleColor,
    background: `linear-gradient(180deg, ${option().titleColor} 0%, ${option().titleColorEnd} 100%)`,
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    fontFamily: option().titleFontFamily,
    fontSize: `${scaleSize(option().titleFontSize, 34)}px`,
    letterSpacing: `${scaleSize(option().titleLetterSpacing, 0)}px`,
    textShadow: `0 ${scaleSize(option().titleShadowOffsetY, 0)}px ${scaleSize(option().titleShadowBlur, 0)}px ${option().titleShadowColor}`,
    WebkitTextStroke: `${scaleSize(option().titleStrokeWidth, 0)}px ${option().titleStrokeColor}`
});
const subTitleStyle = () => ({
    color: option().subTitleColor,
    fontFamily: option().subTitleFontFamily,
    fontSize: `${scaleSize(option().subTitleFontSize, 12)}px`,
    letterSpacing: `${scaleSize(option().subTitleLetterSpacing, 0)}px`,
    marginTop: `${scaleSize(-2, -2)}px`
});
const underlineStyle = () => ({
    width: `${option().titleUnderlineWidth}px`,
    height: `${scaleSize(option().titleUnderlineHeight, 2)}px`,
    marginTop: `${scaleSize(option().titleUnderlineGap, 4)}px`,
    background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${option().titleUnderlineColor} 16%, ${option().titleUnderlineColor} 84%, rgba(255,255,255,0) 100%)`,
    boxShadow: `0 0 8px ${option().titleUnderlineGlowColor}`
});
const decoWrapStyle = () => ({
    width: `${option().decoWidth}px`,
    marginTop: `${scaleSize(option().decoOffsetTop, 8)}px`
});
const wingGradient = (direction: 'left' | 'right') => {
    const base = option().decoColor;
    return direction === 'left'
        ? `linear-gradient(90deg, rgba(191, 234, 255, 0) 0%, ${base} 68%, rgba(255,255,255,0.95) 100%)`
        : `linear-gradient(90deg, rgba(255,255,255,0.95) 0%, ${base} 32%, rgba(191, 234, 255, 0) 100%)`;
};
const leftWingStyle = () => ({
    width: `${option().decoWingWidth}px`,
    height: `${option().decoThickness}px`,
    background: wingGradient('left'),
    boxShadow: `0 0 8px ${option().decoGlowColor}`,
    position: 'relative' as const
});
const rightWingStyle = () => ({
    width: `${option().decoWingWidth}px`,
    height: `${option().decoThickness}px`,
    background: wingGradient('right'),
    boxShadow: `0 0 8px ${option().decoGlowColor}`,
    position: 'relative' as const
});
const centerStyle = () => ({
    width: `${option().decoGap + option().decoNotchWidth}px`,
    height: `${option().decoNotchWidth / 2 + option().decoThickness}px`
});
const notchStyle = () => ({
    width: `${option().decoNotchWidth / 2}px`,
    height: `${option().decoThickness}px`,
    background: option().decoColor,
    boxShadow: `0 0 8px ${option().decoGlowColor}`
});
const centerDotStyle = () => ({
    width: `${option().decoCenterDotWidth}px`,
    height: `${option().decoCenterDotHeight}px`,
    background: option().decoColor,
    boxShadow: `0 0 10px ${option().decoGlowColor}`
});
const wingInnerStyle = () => ({
    height: `${option().decoInnerThickness}px`
});
const leftTailStyle = () => ({
    width: `${option().decoTailWidth}px`,
    opacity: option().decoTailOpacity,
    background: `linear-gradient(90deg, rgba(191, 234, 255, 0) 0%, ${option().decoGlowColor} 100%)`
});
const rightTailStyle = () => ({
    width: `${option().decoTailWidth}px`,
    opacity: option().decoTailOpacity,
    background: `linear-gradient(90deg, ${option().decoGlowColor} 0%, rgba(191, 234, 255, 0) 100%)`
});
const topCornerBaseStyle = () => ({
    width: `${option().topCornerSize}px`,
    height: `${option().topCornerSize}px`,
    color: option().topCornerColor,
    boxShadow: `0 0 10px ${option().topCornerGlowColor}`
});
const topCornerLeftStyle = () => ({
    ...topCornerBaseStyle(),
    top: `${option().topCornerOffsetY}px`,
    left: `calc(50% - ${option().topCornerOffsetX}px)`
});
const topCornerRightStyle = () => ({
    ...topCornerBaseStyle(),
    top: `${option().topCornerOffsetY}px`,
    left: `calc(50% + ${option().topCornerOffsetX - option().topCornerSize}px)`
});

return <div data-layout-kind="ScreenMainTitle" style={{width:'100%',height:'100%',position:'relative'}}><div ref={rootRef} style={((rootStyle())) as CSSProperties} className={layoutClass("screen-main-title")}><div style={((glowStyle())) as CSSProperties} className={layoutClass("screen-main-title__glow")}></div>{((option().showTopCorners)) ? (<><span style={((topCornerLeftStyle())) as CSSProperties} className={layoutClass("screen-main-title__top-corner screen-main-title__top-corner--left")}></span><span style={((topCornerRightStyle())) as CSSProperties} className={layoutClass("screen-main-title__top-corner screen-main-title__top-corner--right")}></span></>) : (null)}<div style={((textStyle())) as CSSProperties} className={layoutClass("screen-main-title__text")}><div style={((titleStyle())) as CSSProperties} className={layoutClass("screen-main-title__title")}>{layoutText((option().title))}</div><div style={((subTitleStyle())) as CSSProperties} className={layoutClass("screen-main-title__sub-title")}>{layoutText((option().subTitle))}</div>{((option().showTitleUnderline)) ? (<div style={((underlineStyle())) as CSSProperties} className={layoutClass("screen-main-title__underline")}></div>) : (null)}</div><div style={((decoWrapStyle())) as CSSProperties} className={layoutClass("screen-main-title__deco")}><div style={((leftWingStyle())) as CSSProperties} className={layoutClass("screen-main-title__wing screen-main-title__wing--left")}><span style={((wingInnerStyle())) as CSSProperties} className={layoutClass("screen-main-title__wing-inner")}></span><span style={((leftTailStyle())) as CSSProperties} className={layoutClass("screen-main-title__wing-tail screen-main-title__wing-tail--left")}></span></div><div style={((centerStyle())) as CSSProperties} className={layoutClass("screen-main-title__center")}><span style={((centerDotStyle())) as CSSProperties} className={layoutClass("screen-main-title__center-dot")}></span><span style={((notchStyle())) as CSSProperties} className={layoutClass("screen-main-title__notch screen-main-title__notch--left")}></span><span style={((notchStyle())) as CSSProperties} className={layoutClass("screen-main-title__notch screen-main-title__notch--right")}></span></div><div style={((rightWingStyle())) as CSSProperties} className={layoutClass("screen-main-title__wing screen-main-title__wing--right")}><span style={((wingInnerStyle())) as CSSProperties} className={layoutClass("screen-main-title__wing-inner")}></span><span style={((rightTailStyle())) as CSSProperties} className={layoutClass("screen-main-title__wing-tail screen-main-title__wing-tail--right")}></span></div></div></div></div>;
}
