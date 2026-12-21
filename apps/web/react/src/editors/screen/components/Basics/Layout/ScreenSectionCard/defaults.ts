export const option = {
  title: '区块标题',
  subTitle: '',
  themePreset: 'industrialBlue' as 'industrialBlue' | 'deepSea' | 'techGlow' | 'businessLight',
  framePreset: 'classic' as 'classic' | 'industrialCenter' | 'leftRail' | 'glassPanel' | 'minimalLine',
  headerPreset: 'classic' as 'classic' | 'compact' | 'glow',
  showIcon: true,
  iconType: 'builtin' as 'builtin' | 'image',
  iconUrl: '',
  iconSize: 22,
  iconRotate: 45,
  iconBackground: 'linear-gradient(180deg, rgba(173, 223, 255, 0.26) 0%, rgba(89, 155, 196, 0.18) 100%)',
  iconBorderColor: 'rgba(181, 229, 255, 0.32)',
  iconCoreColor: 'linear-gradient(180deg, #d8f2ff 0%, #7ac6ff 100%)',
  iconShadow: '0 0 14px rgba(104, 181, 219, 0.18)',
  headerHeight: 44,
  headerGap: 12,
  titleFontSize: 18,
  titleFontWeight: 700,
  titleLetterSpacing: 1,
  titleTextShadow: '0 0 10px rgba(145, 213, 255, 0.12)',
  subTitleFontSize: 12,
  subTitleLetterSpacing: 1,
  titleColor: '#d7f0ff',
  subTitleColor: 'rgba(194, 224, 242, 0.72)',
  showRightMeta: false,
  rightMetaText: '实时',
  rightMetaColor: '#9fdcff',
  rightMetaBackground: 'rgba(41, 92, 120, 0.24)',
  rightMetaBorderColor: 'rgba(135, 210, 255, 0.28)',
  rightMetaFontSize: 12,
  showRightAction: false,
  rightActionText: '更多',
  rightActionColor: '#d7f0ff',
  rightActionBackground: 'rgba(67, 146, 186, 0.24)',
  rightActionBorderColor: 'rgba(130, 210, 255, 0.25)',
  rightActionFontSize: 12,
  accentColor: '#ff9a3d',
  accentWidth: 58,
  accentHeight: 2,
  accentShadow: '0 0 8px rgba(255, 154, 61, 0.35)',
  lineColor: 'rgba(134, 170, 190, 0.55)',
  lineHeight: 2,
  lineShadow: '',
  headerPaddingX: 16,
  headerTopOffset: 0,
  bodyBackground: 'linear-gradient(180deg, rgba(13, 34, 49, 0.92) 0%, rgba(9, 24, 36, 0.84) 100%)',
  bodyBorderColor: 'rgba(86, 140, 176, 0.32)',
  bodyBorderWidth: 1,
  bodyBorderStyle: 'solid' as 'solid' | 'dashed' | 'dotted',
  bodyRadius: 10,
  bodyShadowStyle: 'innerBorder' as 'none' | 'innerBorder' | 'soft' | 'outerGlow' | 'techStack',
  bodyShadowColor: '#a0d7ff',
  bodyShadowOpacity: 0.04,
  bodyShadowOffsetX: 0,
  bodyShadowOffsetY: 0,
  bodyShadowBlur: 18,
  bodyShadowSpread: 0,
  bodyShadowInsetWidth: 1,
  bodyShadow: 'inset 0 0 0 1px rgba(160, 215, 255, 0.04)',
  bodyBackdropFilter: 'none',
  bodyGlowStyle: 'dual' as 'none' | 'radial' | 'vertical' | 'dual',
  bodyGlowColor: '#5eb5ff',
  bodyGlowOpacity: 0.08,
  bodyGlowSize: 35,
  bodyGlowHighlightOpacity: 0.02,
  bodyGlow: 'radial-gradient(circle at top left, rgba(94, 181, 255, 0.08) 0%, rgba(94, 181, 255, 0) 35%), linear-gradient(180deg, rgba(255, 255, 255, 0.02) 0%, rgba(255, 255, 255, 0) 100%)',
  frameTitleBackground: 'transparent',
  frameTitleBorderColor: 'rgba(0, 0, 0, 0)',
  frameTitlePaddingX: 18,
  frameTitleMinWidth: 118,
  frameTitleRadius: 2,
  frameTitleShadow: '',
  frameLineColor: 'rgba(134, 170, 190, 0.55)',
  frameLineHeight: 1,
  frameLineShadow: '',
  frameLineOpacity: 1,
  frameShowNotch: false,
  frameNotchColor: '#42d6ff',
  showBodyGrid: false,
  bodyGridColor: 'rgba(55, 149, 205, 0.35)',
  bodyGridSize: 40,
  bodyGridOpacity: 0.18,
  showInnerBorder: false,
  innerBorderColor: 'rgba(171, 224, 255, 0.12)',
  innerBorderWidth: 1,
  innerBorderInset: 10,
  showBottomGlowLine: false,
  bottomGlowLineColor: 'rgba(82, 193, 255, 0.8)',
  bottomGlowLineHeight: 2,
  bodyPaddingOverlay: 0,
  showCorners: true,
  cornerColor: 'rgba(111, 190, 235, 0.85)',
  cornerSize: 16,
  cornerOffset: 10,
  cornerThickness: 2
}

export const screenSectionCardPresetMap = {
  businessLight: {
    titleColor: '#172b44', subTitleColor: '#53677f', titleTextShadow: 'none', accentColor: '#2468c7',
    lineColor: '#dce4ee', lineShadow: 'none',
    iconBackground: '#edf3fc', iconBorderColor: '#d5e2f6', iconCoreColor: '#2468c7', iconShadow: 'none',
    bodyBackground: '#ffffff', bodyBorderColor: '#dce4ee', bodyShadowStyle: 'soft', bodyShadowColor: '#172b44',
    bodyShadowOpacity: 0.05, bodyShadowOffsetY: 3, bodyShadowBlur: 16,
    bodyGlowStyle: 'none', bodyGlowOpacity: 0, bodyGlowHighlightOpacity: 0,
    rightMetaColor: '#315e99', rightMetaBackground: '#edf3fc', rightMetaBorderColor: '#d5e2f6',
    rightActionColor: '#2468c7', rightActionBackground: '#edf3fc', rightActionBorderColor: '#d5e2f6',
    cornerColor: '#c7d6eb', bottomGlowLineColor: '#dce4ee', innerBorderColor: '#e6edf6',
  },
  industrialBlue: {
    titleColor: '#d7f0ff',
    subTitleColor: 'rgba(194, 224, 242, 0.72)',
    accentColor: '#ff9a3d',
    lineColor: 'rgba(134, 170, 190, 0.55)',
    iconBackground: 'linear-gradient(180deg, rgba(173, 223, 255, 0.26) 0%, rgba(89, 155, 196, 0.18) 100%)',
    iconBorderColor: 'rgba(181, 229, 255, 0.32)',
    iconCoreColor: 'linear-gradient(180deg, #d8f2ff 0%, #7ac6ff 100%)',
    iconShadow: '0 0 14px rgba(104, 181, 219, 0.18)',
    bodyBackground: 'linear-gradient(180deg, rgba(13, 34, 49, 0.92) 0%, rgba(9, 24, 36, 0.84) 100%)',
    bodyBorderColor: 'rgba(86, 140, 176, 0.32)',
    bodyShadowStyle: 'innerBorder',
    bodyShadowColor: '#a0d7ff',
    bodyShadowOpacity: 0.04,
    bodyGlowStyle: 'dual',
    bodyGlowColor: '#5eb5ff',
    bodyGlowOpacity: 0.08,
    bodyGlowSize: 35,
    bodyGlowHighlightOpacity: 0.02,
    rightMetaColor: '#9fdcff',
    rightMetaBackground: 'rgba(41, 92, 120, 0.24)',
    rightMetaBorderColor: 'rgba(135, 210, 255, 0.28)',
    rightActionColor: '#d7f0ff',
    rightActionBackground: 'rgba(67, 146, 186, 0.24)',
    rightActionBorderColor: 'rgba(130, 210, 255, 0.25)',
    cornerColor: 'rgba(111, 190, 235, 0.85)',
    bottomGlowLineColor: 'rgba(82, 193, 255, 0.8)',
    innerBorderColor: 'rgba(171, 224, 255, 0.12)'
  },
  deepSea: {
    titleColor: '#c6f7f2',
    subTitleColor: 'rgba(150, 226, 219, 0.7)',
    accentColor: '#4ed6c4',
    lineColor: 'rgba(88, 173, 166, 0.45)',
    iconBackground: 'linear-gradient(180deg, rgba(92, 212, 195, 0.24) 0%, rgba(33, 116, 108, 0.18) 100%)',
    iconBorderColor: 'rgba(120, 234, 220, 0.3)',
    iconCoreColor: 'linear-gradient(180deg, #d9fff9 0%, #64e2d0 100%)',
    iconShadow: '0 0 14px rgba(71, 208, 190, 0.16)',
    bodyBackground: 'linear-gradient(180deg, rgba(8, 35, 38, 0.94) 0%, rgba(6, 24, 28, 0.88) 100%)',
    bodyBorderColor: 'rgba(71, 174, 166, 0.28)',
    bodyShadowStyle: 'innerBorder',
    bodyShadowColor: '#87ffeb',
    bodyShadowOpacity: 0.03,
    bodyGlowStyle: 'dual',
    bodyGlowColor: '#4ed6c4',
    bodyGlowOpacity: 0.12,
    bodyGlowSize: 36,
    bodyGlowHighlightOpacity: 0.02,
    rightMetaColor: '#bafff7',
    rightMetaBackground: 'rgba(36, 104, 98, 0.22)',
    rightMetaBorderColor: 'rgba(112, 227, 216, 0.26)',
    rightActionColor: '#dbfffb',
    rightActionBackground: 'rgba(54, 128, 121, 0.24)',
    rightActionBorderColor: 'rgba(97, 218, 206, 0.24)',
    cornerColor: 'rgba(93, 218, 205, 0.82)',
    bottomGlowLineColor: 'rgba(78, 214, 196, 0.75)',
    innerBorderColor: 'rgba(118, 235, 223, 0.12)'
  },
  techGlow: {
    titleColor: '#e6f2ff',
    subTitleColor: 'rgba(194, 208, 255, 0.72)',
    accentColor: '#7b61ff',
    lineColor: 'rgba(123, 148, 255, 0.48)',
    iconBackground: 'linear-gradient(180deg, rgba(142, 154, 255, 0.28) 0%, rgba(74, 92, 214, 0.18) 100%)',
    iconBorderColor: 'rgba(171, 187, 255, 0.34)',
    iconCoreColor: 'linear-gradient(180deg, #f1f3ff 0%, #9fb0ff 100%)',
    iconShadow: '0 0 16px rgba(118, 134, 255, 0.2)',
    bodyBackground: 'linear-gradient(180deg, rgba(16, 20, 52, 0.94) 0%, rgba(8, 12, 32, 0.9) 100%)',
    bodyBorderColor: 'rgba(110, 132, 255, 0.3)',
    bodyShadowStyle: 'techStack',
    bodyShadowColor: '#aab8ff',
    bodyShadowOpacity: 0.08,
    bodyShadowBlur: 18,
    bodyGlowStyle: 'dual',
    bodyGlowColor: '#7b61ff',
    bodyGlowOpacity: 0.15,
    bodyGlowSize: 34,
    bodyGlowHighlightOpacity: 0.025,
    rightMetaColor: '#dbe2ff',
    rightMetaBackground: 'rgba(72, 88, 177, 0.24)',
    rightMetaBorderColor: 'rgba(136, 154, 255, 0.3)',
    rightActionColor: '#f0f3ff',
    rightActionBackground: 'rgba(89, 104, 214, 0.24)',
    rightActionBorderColor: 'rgba(149, 164, 255, 0.28)',
    cornerColor: 'rgba(145, 159, 255, 0.88)',
    bottomGlowLineColor: 'rgba(123, 97, 255, 0.8)',
    innerBorderColor: 'rgba(177, 188, 255, 0.14)'
  }
} as const

export const screenSectionCardFramePresetMap = {
  classic: {
    framePreset: 'classic',
    headerPreset: 'classic',
    showIcon: true,
    headerHeight: 44,
    headerGap: 12,
    headerPaddingX: 16,
    bodyRadius: 10,
    bodyBackground: 'linear-gradient(180deg, rgba(13, 34, 49, 0.92) 0%, rgba(9, 24, 36, 0.84) 100%)',
    bodyBorderColor: 'rgba(86, 140, 176, 0.32)',
    bodyBorderWidth: 1,
    bodyShadowStyle: 'innerBorder',
    bodyGlowStyle: 'dual',
    showBodyGrid: false,
    showCorners: true,
    frameTitleBackground: 'transparent',
    frameTitleBorderColor: 'rgba(0, 0, 0, 0)',
    frameLineColor: 'rgba(134, 170, 190, 0.55)',
    frameLineHeight: 1,
    frameLineShadow: '',
    frameLineOpacity: 1,
    frameShowNotch: false
  },
  industrialCenter: {
    framePreset: 'industrialCenter',
    headerPreset: 'glow',
    showIcon: false,
    headerHeight: 34,
    headerGap: 10,
    headerPaddingX: 10,
    titleColor: '#57dcff',
    titleFontSize: 18,
    titleFontWeight: 700,
    titleLetterSpacing: 1,
    titleTextShadow: '0 0 8px rgba(87, 220, 255, 0.9), 0 0 18px rgba(87, 220, 255, 0.35)',
    bodyBackground: 'linear-gradient(180deg, rgba(3, 24, 43, 0.58) 0%, rgba(2, 18, 32, 0.46) 100%)',
    bodyBorderColor: 'rgba(41, 177, 239, 0.42)',
    bodyBorderWidth: 1,
    bodyRadius: 4,
    bodyShadowStyle: 'techStack',
    bodyShadowColor: '#39cfff',
    bodyShadowOpacity: 0.1,
    bodyShadowBlur: 14,
    bodyGlowStyle: 'dual',
    bodyGlowColor: '#2bbfff',
    bodyGlowOpacity: 0.1,
    bodyGlowSize: 42,
    bodyGlowHighlightOpacity: 0.025,
    frameTitleBackground: 'linear-gradient(90deg, rgba(3, 18, 34, 0) 0%, rgba(13, 70, 102, 0.45) 50%, rgba(3, 18, 34, 0) 100%)',
    frameTitleBorderColor: 'rgba(83, 220, 255, 0.32)',
    frameTitlePaddingX: 22,
    frameTitleMinWidth: 128,
    frameTitleRadius: 2,
    frameTitleShadow: '0 0 18px rgba(57, 207, 255, 0.28)',
    frameLineColor: 'linear-gradient(90deg, rgba(55, 213, 255, 0) 0%, rgba(55, 213, 255, 0.72) 45%, rgba(55, 213, 255, 0.16) 100%)',
    frameLineHeight: 1,
    frameLineShadow: '0 0 10px rgba(60, 210, 255, 0.38)',
    frameLineOpacity: 1,
    frameShowNotch: true,
    frameNotchColor: '#39d5ff',
    showBodyGrid: true,
    bodyGridColor: 'rgba(55, 149, 205, 0.35)',
    bodyGridSize: 40,
    bodyGridOpacity: 0.18,
    showCorners: true,
    cornerColor: 'rgba(83, 220, 255, 0.82)',
    cornerSize: 14,
    cornerOffset: 8,
    cornerThickness: 2
  },
  leftRail: {
    framePreset: 'leftRail',
    headerPreset: 'compact',
    showIcon: true,
    headerHeight: 40,
    headerGap: 8,
    headerPaddingX: 8,
    titleColor: '#d8f5ff',
    titleFontSize: 17,
    titleFontWeight: 700,
    bodyBackground: 'linear-gradient(180deg, rgba(8, 30, 48, 0.78) 0%, rgba(5, 20, 34, 0.7) 100%)',
    bodyBorderColor: 'rgba(87, 161, 206, 0.34)',
    bodyRadius: 6,
    bodyShadowStyle: 'outerGlow',
    bodyShadowColor: '#49c7ff',
    bodyShadowOpacity: 0.07,
    bodyShadowBlur: 18,
    bodyGlowStyle: 'radial',
    bodyGlowColor: '#49c7ff',
    bodyGlowOpacity: 0.09,
    frameTitleBackground: 'linear-gradient(90deg, rgba(33, 124, 174, 0.34) 0%, rgba(33, 124, 174, 0.08) 100%)',
    frameTitleBorderColor: 'rgba(109, 213, 255, 0.28)',
    frameTitlePaddingX: 16,
    frameTitleMinWidth: 96,
    frameTitleRadius: 4,
    frameTitleShadow: '0 0 12px rgba(73, 199, 255, 0.16)',
    frameLineColor: 'linear-gradient(90deg, rgba(77, 199, 255, 0.72) 0%, rgba(77, 199, 255, 0.08) 100%)',
    frameLineHeight: 1,
    frameLineShadow: '0 0 8px rgba(77, 199, 255, 0.25)',
    frameLineOpacity: 1,
    frameShowNotch: true,
    frameNotchColor: '#6dd5ff',
    showBodyGrid: true,
    bodyGridColor: 'rgba(62, 146, 194, 0.28)',
    bodyGridSize: 36,
    bodyGridOpacity: 0.12,
    showCorners: true
  },
  glassPanel: {
    framePreset: 'glassPanel',
    headerPreset: 'glow',
    showIcon: true,
    headerHeight: 46,
    headerGap: 10,
    headerPaddingX: 12,
    titleColor: '#ecfbff',
    titleFontSize: 18,
    titleFontWeight: 700,
    bodyBackground: 'linear-gradient(180deg, rgba(21, 52, 76, 0.72) 0%, rgba(9, 27, 44, 0.62) 100%)',
    bodyBorderColor: 'rgba(142, 221, 255, 0.24)',
    bodyRadius: 8,
    bodyShadowStyle: 'techStack',
    bodyShadowColor: '#aee9ff',
    bodyShadowOpacity: 0.08,
    bodyShadowBlur: 22,
    bodyGlowStyle: 'vertical',
    bodyGlowColor: '#b8f0ff',
    bodyGlowOpacity: 0.08,
    bodyBackdropFilter: 'blur(1px)',
    frameTitleBackground: 'linear-gradient(180deg, rgba(233, 250, 255, 0.14) 0%, rgba(86, 164, 207, 0.1) 100%)',
    frameTitleBorderColor: 'rgba(183, 235, 255, 0.22)',
    frameTitlePaddingX: 18,
    frameTitleMinWidth: 116,
    frameTitleRadius: 6,
    frameTitleShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.05), 0 0 16px rgba(142, 221, 255, 0.16)',
    frameLineColor: 'rgba(170, 228, 255, 0.35)',
    frameLineHeight: 1,
    frameLineShadow: '',
    frameLineOpacity: 1,
    frameShowNotch: false,
    showBodyGrid: false,
    showInnerBorder: true,
    innerBorderColor: 'rgba(218, 246, 255, 0.1)',
    innerBorderInset: 8,
    showCorners: true
  },
  minimalLine: {
    framePreset: 'minimalLine',
    headerPreset: 'compact',
    showIcon: false,
    headerHeight: 30,
    headerGap: 8,
    headerPaddingX: 0,
    titleColor: '#bfeeff',
    titleFontSize: 16,
    titleFontWeight: 600,
    titleTextShadow: 'none',
    bodyBackground: 'transparent',
    bodyBorderColor: 'rgba(101, 185, 230, 0.22)',
    bodyBorderWidth: 1,
    bodyRadius: 2,
    bodyShadowStyle: 'none',
    bodyGlowStyle: 'none',
    frameTitleBackground: 'transparent',
    frameTitleBorderColor: 'rgba(0, 0, 0, 0)',
    frameTitlePaddingX: 12,
    frameTitleMinWidth: 80,
    frameTitleRadius: 0,
    frameTitleShadow: '',
    frameLineColor: 'rgba(101, 185, 230, 0.38)',
    frameLineHeight: 1,
    frameLineShadow: '',
    frameLineOpacity: 0.9,
    frameShowNotch: false,
    showBodyGrid: false,
    showCorners: false,
    showInnerBorder: false,
    showBottomGlowLine: false
  }
} as const

const hexToRgb = (hex: string) => {
  const normalized = hex.replace('#', '').trim()
  if (![3, 6].includes(normalized.length)) return null
  const full = normalized.length === 3 ? normalized.split('').map((item) => `${item}${item}`).join('') : normalized
  const value = Number.parseInt(full, 16)
  if (Number.isNaN(value)) return null
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255
  }
}

const parseRgbColor = (color: string) => {
  const rgbMatch = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i)
  if (rgbMatch) {
    return {
      r: Number(rgbMatch[1]),
      g: Number(rgbMatch[2]),
      b: Number(rgbMatch[3])
    }
  }
  if (color.startsWith('#')) return hexToRgb(color)
  return null
}

export const toRgba = (color: string, alpha: number) => {
  const parsed = parseRgbColor(color)
  if (!parsed) return color
  return `rgba(${parsed.r}, ${parsed.g}, ${parsed.b}, ${Math.max(0, Math.min(1, alpha))})`
}

export const createBodyShadow = (cfg: Record<string, any>) => {
  const style = cfg.bodyShadowStyle || 'none'
  const color = toRgba(cfg.bodyShadowColor || '#a0d7ff', cfg.bodyShadowOpacity ?? 0.08)
  const offsetX = cfg.bodyShadowOffsetX || 0
  const offsetY = cfg.bodyShadowOffsetY || 0
  const blur = cfg.bodyShadowBlur || 0
  const spread = cfg.bodyShadowSpread || 0
  const insetWidth = cfg.bodyShadowInsetWidth || 1

  if (style === 'none') return 'none'
  if (style === 'innerBorder') return `inset 0 0 0 ${insetWidth}px ${color}`
  if (style === 'soft') return `${offsetX}px ${offsetY}px ${blur}px ${spread}px ${color}`
  if (style === 'outerGlow') return `0 0 ${blur}px ${spread}px ${color}`
  if (style === 'techStack') return `inset 0 0 0 ${insetWidth}px ${color}, 0 0 ${blur}px ${spread}px ${color}`
  return cfg.bodyShadow || 'none'
}

export const createBodyGlow = (cfg: Record<string, any>) => {
  const style = cfg.bodyGlowStyle || 'none'
  const color = cfg.bodyGlowColor || '#5eb5ff'
  const opacity = cfg.bodyGlowOpacity ?? 0.08
  const size = cfg.bodyGlowSize || 35
  const highlightOpacity = cfg.bodyGlowHighlightOpacity ?? 0.02
  const glow = toRgba(color, opacity)
  const glowTransparent = toRgba(color, 0)
  const topLight = `linear-gradient(180deg, rgba(255, 255, 255, ${highlightOpacity}) 0%, rgba(255, 255, 255, 0) 100%)`

  if (style === 'none') return 'transparent'
  if (style === 'radial') return `radial-gradient(circle at top left, ${glow} 0%, ${glowTransparent} ${size}%)`
  if (style === 'vertical') return `linear-gradient(180deg, ${glow} 0%, ${glowTransparent} 100%)`
  if (style === 'dual') return `radial-gradient(circle at top left, ${glow} 0%, ${glowTransparent} ${size}%), ${topLight}`
  return cfg.bodyGlow || 'transparent'
}

export const applyScreenSectionCardPreset = (
  target: Record<string, any>,
  presetKey: keyof typeof screenSectionCardPresetMap
) => {
  const preset = screenSectionCardPresetMap[presetKey]
  if (!preset) return
  Object.assign(target, preset)
}

export const applyScreenSectionCardFramePreset = (
  target: Record<string, any>,
  presetKey: keyof typeof screenSectionCardFramePresetMap
) => {
  const preset = screenSectionCardFramePresetMap[presetKey]
  if (!preset) return
  Object.assign(target, preset)
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"w":400,"h":300,"x":0,"y":0,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false}, containerConfig: {"padding":10,"contentOffsetTop":0,"contentOffsetLeft":0,"contentOffsetRight":0,"contentOffsetBottom":0,"overflow":"hidden","layout":"free","background":"transparent","border":{"width":1,"color":"rgba(255, 255, 255, 0.2)","style":"solid","radius":4},"flexConfig":{"direction":"row","justifyContent":"flex-start","alignItems":"flex-start","gap":10},"flexItemAutoWidth":false,"gridConfig":{"columns":2,"rows":2,"gap":10}} };
value.attr.w = 420;
value.attr.h = 260;
value.containerConfig.padding = 12;
value.containerConfig.contentOffsetTop = option.headerHeight + option.headerGap;
value.containerConfig.background = 'transparent';
value.containerConfig.border = { width: 0, color: 'transparent', radius: option.bodyRadius, style: 'solid' };
applyScreenSectionCardPreset(value.option as Record<string, any>, value.option.themePreset);
applyScreenSectionCardFramePreset(value.option as Record<string, any>, value.option.framePreset);

 return value;
}
