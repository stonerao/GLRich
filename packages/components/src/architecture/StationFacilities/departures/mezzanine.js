import { ExtrudeGeometry, Path, Shape } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { part } from '../../../animation/FireDrill/geometry/batches.js';
import { palette } from '../../../animation/FireDrill/geometry/palette.js';
export function addMezzanineSurround(board, width, height) {
    const halfWidth = width / 2;
    const halfHeight = height / 2;
    const top = halfHeight + 0.37;
    const bottom = -2.79;
    const wingTop = -2.37;
    const shoulder = halfWidth + 0.9;
    const end = halfWidth + 8;
    const front = 0.082;
    const thickness = 0.52;
    const shape = new Shape();
    shape.moveTo(-end, bottom);
    shape.lineTo(end, bottom);
    shape.lineTo(end, wingTop);
    shape.bezierCurveTo(shoulder + 3.56, wingTop, shoulder + 3.12, top, shoulder, top);
    shape.lineTo(-shoulder, top);
    shape.bezierCurveTo(-shoulder - 3.12, top, -shoulder - 3.56, wingTop, -end, wingTop);
    shape.closePath();
    const opening = new Path();
    const clearWidth = halfWidth + 0.036;
    const clearHeight = halfHeight + 0.036;
    opening.moveTo(-clearWidth, -clearHeight);
    opening.lineTo(-clearWidth, clearHeight);
    opening.lineTo(clearWidth, clearHeight);
    opening.lineTo(clearWidth, -clearHeight);
    opening.closePath();
    shape.holes.push(opening);
    const profile = new ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true,
        bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 18 });
    const surround = new TessellateModifier(1.45, 5).modify(profile);
    profile.dispose();
    const positions = surround.getAttribute('position');
    const normals = surround.getAttribute('normal');
    const taperLength = end - shoulder - 2;
    // 两端退入原夹层楼板边缘，避免在栏板的交界处露出端面。
    for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i);
        const t = Math.min(1, Math.max(0, (Math.abs(x) - shoulder - 2) / taperLength));
        positions.setZ(i, positions.getZ(i) - 0.61 * t * t * (3 - 2 * t));
        const slope = 3.66 * t * (1 - t) * Math.sign(x) / taperLength;
        const nx = normals.getX(i) + slope * normals.getZ(i);
        const ny = normals.getY(i);
        const nz = normals.getZ(i);
        const length = Math.hypot(nx, ny, nz);
        normals.setXYZ(i, nx / length, ny / length, nz / length);
    }
    part(board, palette.cream, [1, 1, 1], [0, 0, front - thickness], surround).name = '夹层弧形栏板与屏幕洞口';
    part(board, palette.graphite, [width + 0.063, height + 0.063, 0.12], [0, 0, -0.067]).name = '嵌入式屏幕背箱';
}
