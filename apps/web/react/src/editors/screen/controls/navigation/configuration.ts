import { record, walkComponents, type DataRecord, type ScreenComponent } from '@w3d/screen-core';

export const isNavigationButton = (component: ScreenComponent) => (component.key || component.chartConfig?.key) === 'InputsButton' || Object.hasOwn(component.option, 'active');
export function navigationButtons(components: ScreenComponent[], controller: ScreenComponent) {
    const all = [...walkComponents(components)], selected = Array.isArray(controller.option.buttonComponentIds) ? controller.option.buttonComponentIds : [];
    const bound = new Set(all.filter(item => (item.key || item.chartConfig?.key) === 'InputsNavigation' && item.id !== controller.id).flatMap(item => Array.isArray(item.option.buttonComponentIds) ? item.option.buttonComponentIds : []));
    return all.filter(item => isNavigationButton(item) && (!bound.has(item.id) || selected.includes(item.id)));
}
export function navigationButtonLabel(component: ScreenComponent, index = -1) {
    if (component.option.label) return String(component.option.label);
    const title = component.chartConfig?.title || '按钮';
    return index >= 0 ? title + ' ' + (index + 1) : title;
}
export function setNavigationMappingUrl(option: DataRecord, id: string, url: string) {
    const mappings = Array.isArray(option.buttonMappings) ? option.buttonMappings : [];
    option.buttonMappings = mappings;
    const index = mappings.findIndex(item => record(item).componentId === id);
    if (index >= 0) {
        if (url) record(mappings[index]).url = url;
        else mappings.splice(index, 1);
    } else if (url) mappings.push({ componentId: id, url, openMode: 'current' });
}
export function setNavigationMappingMode(option: DataRecord, id: string, openMode: string) {
    const mappings = Array.isArray(option.buttonMappings) ? option.buttonMappings : [];
    option.buttonMappings = mappings;
    const current = mappings.find(item => record(item).componentId === id);
    if (current) record(current).openMode = openMode;
    else mappings.push({ componentId: id, url: '', openMode });
}
