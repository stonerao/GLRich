import { useState } from 'react';
import { Button, FieldRow, NumericField } from '@w3d/ui';
import { rounded } from '../coordinates/data.js';
import { deviceLngLat, deviceNumber, geoDevicePatch, type DevicePatch, type TrafficDevice } from './data.js';

export function GeoFields({ device, geoMode, disabled, commit }: { device: TrafficDevice; geoMode: boolean; disabled: boolean; commit(patch: DevicePatch): boolean }) {
    const [pair, setPair] = useState(() => deviceLngLat(device.lngLat));
    const update = (axis: number, value: number | null): boolean => {
        const next = [...pair] as [number | null, number | null];
        next[axis] = value === null ? null : rounded(value, 8);
        const complete = next[0] !== null && next[1] !== null;
        if (complete && !commit((current, component) => geoDevicePatch(component.config.coordinateSystem, next as number[], rounded(deviceNumber(current.alt))))) return false;
        setPair(next);
        return true;
    };
    return <div className="w3dr-traffic-geo">
        <p className="w3dr-property-message">{geoMode ? '当前为 Geo 模式，经纬度与高度会同步到三维坐标。' : '当前为 XYZ 模式，经纬度仅作附加记录。'}</p>
        <div className="w3dr-traffic-device-vector">{['经度', '纬度'].map((label, axis) => <FieldRow label={label} key={label}>
            <NumericField aria-label={'设备' + label} value={pair[axis]} nullable disabled={disabled} step={0.00000001} onValueCommit={value => update(axis, value)} />
        </FieldRow>)}<FieldRow label="高度"><NumericField aria-label="设备高度" value={rounded(deviceNumber(device.alt))} nullable disabled={disabled} step={0.0001} onValueCommit={value => commit((current, component) => geoDevicePatch(component.config.coordinateSystem, Array.isArray(current.lngLat) ? current.lngLat as number[] : null, rounded(value ?? 0)))} /></FieldRow></div>
        {pair.some(value => value === null) && pair.some(value => value !== null) && <p role="status">经纬度需成对填写，完整后提交。</p>}
        <Button size="sm" disabled={disabled} onClick={() => { if (commit(() => ({ lngLat: null }))) setPair([null, null]); }}>清除经纬度</Button>
    </div>;
}
