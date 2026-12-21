import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(_component: ScreenComponent, name: string, _value?: unknown) {

 switch (name) {

 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component.option as any;  switch(field) { case "option.innerThickness": return Boolean((optionData.showInnerLine));
case "option.tailColor": return Boolean((optionData.showTail));
case "option.tailLength": return Boolean((optionData.showTail));
case "option.tailThickness": return Boolean((optionData.showTail));
case "option.dotSize": return Boolean((optionData.showDot));
case "option.dotOffset": return Boolean((optionData.showDot)); default: return true; } }
