import { Float32BufferAttribute, Vector3 } from 'three';
const source = 'F1M:1445e371-54ef-4af7-bd86-1090c8992033-00';
const exposedColumnKeys = new Set([
    '15a892', '15a890', '15a88a', '15a888', '15a86e', '15a86c', '15a86a', '15a88e', '15a88c',
    '15a8ca', '15a89e', '15a89c', '15a872', '15a870', '15a89a', '15a898', '15a896', '15a894',
].map(id => source + id));
export function markHallColumnTops(mesh) {
    if (mesh.userData.floor !== 'F1M' || mesh.userData.surfaceRole !== 'concrete' || !mesh.geometry.index)
        return false;
    const ranges = mesh.userData.ranges?.filter(range => exposedColumnKeys.has(range.key));
    if (!ranges?.length)
        return false;
    const { index, attributes } = mesh.geometry;
    const position = attributes.position;
    const mask = new Float32Array(position.count);
    const world = new Vector3();
    // 楼板在圆柱外轮廓留有开孔，柱顶补齐地坪的显示，柱身继续使用原材质。
    for (const { start, count } of ranges) {
        for (let offset = start * 3; offset < (start + count) * 3; offset++) {
            const vertex = index.getX(offset);
            world.fromBufferAttribute(position, vertex).applyMatrix4(mesh.matrixWorld);
            if (Math.abs(world.y - 9.72) < 0.001)
                mask[vertex] = 1;
        }
    }
    mesh.geometry = mesh.geometry.clone();
    mesh.geometry.setAttribute('stationColumnTop', new Float32BufferAttribute(mask, 1));
    return true;
}
