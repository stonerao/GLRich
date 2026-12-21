import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, MeshStandardMaterial, Path, Shape, Vector3, } from 'three';
import { cylinder, part } from '../batches.js';
const tan = new MeshStandardMaterial({ name: '候车椅驼色座背', color: '#a08768', roughness: 0.63 });
const orange = new MeshStandardMaterial({ name: '候车椅橙棕座背', color: '#a44d2c', roughness: 0.63 });
const satin = new MeshStandardMaterial({ name: '候车椅缎面金属', color: '#899296', roughness: 0.33, metalness: 0.68 });
const structure = new MeshStandardMaterial({ name: '候车椅深铅灰横梁', color: '#34393b', roughness: 0.49, metalness: 0.41 });
const rubber = new MeshStandardMaterial({ name: '候车椅防滑脚垫', color: '#232425', roughness: 0.88 });
// 由前沿到靠背顶端，依次记录中心高度、前后位置、半宽及半厚。
const profile = [
    [0.434, 0.291, 0.276, 0.007], [0.440, 0.281, 0.283, 0.020],
    [0.443, 0.241, 0.286, 0.026], [0.436, 0.010, 0.283, 0.024],
    [0.425, -0.170, 0.267, 0.024], [0.448, -0.240, 0.258, 0.025],
    [0.512, -0.277, 0.257, 0.025], [0.646, -0.310, 0.270, 0.023],
    [0.830, -0.353, 0.280, 0.021], [0.933, -0.373, 0.282, 0.018],
    [0.949, -0.377, 0.275, 0.007],
];
function seatShell() {
    const positions = [];
    const uv = [];
    const indices = [];
    const stride = 9;
    for (const [index, [y, z, w, h]] of profile.entries()) {
        const before = profile[Math.max(0, index - 1)];
        const after = profile[Math.min(index + 1, profile.length - 1)];
        const dy = after[0] - before[0], dz = after[1] - before[1];
        const length = Math.hypot(dy, dz);
        const bevel = Math.min(0.013, h * 0.6);
        const octagon = [
            [-w + bevel, h], [w - bevel, h], [w, h - bevel], [w, -h + bevel],
            [w - bevel, -h], [-w + bevel, -h], [-w, -h + bevel], [-w, h - bevel],
        ];
        for (let j = 0; j < stride; j++) {
            const [x, thickness] = octagon[j % 8];
            positions.push(x, y - thickness * dz / length, z + thickness * dy / length);
            uv.push(j / 8, (index + 1) / (profile.length + 1));
            if (j === 8 || index === profile.length - 1)
                continue;
            const a = index * stride + j;
            indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
        }
    }
    for (const row of [0, profile.length - 1]) {
        const start = positions.length / 3;
        const origin = row * stride * 3;
        const [y, z, halfWidth, halfDepth] = profile[row];
        for (let j = 0; j < 8; j++) {
            const k = origin + j * 3;
            const [x, yy, zz] = positions.slice(k, k + 3);
            positions.push(x, yy, zz);
            const elevation = row === 0 ? yy - y : zz - z;
            uv.push(0.5 + x / (2 * halfWidth), 0.5 + elevation / (2 * halfDepth));
        }
        for (let j = 1; j < 7; j++) {
            if (row === 0)
                indices.push(start, start + j + 1, start + j);
            else
                indices.push(start, start + j, start + j + 1);
        }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    const seam = new Vector3();
    const other = new Vector3();
    for (let i = 0; i < profile.length; i++) {
        const first = i * stride;
        seam.fromBufferAttribute(normals, first).add(other.fromBufferAttribute(normals, first + 8)).normalize();
        normals.setXYZ(first, seam.x, seam.y, seam.z);
        normals.setXYZ(first + 8, seam.x, seam.y, seam.z);
    }
    return geometry;
}
function armLoop() {
    const shape = new Shape();
    shape.moveTo(-0.264, 0.461);
    shape.bezierCurveTo(-0.286, 0.522, -0.275, 0.644, -0.174, 0.672);
    shape.bezierCurveTo(-0.042, 0.719, 0.149, 0.704, 0.210, 0.647);
    shape.bezierCurveTo(0.265, 0.595, 0.151, 0.491, 0.031, 0.463);
    shape.lineTo(-0.264, 0.461);
    const opening = new Path();
    opening.moveTo(-0.222, 0.493);
    opening.bezierCurveTo(-0.242, 0.548, -0.232, 0.617, -0.161, 0.635);
    opening.bezierCurveTo(-0.046, 0.672, 0.115, 0.664, 0.168, 0.629);
    opening.bezierCurveTo(0.209, 0.592, 0.109, 0.515, 0.013, 0.494);
    opening.lineTo(-0.222, 0.493);
    shape.holes.push(opening);
    const width = 0.034;
    const geometry = new ExtrudeGeometry(shape, { depth: width, curveSegments: 4, bevelEnabled: false });
    // 盖面保留硬边，沿扶手环的侧壁共享平滑法线。
    const side = geometry.groups[1];
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const averaged = new Map();
    const direction = new Vector3();
    const keyAt = (i) => [position.getX(i), position.getY(i), position.getZ(i)].join('/');
    for (let i = side.start; i < side.start + side.count; i++) {
        const key = keyAt(i);
        const sum = averaged.get(key) ?? new Vector3();
        sum.add(direction.fromBufferAttribute(normal, i));
        averaged.set(key, sum);
    }
    for (const sum of averaged.values())
        sum.normalize();
    for (let i = side.start; i < side.start + side.count; i++) {
        const { x, y, z } = averaged.get(keyAt(i));
        normal.setXYZ(i, x, y, z);
    }
    geometry.translate(0, 0, -width / 2);
    geometry.rotateY(-Math.PI / 2);
    return geometry;
}
export function createSeatPrototypes(rowLength) {
    const shell = seatShell();
    const seat = new Group();
    part(seat, tan, [1, 1, 1], [0, 0, 0], shell);
    const endSeat = new Group();
    part(endSeat, orange, [1, 1, 1], [0, 0, 0], shell);
    const arm = new Group();
    part(arm, satin, [1, 1, 1], [0, 0, 0], armLoop());
    part(arm, structure, [0.071, 0.072, 0.16], [0, 0.421, -0.156]);
    const support = new Group();
    part(support, satin, [0.102, 0.137, 0.125], [0, 0.331, -0.064]);
    for (const z of [-0.322, 0.282]) {
        const y = 0.358, footHeight = 0.023;
        const vertical = y - footHeight, depth = z + 0.064;
        const leg = part(support, satin, [0.063, Math.hypot(vertical, depth), 0.049], [0, (y + footHeight) / 2, (z - 0.064) / 2]);
        leg.rotation.x = -Math.atan2(depth, vertical);
        cylinder(support, rubber, 0.096, 0.02, [0, 0.011, z]);
    }
    const beam = new Group();
    part(beam, structure, [rowLength - 0.15, 0.072, 0.16], [0, 0.375, -0.069]);
    part(beam, structure, [rowLength - 0.2, 0.038, 0.054], [0, 0.404, 0.126]);
    return { seat, endSeat, arm, support, beam };
}
