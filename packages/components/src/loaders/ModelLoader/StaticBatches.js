import { Box3, Matrix4, Mesh, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 保留可编辑代理的性能模式使用独立分区，每个分区有自己的包围盒与面索引。
export function partitionPerformanceMeshes(meshes, cellSize) {
    if (!(cellSize > 0)) return [meshes];
    const cells = new Map(), center = new Vector3();
    for (const mesh of meshes) {
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        center.copy(mesh.geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld).divideScalar(cellSize).floor();
        const key = center.toArray().join(',');
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(mesh);
    }
    return cells.values();
}

export function batchStaticGeometry(root, maxCellSize) {
    root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(root);
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new Vector3());
    const cellSize = Math.min(Math.max(size.x, size.y, size.z) / 4 || 1, maxCellSize);
    const rootInverse = new Matrix4().copy(root.matrixWorld).invert();
    const position = new Vector3();
    const byMaterial = new Map();
    root.traverseVisible(mesh => {
        if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length || mesh.morphTargetInfluences) return;
        const { geometry, material } = mesh;
        if (Array.isArray(material) || material.transparent || material.transmission > 0) return;
        if (geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity || Object.keys(geometry.morphAttributes).length) return;
        const attributes = Object.entries(geometry.attributes).sort(([a], [b]) => a.localeCompare(b));
        if (attributes.some(([, attribute]) => attribute.isInterleavedBufferAttribute)) return;
        const transform = rootInverse.clone().multiply(mesh.matrixWorld);
        if (transform.determinant() <= 0) return;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        position.copy(geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld).sub(bounds.min).divideScalar(cellSize).floor();
        const layout = attributes.map(([name, attribute]) => [name, attribute.itemSize, attribute.normalized, attribute.array.constructor.name].join(':'));
        const key = [material.userData.w3dStaticMaterial ?? material.uuid, Boolean(geometry.index), ...layout,
            position.x, position.y, position.z, mesh.layers.mask, mesh.renderOrder, mesh.castShadow, mesh.receiveShadow, mesh.frustumCulled].join('|');
        const batch = byMaterial.get(key) ?? [];
        batch.push({ mesh, transform });
        byMaterial.set(key, batch);
    });
    const removed = new Set();
    let index = 0;
    const merge = sources => {
        if (sources.length < 3) return;
        const copies = sources.map(({ mesh, transform }) => mesh.geometry.clone().applyMatrix4(transform));
        const geometry = mergeGeometries(copies);
        for (const copy of copies) copy.dispose();
        if (!geometry) return;
        const source = sources[0].mesh;
        const batch = new Mesh(geometry, source.material);
        batch.name = `静态构件 ${++index}`;
        batch.layers.mask = source.layers.mask;
        batch.renderOrder = source.renderOrder;
        batch.castShadow = source.castShadow;
        batch.receiveShadow = source.receiveShadow;
        batch.frustumCulled = source.frustumCulled;
        root.add(batch);
        for (const { mesh } of sources) {
            removed.add(mesh.geometry);
            removed.add(mesh.material);
            mesh.removeFromParent();
        }
    };
    for (const sources of byMaterial.values()) {
        let chunk = [];
        let vertices = 0;
        for (const source of sources) {
            const count = source.mesh.geometry.getAttribute('position').count;
            if (chunk.length && (chunk.length === 200 || vertices + count > 300000)) {
                merge(chunk);
                chunk = [];
                vertices = 0;
            }
            chunk.push(source);
            vertices += count;
        }
        merge(chunk);
    }
    root.traverse(mesh => {
        if (!mesh.isMesh) return;
        removed.delete(mesh.geometry);
        for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) removed.delete(material);
    });
    for (const resource of removed) resource.dispose();
    root.updateMatrixWorld(true);
}
