import { useEffect, useState, type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutText } from '../../../../layout/support';

import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };
const [now,setNow]=useState(()=>new Date());useEffect(()=>{if(component.option.showTime===false)return;setNow(new Date());const timer=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(timer);},[component.option.showTime]);

const option = () => props.chartConfig.option as any;
const weekMap = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const pad = (value: number) => `${value}`.padStart(2, '0');
const replaceFormat = (format: string, date: Date) => {
    const map: Record<string, string> = {
        YYYY: `${date.getFullYear()}`,
        MM: pad(date.getMonth() + 1),
        DD: pad(date.getDate()),
        HH: pad(date.getHours()),
        mm: pad(date.getMinutes()),
        ss: pad(date.getSeconds()),
        dddd: weekMap[date.getDay()]
    };
    return Object.keys(map).reduce((text, token) => text.replaceAll(token, map[token]), format);
};
const timeText = () => {
    const date = now;
    const dateText = replaceFormat(option().dateFormat || 'YYYY-MM-DD dddd', date);
    const clockText = replaceFormat(option().timeFormat || 'HH:mm:ss', date);
    return `${dateText} ${clockText}`.trim();
};
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    position: 'relative' as const,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: `0 ${option().paddingX}px`,
    boxSizing: 'border-box' as const,
    background: option().background,
    border: `1px solid ${option().borderColor}`,
    boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.03), 0 0 24px ${option().glowColor}`
});
const centerStyle = () => ({
    width: `${option().centerReserveWidth}px`,
    height: '100%',
    flex: `0 0 ${option().centerReserveWidth}px`
});
const labelStyle = () => ({ color: option().labelColor });
const valueStyle = () => ({ color: option().valueColor });
const subValueStyle = () => ({ color: option().subValueColor });
const timeStyle = () => ({ color: option().timeColor });
const tagStyle = () => ({
    color: option().tagTextColor,
    background: option().tagBackground,
    border: `1px solid ${option().tagBorderColor}`
});
const bottomLineStyle = () => ({
    background: `linear-gradient(90deg, rgba(255,255,255,0) 0%, ${option().titleUnderlineColor} 20%, ${option().titleUnderlineColor} 80%, rgba(255,255,255,0) 100%)`,
    boxShadow: `0 0 10px ${option().glowColor}`
});
const cornerStyle = () => ({
    color: option().cornerColor
});

return <div data-layout-kind="ScreenTopInfoBar" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar")}>{((option().showCorners)) ? (<><span style={((cornerStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__corner screen-top-info-bar__corner--lt")}></span><span style={((cornerStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__corner screen-top-info-bar__corner--rt")}></span></>) : (null)}<div className={layoutClass("screen-top-info-bar__section screen-top-info-bar__section--left")}>{((option().leftTagText)) ? (<div style={((tagStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__tag")}>{layoutText((option().leftTagText))}</div>) : (null)}<div className={layoutClass("screen-top-info-bar__meta")}><span style={((labelStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__label")}>{layoutText((option().leftLabel))}</span>{((option().showTime)) ? (<span style={((timeStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__time")}>{layoutText((timeText()))}</span>) : (null)}</div></div><div style={((centerStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__center")}></div><div className={layoutClass("screen-top-info-bar__section screen-top-info-bar__section--right")}><div className={layoutClass("screen-top-info-bar__meta screen-top-info-bar__meta--right")}><span style={((labelStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__label")}>{layoutText((option().rightLabel))}</span><span style={((valueStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__value")}>{layoutText((option().rightValue))}</span><span style={((subValueStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__sub-value")}>{layoutText((option().rightSubValue))}</span></div>{((option().rightTagText)) ? (<div style={((tagStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__tag")}>{layoutText((option().rightTagText))}</div>) : (null)}</div>{((option().showBottomLine)) ? (<div style={((bottomLineStyle())) as CSSProperties} className={layoutClass("screen-top-info-bar__bottom-line")}></div>) : (null)}</div></div>;
}
