import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass } from '../../../../layout/support';

import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const option = () => props.chartConfig.option as any;
const glowShadow = () => (option().showGlow ? `0 0 10px ${option().glowColor}` : 'none');
const positionClass = () => `pos-${option().position}`;
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    position: 'relative' as const,
    opacity: option().opacity,
    '--dot-offset': `${option().dotOffset}px`
});
const horizontalStyle = () => ({
    width: `${option().horizontalLength}px`,
    height: `${option().thickness}px`,
    background: option().color,
    boxShadow: glowShadow()
});
const verticalStyle = () => ({
    width: `${option().thickness}px`,
    height: `${option().verticalLength}px`,
    background: option().color,
    boxShadow: glowShadow()
});
const horizontalInnerStyle = () => ({
    height: `${option().innerThickness}px`
});
const verticalInnerStyle = () => ({
    width: `${option().innerThickness}px`
});
const horizontalTailStyle = () => ({
    width: `${option().tailLength}px`,
    height: `${option().tailThickness}px`,
    background: `linear-gradient(90deg, ${option().tailColor} 0%, rgba(255,255,255,0) 100%)`
});
const verticalTailStyle = () => ({
    width: `${option().tailThickness}px`,
    height: `${option().tailLength}px`,
    background: `linear-gradient(180deg, ${option().tailColor} 0%, rgba(255,255,255,0) 100%)`
});
const notchStyle = () => ({
    width: `${option().notchLength}px`,
    height: `${option().thickness}px`,
    background: option().color,
    boxShadow: glowShadow(),
    transform: `rotate(${getNotchAngle()}deg)`
});
const dotStyle = () => ({
    width: `${option().dotSize}px`,
    height: `${option().dotSize}px`,
    background: option().color,
    boxShadow: glowShadow()
});
const getNotchAngle = () => {
    const angle = option().notchAngle || 0;
    switch (option().position) {
        case 'top-left':
            return angle;
        case 'top-right':
            return 180 - angle;
        case 'bottom-left':
            return -angle;
        case 'bottom-right':
            return angle - 180;
        default:
            return angle;
    }
};

return <div data-layout-kind="ScreenCornerDecor" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-corner-decor",(positionClass()))}><span style={((horizontalStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__line screen-corner-decor__line--h")}>{((option().showInnerLine)) ? (<span style={((horizontalInnerStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__inner-line")}></span>) : (null)}{((option().showTail)) ? (<span style={((horizontalTailStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__tail screen-corner-decor__tail--h")}></span>) : (null)}</span><span style={((verticalStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__line screen-corner-decor__line--v")}>{((option().showInnerLine)) ? (<span style={((verticalInnerStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__inner-line")}></span>) : (null)}{((option().showTail)) ? (<span style={((verticalTailStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__tail screen-corner-decor__tail--v")}></span>) : (null)}</span>{((option().notchLength > 0)) ? (<span style={((notchStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__notch")}></span>) : (null)}{((option().showDot)) ? (<span style={((dotStyle())) as CSSProperties} className={layoutClass("screen-corner-decor__dot")}></span>) : (null)}</div></div>;
}
