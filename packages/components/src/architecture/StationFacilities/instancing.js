import { InstancedMesh, Matrix4 } from 'three';
import { place } from '../../animation/FireDrill/geometry/batches.js';

export function collectPlacements(parent, name, prototype, placements) {
    const row = place(parent, name, [0, 0, 0]);
    for (const { id, position, yaw } of placements) {
        const instance = prototype.clone();
        instance.name = id;
        instance.position.set(...position);
        instance.rotation.y = yaw ?? 0;
        row.add(instance);
    }
}

export function instanceFacilityParts(root) {
    const byGeometry = new Map();
    root.updateWorldMatrix(true, true);
    root.traverse(mesh => {
        // 透明面保留逐物体排序，避免玻璃和闸翼遮挡出错。
        if (!mesh.isMesh || mesh.isInstancedMesh || Array.isArray(mesh.material) || mesh.material.transparent) return;
        const byMaterial = byGeometry.get(mesh.geometry) ?? new Map();
        const parts = byMaterial.get(mesh.material) ?? [];
        parts.push(mesh);
        byMaterial.set(mesh.material, parts);
        byGeometry.set(mesh.geometry, byMaterial);
    });

    const inverse = new Matrix4().copy(root.matrixWorld).invert();
    const matrix = new Matrix4();
    for (const [geometry, byMaterial] of byGeometry) {
        for (const [material, parts] of byMaterial) {
            if (parts.length < 2) continue;
            const instances = new InstancedMesh(geometry, material, parts.length);
            instances.name = material.name || parts[0].name || root.name;
            parts.forEach((mesh, index) => {
                instances.setMatrixAt(index, matrix.multiplyMatrices(inverse, mesh.matrixWorld));
                mesh.removeFromParent();
            });
            instances.computeBoundingSphere();
            root.add(instances);
        }
    }
}
