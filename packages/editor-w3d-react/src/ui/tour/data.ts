import { CameraTour } from '@w3d/components/CameraTour';
import { asRecord, type Config } from '../../core/index.js';
import { updateCoordinate, type AreaPoint } from '../areas/data.js';

export interface TourRow { key: string; value: Config }
export interface ParsedTourView extends Config { name: string; cameraType: 'perspective' | 'orthographic'; position: Config; target: Config; fov?: number; zoom?: number }
const targetKeys = ['target', 'lookAt', 'controlsTarget', 'orbitTarget'];
export function readTourView(view: Config, index = 0): ParsedTourView { return CameraTour.prototype.normalizeView.call({ normalizeVector3: CameraTour.prototype.normalizeVector3 } as CameraTour, view, index) as ParsedTourView; }
export function prepareTourViews(value: unknown): TourRow[] {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value) || value.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error('巡游视角需要对象数组，请检查原始数据');
    return (structuredClone(value) as Config[]).map(value => ({ key: crypto.randomUUID(), value }));
}
export function nextTourId(views: Config[]): string { const ids = new Set(views.map(view => String(view.id))); let index = 1; while (ids.has('camera-view-' + index)) index++; return 'camera-view-' + index; }
export function newTourView(views: Config[]): Config { return { id: nextTourId(views), name: '视角 ' + (views.length + 1), cameraType: 'perspective', position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, fov: 45, timestamp: Date.now() }; }
export function copyTourView(view: Config, views: Config[]): Config { return { ...structuredClone(view), id: nextTourId(views), timestamp: Date.now() }; }
export function updateTourVector(view: Config, group: 'position' | 'target', axis: number, value: number): Config {
    const key = group === 'position' ? 'position' : targetKeys.find(key => view[key] !== undefined && view[key] !== null) || 'target';
    return { ...view, [key]: updateCoordinate(Array.isArray(view[key]) ? view[key] as number[] : asRecord(view[key]) as AreaPoint, axis, value) };
}
export function updateTourLens(view: Config, field: 'fov' | 'zoom', value: number): Config {
    const key = field === 'fov' ? 'perspectiveParams' : 'orthographicParams', params = asRecord(view[key]);
    return (view[field] === null || view[field] === undefined) && params[field] !== null && params[field] !== undefined ? { ...view, [key]: { ...params, [field]: value } } : { ...view, [field]: value };
}
export function validateTourViews(rows: TourRow[]): void {
    rows.forEach((row, index) => {
        const view = readTourView(row.value, index);
        if (view.cameraType === 'perspective' && (!Number.isFinite(view.fov) || Number(view.fov) <= 0 || Number(view.fov) >= 180)) throw new Error('透视视角 FOV 必须大于 0 且小于 180：' + (index + 1));
        if (view.cameraType === 'orthographic' && (!Number.isFinite(view.zoom) || Number(view.zoom) <= 0)) throw new Error('正交视角 Zoom 必须大于 0：' + (index + 1));
    });
}
