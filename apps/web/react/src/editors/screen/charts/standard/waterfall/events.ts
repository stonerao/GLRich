import { record, type DataRecord } from '@w3d/screen-core';
import { numberOf } from '../data';

export function waterfallClickPayload(point: DataRecord): DataRecord | null {
    const data = record(point.data), value = numberOf(data.valueDelta);
    if (point.seriesName === '连接值' || point.seriesName === '起始值' || value === null || value === 0) return null;
    return { name: Object.hasOwn(data, 'rawName') ? data.rawName : point.name, value,
        dataIndex: Array.isArray(data.value) ? data.value[0] : point.dataIndex,
        seriesName: '变化值', cumulativeValue: data.end, seriesIndex: point.seriesIndex, row: data.row, data: point.data };
}
