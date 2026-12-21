import { buildVisualTransformConfigFromTemplate, getVisualDataTemplateMapping, getVisualDataTemplateTargetOptions, inferValueType, normalizeVisualTransformConfig } from '@w3d/model';
import { asRecord, type Config } from '../../../core/index.js';
import { GENERIC_VISUAL_TARGETS, SOURCE_ALIASES_BY_TARGET, VISUAL_TARGET_OPTIONS_BY_COMPONENT } from './choices.js';

export interface VisualConfig extends Config { enabled: boolean; inputPath: string; arrayPath: string; templateId: string; componentType: string; filters: Config[]; sort: Config; limit: Config; mappings: Config[] }
export function visualDraft(value: unknown, componentType = ''): VisualConfig {
    const raw = asRecord(value), normalized = normalizeVisualTransformConfig(raw);
    return { ...raw, ...normalized, componentType: String(raw.componentType || componentType), filters: (Array.isArray(raw.filters) ? raw.filters : []).map(item => ({ enabled: true, field: '', operator: 'equals', value: '', ...asRecord(item) })), sort: { ...asRecord(raw.sort), ...normalized.sort }, limit: { ...asRecord(raw.limit), ...normalized.limit }, mappings: (Array.isArray(raw.mappings) ? raw.mappings : []).map(item => ({ target: '', source: '', type: 'auto', fallback: '', ...asRecord(item) })) };
}
const normalizedName = (value: string) => value.toLowerCase().replace(/[\s_.-]/g, '');
export function transformTargets(componentType: string, template: Config | undefined): string[] { return template ? getVisualDataTemplateTargetOptions(template).map((item: { value: string }) => item.value) : (VISUAL_TARGET_OPTIONS_BY_COMPONENT as Record<string, string[]>)[componentType] || GENERIC_VISUAL_TARGETS; }
export function matchTransformField(target: string, fields: Config[], template?: Config): string {
    const mapping = asRecord(getVisualDataTemplateMapping(template, target)), aliases = (Array.isArray(mapping.sourceAliases) ? mapping.sourceAliases : (SOURCE_ALIASES_BY_TARGET as Record<string, string[]>)[target] || [target]).map(value => normalizedName(String(value)));
    const exact = fields.find(field => aliases.includes(normalizedName(String(field.value)))), fuzzy = fields.find(field => { const value = normalizedName(String(field.value)); return value.length > 1 && aliases.some(alias => alias.length > 1 && (value.includes(alias) || alias.includes(value))); }); return String(exact?.value || fuzzy?.value || target);
}
export function transformFieldType(target: string, source: string, fields: Config[]): string { if (/(^|\.)(x|y|z)$/.test(target) || ['value', 'height', 'radius', 'weight', 'scale'].includes(target)) return 'number'; if (['visible', 'enabled', 'video.autoplay', 'video.muted', 'video.controls'].includes(target)) return 'boolean'; if (target === 'position') return 'vector3'; const field = fields.find(field => field.value === source); return String(field?.valueType || (field ? inferValueType(field.sample) : 'auto')); }
export function applyTransformTemplate(config: VisualConfig, template: Config, fields: Config[]): VisualConfig { return visualDraft({ ...config, ...buildVisualTransformConfigFromTemplate(template, { currentConfig: config, sourceFields: fields }) }, config.componentType); }
export function applyTransformBinding(source: Config, binding?: Config): Config {
    if (!binding?.type || !binding.value) return source;
    const property = binding.type === 'property' ? String(binding.value) : '', methods = binding.type === 'method' ? [{ enabled: true, methodName: String(binding.value), passMode: 'finalValue' }] : [];
    return { ...source, bindProperties: property ? [property] : [], bindProperty: property, methodBindings: methods, methodBinding: { ...asRecord(source.methodBinding), enabled: methods.length > 0, methodName: methods[0]?.methodName || '', passMode: 'finalValue' } };
}
export function transformJson(value: unknown): string { try { return JSON.stringify(value, null, 2) ?? String(value); } catch { return String(value); } }
