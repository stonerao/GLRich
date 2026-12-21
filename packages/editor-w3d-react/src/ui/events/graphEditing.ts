import type { EventGraph } from './graph.js';

export const eventNodeSize = { width: 210, height: 100 };

export function connectEventNodes(graph: EventGraph, source: string, target: string): EventGraph {
    if (source === target || !graph.nodes.some(node => node.id === source) || !graph.nodes.some(node => node.id === target && node.type !== 'root')) return graph;
    if (graph.edges.some(edge => edge.source === source && edge.target === target)) return graph;
    return { ...graph, edges: [...graph.edges, { id: crypto.randomUUID(), source, target }] };
}

export function removeEventNode(graph: EventGraph, id: string): EventGraph {
    if (graph.nodes.find(node => node.id === id)?.type === 'root') return graph;
    return { ...graph, nodes: graph.nodes.filter(node => node.id !== id), edges: graph.edges.filter(edge => edge.source !== id && edge.target !== id) };
}

export function arrangeEventGraph(graph: EventGraph): EventGraph {
    const nodes = graph.nodes.map(node => ({ ...node }));
    const root = nodes.find(node => node.id === 'component_root');
    if (root) Object.assign(root, { x: 40, y: 120 });
    nodes.filter(node => node.type === 'trigger').forEach((trigger, index) => {
        Object.assign(trigger, { x: 300, y: 60 + index * 150 });
        const visited = new Set<string>(), stack = [trigger.id];
        while (stack.length) {
            const current = stack.pop();
            for (const edge of graph.edges.filter(edge => edge.source === current)) {
                if (visited.has(edge.target)) continue;
                visited.add(edge.target);
                stack.push(edge.target);
            }
        }
        let column = 0;
        for (const id of visited) {
            const node = nodes.find(item => item.id === id);
            if (!node || node.type === 'trigger' || node.type === 'root') continue;
            Object.assign(node, { x: 560 + column * 260, y: trigger.y });
            column += 1;
        }
    });
    return { ...graph, nodes };
}

export function eventEdgePath(start: { x: number; y: number }, end: { x: number; y: number }): string {
    const distance = Math.max(90, Math.abs(end.x - start.x) * 0.45);
    return `M ${start.x} ${start.y} C ${start.x + distance} ${start.y}, ${end.x - distance} ${end.y}, ${end.x} ${end.y}`;
}
