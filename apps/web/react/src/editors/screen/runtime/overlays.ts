import { createValueSignal, findComponentById, record, type DataRecord, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';

type Section = 'option' | 'status' | 'canvas';
interface Field { id: string; section: Section; key: string; values: Map<symbol, unknown> }
const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const fieldValue = (document: ScreenDocument, field: Field) => field.section === 'canvas' ? document.editCanvasConfig[field.key] : record(findComponentById(document, field.id)?.[field.section])[field.key];

export function createPageRuntimeOverlays(initial: ScreenDocument) {
    const fields = new Map<string, Field>(), owners = new Set<symbol>(), version = createValueSignal(0);
    let source = initial, input: ScreenDocument | null = null, output = initial, revision = 0, projectedRevision = -1;
    let batchDepth = 0, changed = false;
    const publish = () => {
        changed = true; revision++;
        if (!batchDepth) { changed = false; version.value++; }
    };
    const batch = <T,>(work: () => T): T => {
        batchDepth++;
        try { return work(); }
        finally { batchDepth--; if (!batchDepth && changed) { changed = false; version.value++; } }
    };
    const release = (owner: symbol, id?: string, section?: Section, key?: string) => batch(() => {
        for (const [ref, field] of fields) {
            if (id !== undefined && field.id !== id || section !== undefined && field.section !== section || key !== undefined && field.key !== key) continue;
            if (!field.values.delete(owner)) continue;
            if (!field.values.size) fields.delete(ref);
            publish();
        }
    });
    return {
        subscribe: version.subscribe, getSnapshot: version.getSnapshot,
        value(id: string, section: Section, key: string): { value: unknown } | undefined {
            const field = fields.get(JSON.stringify([id, section, key]));
            return field?.values.size ? { value: [...field.values.values()].at(-1) } : undefined;
        },
        source(next: ScreenDocument) {
            if (source === next) return;
            batch(() => {
                for (const [ref, field] of fields) {
                    if (field.section !== 'canvas' && !findComponentById(next, field.id) || !equal(fieldValue(source, field), fieldValue(next, field))) { fields.delete(ref); publish(); }
                }
            });
            source = next;
        },
        createOwner() {
            const owner = Symbol('page-runtime-overlay'); owners.add(owner);
            const set = (id: string, section: Section, key: string, value: unknown) => {
                if (!owners.has(owner)) throw Error('运行覆盖所属页面已关闭');
                if (section !== 'canvas' && !findComponentById(source, id)) throw Error('运行覆盖目标组件已不存在');
                const ref = JSON.stringify([id, section, key]);
                let field = fields.get(ref);
                if (!field) { field = { id, section, key, values: new Map() }; fields.set(ref, field); }
                if (field.values.has(owner) && equal(field.values.get(owner), value)) return;
                field.values.delete(owner); field.values.set(owner, structuredClone(value)); publish();
            };
            return { set, setCanvas: (key: string, value: unknown) => set('', 'canvas', key, value), batch,
                release: (id: string, section: Section, key: string) => release(owner, id, section, key),
                restore: () => release(owner),
                dispose() { release(owner); owners.delete(owner); }
            };
        },
        project(document: ScreenDocument): ScreenDocument {
            if (input === document && projectedRevision === revision) return output;
            input = document; projectedRevision = revision;
            if (!fields.size) return output = document;
            const patches = new Map<string, Partial<Record<Section, DataRecord>>>();
            for (const field of fields.values()) {
                let patch = patches.get(field.id); if (!patch) { patch = {}; patches.set(field.id, patch); }
                (patch[field.section] ||= {})[field.key] = [...field.values.values()].at(-1);
            }
            const project = (component: ScreenComponent): ScreenComponent => {
                const patch = patches.get(component.id), result = { ...component }; let changed = Boolean(patch);
                if (patch?.option) result.option = { ...component.option, ...patch.option };
                if (patch?.status) result.status = { ...record(component.status), ...patch.status };
                for (const key of ['groupList', 'childrenList'] as const) if (component[key]) {
                    const children = component[key].map(project);
                    if (children.some((child, index) => child !== component[key]![index])) { result[key] = children; changed = true; }
                }
                return changed ? result : component;
            };
            output = { ...document, componentList: document.componentList.map(project), editCanvasConfig: patches.get('')?.canvas ? { ...document.editCanvasConfig, ...patches.get('')!.canvas } : document.editCanvasConfig };
            return output;
        },
        dispose() { owners.clear(); if (fields.size) { fields.clear(); publish(); } input = null; }
    };
}
export type PageRuntimeOverlays = ReturnType<typeof createPageRuntimeOverlays>;
