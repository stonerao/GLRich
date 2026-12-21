import { applyFadeMaskPreset, fadeMaskPresetMap } from './defaults'
import type { ScreenComponent } from "@w3d/screen-core";
export function applyControl(component: ScreenComponent, name: string, value?: unknown) {
 const props = { optionData: component.option as any };
const handlePresetChange = (value: keyof typeof fadeMaskPresetMap | 'custom') => {
  if (value === 'custom') return
  applyFadeMaskPreset(props.optionData as Record<string, any>, value)
}
 switch (name) {
case "handlePresetChange": handlePresetChange(value as never); break;
 }
}
export function isVisible(_component: ScreenComponent, field: string) {   switch(field) {  default: return true; } }
