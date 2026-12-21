import { isCanonicalModelDataset, markCanonicalModelDataset } from '@w3d/screen-core';

export function cloneRuntime<T>(value: T, seen = new WeakMap<object, unknown>()): T {
    if (!value || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value) as T;

    if (value instanceof Map) {
        const result = new Map();
        seen.set(value, result);
        for (const [key, item] of value) result.set(cloneRuntime(key, seen), cloneRuntime(item, seen));
        return result as T;
    }
    if (value instanceof Set) {
        const result = new Set();
        seen.set(value, result);
        for (const item of value) result.add(cloneRuntime(item, seen));
        return result as T;
    }

    const prototype = Object.getPrototypeOf(value);
    if (Array.isArray(value) || prototype === Object.prototype || prototype === null) {
        const result = Array.isArray(value) ? new Array(value.length) : Object.create(prototype);
        if (isCanonicalModelDataset(value)) markCanonicalModelDataset(result);
        seen.set(value, result);
        for (const [key, item] of Object.entries(value)) {
            Object.defineProperty(result, key, { value: cloneRuntime(item, seen), writable: true, enumerable: true, configurable: true });
        }
        return result as T;
    }
    const result = structuredClone(value);
    seen.set(value, result);
    return result;
}

export function sameRuntime(left: unknown, right: unknown, seen = new WeakMap<object, object>()): boolean {
    if (Object.is(left, right)) return true;
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
    if (isCanonicalModelDataset(left) !== isCanonicalModelDataset(right)) return false;
    if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) return false;
    if (seen.has(left)) return seen.get(left) === right;
    seen.set(left, right);
    if (left instanceof Date && right instanceof Date) return Object.is(left.getTime(), right.getTime());
    if (left instanceof RegExp && right instanceof RegExp) return left.source === right.source && left.flags === right.flags && left.lastIndex === right.lastIndex;
    if (left instanceof Map && right instanceof Map) return sameRuntime([...left], [...right], seen);
    if (left instanceof Set && right instanceof Set) return sameRuntime([...left], [...right], seen);
    if (ArrayBuffer.isView(left) && ArrayBuffer.isView(right)) {
        return sameBytes(new Uint8Array(left.buffer, left.byteOffset, left.byteLength), new Uint8Array(right.buffer, right.byteOffset, right.byteLength));
    }
    if (left instanceof ArrayBuffer && right instanceof ArrayBuffer) return sameBytes(new Uint8Array(left), new Uint8Array(right));
    const prototype = Object.getPrototypeOf(left);
    if (!Array.isArray(left) && prototype !== Object.prototype && prototype !== null && !(left instanceof Error)) return false;
    const keys = Object.getOwnPropertyNames(left);
    if (keys.length !== Object.getOwnPropertyNames(right).length) return false;
    return keys.every(key => Object.hasOwn(right, key) && sameRuntime(Reflect.get(left, key), Reflect.get(right, key), seen));
}

function sameBytes(left: Uint8Array, right: Uint8Array) {
    return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function shareRuntime<T>(before: T, next: T, seen = new WeakMap<object, unknown>()): T {
    if (Object.is(before, next)) return before;
    if (!before || !next || typeof before !== 'object' || typeof next !== 'object') return next;
    if (isCanonicalModelDataset(before) !== isCanonicalModelDataset(next)) return next;
    const prototype = Object.getPrototypeOf(next);
    if (Object.getPrototypeOf(before) !== prototype) return next;
    if (!Array.isArray(next) && prototype !== Object.prototype && prototype !== null) return sameRuntime(before, next) ? before : next;
    if (Object.isFrozen(next)) return sameRuntime(before, next) ? before : next;
    if (seen.has(next)) return seen.get(next) as T;
    seen.set(next, next);
    const previous = before as Record<string, unknown>, result = next as Record<string, unknown>;
    const keys = Object.keys(result);
    let same = keys.length === Object.keys(previous).length && (!Array.isArray(next) || (before as unknown[]).length === next.length);
    for (const key of keys) {
        if (!Object.hasOwn(previous, key)) { same = false; continue; }
        result[key] = shareRuntime(previous[key], result[key], seen);
        if (!Object.is(previous[key], result[key])) same = false;
    }
    const shared = same ? before : next;
    seen.set(next, shared);
    return shared;
}
