import { record, type ScreenComponent } from '@w3d/screen-core';
export function applyControl(component: ScreenComponent, name: string) {
    if (name !== 'handleTabsChange') return;
    const tabs = (Array.isArray(component.option.tabs) ? component.option.tabs : []).map(record);
    if (!tabs.some(item => item.key === component.option.activeKey)) component.option.activeKey = tabs[0]?.key || '';
}
export function isVisible(component: ScreenComponent, field: string) {
    return !['option.bottomLineColor', 'option.bottomLineWidth', 'option.bottomLineHeight'].includes(field) || Boolean(component.option.showBottomLine);
}
