import type { ModelField } from '../../../../api/models';

export type Entry = Record<string, unknown>;
export const asEntry = (value: unknown): Entry =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Entry : {};
export const asList = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export const str = (value: unknown) => typeof value === 'string' ? value.trim() : '';

export function readReference(value: unknown, root: Entry, warnings: Set<string>) {
    let entry = asEntry(value);
    const visited = new Set<string>();
    while (typeof entry.$ref === 'string') {
        const ref = entry.$ref;
        if (visited.has(ref)) return {};
        visited.add(ref);
        if (!ref.startsWith('#/')) {
            warnings.add('文档含外部引用，请先将引用定义合并到当前文件。');
            return {};
        }
        const target = ref.slice(2).split('/').reduce<unknown>((node, part) => {
            const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
            return node && typeof node === 'object' && Object.hasOwn(node, key) ? (node as Entry)[key] : undefined;
        }, root);
        if (!target) warnings.add('文档中有找不到的引用定义。');
        const { $ref: _ref, ...overrides } = entry;
        entry = { ...asEntry(target), ...overrides };
    }
    return entry;
}

export function readSchema(value: unknown, root: Entry, warnings: Set<string>, depth = 0, budget = { remaining: 128 }): Entry {
    if (depth >= 8 || budget.remaining-- <= 0) return {};
    const schema = readReference(value, root, warnings);
    return asList(schema.allOf).reduce<Entry>((combined, part) => {
        if (budget.remaining <= 0) return combined;
        const member = readSchema(part, root, warnings, depth + 1, budget);
        return { ...combined, ...member, ...schema,
            properties: { ...asEntry(combined.properties), ...asEntry(member.properties), ...asEntry(schema.properties) },
            required: [...new Set([...asList(combined.required), ...asList(member.required), ...asList(schema.required)])],
        };
    }, schema);
}

export function kind(schema: Entry, value?: unknown): string {
    const declared = Array.isArray(schema.type) ? schema.type.find(type => type !== 'null') : schema.type;
    if (typeof declared === 'string') return declared;
    if (schema.properties) return 'object';
    if (schema.items || Array.isArray(value)) return 'array';
    return value != null ? typeof value : 'string';
}

export function parameterType(schema: Entry): string {
    if (schema.format === 'date' || schema.format === 'date-time') return schema.format === 'date' ? 'DATE' : 'DATETIME';
    return ({ integer: 'INTEGER', number: 'NUMBER', boolean: 'BOOLEAN', array: 'ARRAY', object: 'JSON' } as Record<string, string>)[kind(schema)] || 'STRING';
}

export const parameterReference = (name: string) => '{{params.' + name + '}}';

export function parameterName(name: string, used: Set<string>) {
    const base = name.trim().replace(/\W/g, '_') || 'parameter';
    const prefix = ['__proto__', 'prototype', 'constructor'].includes(base) ? 'parameter_' + base : base;
    let candidate = prefix;
    for (let index = 2; used.has(candidate); index++) candidate = prefix + '_' + index;
    used.add(candidate);
    return candidate;
}

export function mediaExample(media: Entry, schema: Entry, read: (value: unknown) => Entry) {
    if (media.example !== undefined) return media.example;
    for (const value of Object.values(asEntry(media.examples))) {
        const example = read(value);
        if (example.value !== undefined) return example.value;
    }
    return schema.example ?? asList(schema.examples)[0] ?? schema.default;
}

export function responseFields(schema: Entry, example: unknown, root: Entry, warnings: Set<string>): ModelField[] {
    const array = kind(schema, example) === 'array';
    const rowSchema = array ? readSchema(schema.items, root, warnings) : schema;
    const row = Array.isArray(example) ? example.find(item => item != null) : example;
    const properties = asEntry(rowSchema.properties);
    const sample = asEntry(row);
    let names = [...new Set([...Object.keys(properties), ...Object.keys(sample)])];
    if (!names.length && (row != null || (rowSchema.type && kind(rowSchema) !== 'object' && kind(rowSchema) !== 'array'))) {
        names = row && typeof row === 'object' ? [] : ['value'];
    }
    const supported = names.filter(name => !name.includes('.') && !/[\[\]]/.test(name));
    if (supported.length !== names.length) warnings.add('带点号或方括号的原始字段名需要手动映射。');
    return supported.map((name, sortOrder) => {
        const property = readSchema(properties[name], root, warnings);
        const type = kind(name === 'value' && !Object.hasOwn(properties, name) && !Object.hasOwn(sample, name) ? rowSchema : property,
            Object.hasOwn(sample, name) ? sample[name] : name === 'value' ? row : undefined);
        const metric = ['integer', 'number'].includes(type);
        return {
            fieldName: name, sourceField: name, fieldAlias: str(property.title),
            dataType: type, fieldType: metric ? 'MEASURE' : 'DIMENSION', aggregationType: 'NONE', visible: 1, sortOrder,
        };
    });
}

export function responseLocations(schema: Entry, example: unknown, root: Entry, warnings: Set<string>, explicit = '') {
    const locations = new Map<string, { schema: Entry; example: unknown; array: boolean }>();
    const visit = (current: Entry, sample: unknown, path: string, depth: number) => {
        if (depth > 5 || locations.size >= 40) return;
        const type = kind(current, sample);
        locations.set(path, { schema: current, example: sample, array: type === 'array' });
        if (type !== 'object') return;
        const properties = asEntry(current.properties), data = asEntry(sample);
        for (const name of new Set([...Object.keys(properties), ...Object.keys(data)])) {
            if (name.includes('.') || /[\[\]]/.test(name)) continue;
            const child = readSchema(properties[name], root, warnings);
            const childKind = kind(child, data[name]);
            const next = path ? path + '.' + name : name;
            if (childKind === 'object' || childKind === 'array' || next === explicit) visit(child, data[name], next, depth + 1);
        }
    };
    visit(schema, example, '', 0);
    return locations;
}
