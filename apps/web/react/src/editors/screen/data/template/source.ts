import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { applyDataTransform, resolveDataTransformOutputMode, resolveTemplateBindingSource } from '@w3d/screen-core/data';

export function bindingSourceRoot(
    component: ScreenComponent, source: { data: unknown; response: unknown }, config: DataRecord, options?: { singleRow?: boolean }
) {
    const binding = record(config.templateBinding);
    const data = applyDataTransform(structuredClone(source.data), structuredClone(source.response), { ...config, templateBinding: { ...binding, enabled: false } },
        { outputMode: resolveDataTransformOutputMode(component) });
    return resolveTemplateBindingSource(data, source.response, binding, options);
}
