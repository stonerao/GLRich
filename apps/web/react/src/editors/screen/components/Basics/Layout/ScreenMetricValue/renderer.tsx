import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutText } from '../../../../layout/support';
import { useMetricView, recordCell, insightStyle, type InsightTheme } from '../../../../layout/metric';
import './style.css';

export function LayoutRenderer({ component, dataState }: ScreenRendererProps) {



const {option,metricState,filterError,sourceTime}=useMetricView(component,dataState);
const justifyMap={left:'flex-start',center:'center',right:'flex-end'} as const;
const alignItemsMap = {
    left: 'flex-start',
    center: 'center',
    right: 'flex-end'
} as const;
const verticalMap = {
    top: 'flex-start',
    center: 'center',
    bottom: 'flex-end'
} as const;
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column' as const,
    justifyContent: verticalMap[option().verticalAlign] || 'center',
    alignItems: alignItemsMap[option().align] || 'flex-start',
    padding: option().useInsightTheme ? 'var(--insight-gap)' : `${option().paddingY}px ${option().paddingX}px`,
    boxSizing: 'border-box' as const,
    gap: option().useInsightTheme ? 'var(--insight-gap)' : `${option().gap}px`,
    textAlign: option().align as 'left' | 'center' | 'right',
    background: option().useInsightTheme ? 'var(--insight-bg)' : 'transparent',
    ...(option().useInsightTheme ? insightStyle(option().themePreset as InsightTheme, option().density) : {})
});
const titleStyle = () => ({
    color: option().useInsightTheme ? 'var(--insight-muted)' : option().titleColor,
    fontSize: `${option().titleFontSize}px`,
    fontWeight: option().titleFontWeight,
    letterSpacing: `${option().titleLetterSpacing}px`,
    lineHeight: 1.2
});
const valueRowStyle = () => ({
    display: 'flex',
    alignItems: 'baseline',
    justifyContent: justifyMap[option().align] || 'flex-start',
    gap: '8px',
    width: '100%'
});
const valueStyle = () => ({
    color: option().useInsightTheme ? 'var(--insight-text)' : option().valueColor,
    fontSize: `${option().valueFontSize}px`,
    fontWeight: option().valueFontWeight,
    letterSpacing: `${option().valueLetterSpacing}px`,
    lineHeight: 1
});
const unitStyle = () => ({
    color: option().useInsightTheme ? 'var(--insight-muted)' : option().unitColor,
    fontSize: `${option().unitFontSize}px`,
    fontWeight: option().unitFontWeight,
    letterSpacing: `${option().unitLetterSpacing}px`,
    lineHeight: 1
});

return <div data-layout-kind="ScreenMetricValue" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} aria-label={(option().title)} className={layoutClass("screen-metric-value",({ insight: option().useInsightTheme }))}><div style={((titleStyle())) as CSSProperties} className={layoutClass("screen-metric-value__title")}>{layoutText((metricState.title))}</div><div style={((valueRowStyle())) as CSSProperties} className={layoutClass("screen-metric-value__value-row")}><span style={((valueStyle())) as CSSProperties} className={layoutClass("screen-metric-value__value")}>{layoutText((metricState.value))}</span>{((metricState.unit)) ? (<span style={((unitStyle())) as CSSProperties} className={layoutClass("screen-metric-value__unit")}>{layoutText((metricState.unit))}</span>) : (null)}</div>{((filterError())) ? (<div role="status" style={{"fontSize":"12px"}}>{layoutText((filterError()))}</div>) : (null)}{((option().useInsightTheme)) ? (<small className={layoutClass("insight__meta")}>{layoutText((option().dataMode === 'sample' ? '示例数据 · ' : ''))}{layoutText((sourceTime() === null ? '未提供有效来源时间' : `来源数据时间 ${recordCell(sourceTime(), true, option().timeZone)}`))}</small>) : (null)}</div></div>;
}
