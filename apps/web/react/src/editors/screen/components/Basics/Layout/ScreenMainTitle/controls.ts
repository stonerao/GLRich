import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(_component: ScreenComponent, name: string, _value?: unknown) {

 switch (name) {

 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component.option as any;  switch(field) { case "option.fontHeightScaleMin": return Boolean((optionData.autoScaleFontByHeight !== false));
case "option.fontHeightScaleMax": return Boolean((optionData.autoScaleFontByHeight !== false));
case "option.titleUnderlineColor": return Boolean((optionData.showTitleUnderline));
case "option.titleUnderlineGlowColor": return Boolean((optionData.showTitleUnderline));
case "option.titleUnderlineWidth": return Boolean((optionData.showTitleUnderline));
case "option.titleUnderlineHeight": return Boolean((optionData.showTitleUnderline));
case "option.titleUnderlineGap": return Boolean((optionData.showTitleUnderline));
case "option.topCornerColor": return Boolean((optionData.showTopCorners));
case "option.topCornerGlowColor": return Boolean((optionData.showTopCorners));
case "option.topCornerSize": return Boolean((optionData.showTopCorners));
case "option.topCornerOffsetX": return Boolean((optionData.showTopCorners));
case "option.topCornerOffsetY": return Boolean((optionData.showTopCorners)); default: return true; } }
