import { useMemo, useRef, useState } from 'react';
import type { Viewport, XYPosition } from '@xyflow/react';
import { record, type DataRecord } from '@w3d/screen-core';

export type FieldPath = (string | number)[];
export type BranchPositions = Record<string, XYPosition>;
export type BranchLayout = { paths: FieldPath[]; positions: BranchPositions };
export type BlueprintSettings = {
    saved?: DataRecord;
    change?: (layout: BranchLayout) => void;
    disabled?: boolean;
};

export const branchId = (path: FieldPath) => encodeURIComponent(JSON.stringify(path));
const columnSpacing = 326, rowSpacing = 320;

export function childPosition(parent: XYPosition, branches: Branch[], positions: BranchPositions): XYPosition {
    const x = parent.x + columnSpacing;
    let y = parent.y;
    for (const branch of branches) {
        const point = positions[branch.id] ?? branch.position;
        if (Math.abs(point.x - x) < 260) y = Math.max(y, point.y + branchSpacing(branch.value));
    }
    return { x, y };
}

function isPosition(value: unknown): value is XYPosition {
    const point = record(value);
    return Number.isFinite(point.x) && Number.isFinite(point.y);
}

export function hasResultBlueprint(blueprint?: DataRecord) {
    const { programs, defaultField } = record(blueprint?.resultBlueprintPrograms);
    return (Array.isArray(blueprint?.resultBlueprint) && blueprint.resultBlueprint.length > 0) ||
        (Array.isArray(programs) && programs.length > 0) ||
        Array.isArray(defaultField) ||
        isPosition(record(blueprint?.resultBlueprintPositions)[branchId([])]);
}

export function withBranchLayout(blueprint: DataRecord, { paths, positions }: BranchLayout) {
    const next = { ...blueprint };
    if (paths.length) next.resultBlueprint = paths; else delete next.resultBlueprint;
    if (Object.keys(positions).length) next.resultBlueprintPositions = positions; else delete next.resultBlueprintPositions;
    return next;
}

export function useBranches({ saved, change }: BlueprintSettings) {
    const paths = saved?.resultBlueprint, coordinates = saved?.resultBlueprintPositions;
    const stored = useMemo(() => Array.isArray(paths) ? paths.filter((path): path is FieldPath =>
        Array.isArray(path) && path.length > 0 && path.every(key => typeof key === 'string' ||
            (Number.isSafeInteger(key) && key >= 0))) : [], [paths]);
    const positions = useMemo(() => Object.fromEntries(Object.entries(record(coordinates)).filter(
        (entry): entry is [string, XYPosition] => isPosition(entry[1]))), [coordinates]);
    const [temporary, setTemporary] = useState<BranchLayout>();
    const viewport = useRef<Viewport | undefined>(undefined);
    return { ...(!change && temporary ? temporary : { paths: stored, positions }), update: change ?? setTemporary, viewport };
}

export const pathLabel = (path: FieldPath) => '$' + path.map(key => typeof key === 'number' ? '[' + key + ']'
    : /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(key) ? '.' + key : '[' + JSON.stringify(key) + ']').join('');

export function valueLabel(value: unknown) {
    if (Array.isArray(value)) return '数组 · ' + value.length;
    if (value === null) return 'null';
    if (typeof value === 'object') return '对象 · ' + Object.keys(value).length;
    if (value === undefined) return '字段缺失';
    return typeof value === 'string' ? JSON.stringify(value) : String(value);
}

export const fieldKeyLabel = (key: string | number) => typeof key === 'number' ? '[' + key + ']' : key || '""';

export function blueprintFields(value: unknown, path: FieldPath) {
    const keys = Array.isArray(value) ? Array.from({ length: value.length }, (_, index) => index)
        : value !== null && typeof value === 'object' ? Object.keys(value) : [];
    return keys.map(key => {
        const child = [...path, key], raw = (value as Record<string, unknown>)[key];
        const summary = typeof raw === 'string' && raw.length > 80 ? raw.slice(0, 80) + '…' : valueLabel(raw);
        return { child, portId: branchId(child), label: fieldKeyLabel(key), summary };
    });
}

type Branch = { id: string; path: FieldPath; value: unknown; jsonText: boolean; children: Branch[]; position: { x: number; y: number } };

function branchSpacing(value: unknown) {
    const count = Array.isArray(value) ? value.length : value !== null && typeof value === 'object' ? Object.keys(value).length : 0;
    // 预留卡片头部和节点间距，字段行高与样式中的 29px 对齐。
    return Math.max(rowSpacing, 112 + count * 29);
}

function makeBranch(path: FieldPath, raw: unknown): Branch {
    let value = raw;
    // 数据库 JSON 列和文件单元格也可能以文本返回。仅在蓝图内解读对象与数组。
    if (typeof raw === 'string' && /^\s*[[{]/u.test(raw)) {
        try { value = JSON.parse(raw) as unknown; } catch { /* 普通文本按原值显示。 */ }
    }
    return { id: branchId(path), path, value, jsonText: value !== raw, children: [], position: { x: 0, y: 0 } };
}

export function branchTree(value: unknown, paths: FieldPath[]) {
    const root = makeBranch([], value);
    const nodes = new Map([[root.id, root]]);
    for (const path of paths) {
        let parent = root;
        for (const key of path) {
            const childPath = [...parent.path, key], id = branchId(childPath);
            let child = nodes.get(id);
            if (!child) {
                const container = parent.value;
                const exists = container !== null && typeof container === 'object' && Array.isArray(container) === (typeof key === 'number') && Object.hasOwn(container, key);
                child = makeBranch(childPath, exists ? (container as Record<string, unknown>)[key] : undefined);
                parent.children.push(child);
                nodes.set(id, child);
            }
            parent = child;
        }
    }
    const columnBottoms = new Map<number, number>();
    let nextRow = 0;
    function arrange(node: Branch) {
        node.children.forEach(arrange);
        const { children } = node, depth = node.path.length;
        const preferredY = children.length ? (children[0].position.y + children[children.length - 1].position.y) / 2 : nextRow;
        const y = Math.max(preferredY, columnBottoms.get(depth) ?? 0);
        node.position = { x: depth * columnSpacing, y };
        columnBottoms.set(depth, y + branchSpacing(node.value));
        if (!children.length) nextRow = y + rowSpacing;
    }
    arrange(root);
    return [...nodes.values()];
}
