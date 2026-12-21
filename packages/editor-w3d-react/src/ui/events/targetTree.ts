import { asRecord, type Config } from '../../core/index.js';

export interface TargetNode {
    id: string; name: string; type: string; nodePath?: string; isMesh: boolean;
    meshNames: string[]; children: TargetNode[];
}
export interface TargetRow { key: string; parent: string; depth: number; node: TargetNode }

export function initialTargetExpansion(nodes: TargetNode[], meshCount: number): Set<string> {
    return new Set(meshCount <= 300 ? nodes.map((_, index) => String(index)) : []);
}

export function eventTargetSummary(value: unknown, rows: TargetRow[] = []): string {
    const filter = asRecord(value);
    if (filter.mode === 'all') return '全部 Mesh';
    const meshes = Array.isArray(filter.meshNames) ? filter.meshNames : [];
    const paths = Array.isArray(filter.nodePaths) ? filter.nodePaths : [];
    const children = filter.includeChildren !== false ? ' 含子级' : '';
    if (!meshes.length && !paths.length) return '未选目标';
    if (meshes.length === 1 && !paths.length) return String(meshes[0]);
    if (!meshes.length && paths.length === 1) return `${rows.find(row => row.node.nodePath === paths[0])?.node.name || '1 个物体'}${children}`;
    return [meshes.length ? `${meshes.length} 个 Mesh` : '', paths.length ? `${paths.length} 个物体${children}` : ''].filter(Boolean).join(' / ');
}

export function targetRows(nodes: TargetNode[], expanded: Set<string> | null, query: string): TargetRow[] {
    const rows: TargetRow[] = [], visited = new Set<string | TargetNode>();
    const collect = (children: TargetNode[], parent: string, depth: number) => {
        if (depth > 80) return;
        for (const [index, node] of children.entries()) {
            if (rows.length >= 2000) return;
            const identity = String(node.id || node.nodePath || '').trim();
            const marker = identity ? `key:${identity}` : node;
            if (visited.has(marker)) continue;
            visited.add(marker);
            const key = parent ? `${parent}/${index}` : String(index);
            rows.push({ key, parent, depth, node });
            collect(node.children || [], key, depth + 1);
        }
    };
    collect(nodes, '', 0);
    const search = query.trim().toLowerCase();
    const byKey = new Map(rows.map(row => [row.key, row])), visible = new Set<string>();
    for (const row of rows) {
        if (search) {
            if (!`${row.node.name} ${row.node.nodePath || ''} ${row.node.type}`.toLowerCase().includes(search)) continue;
            let current: TargetRow | undefined = row;
            while (current) { visible.add(current.key); current = byKey.get(current.parent); }
        } else if (!row.parent || visible.has(row.parent) && (expanded === null || expanded.has(row.parent))) visible.add(row.key);
    }
    return rows.filter(row => visible.has(row.key));
}

export function targetSelectable(node: TargetNode): boolean {
    return node.isMesh ? Boolean(node.name.trim()) && !node.name.startsWith('Unnamed') : Boolean(node.nodePath && node.meshNames?.length);
}

export function toggleEventTarget(value: unknown, node: TargetNode): Config {
    const filter = asRecord(value), key = node.isMesh ? 'meshNames' : 'nodePaths', name = node.isMesh ? node.name : node.nodePath;
    if (!targetSelectable(node) || !name) return filter;
    const selected = new Set((Array.isArray(filter[key]) ? filter[key] : []).map(String));
    if (selected.has(name)) selected.delete(name); else selected.add(name);
    return { ...filter, mode: 'target', [key]: [...selected] };
}

export function addPickedEventTarget(value: unknown, target: { meshName: string; nodePath: string }): Config {
    const filter = asRecord(value), key = target.meshName && !target.meshName.startsWith('Unnamed') ? 'meshNames' : 'nodePaths';
    const name = key === 'meshNames' ? target.meshName : target.nodePath;
    if (!name) return filter;
    return { ...filter, mode: 'target', [key]: [...new Set([...(Array.isArray(filter[key]) ? filter[key] : []), name])] };
}
