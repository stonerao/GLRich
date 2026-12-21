export type PropertyPath = (string | number)[];
export function readPath(value: unknown, path: PropertyPath): unknown {
    for (const part of path) { if (!value || typeof value !== 'object') return undefined; value = (value as Record<string | number, unknown>)[part]; }
    return value;
}
export function writePath(value: Record<string, unknown>, path: PropertyPath, next: unknown) {
    let target: Record<string | number, unknown> = value;
    path.forEach((part, index) => {
        if (index === path.length - 1) { if (next === undefined) delete target[part]; else target[part] = next; return; }
        if (!target[part] || typeof target[part] !== 'object') target[part] = typeof path[index + 1] === 'number' ? [] : {};
        target = target[part] as Record<string | number, unknown>;
    });
}
