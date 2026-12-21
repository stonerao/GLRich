import type { DatasetCategory } from '../../../api/dataset-categories';

export interface CategoryNode extends DatasetCategory { ancestors: string[]; path: string; children: CategoryNode[] }
export function normalizeCategorySearch(text: string) {
    return text.trim().toLocaleLowerCase().replace(/\s*\/\s*/g, '/');
}
export function categoryTree(rows: DatasetCategory[]) {
    const children = new Map<string | null, DatasetCategory[]>();
    for (const row of rows) {
        const siblings = children.get(row.parentId) || [];
        siblings.push(row);
        children.set(row.parentId, siblings);
    }
    const nodes = new Map<string, CategoryNode>();
    function branch(parentId: string | null, prefix: string[], names: string[]): CategoryNode[] {
        return (children.get(parentId) || []).map(row => {
            const ancestors = [...prefix, row.id], parts = [...names, row.name];
            const node: CategoryNode = { ...row, ancestors, path: parts.join(' / '), children: [] };
            nodes.set(node.id, node);
            node.children = branch(node.id, ancestors, parts);
            return node;
        });
    }
    const roots = branch(null, [], []);
    return { roots, nodes };
}
