import * as THREE from 'three';

export function extractWaterSurfaces(mesh, materialIndices) {
    const source = mesh.geometry;
    const position = source.getAttribute('position');
    const index = source.getIndex();
    const groups = source.groups.length
        ? source.groups.filter((group) => materialIndices.includes(group.materialIndex))
        : [{ start: 0, count: index ? index.count : position.count }];
    const vertices = new Map();
    const parents = [];
    const triangles = [];
    const find = (id) => {
        while (parents[id] !== id) {
            parents[id] = parents[parents[id]];
            id = parents[id];
        }
        return id;
    };
    const vertex = new THREE.Vector3();
    const getVertex = (id) => {
        vertex.fromBufferAttribute(position, id);
        const key = `${Math.round(vertex.x * 10000)},${Math.round(vertex.y * 10000)},${Math.round(vertex.z * 10000)}`;
        if (!vertices.has(key)) {
            const next = parents.length;
            vertices.set(key, next);
            parents.push(next);
        }
        return vertices.get(key);
    };
    for (const group of groups) {
        const start = Math.max(group.start, source.drawRange.start);
        const end = Math.min(group.start + group.count, source.drawRange.start + source.drawRange.count);
        for (let offset = start; offset < end; offset += 3) {
            const ids = [0, 1, 2].map((step) => index ? index.getX(offset + step) : offset + step);
            const keys = ids.map(getVertex);
            parents[find(keys[1])] = find(keys[0]);
            parents[find(keys[2])] = find(keys[0]);
            triangles.push({ ids, key: keys[0] });
        }
    }
    const islands = new Map();
    for (const triangle of triangles) {
        const key = find(triangle.key);
        if (!islands.has(key)) islands.set(key, []);
        const positions = islands.get(key);
        triangle.ids.forEach((id) => {
            vertex.fromBufferAttribute(position, id);
            positions.push(vertex.x, vertex.y, vertex.z);
        });
    }
    return [...islands.values()].map((positions) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        const bounds = geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
        return { geometry, bounds, level: (bounds.min.y + bounds.max.y) / 2 };
    });
}
