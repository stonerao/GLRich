import { w3dCameraDefaults, w3dOrthographicFrameSize } from '@w3d/contracts';
import { asRecord, type Config } from '../../../core/index.js';

const legacyViewIds = new WeakMap<Config, string>();
export function cameraViewId(view: Config): string {
    if (view.id !== undefined && view.id !== null && view.id !== '') return String(view.id);
    let id = legacyViewIds.get(view);
    if (!id) { id = crypto.randomUUID(); legacyViewIds.set(view, id); }
    return id;
}
export const identifiedCameraViews = (views: Config[]): Config[] => views.map(view => view.id === undefined || view.id === null || view.id === '' ? { ...view, id: cameraViewId(view) } : view);

export function vector(value: unknown) {
    const object = asRecord(value), values = Array.isArray(value) ? value : [object.x, object.y, object.z];
    return [0, 1, 2].map(index => Number(values[index]) || 0);
}
export function vectorObject(value: unknown) { const [x, y, z] = vector(value); return { x, y, z }; }
export function viewProjection(view: Config, current: Config) {
    const explicit = view.cameraType ?? view.type;
    if (explicit === 'perspective' || explicit === 'orthographic') return explicit;
    if (view.perspectiveParams) return 'perspective';
    if (view.orthographicParams) return 'orthographic';
    return current.type === 'orthographic' ? 'orthographic' : 'perspective';
}
export function viewCamera(view: Config, current: Config): Config {
    const perspective = asRecord(view.perspectiveParams), orthographic = asRecord(view.orthographicParams);
    const type = viewProjection(view, current);
    const target = vectorObject(view.target ?? view.lookAt ?? current.lookAt), lookAt = vector(target);
    const position = vector(view.position ?? current.position);
    const zoom = Number(view.zoom ?? (type === 'orthographic' ? orthographic.zoom : undefined) ?? current.zoom ?? 1) || 1;
    const fov = Number(view.fov ?? perspective.fov ?? current.fov) || w3dCameraDefaults.fov;
    const size = Number(view.orthographicSize ?? orthographic.size ?? current.orthographicSize);
    const orthographicSize = Number.isFinite(size) && size > 0 ? size : w3dOrthographicFrameSize(position, lookAt, fov);
    return { camera: { type, position, lookAt, zoom, ...(type === 'perspective' ? { fov } : { orthographicSize }) }, controls: { target } };
}
export function capturedView(snapshot: Config, count: number): Config {
    const camera = asRecord(snapshot.camera), type = camera.type === 'orthographic' ? 'orthographic' : 'perspective';
    return { id: crypto.randomUUID(), name: '视角 ' + (count + 1), cameraType: type, position: vectorObject(camera.position), target: vectorObject(camera.lookAt), timestamp: Date.now(), zoom: Number(camera.zoom ?? 1),
        ...(type === 'perspective' ? { fov: camera.fov } : { orthographicSize: camera.orthographicSize }) };
}
