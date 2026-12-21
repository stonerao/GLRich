import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(_component: ScreenComponent, name: string, _value?: unknown) {

 switch (name) {

 }
}
export function isVisible(component: ScreenComponent, field: string) { const optionData = component.option as any;  switch(field) { case "option.themePreset": return Boolean((optionData.useInsightTheme));
case "option.density": return Boolean((optionData.useInsightTheme));
case "option.dataTimeField": return Boolean((optionData.useInsightTheme));
case "option.timeZone": return Boolean((optionData.useInsightTheme));
case "option.paddingX": return Boolean((!optionData.useInsightTheme));
case "option.paddingY": return Boolean((!optionData.useInsightTheme));
case "option.gap": return Boolean((!optionData.useInsightTheme));
case "option.titleColor": return Boolean((!optionData.useInsightTheme));
case "option.valueColor": return Boolean((!optionData.useInsightTheme));
case "option.unitColor": return Boolean((!optionData.useInsightTheme));
case "option.filterKnownStates": return Boolean((optionData.filterAggregate === 'onlineRate'));
case "option.filterRunningStates": return Boolean((optionData.filterAggregate === 'onlineRate')); default: return true; } }
