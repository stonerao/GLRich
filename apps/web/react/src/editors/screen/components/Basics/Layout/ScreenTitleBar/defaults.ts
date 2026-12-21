import { option as sectionOption, applyScreenSectionCardPreset } from '../ScreenSectionCard/defaults'
export const option = {
  title: sectionOption.title,
  subTitle: sectionOption.subTitle,
  themePreset: sectionOption.themePreset,
  headerPreset: sectionOption.headerPreset,
  showIcon: sectionOption.showIcon,
  iconType: sectionOption.iconType,
  iconUrl: sectionOption.iconUrl,
  iconSize: sectionOption.iconSize,
  iconRotate: sectionOption.iconRotate,
  iconBackground: sectionOption.iconBackground,
  iconBorderColor: sectionOption.iconBorderColor,
  iconCoreColor: sectionOption.iconCoreColor,
  iconShadow: sectionOption.iconShadow,
  headerHeight: sectionOption.headerHeight,
  titleFontSize: sectionOption.titleFontSize,
  titleFontWeight: sectionOption.titleFontWeight,
  titleLetterSpacing: sectionOption.titleLetterSpacing,
  titleTextShadow: sectionOption.titleTextShadow,
  subTitleFontSize: sectionOption.subTitleFontSize,
  subTitleLetterSpacing: sectionOption.subTitleLetterSpacing,
  titleColor: sectionOption.titleColor,
  subTitleColor: sectionOption.subTitleColor,
  showRightMeta: sectionOption.showRightMeta,
  rightMetaText: sectionOption.rightMetaText,
  rightMetaColor: sectionOption.rightMetaColor,
  rightMetaBackground: sectionOption.rightMetaBackground,
  rightMetaBorderColor: sectionOption.rightMetaBorderColor,
  rightMetaFontSize: sectionOption.rightMetaFontSize,
  showRightAction: sectionOption.showRightAction,
  rightActionText: sectionOption.rightActionText,
  rightActionColor: sectionOption.rightActionColor,
  rightActionBackground: sectionOption.rightActionBackground,
  rightActionBorderColor: sectionOption.rightActionBorderColor,
  rightActionFontSize: sectionOption.rightActionFontSize,
  accentColor: sectionOption.accentColor,
  accentWidth: sectionOption.accentWidth,
  accentHeight: sectionOption.accentHeight,
  accentShadow: sectionOption.accentShadow,
  lineColor: sectionOption.lineColor,
  lineHeight: sectionOption.lineHeight,
  lineShadow: sectionOption.lineShadow,
  headerPaddingX: sectionOption.headerPaddingX
}

export function createDefaults() {
 const value: any = { option: structuredClone(option), attr: {"x":50,"y":50,"w":500,"h":300,"offsetX":0,"offsetY":0,"zIndex":1}, preview: {"overFlowHidden":false} };
value.attr.w = 420;
value.attr.h = 52;
applyScreenSectionCardPreset(value.option as Record<string, any>, value.option.themePreset);

 return value;
}
