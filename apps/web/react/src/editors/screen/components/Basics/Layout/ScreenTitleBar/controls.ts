import { applyScreenSectionCardPreset, screenSectionCardPresetMap } from '../ScreenSectionCard/defaults'
import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(component: ScreenComponent, name: string, value?: unknown) {
 const props = { optionData: component.option as any };
const handlePresetChange = (value: keyof typeof screenSectionCardPresetMap) => {
  applyScreenSectionCardPreset(props.optionData as Record<string, any>, value)
}
const setRightAreaTransparent = () => {
  props.optionData.rightMetaBackground = 'transparent'
  props.optionData.rightMetaBorderColor = 'rgba(0, 0, 0, 0)'
  props.optionData.rightActionBackground = 'transparent'
  props.optionData.rightActionBorderColor = 'rgba(0, 0, 0, 0)'
}
 switch (name) {
case "handlePresetChange": handlePresetChange(value as never); break;
case "setRightAreaTransparent": setRightAreaTransparent(); break;
 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component.option as any;  switch(field) { case "option.iconUrl": return Boolean((optionData.showIcon));
case "option.iconSize": return Boolean((optionData.showIcon));
case "option.iconRotate": return Boolean((optionData.showIcon));
case "option.rightMetaText": return Boolean((optionData.showRightMeta));
case "option.rightMetaColor": return Boolean((optionData.showRightMeta));
case "option.rightMetaBackground": return Boolean((optionData.showRightMeta));
case "option.rightMetaBorderColor": return Boolean((optionData.showRightMeta));
case "option.rightActionText": return Boolean((optionData.showRightAction));
case "option.rightActionColor": return Boolean((optionData.showRightAction));
case "option.rightActionBackground": return Boolean((optionData.showRightAction));
case "option.rightActionBorderColor": return Boolean((optionData.showRightAction)); default: return true; } }
