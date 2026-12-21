import { migrateProjectData } from '@w3d/model';
import type { Config, W3DComponent, W3DProject } from './types.js';

export const asRecord = (value: unknown): Config => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Config : {};
const transformAxes = ['x', 'y', 'z'];
const transformFields = new Set(['position', 'rotation', 'scale']);

export function mergeConfig(base: Config, patch: Config): Config {
    const next = { ...base };
    for (const [key, value] of Object.entries(patch)) {
        const previous = base[key];
        if (!value || typeof value !== 'object' || Array.isArray(value)) next[key] = value;
        else if (transformFields.has(key) && Array.isArray(previous) && previous.length === 3) {
            const axes = value as Config;
            if (Object.keys(axes).some(axis => !transformAxes.includes(axis))) throw new Error(key + ' 仅支持 X、Y、Z 分轴修改');
            next[key] = transformAxes.map((axis, index) => Object.hasOwn(axes, axis) ? axes[axis] : previous[index]);
        } else next[key] = mergeConfig(asRecord(previous), value as Config);
    }
    return next;
}
export function freezeDocument<T>(value: T): T {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freezeDocument);
    }
    return value;
}
export function readPath(config: Config, path: string): unknown {
    return path.split('.').reduce<unknown>((value, key) => asRecord(value)[key], config);
}
export function fieldPatch(path: string, value: unknown): Config {
    return path.split('.').reduceRight<unknown>((nested, key) => ({ [key]: nested }), value) as Config;
}
export function projectBuildingPoints(project: Config): unknown[] {
    const sources = [asRecord(project.ui).buildingPoints, project.buildingPoints, asRecord(project.userData).w3dBuildingPoints, asRecord(asRecord(project.scene).userData).w3dBuildingPoints];
    const points = sources.find(Array.isArray);
    if (points) return points;
    const building = (Array.isArray(project.components) ? project.components : []).map(asRecord).find(component => component.type === 'BuildingEditor');
    const legacy = asRecord(building?.config).points;
    return Array.isArray(legacy) ? legacy : [];
}
export function normalizeW3DProject(raw: Config): W3DProject {
    const source = structuredClone(raw);
    const migrated = migrateProjectData(source);
    return freezeDocument({
        ...source, ...migrated,
        ui: { ...asRecord(migrated.ui), buildingPoints: projectBuildingPoints(source) },
        components: migrated.components.map((component: W3DComponent) => ({
            ...structuredClone(component), config: structuredClone(component.config || {}),
            visible: component.visible !== false, previewVisible: component.previewVisible !== false, locked: component.locked === true
        }))
    } as W3DProject);
}
