export const option = {
  title: '智慧街道一体化管理平台',
  subTitle: 'Comprehensive exhibition of Nanjing smart Street',
  titleFontFamily: 'YouSheBiaoTiHei, Microsoft YaHei, sans-serif',
  subTitleFontFamily: 'YouSheBiaoTiHei, Microsoft YaHei, sans-serif',
  titleFontSize: 34,
  subTitleFontSize: 12,
  autoScaleFontByHeight: true,
  fontHeightScaleMin: 0.5,
  fontHeightScaleMax: 1.8,
  titleColor: '#f4f8ff',
  titleColorEnd: '#b8dbff',
  subTitleColor: '#f4f8ff',
  titleLetterSpacing: 4.8,
  subTitleLetterSpacing: 0.5,
  titleStrokeColor: 'rgba(160, 220, 255, 0.45)',
  titleStrokeWidth: 0.6,
  titleShadowColor: '#0075ff',
  titleShadowBlur: 20,
  titleShadowOffsetY: 4,
  showTitleUnderline: true,
  titleUnderlineColor: 'rgba(205, 237, 255, 0.92)',
  titleUnderlineGlowColor: 'rgba(86, 184, 255, 0.9)',
  titleUnderlineWidth: 118,
  titleUnderlineHeight: 2,
  titleUnderlineGap: 4,
  glowColor: '#2b9bff',
  glowOpacity: 0.35,
  glowWidth: 860,
  glowHeight: 120,
  showTopCorners: true,
  topCornerColor: 'rgba(188, 232, 255, 0.9)',
  topCornerGlowColor: 'rgba(86, 184, 255, 0.85)',
  topCornerSize: 14,
  topCornerOffsetX: 248,
  topCornerOffsetY: 12,
  decoColor: '#bfeaff',
  decoGlowColor: '#56b8ff',
  decoWidth: 540,
  decoGap: 26,
  decoThickness: 2,
  decoInnerThickness: 1,
  decoWingWidth: 220,
  decoNotchWidth: 42,
  decoCenterDotWidth: 12,
  decoCenterDotHeight: 2,
  decoTailWidth: 54,
  decoTailOpacity: 0.38,
  decoOffsetTop: 8
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 1920;
value.attr.h = 110;

 return value;
}
