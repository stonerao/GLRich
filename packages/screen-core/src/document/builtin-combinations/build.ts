import { record } from '../tree.js';
import type { DataRecord, ScreenComponent } from '../types.js';
import { createBlockManifest } from './manifest.js';

interface BlockNode {
    key: string;
    componentType: string;
    name: string;
    attr: { x: number; y: number; w: number; h: number };
    option: DataRecord;
    children?: BlockNode[];
}

interface BuiltinCombinationRecipe {
    block: { key: string; version: number; name: string; description: string };
    width: number;
    height: number;
    nodes: BlockNode[];
    slots: string[];
}

export function buildBuiltinCombination(
    { block, width, height, nodes, slots }: BuiltinCombinationRecipe,
    create: (type: string) => ScreenComponent,
) {
    const container = create('Container');
    container.chartConfig!.title = block.name;
    Object.assign(container.attr, { x: 0, y: 0, w: width, h: height });
    Object.assign(record(container.containerConfig), { layout: 'free', padding: 0, overflow: 'visible', background: 'transparent' });
    const manifestNodes: Array<{ key: string; component: ScreenComponent }> = [];
    const buildNode = (node: BlockNode, parentId: string, parentKey = ''): ScreenComponent => {
        const child = create(node.componentType), nodeKey = parentKey ? parentKey + '/' + node.key : node.key;
        Object.assign(child.attr, node.attr);
        Object.assign(child.option, structuredClone(node.option));
        child.chartConfig!.title = node.name;
        child.parentId = parentId;
        manifestNodes.push({ key: nodeKey, component: child });
        if (node.children) child.childrenList = node.children.map(node => buildNode(node, child.id, nodeKey));
        return child;
    };
    container.childrenList = nodes.map(node => buildNode(node, container.id));
    const manifest = createBlockManifest(block, container, manifestNodes.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0), slots);
    container.block = manifest;
    return { id: 'builtin:' + block.key, name: block.name, description: block.description, status: 'published' as const, version: block.version,
        definition: { editorType: 'chart' as const, insertMode: 'group', bounds: { x: 0, y: 0, w: width, h: height }, components: [container], block: manifest } };
}
