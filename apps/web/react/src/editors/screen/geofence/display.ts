import type { FenceDefinition, FencePoint, FenceState } from './model';
export const fenceStateNames = [{ value: 'inside', label: '围栏内' }, { value: 'outside', label: '围栏外' }, { value: 'unknown', label: '位置未知' }];
export function fenceBounds(fence: FenceDefinition, states: FenceState[]) {
    const points = [...fence.polygon, ...states.flatMap(item => item.position ? [item.position.point] : [])];
    const extent = points.reduce((box, point) => [Math.min(box[0], point[0]), Math.min(box[1], point[1]), Math.max(box[2], point[0]), Math.max(box[3], point[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    const [left, top] = extent, width = extent[2] - left, height = extent[3] - top, pad = Math.max(width, height, 1) * .1;
    return { left, top, width, height, viewBox: `${left - pad} ${top - pad} ${width + pad * 2} ${height + pad * 2}`, radius: Math.max(width, height, 1) * .025 };
}
export function fenceDots(states: FenceState[], bounds: ReturnType<typeof fenceBounds>, selected: Set<string>) {
    const observed = states.filter(item => item.position), groups = new Map<string, { key: string; point: FencePoint; state: string; selected: boolean; count: number; label: string }>();
    for (const state of observed) {
        const point = state.position!.point, key = observed.length > 500 ? `${Math.floor((point[0] - bounds.left) / (bounds.width || 1) * 24)}:${Math.floor((point[1] - bounds.top) / (bounds.height || 1) * 14)}` : state.key, group = groups.get(key);
        if (group) {
            group.point = [(group.point[0] * group.count + point[0]) / (group.count + 1), (group.point[1] * group.count + point[1]) / (group.count + 1)]; group.count++; group.selected ||= selected.has(state.key); if (group.state !== state.state) group.state = 'mixed';
            group.label = `${group.count} 个实体 · ${group.state === 'mixed' ? '多种位置状态' : fenceStateNames.find(item => item.value === group.state)?.label}`;
        } else groups.set(key, { key, point, state: state.state, selected: selected.has(state.key), count: 1, label: `${state.name} · ${fenceStateNames.find(item => item.value === state.state)?.label}` });
    }
    return [...groups.values()];
}
