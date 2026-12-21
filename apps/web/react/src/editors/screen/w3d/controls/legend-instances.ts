import { Color } from 'three';
import type { InstancedMesh, Material, MeshStandardMaterial } from 'three';
import type { SceneLegendSource } from './legend-model';
export function instanceLegend(component: {
    config: {
        id: string;
    };
    name: string;
    visible: boolean;
    instancedMeshes: InstancedMesh[];
}): SceneLegendSource {
    const meshes = component.instancedMeshes;
    const count = meshes[0]?.count || 0;
    let color: string | null = null;
    const instanceColor = new Color();
    const materialColor = (material: Material | Material[]) => {
        if (Array.isArray(material))
            return null;
        const surface = material as MeshStandardMaterial;
        return surface.color && !surface.map && !surface.vertexColors ? surface.color : null;
    };
    outer: for (const mesh of meshes) {
        const base = materialColor(mesh.material);
        if (!base) {
            color = null;
            break;
        }
        for (let index = 0; index < mesh.count; index++) {
            instanceColor.copy(base);
            if (mesh.instanceColor) {
                mesh.getColorAt(index, instanceColor);
                instanceColor.multiply(base);
            }
            const actual = `#${instanceColor.getHexString()}`;
            if (color !== null && color !== actual) {
                color = null;
                break outer;
            }
            color = actual;
        }
    }
    const ref = String(component.config.id || component.name);
    return { ref, name: component.name, kind: 'categories', visible: component.visible !== false, stops: [], entries: count ? [{ ref, name: '实例颜色', color, count, visible: component.visible !== false, filter: 'layer' }] : [] };
}
