import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutItems, layoutText } from '../../../../layout/support';

import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const option = () => props.chartConfig.option as any;
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: `${option().gap}px`,
    padding: `0 ${option().paddingX}px`,
    boxSizing: 'border-box' as const,
    background: option().navBackground,
    border: `1px solid ${option().navBorderColor}`,
    borderRadius: `${option().radius + 4}px`,
    boxShadow: `0 0 18px ${option().navGlowColor}, inset 0 0 0 1px rgba(255,255,255,0.03)`
});
const getItemStyle = (active: boolean) => ({
    padding: `${option().paddingY}px ${option().paddingX}px`,
    borderRadius: `${option().radius}px`,
    background: active ? option().activeBackground : option().itemBackground,
    border: `1px solid ${active ? option().activeBorderColor : option().itemBorderColor}`,
    boxShadow: active ? `0 0 14px ${option().activeGlowColor}` : 'none'
});
const getTextStyle = (active: boolean) => ({
    color: active ? option().activeTextColor : option().itemTextColor,
    fontSize: `${option().textSize}px`,
    letterSpacing: `${option().letterSpacing}px`
});
const bottomLineStyle = () => ({
    width: `${option().bottomLineWidth}px`,
    height: `${option().bottomLineHeight}px`,
    background: option().bottomLineColor,
    boxShadow: `0 0 10px ${option().bottomLineColor}`
});

return <div data-layout-kind="ScreenNavTabs" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-nav-tabs")}>{layoutItems((option().tabs)).map((tab: any)=>(<div key={(tab.key)} style={((getItemStyle(tab.key === option().activeKey))) as CSSProperties} className={layoutClass("screen-nav-tabs__item",({ 'is-active': tab.key === option().activeKey }))}><span style={((getTextStyle(tab.key === option().activeKey))) as CSSProperties} className={layoutClass("screen-nav-tabs__label")}>{layoutText((tab.label))}</span>{((option().showBottomLine && tab.key === option().activeKey)) ? (<span style={((bottomLineStyle())) as CSSProperties} className={layoutClass("screen-nav-tabs__bottom-line")}></span>) : (null)}</div>))}</div></div>;
}
