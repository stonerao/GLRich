import { applyScreenSectionCardPreset, screenSectionCardPresetMap } from '../ScreenSectionCard/defaults'
import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(component: ScreenComponent, name: string, value?: unknown) {
 const props = { optionData: component as any };
const handlePresetChange = (value: keyof typeof screenSectionCardPresetMap) => {
  applyScreenSectionCardPreset(props.optionData.option, value)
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
 switch (name) {
case "handlePresetChange": handlePresetChange(value as never); break;
case "setBodyTransparent": setBodyTransparent(); break;
 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component as any;  switch(field) { case "option.bodyShadowColor": return Boolean((optionData.option.bodyShadowStyle !== 'none'));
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
