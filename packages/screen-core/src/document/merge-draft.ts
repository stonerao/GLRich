import type { ScreenDocument } from './types.js';
import { walkComponents } from './serialization.js';

type Fields = Record<string, unknown>;
const fields = (value: unknown): value is Fields => !!value && typeof value === 'object' && !Array.isArray(value);
export function equalDraftValue(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => equalDraftValue(v, b[i]));
    if (!fields(a) || !fields(b)) return false;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) && equalDraftValue(a[k], b[k]));
}
const componentLists = new Set(['componentList', 'groupList', 'childrenList']);

export class ScreenDraftConflict extends Error {
    constructor(readonly path: string) { super('画布未保存的修改与 CLI 冲突：' + path); }
}

function merge(base: unknown, local: unknown, incoming: unknown, path: string, key: string): unknown {
    if (local === base || incoming === local) return incoming;
    if (incoming === base) return local;
    if (equalDraftValue(local, incoming)) return incoming;
    if (componentLists.has(key) && Array.isArray(base) && Array.isArray(local) && Array.isArray(incoming)) {
        const lists = [base, local, incoming].map(list => {
            const byId = new Map<string, unknown>();
            for (const item of list) {
                if (!fields(item) || typeof item.id !== 'string' || byId.has(item.id)) throw new ScreenDraftConflict(path);
                byId.set(item.id, item);
            }
            return byId;
        });
        const [before, ours, theirs] = lists;
        const [oldIds, localIds, remoteIds] = lists.map(list => [...list.keys()]);
        const ids = merge(oldIds, localIds, remoteIds, path + '.顺序', '') as string[];
        const values = new Map<string, unknown>();
        for (const id of new Set([...oldIds, ...ids])) {
            values.set(id, merge(before.get(id), ours.get(id), theirs.get(id), path + '[' + id + ']', ''));
        }
        return ids.map(id => values.get(id));
    }
    if (fields(base) && fields(local) && fields(incoming)) {
        const entries: [string, unknown][] = [];
        for (const name of new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(incoming)])) {
            const get = (record: Fields) => Object.hasOwn(record, name) ? record[name] : undefined;
            const value = merge(get(base), get(local), get(incoming), path ? path + '.' + name : name, name);
            if (value !== undefined) entries.push([name, value]);
        }
        return Object.fromEntries(entries);
    }
    if (equalDraftValue(local, base)) return incoming;
    if (equalDraftValue(incoming, base)) return local;
    throw new ScreenDraftConflict(path);
}

export function mergeScreenDraft(base: ScreenDocument, local: ScreenDocument, incoming: ScreenDocument) {
    if (base === local || local === incoming) return incoming;
    if (base === incoming) return local;
    const result = merge(base, local, incoming, '', '') as ScreenDocument;
    const ids = new Set<string>();
    for (const layer of walkComponents(result.componentList)) {
        if (ids.has(layer.id)) throw new ScreenDraftConflict('componentList[' + layer.id + '].父级');
        ids.add(layer.id);
    }
    return result;
}
