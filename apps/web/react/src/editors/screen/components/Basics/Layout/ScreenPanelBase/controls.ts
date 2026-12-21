import { applyScreenPanelBasePreset, screenPanelBasePresetMap } from './defaults'
import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(component: ScreenComponent, name: string, value?: unknown) {
 const props = { optionData: component as any };
const handlePresetChange = (value: keyof typeof screenPanelBasePresetMap) => {
  applyScreenPanelBasePreset(props.optionData.option, value)
}
 switch (name) {
case "handlePresetChange": handlePresetChange(value as never); break;
 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component as any;  switch(field) { case "option.bodyShadowColor": return Boolean((optionData.option.bodyShadowStyle !== 'none'));
case "option.bodyShadowOpacity": return Boolean((optionData.option.bodyShadowStyle !== 'none'));
case "option.bodyShadowBlur": return Boolean((['soft', 'outerGlow', 'techStack'].includes(optionData.option.bodyShadowStyle)));
case "option.bodyGlowColor": return Boolean((optionData.option.bodyGlowStyle !== 'none'));
case "option.bodyGlowOpacity": return Boolean((optionData.option.bodyGlowStyle !== 'none'));
case "option.topLightColor": return Boolean((optionData.option.showTopLight));
case "option.topLightHeight": return Boolean((optionData.option.showTopLight));
case "option.sideGlowColor": return Boolean((optionData.option.showSideGlow));
case "option.sideGlowWidth": return Boolean((optionData.option.showSideGlow)); default: return true; } }
