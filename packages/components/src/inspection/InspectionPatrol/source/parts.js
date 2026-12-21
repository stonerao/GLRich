import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function part(group, geometry, material, position) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    group.add(mesh);
    return mesh;
}

export function mergeParts(group) {
    const batches = new Map();
    // 固定零件按材质合并，旋翼和云台保留独立的转动节点。
    for (const mesh of [...group.children]) {
        mesh.updateMatrix();
        const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
        if (geometry !== mesh.geometry) mesh.geometry.dispose();
        geometry.applyMatrix4(mesh.matrix);
        if (!batches.has(mesh.material)) batches.set(mesh.material, []);
        batches.get(mesh.material).push(geometry);
        group.remove(mesh);
    }
    batches.forEach((geometries, material) => {
        const geometry = mergeGeometries(geometries);
        geometries.forEach((source) => source.dispose());
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = material.name;
        group.add(mesh);
    });
}
