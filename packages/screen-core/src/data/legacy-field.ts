import get from 'lodash/get.js';
import toPath from 'lodash/toPath.js';

export function legacyFieldValue(row: unknown, field: string): unknown {
    return get(row, field);
}

export function legacyFieldPath(row: Record<string, unknown>, field: string): string[] | null {
    if (Object.hasOwn(row, field)) return [field];
    const path = toPath(field);
    let current: unknown = row;
    for (const part of path) {
        if (!current || typeof current !== 'object' || !Object.hasOwn(current, part)) return null;
        current = (current as Record<string, unknown>)[part];
    }
    return path.length ? path : null;
}

export function updateLegacyFieldValue(row: Record<string, unknown>, field: string, value: unknown): Record<string, unknown> {
    let path: string[] | null = Object.hasOwn(row, field) ? [field] : null;
    if (!path) {
        const candidate = toPath(field);
        let current: Record<string, unknown> = row, found = candidate.length > 1;
        for (let index = 0; found && index < candidate.length - 1; index++) {
            const part = candidate[index];
            if (!Object.hasOwn(current, part)) { found = value !== undefined && index > 0; break; }
            const child = current[part];
            if (!child || typeof child !== 'object') { found = false; break; }
            current = child as Record<string, unknown>;
        }
        if (found && (value !== undefined || Object.hasOwn(current, candidate[candidate.length - 1]))) path = candidate;
    }
    if (!path) return value === undefined ? row : { ...row, [field]: value };
    const next = structuredClone(row);
    let current: Record<string, unknown> = next;
    for (let index = 0; index < path.length; index++) {
        const part = path[index];
        if (index === path.length - 1) {
            if (value === undefined) delete current[part];
            else if (Object.hasOwn(current, part)) current[part] = value;
            else Object.defineProperty(current, part, { value, configurable: true, enumerable: true, writable: true });
        } else {
            if (!Object.hasOwn(current, part)) Object.defineProperty(current, part, { value: /^\d+$/.test(path[index + 1]) ? [] : {}, configurable: true, enumerable: true, writable: true });
            current = current[part] as Record<string, unknown>;
        }
    }
    return next;
}
