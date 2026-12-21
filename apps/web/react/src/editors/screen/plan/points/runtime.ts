import { record, type DataRecord } from '@w3d/screen-core';
import { sceneComponentType, sceneFeatureRef } from '../../monitor/scene-adapter';

export interface CameraPoint extends DataRecord { id: string; name: string; deviceCode: string; position: [number, number, number]; source: string; status: string; heading: number; tilt: number; fov: number; range: number; baseY: number; mountHeight: number; iconStyle: string; streamUrl: string; installation?: string }
export interface PointSheet extends DataRecord { id: string; name: string; bounds: number[]; imageUrl?: string; svgUrl?: string; resourceId?: string }
export interface PointWorkspace { enabled: boolean; owner: string; dirty: boolean; revision: number; undo: number; redo: number; selected: string[]; points: CameraPoint[]; icons: Record<string, string>; cad: { sourceHash: string; sheets?: PointSheet[]; geometryUrl?: string }; surfaceMode: boolean; saving: boolean; receipt?: DataRecord }
export interface PointReview extends DataRecord { checked: boolean; conflict: boolean; kind: string; point: CameraPoint; fields: string[] }
export interface SurfaceHit extends DataRecord { objectId: string; name: string; position: [number, number, number]; normal: [number, number, number] }
export interface PointTarget {
    getPointWorkspace(): PointWorkspace; beginPointEdit(owner: string): PointWorkspace;
    applyPointCommand(owner: string, command: DataRecord): Promise<PointWorkspace>; undoPointEdit(owner: string): Promise<PointWorkspace>; redoPointEdit(owner: string): Promise<PointWorkspace>;
    discardPointEdit(owner: string): Promise<PointWorkspace>; savePointEdit(owner: string, persist: (patch: DataRecord) => Promise<DataRecord>): Promise<PointWorkspace>;
    selectPoints(ids: string[]): PointWorkspace; setPointSurfaceMode(owner: string, enabled: boolean): unknown; focusPoint(id: string): Promise<unknown>;
    preparePointImport(owner: string, text: string, format: string): PointReview[]; applyPointImport(owner: string, review: PointReview[]): Promise<PointWorkspace>; exportPointFile(format: string): Promise<string>;
    on(event: string, callback: (value: PointWorkspace | { owner: string; surfaces: SurfaceHit[] }) => void): void; off(event: string, callback: (value: PointWorkspace | { owner: string; surfaces: SurfaceHit[] }) => void): void;
}
export function resolvePointTarget(scene: unknown, ref: string): PointTarget {
    const manager = record(record(scene).componentManager), components = manager.components as Map<string, unknown> | undefined;
    const matches = [...(components || new Map()).values()].filter(item => sceneComponentType(item) === 'CameraPointManager' && (!ref || [sceneFeatureRef(item), String(record(item).name)].includes(ref)));
    if (matches.length !== 1) throw Error(matches.length ? '存在多个点位组件，请指定目标引用' : '未找到摄像头点位组件');
    return matches[0] as PointTarget;
}
