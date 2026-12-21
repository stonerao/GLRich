import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass } from '../../../../layout/support';
import type { option as defaultOption } from './defaults'
import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const option = () => props.chartConfig.option as unknown as typeof defaultOption;
const gradientDirectionMap = {
    top: '180deg',
    bottom: '0deg',
    left: '90deg',
    right: '270deg'
} as const;
const maskStyle = () => ({
    width: '100%',
    height: '100%',
    opacity: option().opacity,
    pointerEvents: 'none',
    mixBlendMode: option().blendMode,
    background: `linear-gradient(${gradientDirectionMap[option().direction] || '180deg'}, ${option().startColor} ${option().stop1}%, ${option().middleColor} ${option().stopMiddle}%, ${option().endColor} ${option().stop2}%)`
});

return <div data-layout-kind="ScreenFadeMask" style={{width:'100%',height:'100%',position:'relative'}}><div style={((maskStyle())) as CSSProperties} className={layoutClass("screen-fade-mask")}></div></div>;
}
