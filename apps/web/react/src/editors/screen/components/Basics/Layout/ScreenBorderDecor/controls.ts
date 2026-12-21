import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(_component: ScreenComponent, name: string, _value?: unknown) {

 switch (name) {

 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component.option as any;  switch(field) { case "option.innerThickness": return Boolean((optionData.showInnerLine));
case "option.glowWidth": return Boolean((optionData.showGlow));
case "option.glowOpacity": return Boolean((optionData.showGlow));
case "option.tailColor": return Boolean((optionData.showTail));
case "option.tailLength": return Boolean((optionData.showTail));
case "option.tailThickness": return Boolean((optionData.showTail));
case "option.splitGap": return Boolean((optionData.splitCount > 0));
case "option.splitWidth": return Boolean((optionData.splitCount > 0));
case "option.splitThickness": return Boolean((optionData.splitCount > 0)); default: return true; } }
