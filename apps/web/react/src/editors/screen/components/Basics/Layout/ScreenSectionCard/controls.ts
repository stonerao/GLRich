import {
  applyScreenSectionCardFramePreset,
  applyScreenSectionCardPreset,
  screenSectionCardFramePresetMap,
  screenSectionCardPresetMap
} from './defaults'
import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(component: ScreenComponent, name: string, value?: unknown) {
 const props = { optionData: component as any };
const syncOffsetTop = () => {
  props.optionData.containerConfig.contentOffsetTop = (props.optionData.option.headerHeight || 0) + (props.optionData.option.headerGap || 0)
}
const handlePresetChange = (value: keyof typeof screenSectionCardPresetMap) => {
  applyScreenSectionCardPreset(props.optionData.option, value)
}
const handleFramePresetChange = (value: keyof typeof screenSectionCardFramePresetMap) => {
  applyScreenSectionCardFramePreset(props.optionData.option, value)
  syncOffsetTop()
}
const setBodyTransparent = () => {
  props.optionData.option.bodyBackground = 'transparent'
  props.optionData.option.bodyBorderColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.bodyShadowStyle = 'none'
  props.optionData.option.bodyGlowStyle = 'none'
  props.optionData.option.innerBorderColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.bottomGlowLineColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.cornerColor = 'rgba(0, 0, 0, 0)'
}
const setAllDecorationTransparent = () => {
  setBodyTransparent()
  props.optionData.option.iconBackground = 'transparent'
  props.optionData.option.iconBorderColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.iconCoreColor = 'transparent'
  props.optionData.option.iconShadow = 'none'
  props.optionData.option.accentColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.accentShadow = 'none'
  props.optionData.option.lineColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.lineShadow = 'none'
  props.optionData.option.rightMetaBackground = 'transparent'
  props.optionData.option.rightMetaBorderColor = 'rgba(0, 0, 0, 0)'
  props.optionData.option.rightActionBackground = 'transparent'
  props.optionData.option.rightActionBorderColor = 'rgba(0, 0, 0, 0)'
}
 switch (name) {
case "handlePresetChange": handlePresetChange(value as never); break;
case "handleFramePresetChange": handleFramePresetChange(value as never); break;
case "syncOffsetTop": syncOffsetTop(); break;
case "setBodyTransparent": setBodyTransparent(); break;
case "setAllDecorationTransparent": setAllDecorationTransparent(); break;
 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component as any;  switch(field) { case "option.iconUrl": return Boolean((optionData.option.showIcon));
case "option.frameTitleBackground": return Boolean(((optionData.option.framePreset || 'classic') !== 'classic'));
case "option.frameTitleBorderColor": return Boolean(((optionData.option.framePreset || 'classic') !== 'classic'));
case "option.frameTitleMinWidth": return Boolean(((optionData.option.framePreset || 'classic') !== 'classic'));
case "option.frameLineColor": return Boolean(((optionData.option.framePreset || 'classic') !== 'classic'));
case "option.frameLineHeight": return Boolean(((optionData.option.framePreset || 'classic') !== 'classic'));
case "option.rightMetaText": return Boolean((optionData.option.showRightMeta));
case "option.rightMetaColor": return Boolean((optionData.option.showRightMeta));
case "option.rightMetaBackground": return Boolean((optionData.option.showRightMeta));
case "option.rightMetaBorderColor": return Boolean((optionData.option.showRightMeta));
case "option.rightActionText": return Boolean((optionData.option.showRightAction));
case "option.rightActionColor": return Boolean((optionData.option.showRightAction));
case "option.rightActionBackground": return Boolean((optionData.option.showRightAction));
case "option.rightActionBorderColor": return Boolean((optionData.option.showRightAction));
case "option.bodyGridColor": return Boolean((optionData.option.showBodyGrid));
case "option.bodyGridSize": return Boolean((optionData.option.showBodyGrid));
case "option.bodyGridOpacity": return Boolean((optionData.option.showBodyGrid));
case "option.bodyShadowColor": return Boolean((optionData.option.bodyShadowStyle !== 'none'));
case "option.bodyShadowOpacity": return Boolean((optionData.option.bodyShadowStyle !== 'none'));
case "option.bodyShadowBlur": return Boolean((['soft', 'outerGlow', 'techStack'].includes(optionData.option.bodyShadowStyle)));
case "option.bodyShadowSpread": return Boolean((['soft', 'outerGlow', 'techStack'].includes(optionData.option.bodyShadowStyle)));
case "option.bodyShadowOffsetX": return Boolean((optionData.option.bodyShadowStyle === 'soft'));
case "option.bodyShadowOffsetY": return Boolean((optionData.option.bodyShadowStyle === 'soft'));
case "option.bodyShadowInsetWidth": return Boolean((['innerBorder', 'techStack'].includes(optionData.option.bodyShadowStyle)));
case "option.bodyGlowColor": return Boolean((optionData.option.bodyGlowStyle !== 'none'));
case "option.bodyGlowOpacity": return Boolean((optionData.option.bodyGlowStyle !== 'none'));
case "option.bodyGlowSize": return Boolean((['radial', 'dual'].includes(optionData.option.bodyGlowStyle)));
case "option.bodyGlowHighlightOpacity": return Boolean((optionData.option.bodyGlowStyle === 'dual'));
case "option.innerBorderColor": return Boolean((optionData.option.showInnerBorder));
case "option.innerBorderWidth": return Boolean((optionData.option.showInnerBorder));
case "option.innerBorderInset": return Boolean((optionData.option.showInnerBorder));
case "option.bottomGlowLineColor": return Boolean((optionData.option.showBottomGlowLine));
case "option.bottomGlowLineHeight": return Boolean((optionData.option.showBottomGlowLine));
case "option.cornerColor": return Boolean((optionData.option.showCorners));
case "option.cornerSize": return Boolean((optionData.option.showCorners));
case "option.cornerOffset": return Boolean((optionData.option.showCorners));
case "option.cornerThickness": return Boolean((optionData.option.showCorners)); default: return true; } }
