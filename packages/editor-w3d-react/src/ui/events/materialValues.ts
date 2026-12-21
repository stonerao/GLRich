import { EVENT_MATERIAL_PROPERTIES } from '@w3d/model';

interface MaterialProperty {
    label: string;
    type: string;
    defaultValue?: unknown;
    min?: number;
    max?: number;
    step?: number;
    options?: readonly { label: string; value: string }[];
}

export const materialProperties = EVENT_MATERIAL_PROPERTIES as Record<string, MaterialProperty>;

export function defaultMaterialValue(key: string): unknown {
    const definition = materialProperties[key];
    if (definition?.defaultValue !== undefined) return definition.defaultValue;
    if (definition?.type === 'boolean') return false;
    if (definition?.type === 'number') return definition.min ?? 0;
    if (definition?.type === 'color') return '#ffffff';
    return '';
}

export function normalizeMaterialValue(key: string, value: unknown): unknown {
    const definition = materialProperties[key];
    if (definition?.type === 'boolean') return value === true || value === 'true';
    if (definition?.type === 'number') {
        let number = Number(value);
        if (!Number.isFinite(number)) number = Number(defaultMaterialValue(key));
        if (definition.min !== undefined) number = Math.max(definition.min, number);
        if (definition.max !== undefined) number = Math.min(definition.max, number);
        return number;
    }
    if (definition?.type === 'color' || definition?.type === 'select') return String(value || defaultMaterialValue(key));
    return value;
}

export function materialInputValue(key: string, value: unknown): unknown {
    return normalizeMaterialValue(key, value === undefined ? defaultMaterialValue(key) : value);
}
