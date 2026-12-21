import { createBindablePropertyCatalog } from '@w3d/model';
import { createComponentMetadata } from '@w3d/components/catalog';
import type { W3DComponent } from '../../../core/index.js';

const properties = createBindablePropertyCatalog(type => { const metadata = createComponentMetadata(type); return metadata ? { metadata } : null; });
export const declaredBindingProperties = properties.getBindablePropertyOptionsByType;
export const bindingPropertyReference = properties.getPropertyBindingReference;
export function propertyTransformExample(mode: string, property: string, expression: string) {
    return `// ${mode} 数据转换：${property}\nfunction transform(data) {\n    return ${expression};\n}`;
}
export function bindingPropertyOptions(component: W3DComponent) {
    const declared = properties.getBindablePropertyOptionsByType(component.type), options = new Map<string, { value: string; label: string }>(declared.map(item => [item.value, { value: item.value, label: `${item.label}（${item.value}）` }]));
    for (const value of ['position', 'rotation', 'scale', 'visible', 'previewVisible', 'locked', ...Object.keys(component.config)]) if (!options.has(value)) options.set(value, { value, label: value });
    return [...options.values()].filter(item => !item.value.split('.').some(key => ['id', 'name', '__proto__', 'prototype', 'constructor'].includes(key)));
}
