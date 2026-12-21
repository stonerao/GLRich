import { record, type DataRecord } from '@w3d/screen-core';

function categoryName(value: unknown) {
    const name = record(value).name;
    return typeof name === 'string' || typeof name === 'number' || Object.prototype.toString.call(name) === '[object String]' ? String(name) : '';
}

function categoryPositions(categories: unknown[]) {
    const positions = new Map<string, number>();
    categories.forEach((value, index) => positions.set(categoryName(value), index));
    return positions;
}

function remapNodes(dataset: DataRecord, remap: (category: unknown) => unknown): DataRecord {
    if (!Array.isArray(dataset.nodes)) return dataset;
    return { ...dataset, nodes: dataset.nodes.map(value => {
        const node = record(value);
        if (!Object.hasOwn(node, 'category')) return value;
        const next = remap(node.category);
        return Object.is(next, node.category) ? value : { ...node, category: next };
    }) };
}

export function removeGraphCategory(dataset: DataRecord, index: number): DataRecord {
    const categories = dataset.categories as unknown[], next = categories.filter((_, position) => position !== index);
    const before = categoryPositions(categories), after = categoryPositions(next);
    return remapNodes({ ...dataset, categories: next }, category => {
        if (typeof category === 'number' && Number.isInteger(category)) return category === index ? null : category > index ? category - 1 : category;
        if (typeof category !== 'string') return category;
        const previous = before.get(category);
        if (previous === undefined) return category;
        if (previous === index) return null;
        const target = previous > index ? previous - 1 : previous;
        return after.get(category) === target ? category : target;
    });
}

export function updateGraphCategory(dataset: DataRecord, index: number, value: unknown): DataRecord {
    const categories = dataset.categories as unknown[], next = [...categories];
    next[index] = { ...record(categories[index]), name: value };
    const oldName = categoryName(categories[index]), name = categoryName(next[index]), updated = { ...dataset, categories: next };
    if (oldName === name) return updated;
    const before = categoryPositions(categories), after = categoryPositions(next);
    return remapNodes(updated, category => {
        if (typeof category !== 'string') return category;
        const target = before.get(category);
        if (target === undefined) return category;
        const candidate = target === index ? name : category;
        return after.get(candidate) === target ? candidate : target;
    });
}

function legendItemName(value: unknown) {
    const name = typeof value === 'string' || typeof value === 'number' ? value : record(value).name;
    return typeof name === 'string' || typeof name === 'number' ? String(name) : null;
}

function updateLegendItems(data: unknown[], oldName: string, name: string | null, oldRemains: boolean, rawName: unknown) {
    if (name === null && oldRemains) return data;
    let targetPresent = name !== null && data.some(item => legendItemName(item) === name), changed = false;
    const result: unknown[] = [];
    for (const item of data) {
        if (legendItemName(item) !== oldName) { result.push(item); continue; }
        if (oldRemains) result.push(item); else changed = true;
        if (name !== null && !targetPresent) {
            const nextName = typeof rawName === 'string' || typeof rawName === 'number' ? rawName : name;
            result.push(typeof item === 'string' || typeof item === 'number' ? nextName : { ...record(item), name: nextName });
            targetPresent = true; changed = true;
        }
    }
    return changed ? result : data;
}

export function syncGraphLegendCategory(option: DataRecord, before: DataRecord, after: DataRecord, index: number) {
    const previous = before.categories as unknown[], next = after.categories as unknown[], oldName = categoryName(previous[index]);
    const deleting = next.length < previous.length, name = deleting ? null : categoryName(next[index]);
    if (name === oldName) return '';
    const oldRemains = next.some(category => categoryName(category) === oldName);
    const existingCategory = name !== null && previous.some((category, position) => position !== index && categoryName(category) === name);
    const multiple = Array.isArray(option.legend), legends = multiple ? option.legend as unknown[] : [option.legend];
    let conflict = false, changed = false;
    const updated = legends.map(value => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        const legend = record(value), selected = record(legend.selected);
        let nextLegend = legend;
        if (multiple && Array.isArray(legend.data)) {
            const data = updateLegendItems(legend.data, oldName, name, oldRemains, name === null ? null : record(next[index]).name);
            if (data !== legend.data) nextLegend = { ...nextLegend, data };
        }
        if (name !== null) {
            if (existingCategory || Object.hasOwn(selected, name)) {
                const visible = (key: string) => !Object.hasOwn(selected, key) || Boolean(selected[key]);
                if (visible(oldName) !== visible(name)) conflict = true;
            } else if (Object.hasOwn(selected, oldName)) nextLegend = { ...nextLegend, selected: { ...selected, [name]: selected[oldName] } };
        }
        if (nextLegend !== legend) changed = true;
        return nextLegend;
    });
    if (changed) option.legend = multiple ? updated : updated[0];
    return conflict ? '目标名称已有不同的图例状态，已沿用目标状态。' : '';
}
