import { asRecord, type Config } from '../../../core/index.js';

export interface StructureNode { id: string; name: string; type: string; isMesh: boolean; meshNames: string[]; children: StructureNode[] }
export interface StructureRow { key: string; node: StructureNode; depth: number }
export interface MeshVisibility { name: string; visible: boolean; uuid?: string }
export function structureRows(nodes: StructureNode[], expanded: Set<string> | null, query = '', prefix = '', depth = 0): StructureRow[] {
    const search = query.trim().toLowerCase(), matches = (node: StructureNode): boolean => node.name.toLowerCase().includes(search) || node.children.some(matches);
    return nodes.flatMap((node, index) => { const key = prefix + index; return search && !matches(node) ? [] : [{ key, node, depth }, ...(search || expanded === null || expanded.has(key) ? structureRows(node.children, expanded, query, key + '/', depth + 1) : [])]; });
}
export function structureChecked(node: StructureNode, meshes: MeshVisibility[]): boolean | 'indeterminate' {
    const visible = new Set(meshes.filter(mesh => mesh.visible !== false).map(mesh => mesh.name)), count = node.meshNames.filter(name => visible.has(name)).length;
    return count === 0 ? false : count === node.meshNames.length ? true : 'indeterminate';
}
export function meshVisibilityPatch(config: Config, names: string[], visible: boolean | Set<string>): Config {
    const mesh = asRecord(config.mesh);
    return { mesh: Object.fromEntries([...new Set(names)].map(name => [name, { ...asRecord(mesh[name]), name, visible: typeof visible === 'boolean' ? visible : visible.has(name) }])) };
}
