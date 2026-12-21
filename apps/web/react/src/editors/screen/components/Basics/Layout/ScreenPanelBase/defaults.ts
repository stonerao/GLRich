import { createBodyGlow, createBodyShadow } from '../ScreenSectionCard/defaults'
export const option = {
  themePreset: 'industrialBlue' as 'industrialBlue' | 'deepSea' | 'techGlow' | 'amber',
  bodyBackground: 'linear-gradient(180deg, rgba(10, 28, 40, 0.92) 0%, rgba(7, 20, 31, 0.88) 100%)',
  bodyBorderColor: 'rgba(96, 168, 208, 0.26)',
  bodyBorderWidth: 1,
  bodyBorderStyle: 'solid' as 'solid' | 'dashed' | 'dotted',
  bodyRadius: 16,
  bodyShadowStyle: 'techStack' as 'none' | 'innerBorder' | 'soft' | 'outerGlow' | 'techStack',
  bodyShadowColor: '#74c8ff',
  bodyShadowOpacity: 0.08,
  bodyShadowOffsetX: 0,
  bodyShadowOffsetY: 0,
  bodyShadowBlur: 26,
  bodyShadowSpread: 0,
  bodyShadowInsetWidth: 1,
  bodyGlowStyle: 'dual' as 'none' | 'radial' | 'vertical' | 'dual',
  bodyGlowColor: '#58bfff',
  bodyGlowOpacity: 0.12,
  bodyGlowSize: 42,
  bodyGlowHighlightOpacity: 0.03,
  showInnerBorder: true,
  innerBorderColor: 'rgba(189, 234, 255, 0.12)',
  innerBorderWidth: 1,
  innerBorderInset: 12,
  showBottomGlowLine: true,
  bottomGlowLineColor: 'rgba(76, 202, 255, 0.86)',
  bottomGlowLineHeight: 2,
  showCorners: true,
  cornerColor: 'rgba(132, 212, 255, 0.9)',
  cornerSize: 20,
  cornerOffset: 12,
  cornerThickness: 2,
  showTopLight: true,
  topLightColor: 'rgba(255, 255, 255, 0.14)',
  topLightHeight: 56,
  showSideGlow: true,
  sideGlowColor: 'rgba(74, 167, 255, 0.16)',
  sideGlowWidth: 90,
  panelPadding: 18
}

export const screenPanelBasePresetMap = {
  industrialBlue: {
    bodyBackground: 'linear-gradient(180deg, rgba(10, 28, 40, 0.92) 0%, rgba(7, 20, 31, 0.88) 100%)',
    bodyBorderColor: 'rgba(96, 168, 208, 0.26)',
    bodyShadowColor: '#74c8ff',
    bodyGlowColor: '#58bfff',
    innerBorderColor: 'rgba(189, 234, 255, 0.12)',
    bottomGlowLineColor: 'rgba(76, 202, 255, 0.86)',
    cornerColor: 'rgba(132, 212, 255, 0.9)',
    sideGlowColor: 'rgba(74, 167, 255, 0.16)'
  },
  deepSea: {
    bodyBackground: 'linear-gradient(180deg, rgba(8, 33, 35, 0.94) 0%, rgba(5, 21, 23, 0.9) 100%)',
    bodyBorderColor: 'rgba(81, 176, 169, 0.28)',
    bodyShadowColor: '#67e1d2',
    bodyGlowColor: '#4fd7c6',
    innerBorderColor: 'rgba(170, 255, 241, 0.12)',
    bottomGlowLineColor: 'rgba(79, 215, 198, 0.82)',
    cornerColor: 'rgba(115, 231, 220, 0.88)',
    sideGlowColor: 'rgba(79, 215, 198, 0.16)'
  },
  techGlow: {
    bodyBackground: 'linear-gradient(180deg, rgba(18, 21, 54, 0.94) 0%, rgba(10, 12, 33, 0.9) 100%)',
    bodyBorderColor: 'rgba(114, 132, 255, 0.3)',
    bodyShadowColor: '#9aa9ff',
    bodyGlowColor: '#7d67ff',
    innerBorderColor: 'rgba(197, 205, 255, 0.13)',
    bottomGlowLineColor: 'rgba(125, 103, 255, 0.84)',
    cornerColor: 'rgba(162, 175, 255, 0.88)',
    sideGlowColor: 'rgba(125, 103, 255, 0.15)'
  },
  amber: {
    bodyBackground: 'linear-gradient(180deg, rgba(39, 24, 8, 0.94) 0%, rgba(25, 16, 6, 0.9) 100%)',
    bodyBorderColor: 'rgba(232, 167, 76, 0.28)',
    bodyShadowColor: '#ffbf66',
    bodyGlowColor: '#ffb347',
    innerBorderColor: 'rgba(255, 227, 186, 0.13)',
    bottomGlowLineColor: 'rgba(255, 180, 71, 0.86)',
    cornerColor: 'rgba(255, 205, 112, 0.9)',
    sideGlowColor: 'rgba(255, 179, 71, 0.16)'
  }
} as const

export const applyScreenPanelBasePreset = (target: Record<string, any>, presetKey: keyof typeof screenPanelBasePresetMap) => {
  const preset = screenPanelBasePresetMap[presetKey]
  if (!preset) return
  Object.assign(target, preset)
}

export { createBodyGlow, createBodyShadow }

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"w":400,"h":300,"x":0,"y":0,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false}, containerConfig: {"padding":10,"contentOffsetTop":0,"contentOffsetLeft":0,"contentOffsetRight":0,"contentOffsetBottom":0,"overflow":"hidden","layout":"free","background":"transparent","border":{"width":1,"color":"rgba(255, 255, 255, 0.2)","style":"solid","radius":4},"flexConfig":{"direction":"row","justifyContent":"flex-start","alignItems":"flex-start","gap":10},"flexItemAutoWidth":false,"gridConfig":{"columns":2,"rows":2,"gap":10}} };
value.attr.w = 520;
value.attr.h = 300;
value.containerConfig.padding = option.panelPadding;
value.containerConfig.contentOffsetTop = 0;
value.containerConfig.background = 'transparent';
value.containerConfig.border.width = 0;
value.containerConfig.border.color = 'transparent';
value.containerConfig.border.radius = option.bodyRadius;
applyScreenPanelBasePreset(value.option as Record<string, any>, value.option.themePreset);

 return value;
}
