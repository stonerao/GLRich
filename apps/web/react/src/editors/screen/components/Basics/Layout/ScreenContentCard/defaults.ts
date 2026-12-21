import { option as sectionOption, applyScreenSectionCardPreset } from '../ScreenSectionCard/defaults'
export const option = {
  themePreset: sectionOption.themePreset,
  bodyBackground: sectionOption.bodyBackground,
  bodyBorderColor: sectionOption.bodyBorderColor,
  bodyBorderWidth: sectionOption.bodyBorderWidth,
  bodyBorderStyle: sectionOption.bodyBorderStyle,
  bodyRadius: sectionOption.bodyRadius,
  bodyShadowStyle: sectionOption.bodyShadowStyle,
  bodyShadowColor: sectionOption.bodyShadowColor,
  bodyShadowOpacity: sectionOption.bodyShadowOpacity,
  bodyShadowOffsetX: sectionOption.bodyShadowOffsetX,
  bodyShadowOffsetY: sectionOption.bodyShadowOffsetY,
  bodyShadowBlur: sectionOption.bodyShadowBlur,
  bodyShadowSpread: sectionOption.bodyShadowSpread,
  bodyShadowInsetWidth: sectionOption.bodyShadowInsetWidth,
  bodyShadow: sectionOption.bodyShadow,
  bodyGlowStyle: sectionOption.bodyGlowStyle,
  bodyGlowColor: sectionOption.bodyGlowColor,
  bodyGlowOpacity: sectionOption.bodyGlowOpacity,
  bodyGlowSize: sectionOption.bodyGlowSize,
  bodyGlowHighlightOpacity: sectionOption.bodyGlowHighlightOpacity,
  bodyGlow: sectionOption.bodyGlow,
  showInnerBorder: sectionOption.showInnerBorder,
  innerBorderColor: sectionOption.innerBorderColor,
  innerBorderWidth: sectionOption.innerBorderWidth,
  innerBorderInset: sectionOption.innerBorderInset,
  showBottomGlowLine: sectionOption.showBottomGlowLine,
  bottomGlowLineColor: sectionOption.bottomGlowLineColor,
  bottomGlowLineHeight: sectionOption.bottomGlowLineHeight,
  showCorners: sectionOption.showCorners,
  cornerColor: sectionOption.cornerColor,
  cornerSize: sectionOption.cornerSize,
  cornerOffset: sectionOption.cornerOffset,
  cornerThickness: sectionOption.cornerThickness
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"w":400,"h":300,"x":0,"y":0,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false}, containerConfig: {"padding":10,"contentOffsetTop":0,"contentOffsetLeft":0,"contentOffsetRight":0,"contentOffsetBottom":0,"overflow":"hidden","layout":"free","background":"transparent","border":{"width":1,"color":"rgba(255, 255, 255, 0.2)","style":"solid","radius":4},"flexConfig":{"direction":"row","justifyContent":"flex-start","alignItems":"flex-start","gap":10},"flexItemAutoWidth":false,"gridConfig":{"columns":2,"rows":2,"gap":10}} };
value.attr.w = 420;
value.attr.h = 220;
value.containerConfig.padding = 14;
value.containerConfig.contentOffsetTop = 0;
value.containerConfig.background = 'transparent';
value.containerConfig.border.width = 0;
value.containerConfig.border.color = 'transparent';
applyScreenSectionCardPreset(value.option as Record<string, any>, value.option.themePreset);

 return value;
}
