import { Box3, Mesh, Vector3, type Group } from 'three';
import { regionKey } from './drill';
import type { AreaInfo } from './core/EventEmitter';
import type { RegionObject } from './core/types';

export interface RegionAnchor { references: unknown[]; x: number; y: number }
export type MapArea = AreaInfo & { regionKey: string };

export function areaReferences(area: MapArea): unknown[] {
    return [area.id, area.name, area.properties?.adcode, area.regionKey].filter(value => value !== undefined && value !== null && value !== '');
}

export function regionAnchors(regions: Record<string, RegionObject>, map: Group, field?: string): RegionAnchor[] {
    map.updateWorldMatrix(true, true);
    const inverse = map.matrixWorld.clone().invert();
    return Object.entries(regions).flatMap(([id, region]) => {
        const bounds = new Box3();
        region.mesh.traverse(object => {
            if (!(object instanceof Mesh)) return;
            object.geometry.computeBoundingBox();
            if (object.geometry.boundingBox) bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld).applyMatrix4(inverse));
        });
        if (bounds.isEmpty()) return [];
        const center = bounds.getCenter(new Vector3());
        const { name, properties } = region.data;
        const references = areaReferences({ id, name, properties, regionKey: regionKey({ ...region.data, id }, field) });
        return [{ references, x: center.x, y: center.y }];
    });
}
