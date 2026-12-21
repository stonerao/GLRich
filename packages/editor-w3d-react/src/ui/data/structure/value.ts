import { createComponentMetadata } from '@w3d/components/catalog';
import { COMPONENT_LIST_DATA_SAMPLES, createBindablePropertyCatalog } from '@w3d/model';
import { asRecord, type Config, type W3DComponent } from '../../../core/index.js';
import { bindingProperties } from '../../../runtime/data/binding/value.js';
import { sourceMethodBindings } from '../../../runtime/data/binding/methods.js';

const catalog = createBindablePropertyCatalog(type => { const metadata = createComponentMetadata(type); return metadata ? { metadata } : null; });
export const listDataSample = (type: string) => COMPONENT_LIST_DATA_SAMPLES[type];
export function structureProperties(type: string) { return catalog.getBindablePropertyOptionsByType(type).map(item => ({ ...catalog.getPropertyBindingReference(type, item.value), key: item.value })); }
export function structureSource(component: W3DComponent): Config[] {
    const sample = listDataSample(component.type), binding = asRecord(component.dataBinding);
    return binding.enabled === true && sample ? (Array.isArray(binding.sources) ? binding.sources : []).map(asRecord).filter(source => source.enabled !== false && (sample.property && bindingProperties(source).includes(sample.property) || sourceMethodBindings(source).some(binding => binding.enabled && binding.methodName === (sample.method || 'updateData')))) : [];
}
export function extractStructureList(value: unknown, property?: string): unknown[] | null {
    if (Array.isArray(value)) return value;
    const record = asRecord(value), direct = record.source ?? record.list ?? record.rows ?? record.data ?? record.rawData ?? record.payload;
    return Array.isArray(direct) ? direct : property && Array.isArray(record[property]) ? record[property] as unknown[] : null;
}
export function structureMethodScope(component: W3DComponent, methods: Config[]) {
    const binding = asRecord(component.dataBinding), names = new Set((Array.isArray(binding.sources) ? binding.sources : []).flatMap(source => sourceMethodBindings(asRecord(source)).map(binding => String(binding.methodName || '').trim())).filter(Boolean)), bound = methods.filter(method => names.has(String(method.name)));
    return { methods: bound.length ? bound : methods, label: names.size && bound.length ? '当前已绑定方法' : '组件全部可绑定方法' };
}
export function methodStructureExample(methods: Config[]): Config {
    const value = (param: Config) => param.type === 'number' ? 0 : param.type === 'boolean' ? false : param.type === 'array' ? [] : param.type === 'object' ? { [String(param.name || 'value')]: null } : param.type === 'vector3' ? { x: 0, y: 0, z: 0 } : '';
    return Object.fromEntries(methods.map(method => { const params = (Array.isArray(method.params) ? method.params : []).map(asRecord); return [String(method.name), !params.length ? null : params.length === 1 ? value(params[0]) : Object.fromEntries(params.map(param => [String(param.name || 'arg'), value(param)]))]; }));
}
export function recommendedStructure(type: string): Config {
    if (type === 'Heatmap') return { data: [{ x: -6, y: 0, z: -3, value: 10, size: 1.2, height: 3 }, { x: -2, y: 0, z: 1, value: 35, size: 1.8, height: 8 }, { x: 1, y: 0, z: -2, value: 55, size: 2.4, height: 13 }, { x: 4, y: 0, z: 3, value: 80, size: 3.2, height: 18 }], colors: ['#102a6b', '#00b8ff', '#29f0b4', '#ffe066', '#ff8c42', '#ff3b30'], thresholds: [{ value: 20, color: '#00b8ff' }, { value: 50, color: '#29f0b4' }, { value: 80, color: '#ff8c42' }] };
    return Object.fromEntries(structureProperties(type).map(field => [field.key, field.defaultValue !== undefined ? field.defaultValue : field.formatHint || null]));
}
