import { buildDeviceNodeTree, dedupeDeviceNodeKeys } from '@w3d/components/catalog';
import type { Object3D } from 'three';

export interface DeviceNode { key: string; label: string; depth: number; objectType: string; children: DeviceNode[] }
export function deviceTree(roots: Object3D[]): DeviceNode[] {
    type SourceNode = ReturnType<typeof buildDeviceNodeTree>[number];
    const snapshot = (node: SourceNode): DeviceNode => ({ key: node.key, label: node.label, depth: node.depth, objectType: node.object.type || 'Object3D', children: node.children.map(snapshot) });
    return buildDeviceNodeTree(roots).map(snapshot);
}
export function flattenDeviceNodes(nodes: DeviceNode[]): DeviceNode[] { return nodes.flatMap(node => [node, ...flattenDeviceNodes(node.children)]); }
export function selectedDeviceNodes(nodes: DeviceNode[], mode: unknown, keys: unknown, level: unknown): DeviceNode[] {
    const flat = flattenDeviceNodes(nodes);
    if (mode === 'leaf') return flat.filter(node => !node.children.length);
    if (mode === 'custom') { const map = new Map(flat.map(node => [node.key, node])); return dedupeDeviceNodeKeys(Array.isArray(keys) ? keys : []).map(key => map.get(key)).filter((node): node is DeviceNode => Boolean(node)); }
    return flat.filter(node => node.depth === Math.max(1, Number(level) || 1));
}
export function visibleDeviceNodes(nodes: DeviceNode[], expanded: Set<string>): DeviceNode[] { return nodes.flatMap(node => [node, ...(expanded.has(node.key) ? visibleDeviceNodes(node.children, expanded) : [])]); }
