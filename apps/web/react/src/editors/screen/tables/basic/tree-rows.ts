import type { DataRecord } from '@w3d/screen-core';
import type { Key, TreeMate, TreeNode } from 'treemate';

export interface BasicTreeRow { row: DataRecord; node: TreeNode<DataRecord>; index: number }

export function basicTreeRows(page: DataRecord[], tree: TreeMate<DataRecord>, expanded: Set<Key>): BasicTreeRow[] {
    const result: BasicTreeRow[] = [], roots = new Map(tree.treeNodes.map(node => [node.rawNode, node]));
    const visit = (node: TreeNode<DataRecord>, index: number) => {
        result.push({ row: node.rawNode, node, index });
        if (node.children && expanded.has(node.key)) node.children.forEach(child => visit(child, index));
    };
    page.forEach((row, index) => { const node = roots.get(row); if (node) visit(node, index); });
    return result;
}
