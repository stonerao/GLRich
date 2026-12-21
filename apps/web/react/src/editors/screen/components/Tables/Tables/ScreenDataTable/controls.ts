import { option } from './defaults';
import type { ScreenComponent } from '@w3d/screen-core';
export function applyControl(component: ScreenComponent, name: string, value?: unknown) {
    if (name === 'resetDataset') component.option.dataset = structuredClone(option.dataset);
    if (name === 'applyTitleIconUrl' && typeof value === 'string' && value.trim()) component.option.titleIconType = 'image';
}
export function isVisible(component: ScreenComponent, field: string) {
    return !['option.titleIconType', 'option.titleIconUrl'].includes(field) || Boolean(component.option.showTitleIcon);
}
