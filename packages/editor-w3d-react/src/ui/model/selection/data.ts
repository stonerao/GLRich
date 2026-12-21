import type { Object3D } from 'three';

export interface SelectionNode { id: string; name: string; type: string; isMesh: boolean; children: SelectionNode[] }
export const meshTextureName = (path: string): string => path.split('/').pop() || path;
export interface SelectionModel {
    getModelStructureTree?(): SelectionNode[];
    getAllMeshes?(): Object3D[];
    model?: Object3D | null;
    componentScene?: Object3D;
    isLoading?: boolean;
    loadError?: unknown;
}
export function selectionTree(instance: SelectionModel | null): SelectionNode[] {
    if (!instance) return [];
    const tree = instance.getModelStructureTree?.();
    if (tree?.length) return tree;
    const roots = instance.model ? [instance.model] : instance.componentScene?.children.length ? instance.componentScene.children : null;
    if (!roots) return (instance.getAllMeshes?.() || []).map((mesh, index) => ({ id: 'mesh-' + index, name: mesh.name || 'Unnamed', type: 'Mesh', isMesh: true, children: [] }));
    let counter = 0;
    const build = (object: Object3D): SelectionNode => ({ id: 'mesh-' + counter++, name: object.name || 'Unnamed-' + object.type, type: object.type, isMesh: (object as Object3D & { isMesh?: boolean }).isMesh || false, children: object.children.map(build) });
    return roots.map(build);
}
export function filterSelectionTree(nodes: SelectionNode[], query: string): SelectionNode[] {
    if (!query) return nodes;
    const search = query.toLowerCase();
    return nodes.flatMap(node => { const children = filterSelectionTree(node.children, query); return node.name.toLowerCase().includes(search) || children.length ? [{ ...node, children }] : []; });
}
export const selectionSelectable = (node: SelectionNode, groups = true): boolean => (node.isMesh || groups && node.type === 'Group') && Boolean(node.name) && !node.name.startsWith('Unnamed');
export function selectionNames(nodes: SelectionNode[], groups = true): string[] {
    return [...new Set(nodes.flatMap(node => [...(selectionSelectable(node, groups) ? [node.name] : []), ...selectionNames(node.children, groups)]))];
}
export function toggleSelection(values: unknown[], name: string): unknown[] {
    const index = values.indexOf(name);
    return index < 0 ? [...values, name] : [...values.slice(0, index), ...values.slice(index + 1)];
}
export function selectionRows(nodes: SelectionNode[], expanded: Set<string>, search = false, depth = 0): { node: SelectionNode; depth: number }[] {
    return nodes.flatMap(node => [{ node, depth }, ...(search || expanded.has(node.id) ? selectionRows(node.children, expanded, search, depth + 1) : [])]);
}
