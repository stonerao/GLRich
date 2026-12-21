import { record } from '@w3d/screen-core';
import type { ControlChoice } from './options';

export function treeDataset(dataset: unknown): unknown {
    if (Array.isArray(dataset)) return dataset;
    const value = record(dataset);
    return Array.isArray(value.source) ? value.source : Array.isArray(value.records) ? value.records : dataset;
}

export function validatedTreeValue(value: unknown, nodes: ControlChoice[], multiple: boolean, showAll: boolean): unknown {
    const ids = new Set(nodes.map(node => String(node.value)));
    const valid = (item: unknown) => item !== null && item !== undefined && item !== '' && ids.has(String(item));
    if (multiple) {
        if (!Array.isArray(value)) return value;
        const filtered = value.filter(valid);
        return filtered.length === value.length ? value : filtered;
    }
    if (value === null || value === undefined) return value;
    if (value === '') return showAll ? value : null;
    return valid(value) ? value : showAll ? '' : null;
}

export function treeSelectionState(nodes: ControlChoice[], values: unknown[], cascade: boolean, leafOnly: boolean) {
    const checked = new Set(values.map(String)), children = new Map<string, string[]>(), indeterminate = new Set<string>();
    for (const node of nodes) if (node.parent) {
        const list = children.get(node.parent);
        if (list) list.push(String(node.value)); else children.set(node.parent, [String(node.value)]);
    }
    if (cascade) {
        for (const node of nodes) if (node.parent && checked.has(node.parent)) checked.add(String(node.value));
        for (const node of [...nodes].reverse()) {
            const id = String(node.value), branch = children.get(id);
            if (!branch?.length) continue;
            const all = branch.every(child => checked.has(child)), some = branch.some(child => checked.has(child) || indeterminate.has(child));
            if (all) checked.add(id); else checked.delete(id);
            if (some && !all) indeterminate.add(id);
        }
    }
    const toggle = (node: ControlChoice) => {
        const next = new Set(checked), id = String(node.value), select = !checked.has(id);
        const visit = (key: string) => { if (select) next.add(key); else next.delete(key); if (cascade) for (const child of children.get(key) || []) visit(child); };
        visit(id);
        if (cascade) for (const item of [...nodes].reverse()) {
            const key = String(item.value), branch = children.get(key);
            if (branch?.length) { if (branch.every(child => next.has(child))) next.add(key); else next.delete(key); }
        }
        if (!cascade) {
            const remaining = values.filter(value => next.has(String(value)) && String(value) !== id);
            return select ? [...remaining, node.value] : remaining;
        }
        return nodes.filter(item => next.has(String(item.value)) && (!leafOnly || !item.branch)).map(item => item.value);
    };
    return { checked, indeterminate, toggle };
}

export function treeEvent(value: unknown, chosen: ControlChoice[], separator: string) {
    const labels = chosen.map(node => node.label).join(', ');
    const paths = chosen.map(node => Array.isArray(node.treeOption?.path) ? node.treeOption.path.join(separator) : node.label).join(', ');
    const nodes = chosen.map(node => node.treeOption);
    return {
        type: 'selectChange', source: 'selectChange', data: { value, labels, paths, nodes },
        value: Array.isArray(value) ? value.join(',') : value || '', label: labels, path: paths,
        node: chosen.length === 1 ? chosen[0].node : chosen.map(item => item.node)
    };
}
