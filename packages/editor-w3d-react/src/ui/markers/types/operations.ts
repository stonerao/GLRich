import { asRecord, type Config } from '../../../core/index.js';
import { markerNumber, markerPoints, markerRows, markerTypes, markerVector } from './data.js';

export type MarkerBulkOperation =
    | { kind: 'move'; offset: number[] }
    | { kind: 'type'; typeId: string }
    | { kind: 'visible'; visible: boolean }
    | { kind: 'remove' }
    | { kind: 'overrides'; scale: string; color: string; offset: number[] | null }
    | { kind: 'clear'; field: 'scale' | 'color' | 'offset' };

export function bulkMarkerPoints(config: Config, ids: string[], operation: MarkerBulkOperation): unknown[] {
    const selected = new Set(ids), points = markerPoints(config);
    if (!points.some(point => selected.has(point.id))) throw new Error('当前没有可编辑的点位');
    if (operation.kind === 'move' && operation.offset.every(value => value === 0)) throw new Error('移动偏移不能全为 0');
    if (operation.kind === 'type' && !markerTypes(config).some(type => type.id === operation.typeId)) throw new Error('目标类型不存在');
    if (operation.kind === 'overrides' && !operation.scale.trim() && !operation.color.trim() && !operation.offset) throw new Error('没有可应用的批量配置');
    return markerRows(config.points).flatMap((raw, index) => {
        const point = points[index];
        if (!selected.has(point.id)) return [raw];
        const next = { ...asRecord(raw) };
        switch (operation.kind) {
            case 'remove': return [];
            case 'move': next.position = point.position.map((value, axis) => value + operation.offset[axis]); break;
            case 'type': next.typeId = operation.typeId; break;
            case 'visible': next.visible = operation.visible; break;
            case 'clear': next[operation.field] = null; break;
            case 'overrides':
                if (operation.scale.trim()) next.scale = markerNumber(operation.scale, point.scale ?? 1);
                if (operation.color.trim()) next.color = operation.color.trim();
                if (operation.offset) next.offset = markerVector(operation.offset);
                break;
        }
        return [next];
    });
}
