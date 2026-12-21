import type { ModelLoader } from '@w3d/components/ModelLoader';
import type { Material, Mesh } from 'three';
import type { ResidentStats } from './streaming/plan.js';

function measure(instance: ModelLoader) {
    const meshes = instance.getMeshListSnapshot() as Mesh[];
    const geometry = instance.getGeometryStats(), bounds = instance.getBounds();
    let resident: ResidentStats | undefined;
    return {
        meshes, geometry, bounds,
        residentStats(): ResidentStats {
            if (resident) return resident;
            const geometries = new Set<string>(), materials = new Set<Material>(), textures = new Set<string>();
            for (const mesh of meshes) {
                if (mesh.geometry) geometries.add(mesh.geometry.uuid);
                if (Array.isArray(mesh.material)) for (const material of mesh.material) materials.add(material);
                else if (mesh.material) materials.add(mesh.material);
            }
            for (const material of materials) {
                for (const value of Object.values(material)) if (value?.isTexture) textures.add(value.uuid);
            }
            resident = { triangles: geometry?.triangles ?? 0, resources: 1, geometries: geometries.size, textures: textures.size };
            return resident;
        }
    };
}

// 仅在同一轮同步刷新中共享，下一轮重新读取动画、材质和变换后的实际状态。
export class ModelMeasurements {
    private readonly models = new WeakMap<ModelLoader, ReturnType<typeof measure>>();
    read(instance: ModelLoader) {
        let result = this.models.get(instance);
        if (!result) { result = measure(instance); this.models.set(instance, result); }
        return result;
    }
}
