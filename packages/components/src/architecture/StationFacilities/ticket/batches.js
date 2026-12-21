import { Matrix4, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export function batchGateDetails(gate) {
    const parts = new Map();
    gate.updateMatrixWorld(true);
    gate.traverse((object) => {
        const mesh = object;
        if (!mesh.isMesh || 'isInstancedMesh' in mesh || Array.isArray(mesh.material) || mesh.material.transparent)
            return;
        const sameMaterial = parts.get(mesh.material);
        if (sameMaterial)
            sameMaterial.push(mesh);
        else
            parts.set(mesh.material, [mesh]);
    });
    const local = new Matrix4().copy(gate.matrixWorld).invert();
    const transform = new Matrix4();
    for (const [material, meshes] of parts) {
        if (meshes.length < 2)
            continue;
        const sections = meshes.map((mesh) => {
            const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
            return geometry.applyMatrix4(transform.multiplyMatrices(local, mesh.matrixWorld));
        });
        const geometry = mergeGeometries(sections);
        for (const section of sections)
            section.dispose();
        if (!geometry)
            throw new Error('无法合并检票口材质 ' + material.name);
        const batch = new Mesh(geometry, material);
        batch.name = gate.name + '/' + material.name;
        for (const mesh of meshes)
            mesh.removeFromParent();
        gate.add(batch);
    }
}
