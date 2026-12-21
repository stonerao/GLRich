import { record } from '@w3d/screen-core';
import { resolveSource, type ResolveContext } from '@w3d/variables';

export function pageRuntimeLocation(location?: string) {
    return new URL(location || window.location.href, window.location.href);
}

export function pageParameterValues(input: unknown, search: string) {
    const values = new Map<string, unknown>(Array.isArray(input) ? [] : Object.entries(record(input)));
    if (Array.isArray(input)) for (const item of input) {
        const parameter = record(item), key = String(parameter.key ?? parameter.name ?? '');
        if (key && !values.has(key)) values.set(key, parameter.value ?? parameter.defaultValue);
    }
    const query = new URLSearchParams(search);
    for (const key of new Set(query.keys())) values.set(key, query.get(key));
    const parameters = Object.create(null) as Record<string, unknown>;
    for (const [key, value] of values) parameters[key] = value;
    return parameters;
}

export function readPageParameter(key: string, context: ResolveContext) {
    const values = record(context.pageParams);
    return Object.hasOwn(values, key) ? values[key] : resolveSource({ type: 'pageParam', sourceValue: key }, { pageParams: values });
}
