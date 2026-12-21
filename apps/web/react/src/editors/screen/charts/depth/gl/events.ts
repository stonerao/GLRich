import { record, type DataRecord } from '@w3d/screen-core';

export function glPointPayload(point: DataRecord): DataRecord {
    const data = record(point.data), value = Array.isArray(data.value) ? data.value : [];
    const xValue = data.rawX, yValue = data.rawY;
    return {
        name: `${xValue}-${yValue}`,
        value: value[2],
        xValue,
        yValue,
        rawValue: data.rawValue,
        x: xValue,
        y: yValue,
        interpolated: data.interpolated === true,
        dataIndex: data.originalIndex ?? point.dataIndex,
        row: data.row,
        seriesName: point.seriesName
    };
}
