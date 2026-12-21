import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutText, LayoutImage } from '../../../../layout/support';

import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const cfg = () => props.chartConfig.option as any;
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    padding: `0 ${cfg().headerPaddingX}px`,
    boxSizing: 'border-box' as const,
    display: 'flex',
    flexDirection: 'column' as const,
    justifyContent: 'center'
});
const iconShellStyle = () => ({
    width: `${cfg().headerPreset === 'compact' ? Math.max(cfg().iconSize - 4, 14) : cfg().iconSize}px`,
    height: `${cfg().headerPreset === 'compact' ? Math.max(cfg().iconSize - 4, 14) : cfg().iconSize}px`,
    transform: `rotate(${cfg().iconRotate}deg)`,
    background: cfg().iconBackground,
    border: `1px solid ${cfg().iconBorderColor}`,
    boxShadow: cfg().iconShadow
});
const titleStyle = () => ({
    color: cfg().titleColor,
    fontSize: `${cfg().headerPreset === 'compact' ? Math.max(cfg().titleFontSize - 2, 12) : cfg().titleFontSize}px`,
    fontWeight: cfg().titleFontWeight,
    letterSpacing: `${cfg().titleLetterSpacing}px`,
    textShadow: cfg().titleTextShadow
});
const iconImageStyle = () => ({
    transform: `rotate(${-1 * (cfg().iconRotate || 0)}deg)`
});
const subTitleStyle = () => ({
    color: cfg().subTitleColor,
    fontSize: `${cfg().subTitleFontSize}px`,
    letterSpacing: `${cfg().subTitleLetterSpacing}px`
});
const accentStyle = () => ({
    background: cfg().accentColor,
    width: `${cfg().accentWidth}px`,
    height: `${cfg().accentHeight}px`,
    boxShadow: cfg().accentShadow,
    flex: '0 0 auto'
});
const lineStyle = () => ({
    background: cfg().lineColor,
    height: `${cfg().lineHeight}px`,
    boxShadow: cfg().lineShadow,
    flex: 1
});
const rightMetaStyle = () => ({
    color: cfg().rightMetaColor,
    background: cfg().rightMetaBackground,
    border: `1px solid ${cfg().rightMetaBorderColor}`,
    fontSize: `${cfg().rightMetaFontSize}px`
});
const rightActionStyle = () => ({
    color: cfg().rightActionColor,
    background: cfg().rightActionBackground,
    border: `1px solid ${cfg().rightActionBorderColor}`,
    fontSize: `${cfg().rightActionFontSize}px`
});

return <div data-layout-kind="ScreenTitleBar" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-title-bar",([`preset-${cfg().headerPreset || 'classic'}`]))}><div className={layoutClass("screen-title-bar__main")}><div className={layoutClass("screen-title-bar__left")}>{((cfg().showIcon)) ? (<div style={((iconShellStyle())) as CSSProperties} className={layoutClass("screen-title-bar__icon")}>{((cfg().iconType === 'image' && cfg().iconUrl)) ? (<LayoutImage src={(cfg().iconUrl)} style={((iconImageStyle())) as CSSProperties} alt="" className={layoutClass("screen-title-bar__icon-image")} />) : (<span style={(({ background: cfg().iconCoreColor })) as CSSProperties} className={layoutClass("screen-title-bar__icon-core")}></span>)}</div>) : (null)}<div className={layoutClass("screen-title-bar__text")}><div style={((titleStyle())) as CSSProperties} className={layoutClass("screen-title-bar__title")}>{layoutText((cfg().title))}</div>{((cfg().subTitle)) ? (<div style={((subTitleStyle())) as CSSProperties} className={layoutClass("screen-title-bar__sub-title")}>{layoutText((cfg().subTitle))}</div>) : (null)}</div></div>{((cfg().showRightMeta || cfg().showRightAction)) ? (<div className={layoutClass("screen-title-bar__right")}>{((cfg().showRightMeta)) ? (<div style={((rightMetaStyle())) as CSSProperties} className={layoutClass("screen-title-bar__meta")}>{layoutText((cfg().rightMetaText))}</div>) : (null)}{((cfg().showRightAction)) ? (<div style={((rightActionStyle())) as CSSProperties} className={layoutClass("screen-title-bar__action")}>{layoutText((cfg().rightActionText))}</div>) : (null)}</div>) : (null)}</div><div className={layoutClass("screen-title-bar__line-box")}><div style={((accentStyle())) as CSSProperties} className={layoutClass("screen-title-bar__accent")}></div><div style={((lineStyle())) as CSSProperties} className={layoutClass("screen-title-bar__line")}></div></div></div></div>;
}
