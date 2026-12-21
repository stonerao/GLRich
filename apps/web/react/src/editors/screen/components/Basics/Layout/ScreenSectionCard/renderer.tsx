import { type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../../../types';
import { layoutClass, layoutText, LayoutImage } from '../../../../layout/support';
import { createBodyShadow, createBodyGlow } from './defaults'
import './style.css';

export function LayoutRenderer({ component }: ScreenRendererProps) {

const props = { chartConfig: component };


const cfg = () => props.chartConfig.option as any;
const containerConfig = () => props.chartConfig.containerConfig as Record<string, any>;
const framePreset = () => cfg().framePreset || 'classic';
const isClassicFrame = () => framePreset() === 'classic';
const rootClass = () => [
    `frame-${framePreset()}`,
    `theme-${cfg().themePreset || 'industrialBlue'}`
];
const headerClass = () => [
    `preset-${cfg().headerPreset || 'classic'}`,
    `frame-${framePreset()}`
];
const rootStyle = () => ({
    width: '100%',
    height: '100%',
    position: 'relative' as const
});
const headerStyle = () => ({
    position: 'absolute' as const,
    top: `${cfg().headerTopOffset || 0}px`,
    left: 0,
    right: 0,
    height: `${cfg().headerHeight}px`,
    padding: `0 ${cfg().headerPaddingX}px`,
    boxSizing: 'border-box' as const
});
const titleStyle = () => ({
    color: cfg().titleColor,
    fontSize: `${cfg().headerPreset === 'compact' ? Math.max(cfg().titleFontSize - 2, 12) : cfg().titleFontSize}px`,
    fontWeight: cfg().titleFontWeight,
    letterSpacing: `${cfg().titleLetterSpacing}px`,
    textShadow: cfg().titleTextShadow
});
const subTitleStyle = () => ({
    color: cfg().subTitleColor,
    fontSize: `${cfg().subTitleFontSize}px`,
    letterSpacing: `${cfg().subTitleLetterSpacing}px`
});
const iconShellStyle = () => ({
    width: `${cfg().headerPreset === 'compact' ? Math.max(cfg().iconSize - 4, 14) : cfg().iconSize}px`,
    height: `${cfg().headerPreset === 'compact' ? Math.max(cfg().iconSize - 4, 14) : cfg().iconSize}px`,
    transform: `rotate(${cfg().iconRotate}deg)`,
    background: cfg().iconBackground,
    border: `1px solid ${cfg().iconBorderColor}`,
    boxShadow: cfg().iconShadow
});
const bodyTop = () => cfg().headerHeight + cfg().headerGap;
const bodyShadowStyle = () => createBodyShadow(cfg());
const bodyGlowStyle = () => createBodyGlow(cfg());
const bodyStyle = () => ({
    position: 'absolute' as const,
    top: `${bodyTop()}px`,
    left: 0,
    right: 0,
    bottom: 0,
    background: cfg().bodyBackground,
    border: `${cfg().bodyBorderWidth}px ${cfg().bodyBorderStyle} ${cfg().bodyBorderColor}`,
    borderRadius: `${cfg().bodyRadius}px`,
    boxShadow: bodyShadowStyle(),
    backdropFilter: cfg().bodyBackdropFilter,
    overflow: containerConfig().overflow || 'hidden'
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
const frameLineStyle = () => ({
    background: cfg().frameLineColor || cfg().lineColor,
    height: `${cfg().frameLineHeight || cfg().lineHeight}px`,
    boxShadow: cfg().frameLineShadow || cfg().lineShadow,
    opacity: cfg().frameLineOpacity ?? 1,
    color: cfg().frameNotchColor
});
const frameTitleWrapStyle = () => ({
    background: cfg().frameTitleBackground,
    border: `1px solid ${cfg().frameTitleBorderColor}`,
    borderRadius: `${cfg().frameTitleRadius}px`,
    padding: `0 ${cfg().frameTitlePaddingX}px`,
    minWidth: `${cfg().frameTitleMinWidth}px`,
    boxShadow: cfg().frameTitleShadow
});
const frameNotchStyle = () => ({
    background: cfg().frameNotchColor,
    color: cfg().frameNotchColor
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
const bodyGridStyle = () => ({
    backgroundImage: `
    linear-gradient(${cfg().bodyGridColor} 1px, transparent 1px),
    linear-gradient(90deg, ${cfg().bodyGridColor} 1px, transparent 1px)
  `,
    backgroundSize: `${cfg().bodyGridSize}px ${cfg().bodyGridSize}px`,
    opacity: cfg().bodyGridOpacity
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
    else if (position === 'rb') {
        base.bottom = `${cfg().cornerOffset}px`;
        base.right = `${cfg().cornerOffset}px`;
    }
    return base;
};

return <div data-layout-kind="ScreenSectionCard" style={{width:'100%',height:'100%',position:'relative'}}><div style={((rootStyle())) as CSSProperties} className={layoutClass("screen-section-card",(rootClass()))}><div style={((headerStyle())) as CSSProperties} className={layoutClass("section-header",(headerClass()))}>{((isClassicFrame())) ? (<div className={layoutClass("section-header__main")}><div className={layoutClass("section-header__left")}>{((cfg().showIcon)) ? (<div style={((iconShellStyle())) as CSSProperties} className={layoutClass("section-header__icon")}>{((cfg().iconType === 'image' && cfg().iconUrl)) ? (<LayoutImage src={(cfg().iconUrl)} alt="" className={layoutClass("section-header__icon-image")} />) : (<span style={(({ background: cfg().iconCoreColor })) as CSSProperties} className={layoutClass("section-header__icon-core")}></span>)}</div>) : (null)}<div className={layoutClass("section-header__text")}><div style={((titleStyle())) as CSSProperties} className={layoutClass("section-header__title")}>{layoutText((cfg().title))}</div>{((cfg().subTitle)) ? (<div style={((subTitleStyle())) as CSSProperties} className={layoutClass("section-header__sub-title")}>{layoutText((cfg().subTitle))}</div>) : (null)}</div></div>{((cfg().showRightMeta || cfg().showRightAction)) ? (<div className={layoutClass("section-header__right")}>{((cfg().showRightMeta)) ? (<div style={((rightMetaStyle())) as CSSProperties} className={layoutClass("section-header__meta")}>{layoutText((cfg().rightMetaText))}</div>) : (null)}{((cfg().showRightAction)) ? (<div style={((rightActionStyle())) as CSSProperties} className={layoutClass("section-header__action")}>{layoutText((cfg().rightActionText))}</div>) : (null)}</div>) : (null)}</div>) : (null)}{((isClassicFrame())) ? (<div className={layoutClass("section-header__line-box")}><div style={((accentStyle())) as CSSProperties} className={layoutClass("section-header__accent")}></div><div style={((lineStyle())) as CSSProperties} className={layoutClass("section-header__line")}></div></div>) : (<><div className={layoutClass("section-header__framed-main")}><div style={((frameLineStyle())) as CSSProperties} className={layoutClass("section-header__frame-line section-header__frame-line--left")}></div><div style={((frameTitleWrapStyle())) as CSSProperties} className={layoutClass("section-header__frame-title")}>{((cfg().frameShowNotch)) ? (<span style={((frameNotchStyle())) as CSSProperties} className={layoutClass("section-header__frame-notch section-header__frame-notch--left")}></span>) : (null)}{((cfg().showIcon)) ? (<div style={((iconShellStyle())) as CSSProperties} className={layoutClass("section-header__icon")}>{((cfg().iconType === 'image' && cfg().iconUrl)) ? (<LayoutImage src={(cfg().iconUrl)} alt="" className={layoutClass("section-header__icon-image")} />) : (<span style={(({ background: cfg().iconCoreColor })) as CSSProperties} className={layoutClass("section-header__icon-core")}></span>)}</div>) : (null)}<div className={layoutClass("section-header__text section-header__text--framed")}><div style={((titleStyle())) as CSSProperties} className={layoutClass("section-header__title")}>{layoutText((cfg().title))}</div>{((cfg().subTitle)) ? (<div style={((subTitleStyle())) as CSSProperties} className={layoutClass("section-header__sub-title")}>{layoutText((cfg().subTitle))}</div>) : (null)}</div>{((cfg().frameShowNotch)) ? (<span style={((frameNotchStyle())) as CSSProperties} className={layoutClass("section-header__frame-notch section-header__frame-notch--right")}></span>) : (null)}</div><div style={((frameLineStyle())) as CSSProperties} className={layoutClass("section-header__frame-line section-header__frame-line--right")}></div></div>{((cfg().showRightMeta || cfg().showRightAction)) ? (<div className={layoutClass("section-header__floating-right")}>{((cfg().showRightMeta)) ? (<div style={((rightMetaStyle())) as CSSProperties} className={layoutClass("section-header__meta")}>{layoutText((cfg().rightMetaText))}</div>) : (null)}{((cfg().showRightAction)) ? (<div style={((rightActionStyle())) as CSSProperties} className={layoutClass("section-header__action")}>{layoutText((cfg().rightActionText))}</div>) : (null)}</div>) : (null)}</>)}</div><div style={((bodyStyle())) as CSSProperties} className={layoutClass("section-body")}>{((cfg().showBodyGrid)) ? (<div style={((bodyGridStyle())) as CSSProperties} className={layoutClass("section-body__grid")}></div>) : (null)}<div style={(({ background: bodyGlowStyle() })) as CSSProperties} className={layoutClass("section-body__glow")}></div>{((cfg().showInnerBorder)) ? (<div style={((innerBorderStyle())) as CSSProperties} className={layoutClass("section-body__inner-border")}></div>) : (null)}{((cfg().showBottomGlowLine)) ? (<div style={((bottomGlowLineStyle())) as CSSProperties} className={layoutClass("section-body__bottom-line")}></div>) : (null)}{((cfg().showCorners)) ? (<><span style={((getCornerStyle('lt'))) as CSSProperties} className={layoutClass("section-corner section-corner--lt")}></span><span style={((getCornerStyle('rt'))) as CSSProperties} className={layoutClass("section-corner section-corner--rt")}></span><span style={((getCornerStyle('lb'))) as CSSProperties} className={layoutClass("section-corner section-corner--lb")}></span><span style={((getCornerStyle('rb'))) as CSSProperties} className={layoutClass("section-corner section-corner--rb")}></span></>) : (null)}</div></div></div>;
}
