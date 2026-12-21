import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass } from '../../../../layout/support';
import { createBodyShadow, createBodyGlow } from '../ScreenSectionCard/defaults'
import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const cfg = () => props.chartConfig.option as any;
const bodyShadowStyle = () => createBodyShadow(cfg());
const bodyGlowStyle = () => createBodyGlow(cfg());
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    position: 'relative' as const,
    background: cfg().bodyBackground,
    border: `${cfg().bodyBorderWidth}px ${cfg().bodyBorderStyle} ${cfg().bodyBorderColor}`,
    borderRadius: `${cfg().bodyRadius}px`,
    boxShadow: bodyShadowStyle(),
    overflow: 'hidden'
});
const innerBorderStyle = () => ({
    inset: `${cfg().innerBorderInset}px`,
    border: `${cfg().innerBorderWidth}px solid ${cfg().innerBorderColor}`,
    borderRadius: `${Math.max(cfg().bodyRadius - 2, 0)}px`
});
const bottomGlowLineStyle = () => ({
    height: `${cfg().bottomGlowLineHeight}px`,
    background: cfg().bottomGlowLineColor,
    boxShadow: `0 0 12px ${cfg().bottomGlowLineColor}`
});
const getCornerStyle = (position: 'lt' | 'rt' | 'lb' | 'rb') => {
    const base: Record<string, any> = {
        width: `${cfg().cornerSize}px`,
        height: `${cfg().cornerSize}px`,
        color: cfg().cornerColor,
        '--corner-thickness': `${cfg().cornerThickness}px`
    };
    if (position === 'lt') {
        base.top = `${cfg().cornerOffset}px`;
        base.left = `${cfg().cornerOffset}px`;
    }
    else if (position === 'rt') {
        base.top = `${cfg().cornerOffset}px`;
        base.right = `${cfg().cornerOffset}px`;
    }
    else if (position === 'lb') {
        base.bottom = `${cfg().cornerOffset}px`;
        base.left = `${cfg().cornerOffset}px`;
    }
    else {
        base.bottom = `${cfg().cornerOffset}px`;
        base.right = `${cfg().cornerOffset}px`;
    }
    return base;
};

return <div data-layout-kind="ScreenContentCard" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-content-card")}><div style={(({ background: bodyGlowStyle() })) as CSSProperties} className={layoutClass("screen-content-card__glow")}></div>{((cfg().showInnerBorder)) ? (<div style={((innerBorderStyle())) as CSSProperties} className={layoutClass("screen-content-card__inner-border")}></div>) : (null)}{((cfg().showBottomGlowLine)) ? (<div style={((bottomGlowLineStyle())) as CSSProperties} className={layoutClass("screen-content-card__bottom-line")}></div>) : (null)}{((cfg().showCorners)) ? (<><span style={((getCornerStyle('lt'))) as CSSProperties} className={layoutClass("screen-content-card__corner screen-content-card__corner--lt")}></span><span style={((getCornerStyle('rt'))) as CSSProperties} className={layoutClass("screen-content-card__corner screen-content-card__corner--rt")}></span><span style={((getCornerStyle('lb'))) as CSSProperties} className={layoutClass("screen-content-card__corner screen-content-card__corner--lb")}></span><span style={((getCornerStyle('rb'))) as CSSProperties} className={layoutClass("screen-content-card__corner screen-content-card__corner--rb")}></span></>) : (null)}</div></div>;
}
