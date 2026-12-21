import type { Object3D } from 'three';

export interface FloorNode { key: string; name: string; type: string; children: FloorNode[] }
const validName = (name: string) => Boolean(name) && !name.startsWith('__') && !name.startsWith('Unnamed');
export function floorTree(roots: Object3D[], meshes: Object3D[] = []): FloorNode[] {
    const walk = (object: Object3D, key: string): FloorNode[] => {
        const children = object.children.flatMap((child, index) => walk(child, key + '/' + index));
        return validName(object.name) ? [{ key, name: object.name, type: object.type, children }] : children;
    };
    const tree = roots.flatMap((root, index) => walk(root, String(index)));
    return tree.length ? tree : meshes.filter(mesh => validName(mesh.name)).map((mesh, index) => ({ key: String(index), name: mesh.name, type: mesh.type, children: [] }));
}
export function visibleFloorTree(nodes: FloorNode[], search: string, collapsed: Set<string>, depth = 0): (FloorNode & { depth: number })[] {
    const keyword = search.trim().toLowerCase();
    const filter = (tree: FloorNode[]): FloorNode[] => tree.flatMap(node => { const children = filter(node.children); return node.name.toLowerCase().includes(keyword) || children.length ? [{ ...node, children }] : []; });
    const source = keyword ? filter(nodes) : nodes;
    const flatten = (tree: FloorNode[], level: number): (FloorNode & { depth: number })[] => tree.flatMap(node => [{ ...node, depth: level }, ...(keyword || !collapsed.has(node.key) ? flatten(node.children, level + 1) : [])]);
    return flatten(source, depth);
}
