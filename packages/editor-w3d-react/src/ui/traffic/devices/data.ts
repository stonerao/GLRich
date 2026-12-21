import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../../core/index.js';
import { createTrafficGeoCoordinateTransformer, normalizeTrafficCoordinateSystemConfig, rounded } from '../coordinates/data.js';
import type { TrafficTransform } from '../../../runtime/traffic.js';

export interface TrafficDevice extends Config { id: string }
export type DevicePatch = (device: TrafficDevice, component: W3DComponent) => Config;

export const deviceTypes = [
    { value: 'pole', label: '杆件' }, { value: 'tower', label: '铁塔' },
    { value: 'sign', label: '标志标牌' }, { value: 'marking', label: '标线' },
    { value: 'camera', label: '高清摄像机' }, { value: 'lidar', label: '激光雷达' },
    { value: 'mmwaveRadar', label: '毫米波雷达' }, { value: 'rsu', label: 'RSU' },
    { value: 'edgeNode', label: '边缘计算节点' }, { value: 'trafficLight', label: '信号灯' }
];

export function deviceRows(config: Config): TrafficDevice[] {
    return (Array.isArray(config.devices) ? config.devices : []).filter((item): item is TrafficDevice => typeof asRecord(item).id === 'string');
}

export function deviceNumber(value: unknown, fallback = 0): number {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
}

export function deviceVector(value: unknown): number[] {
    return Array.isArray(value) && value.length >= 3 ? value.slice(0, 3).map(item => deviceNumber(item)) : [0, 0, 0];
}

export function deviceLngLat(value: unknown): [number | null, number | null] {
    if (!Array.isArray(value) || value.length < 2) return [null, null];
    return [0, 1].map(axis => Number.isFinite(Number(value[axis])) ? Number(value[axis]) : null) as [number | null, number | null];
}

export function newDevice(rows: TrafficDevice[]): TrafficDevice {
    const max = rows.reduce((previous, row) => Math.max(previous, deviceNumber(String(row.name ?? '').match(/^设备(\d+)$/)?.[1])), 0);
    return { id: 'dev_' + crypto.randomUUID(), name: `设备${max + 1}`, type: 'pole', parentId: null,
        xyz: [0, 0, 0], lngLat: null, alt: 0, rotation: [0, 0, 0], scale: 1, resourceType: 'model', resourceUrl: '' };
}

export function parentWarning(device: TrafficDevice, rows: TrafficDevice[]): string {
    if (!device.parentId) return '';
    let current = rows.find(row => row.id === device.parentId);
    if (!current) return 'parentId 指向的设备不存在';
    const visited = new Set([device.id]);
    while (current) {
        if (visited.has(current.id)) return '检测到 parentId 循环引用';
        visited.add(current.id);
        current = rows.find(row => row.id === current?.parentId);
    }
    return '';
}

export function geoDevicePatch(coordinateSystem: unknown, lngLat: number[] | null, alt: number): Config {
    const patch: Config = { lngLat, alt };
    const coordinate = normalizeTrafficCoordinateSystemConfig(asRecord(coordinateSystem));
    if (coordinate.mode === 'geo' && lngLat && lngLat.length >= 2) {
        patch.xyz = createTrafficGeoCoordinateTransformer(coordinate).geoToModel([lngLat[0], lngLat[1], alt]).map(value => rounded(value));
    }
    return patch;
}

export function xyzDevicePatch(coordinateSystem: unknown, xyz: number[]): Config {
    const patch: Config = { xyz };
    const coordinate = normalizeTrafficCoordinateSystemConfig(asRecord(coordinateSystem));
    if (coordinate.mode === 'geo') {
        const geo = createTrafficGeoCoordinateTransformer(coordinate).modelToGeo(xyz);
        patch.lngLat = geo.slice(0, 2).map(value => rounded(value, 8));
        patch.alt = rounded(geo[2]);
    }
    return patch;
}

export function trafficTarget(session: W3DSession, componentId: string): W3DComponent {
    const current = session.getSnapshot().document.components.find(item => item.id === componentId);
    if (!current || current.type !== 'TrafficRoadsideDeviceManager') throw new Error('路侧设备组件已移除');
    if (current.locked) throw new Error('请先解锁路侧设备组件');
    return current;
}

export function changeDevices(session: W3DSession, componentId: string, change: (rows: unknown[], component: W3DComponent) => unknown[]): void {
    const current = trafficTarget(session, componentId);
    const rows = Array.isArray(current.config.devices) ? current.config.devices : [];
    session.execute({ type: 'update_component', id: componentId, config: { devices: change(rows, current) } });
}

export function updateDevice(session: W3DSession, componentId: string, deviceId: string, patch: DevicePatch): void {
    changeDevices(session, componentId, (rows, component) => {
        const device = deviceRows(component.config).find(row => row.id === deviceId);
        if (!device) throw new Error('设备已移除，请重新选择');
        const next = { ...device, ...patch(device, component) };
        return rows.map(row => row === device ? next : row);
    });
}

export function commitTrafficTransform(session: W3DSession, transform: TrafficTransform): void {
    changeDevices(session, transform.componentId, (rows, component) => {
        if (component.config !== transform.config) throw new Error('设备配置已变化，请重新拖动');
        return rows.map(row => {
            const patch = transform.devices.find(item => item.deviceId === asRecord(row).id);
            if (!patch) return row;
            return { ...asRecord(row), ...xyzDevicePatch(component.config.coordinateSystem, patch.xyz.map(value => rounded(value))), rotation: patch.rotation, scale: patch.scale };
        });
    });
}
