import type { PlanNode, PlanPoint, PlanRect } from './model';

export interface PlanCluster { key: string; point: PlanPoint; items: PlanNode[] }
export function visiblePlanNodes(nodes: PlanNode[], floor: string, search: string, entityField: string, view: PlanRect) {
    const query = search.trim().toLocaleLowerCase();
    return nodes.filter(node => node.floor === floor && (!query || `${node.label} ${String(node.row[entityField])}`.toLocaleLowerCase().includes(query)) && (node.polygon || node.point[0] >= view.x && node.point[0] <= view.x + view.w && node.point[1] >= view.y && node.point[1] <= view.y + view.h));
}
export function clusterPlanNodes(visible: PlanNode[], marker: number) {
    if (visible.length <= 500) return { nodes: visible, clusters: [] as PlanCluster[] };
    const nodes: PlanNode[] = [], groups = new Map<string, PlanNode[]>(), cell = marker * 6;
    for (const node of visible) {
        if (node.polygon) { nodes.push(node); continue; }
        const key = `${Math.floor(node.point[0] / cell)}:${Math.floor(node.point[1] / cell)}`, items = groups.get(key) || []; items.push(node); groups.set(key, items);
    }
    const clusters: PlanCluster[] = [];
    for (const [key, items] of groups) {
        if (items.length === 1) nodes.push(items[0]);
        else clusters.push({ key, items, point: [items.reduce((sum, node) => sum + node.point[0], 0) / items.length, items.reduce((sum, node) => sum + node.point[1], 0) / items.length] });
    }
    return { nodes, clusters };
}
export function pointNodesInRect(nodes: PlanNode[], box: PlanRect) { return nodes.filter(node => !node.polygon && node.point[0] >= box.x && node.point[0] <= box.x + box.w && node.point[1] >= box.y && node.point[1] <= box.y + box.h); }
