import type { DataRecord } from '@w3d/screen-core';
import type { AccessParameter } from './data-access';

export interface ParameterEnvironment { location: URL; storage: (key: string) => string | null; cookies: Record<string, string>; component?: (id: string, field: string) => unknown; now?: Date }
export function readAccessCookies() {
    const cookies: Record<string, string> = {};
    for (const item of document.cookie.split(';')) {
        const [name, ...parts] = item.split('='), key = name.trim();
        if (!key) continue;
        const value = parts.join('=').trim();
        try { cookies[key] = decodeURIComponent(value); } catch { cookies[key] = value; }
    }
    return cookies;
}
export function controlValue(parameter: AccessParameter, value: unknown): unknown {
    if (parameter.controlType === 'multi-select' || parameter.controlType === 'date-range') {
        if (Array.isArray(value)) return parameter.controlType === 'date-range' ? value.slice(0, 2) : value;
        if (value === undefined || value === null || value === '') return parameter.controlType === 'multi-select' ? [] : null;
        if (typeof value === 'string') return value.split(parameter.controlType === 'date-range' ? '~' : ',').map(value => value.trim()).filter(value => value !== '').slice(0, parameter.controlType === 'date-range' ? 2 : undefined);
        return [value];
    }
    return value;
}
export function resolveAccessParameters(parameters: AccessParameter[], manual: DataRecord, environment: ParameterEnvironment) {
    const result = { ...manual }, now = environment.now || new Date(), system: DataRecord = { currentTime: now.toISOString(), today: now.toISOString().slice(0, 10), currentYear: now.getFullYear(), currentMonth: String(now.getMonth() + 1).padStart(2, '0') };
    for (const parameter of parameters) {
        const name = String(parameter.name || '').trim(); if (!name) continue;
        const key = parameter.sourceKey || name, source = parameter.valueSource || 'manual'; let value: unknown = manual[name] ?? parameter.defaultValue;
        if (source === 'url') { const values = environment.location.searchParams.getAll(key); value = values.length ? parameter.controlType === 'multi-select' ? values : values[0] : parameter.defaultValue; }
        if (source === 'localStorage') value = environment.storage(key) ?? parameter.defaultValue;
        if (source === 'cookie') value = environment.cookies[key] ?? parameter.defaultValue;
        if (source === 'system') value = system[parameter.systemKey || ''] ?? parameter.defaultValue;
        if (source === 'component') value = environment.component?.(parameter.sourceComponentId || parameter.sourceKey || '', parameter.sourceComponentField || 'value') ?? parameter.defaultValue;
        result[name] = controlValue(parameter, value);
    }
    return result;
}
