import { MeshPhysicalMaterial, MeshStandardMaterial, Group } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cylinder, part, place } from '../../../animation/FireDrill/geometry/batches.js';
import { palette as p } from '../../../animation/FireDrill/geometry/palette.js';
const brushed = new MeshStandardMaterial({
    name: '检票闸机拉丝钢', color: '#8c969b', roughness: 0.3, metalness: 0.74,
});
const glass = new MeshPhysicalMaterial({
    name: '低铁玻璃隔断', color: '#a9d7e0', roughness: 0.15, metalness: 0.08,
    transparent: true, opacity: 0.23, depthWrite: false,
});
const wing = new MeshPhysicalMaterial({
    name: '暖灰半透闸翼', color: '#604b37', roughness: 0.27, transparent: true, opacity: 0.76, depthWrite: false,
});
const orange = new MeshStandardMaterial({ name: '检票区橙色伸缩带', color: '#f15b24', roughness: 0.69 });
const steelBody = new RoundedBoxGeometry(0.34, 0.9, 1.16, 1, 0.032);
const cover = new RoundedBoxGeometry(0.366, 0.095, 1.195, 1, 0.028);
const display = new RoundedBoxGeometry(0.21, 0.312, 0.057, 1, 0.016);
export function createTurnstile() {
    const body = new Group();
    part(body, p.graphite, [0.362, 0.065, 1.22], [0, 0.034, 0]);
    part(body, brushed, [1, 1, 1], [0, 0.485, 0], steelBody);
    part(body, p.graphite, [1, 1, 1], [0, 0.956, 0], cover);
    part(body, p.graphite, [0.218, 0.018, 0.259], [0, 1.01, 0.428]).rotation.x = -0.05;
    part(body, p.green, [0.104, 0.018, 0.022], [0, 1.019, 0.46]);
    part(body, brushed, [0.103, 0.235, 0.088], [0, 1.133, 0.193]);
    part(body, p.graphite, [1, 1, 1], [0, 1.38, 0.213], display).rotation.x = -0.23;
    part(body, p.whiteLight, [0.143, 0.011, 0.009], [0, 1.515, 0.222]);
    part(body, p.graphite, [0.081, 0.102, 0.013], [0, 0.767, 0.583]);
    part(body, p.green, [0.043, 0.017, 0.007], [0, 0.775, 0.591]).rotation.z = Math.PI / 5;
    part(body, p.green, [0.017, 0.036, 0.007], [-0.014, 0.78, 0.591]).rotation.z = Math.PI / 5;
    part(body, wing, [0.33, 0.48, 0.032], [0.30, 0.629, -0.11]).rotation.y = -0.16;
    return body;
}
export function addTurnstiles(parent, prototype, placements, addSign, repeat) {
    repeat(parent, '不锈钢检票闸机', prototype, placements);
    for (const { id, position: [x, y, z] } of placements) {
        const face = place(parent, id + '/终端屏', [x, y + 1.38, z + 0.213]);
        face.rotation.x = -0.23;
        addSign(face, 'reader', 0.167, 0.253, [0, -0.002, 0.031], 0, false);
    }
}
export function createPost() {
    const post = new Group();
    cylinder(post, brushed, 0.29, 0.032, [0, 0.017, 0]);
    cylinder(post, brushed, 0.052, 0.897, [0, 0.476, 0]);
    cylinder(post, p.graphite, 0.079, 0.083, [0, 0.928, 0]);
    return post;
}
export function addQueue(parent, prototype, span, id, repeat) {
    const edge = span / 2 - 0.22;
    const backs = [1.61, 3.51, 5.22];
    const points = [];
    for (const side of [-1, 1]) {
        for (const depth of backs) {
            points.push({ id: id + '/隔离柱-' + (points.length + 1), position: [side * edge, 0, depth] });
        }
        for (let i = 1; i < backs.length; i++) {
            const rear = backs[i - 1], front = backs[i];
            part(parent, orange, [0.02, 0.056, front - rear], [side * edge, 0.927, (front + rear) / 2]);
        }
    }
    points.push({ id: id + '/入口隔离柱', position: [0.38, 0, 5.22] });
    part(parent, orange, [edge + 0.38, 0.056, 0.02], [(0.38 - edge) / 2, 0.927, 5.22]);
    repeat(parent, '伸缩带隔离柱', prototype, points);
}
export function addDividers(parent, span, signs) {
    for (const side of [-1, 1]) {
        const x = side * (span / 2 - 0.19);
        const divider = place(parent, '玻璃隔断', [x, 0, 0.61]);
        divider.rotation.y = Math.PI / 2;
        part(divider, glass, [1.48, 0.89, 0.018], [0, 0.94, 0]);
        part(divider, brushed, [1.5, 0.047, 0.045], [0, 1.387, 0]);
        part(divider, brushed, [1.5, 0.045, 0.05], [0, 0.495, 0]);
        for (const post of [-0.74, 0.74]) {
            part(divider, brushed, [0.077, 1.39, 0.068], [post, 0.703, 0]);
            part(divider, brushed, [0.18, 0.023, 0.15], [post, 0.013, 0]);
        }
        for (const face of [0, Math.PI]) {
            const sidePanel = place(divider, '磨砂标识带', [0, 0, 0], face);
            signs(sidePanel, 'divider', 1.36, 0.236, [0, 0.64, 0.011]);
        }
    }
}
export function addLaneMarkings(parent, span, signs) {
    const wait = signs(parent, 'wait', span * 0.87, 0.107, [0, 0.014, 2.84]);
    wait.rotation.x = -Math.PI / 2;
    const accessibility = signs(parent, 'accessible', 0.88, 0.78, [span / 2 - 0.85, 0.014, 4.11]);
    accessibility.rotation.x = -Math.PI / 2;
}
