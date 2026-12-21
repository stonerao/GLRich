import { ExtrudeGeometry, Group, MeshStandardMaterial, Path, Shape } from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { batch, part } from '../../../animation/FireDrill/geometry/batches.js';
import { palette } from '../../../animation/FireDrill/geometry/palette.js';
const ceilingFinish = new MeshStandardMaterial({ name: '扶梯夹层暖灰顶板', color: '#b7b6b1', roughness: 0.73 });
const ceilingJoint = new MeshStandardMaterial({ name: '扶梯夹层顶板拼缝', color: '#797b77', roughness: 0.83 });
export function addEntryFascia(board, width, height) {
    const x = width / 2;
    const y = height / 2;
    const wing = x + 4.4;
    const shoulder = x + 0.65;
    const bottom = -y - 0.34;
    const top = y + 0.29;
    const fascia = new Shape();
    fascia.moveTo(-wing, top);
    fascia.lineTo(-wing, top - 0.36);
    fascia.bezierCurveTo(-x - 2.2, top - 0.36, -x - 2.45, bottom, -shoulder, bottom);
    fascia.lineTo(shoulder, bottom);
    fascia.bezierCurveTo(x + 2.45, bottom, x + 2.2, top - 0.36, wing, top - 0.36);
    fascia.lineTo(wing, top);
    fascia.closePath();
    const inset = 0.055;
    const radius = 0.08;
    const left = -x - inset, right = x + inset;
    const low = -y - inset, high = y + inset;
    const hole = new Path();
    hole.moveTo(left + radius, low);
    hole.lineTo(right - radius, low);
    hole.quadraticCurveTo(right, low, right, low + radius);
    hole.lineTo(right, high - radius);
    hole.quadraticCurveTo(right, high, right - radius, high);
    hole.lineTo(left + radius, high);
    hole.quadraticCurveTo(left, high, left, high - radius);
    hole.lineTo(left, low + radius);
    hole.quadraticCurveTo(left, low, left + radius, low);
    fascia.holes.push(hole);
    const slabEdge = 142.871 - board.position.z;
    const front = 0.092;
    const thickness = front - slabEdge + 0.53;
    const profile = new ExtrudeGeometry(fascia, { depth: thickness, bevelEnabled: true, bevelSize: 0.021,
        bevelThickness: 0.021, bevelSegments: 3, curveSegments: 16 });
    const geometry = new TessellateModifier(1.2, 5).modify(profile);
    profile.dispose();
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const taperLength = wing - shoulder;
    const setback = front - slabEdge - 0.04;
    // 屏区在结构柱前，两翼沿曲面收回楼板前沿。
    for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i);
        const pz = positions.getZ(i);
        const t = Math.min(1, Math.max(0, (Math.abs(px) - shoulder) / taperLength));
        const depthScale = 1 - setback * t * t * (3 - 2 * t) / thickness;
        positions.setZ(i, pz * depthScale);
        const slope = -setback * pz / thickness * 6 * t * (1 - t) * Math.sign(px) / taperLength;
        const nz = normals.getZ(i) / depthScale;
        const nx = normals.getX(i) - nz * slope;
        const ny = normals.getY(i);
        const magnitude = Math.hypot(nx, ny, nz);
        normals.setXYZ(i, nx / magnitude, ny / magnitude, nz / magnitude);
    }
    part(board, palette.cream, [1, 1, 1], [0, 0, front - thickness], geometry).name = '进站夹层圆角开孔饰面';
    part(board, palette.graphite, [width + 0.072, height + 0.072, 0.13], [0, 0, -0.079]).name = '嵌入式发车屏背箱';
    const ceilingY = 9.535 - board.position.y;
    const soffitEdge = slabEdge - 0.321;
    const span = width + 2.5;
    part(board, ceilingFinish, [span, 0.048, 6.7], [0, ceilingY, soffitEdge - 3.35]).name = '夹层下沿顶板';
    const joints = new Group();
    part(joints, ceilingJoint, [0.018, 0.01, 6.7], [0, 0, 0]);
    batch(board, '顶板纵向拼缝', joints, Array.from({ length: 11 }, (_, i) => ({
        id: String(i + 1), position: [(i - 5) * 1.82, ceilingY - 0.025, soffitEdge - 3.35],
    })));
    for (const offset of [1.03, 3.28, 5.53]) {
        part(board, ceilingJoint, [span, 0.012, 0.022], [0, ceilingY - 0.025, soffitEdge - offset]).name = '顶板横向拼缝';
    }
    const luminaire = new Group();
    part(luminaire, palette.graphite, [1.46, 0.046, 0.12], [0, 0, 0]);
    part(luminaire, palette.whiteLight, [1.39, 0.014, 0.064], [0, -0.027, 0]);
    batch(board, '夹层线形灯', luminaire, [-7.4, -3.7, 0, 3.7, 7.4].map((x, i) => ({
        id: String(i + 1), position: [x, ceilingY - 0.04, soffitEdge - 2.2],
    })));
}
