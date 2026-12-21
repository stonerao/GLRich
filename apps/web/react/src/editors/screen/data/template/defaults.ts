import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { isCustomComponent } from '../../custom/identity';

export function buildDefaultTemplate(option: DataRecord): unknown {
    const dataset = structuredClone(option.dataset);
    return dataset === undefined ? {} : dataset;
}

export async function loadDefaultTemplate(component: ScreenComponent): Promise<unknown> {
    const key = component.key || String(component.chartConfig?.key || '');
    if (isCustomComponent(key)) return structuredClone(component.option.dataset ?? {});
    const entry = (await import('../../registry')).screenRenderer(key);
    if (!entry) return structuredClone(component.option.dataset ?? {});
    const option = entry.createDefaults?.().option || (entry.createOption ? entry.createOption() : entry.option);
    return buildDefaultTemplate(option);
}

export function resolveBindingTemplate(binding: { template?: unknown }, template: unknown) {
    return binding.template !== undefined ? binding.template : template;
}

export async function loadBindingTemplate(component: ScreenComponent) {
    const binding = record(record(record(component.request).dataTransformConfig).templateBinding);
    return binding.template !== undefined ? binding.template : loadDefaultTemplate(component);
}

export function sameTemplateInput(current: ScreenComponent, captured: ScreenComponent) {
    return (current.key || current.chartConfig?.key) === (captured.key || captured.chartConfig?.key) &&
        current.request === captured.request && current.option.dataset === captured.option.dataset;
}
