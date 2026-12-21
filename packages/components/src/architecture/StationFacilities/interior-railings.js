import { BoxGeometry, Group, InstancedMesh, Mesh, MeshStandardMaterial, Object3D, Vector2 } from 'three';
import { batch, cylinder, part, place } from '../../animation/FireDrill/geometry/batches.js';
const mezzanineFloorY = 16.5;
// 取自二楼进站挑空边的 BIM 扶手线。两条扶梯从中间开口通行。
const atriumRuns = [
    { id: 2759135, points: [[68.8, 170.74], [40, 170.74], [40, 144.35]] },
    { id: 2761494, points: [[40, 144.35], [15.985, 144.35]], sharedStart: true },
    { id: 2761601, points: [[-7.123, 144.35], [-31.24, 144.35], [-31.24, 170.73], [-60.37, 170.73]] },
];
// 沿楼板 1602358、1602557 的临空边线放置，从北端既有扶手接出。
// 长段退入完成面约 0.38 m，给车次屏背箱和两端收边留出位置。
const mezzanineRuns = [
    { id: '西侧', points: [[-31.83, -154.8], [-32, -149.5], [-29.864, -49.469], [-29.864, 147.55]] },
    { id: '东侧', points: [[36.005, -156.24], [36.382, -150.0], [38.496, -50.188], [38.496, 147.55]] },
];
// 按夹层楼板洞口和扶梯上端踏板定位。两条长边与临空端围成 U 形。
const escalatorOpenings = [
    { id: '中段西侧扶梯口', left: -38.072, right: -34.472, landing: -20.054, farEnd: -4.174 },
    { id: '中段东侧扶梯口', left: 43.228, right: 46.828, landing: -20.054, farEnd: -4.177 },
    { id: '南段西侧扶梯口', left: -38.522, right: -34.622, landing: 116.921, farEnd: 131.878 },
    { id: '南段东侧扶梯口', left: 43.378, right: 47.316, landing: 116.921, farEnd: 131.978 },
];
const escalatorRuns = escalatorOpenings.map(({ id, left, right, landing, farEnd }) => {
    const setback = 0.14;
    return {
        id,
        points: [[left - setback, landing], [left - setback, farEnd + setback],
            [right + setback, farEnd + setback], [right + setback, landing]],
    };
});
// 楼板内轮廓外退 0.14 m。首末点夹着最高一级踏步的通行口。
const stairRuns = [
    { id: '西侧楼梯口/2797282', points: [
            [-39.491, -216.506], [-39.44, -214.129], [-41.637, -214.082], [-41.56, -210.451], [-45.041, -210.377],
            [-45.119, -214.007], [-45.319, -214.003], [-45.416, -218.582], [-39.538, -218.708], [-39.531, -218.385],
        ] },
    { id: '西侧楼梯口/2771850', points: [
            [-42.414, -144.842], [-42.409, -144.595], [-47.849, -144.479], [-47.944, -148.958], [-42.504, -149.074], [-42.456, -146.822],
        ] },
    { id: '西侧楼梯口/2771685', points: [
            [-40.212, -88.378], [-40.208, -88.179], [-45.687, -88.062], [-45.78, -92.441], [-40.301, -92.558], [-40.252, -90.258],
        ] },
    { id: '西侧楼梯口/2772693', points: [
            [-35.644, -44.081], [-35.644, -41.726], [-41.562, -41.726], [-41.562, -46.206], [-35.644, -46.206], [-35.644, -46.061],
        ] },
    { id: '西侧楼梯口/2770992', points: [
            [-36.244, 12.963], [-36.244, 15.174], [-41.862, 15.174], [-41.862, 10.909], [-36.244, 10.909],
        ] },
    { id: '西侧楼梯口/2771117', points: [
            [-39.003, 65.514], [-39.003, 67.761], [-44.862, 67.761], [-44.862, 63.284], [-39.003, 63.284], [-39.003, 63.533],
        ] },
    { id: '西侧楼梯口/2770868', points: [
            [-46.534, 122.011], [-46.863, 122.011], [-46.863, 116.831], [-42.244, 116.831], [-42.244, 122.011], [-44.553, 122.011],
        ] },
    { id: '东侧楼梯口/2796652', points: [
            [41.073, -220], [41.064, -220.428], [46.943, -220.554], [47.04, -215.975], [46.84, -215.971],
            [46.922, -212.172], [43.316, -212.095], [43.235, -215.894], [41.162, -215.849], [41.111, -218.221],
        ] },
    { id: '东侧楼梯口/2771978', points: [
            [42.244, -148.623], [42.196, -150.877], [47.675, -150.993], [47.77, -146.564], [42.291, -146.448], [42.287, -146.641],
        ] },
    { id: '东侧楼梯口/2772124', points: [
            [47.547, -92.176], [47.499, -94.427], [52.978, -94.543], [53.073, -90.064], [47.594, -89.948], [47.589, -90.196],
        ] },
    { id: '东侧楼梯口/2772249', points: [
            [44.537, -48.907], [44.537, -49.157], [50.419, -49.156], [50.418, -44.676], [44.536, -44.677], [44.537, -46.927],
        ] },
    { id: '东侧楼梯口/2772320', points: [
            [45.188, 12.943], [45.188, 10.946], [50.517, 10.946], [50.517, 15.174], [45.188, 15.174], [45.188, 14.923],
        ] },
    { id: '东侧楼梯口/2772445', points: [
            [48.288, 63.531], [48.288, 63.281], [53.918, 63.281], [53.918, 67.761], [48.288, 67.761], [48.288, 65.511],
        ] },
    { id: '东侧楼梯口/2772570', points: [
            [53.229, 122.211], [50.938, 122.211], [50.938, 116.831], [55.756, 116.831], [55.756, 122.211], [55.209, 122.211],
        ] },
];
const postHeight = 1.25;
const glassHeight = 1.15;
const glassBottom = 0.08;
const panel = new BoxGeometry(1, glassHeight, 0.012);
const frame = new MeshStandardMaterial({ name: '挑空栏杆·深灰不锈钢', color: '#596265', metalness: 0.72, roughness: 0.32 });
const glass = new MeshStandardMaterial({
    name: '挑空栏杆·浅灰蓝玻璃', color: '#a5c0cd', opacity: 0.25, roughness: 0.16,
    transparent: true, depthWrite: false,
});
export function addAtriumRailings(parent) {
    parent.add(createGlassRailings('F2/进站挑空玻璃栏杆', 9.90, atriumRuns));
}
export function createMezzanineRailings() {
    return createGlassRailings('F2M/候车厅连廊玻璃栏杆', mezzanineFloorY, [...mezzanineRuns, ...escalatorRuns, ...stairRuns], true);
}
function createGlassRailings(name, floorY, runs, addHandrail = false) {
    const railing = new Group();
    railing.name = name;
    railing.position.y = floorY;
    const post = new Group();
    part(post, frame, [0.043, postHeight, 0.044], [0, postHeight / 2, 0]);
    cylinder(post, frame, 0.105, 0.016, [0, 0.008, 0]);
    for (const height of [0.20, 1.12])
        part(post, frame, [0.115, 0.036, 0.035], [0, height, 0]);
    for (const { id, points, sharedStart } of runs) {
        const run = place(railing, String(id), [0, 0, 0]);
        const posts = [];
        const pose = new Object3D();
        for (let segment = 1; segment < points.length; segment++) {
            const start = new Vector2(...points[segment - 1]);
            const end = new Vector2(...points[segment]);
            const delta = end.clone().sub(start);
            const length = delta.length();
            const count = Math.ceil(length / 1.2);
            const pitch = length / count;
            const yaw = Math.atan2(-delta.y, delta.x);
            const panes = new InstancedMesh(panel, glass, count);
            panes.name = '玻璃/' + segment;
            if (typeof id === 'number')
                panes.userData.bimElementIds = Array(count).fill(String(id));
            pose.rotation.y = yaw;
            pose.scale.x = pitch - 0.046;
            for (let i = 0; i < count; i++) {
                const middle = start.clone().addScaledVector(delta, (i + 0.5) / count);
                pose.position.set(middle.x, glassBottom + glassHeight / 2, middle.y);
                pose.updateMatrix();
                panes.setMatrixAt(i, pose.matrix);
            }
            panes.computeBoundingSphere();
            run.add(panes);
            if (addHandrail) {
                const middle = start.clone().addScaledVector(delta, 0.5);
                const handrail = part(run, frame, [length, 0.05, 0.05], [middle.x, postHeight + 0.025, middle.y]);
                handrail.name = '顶部扶手/' + segment;
                handrail.rotation.y = yaw;
            }
            // 转角共用一根立柱，每跨独立设置玻璃宽度。
            for (let i = segment === 1 && !sharedStart ? 0 : 1; i <= count; i++) {
                const point = start.clone().addScaledVector(delta, i / count);
                posts.push({ id: id + '/' + (posts.length + 1), position: [point.x, 0, point.y], yaw });
            }
        }
        batch(run, '立柱', post, posts);
        if (typeof id === 'number')
            run.children.at(-1).userData.bimElementIds = posts.map(() => String(id));
    }
    return railing;
}
export function prepareAtriumRailingReplacement(architecture) {
    const batches = [];
    const retired = new Set(atriumRuns.map(({ id }) => id.toString(16).padStart(8, '0')));
    architecture.traverse(object => {
        if (!(object instanceof Mesh) || object.name !== 'F2_railing_flat')
            return;
        const { ranges } = object.userData;
        // 三段旧贴片在同一个索引批次的开头，后续楼梯栏杆继续使用原有面索引。
        const firstRetained = ranges.find(({ key }) => !retired.has(key.slice(-8)));
        const original = object.geometry;
        const replacement = original.clone();
        const offset = (firstRetained?.start ?? original.index.count / 3) * 3;
        replacement.setDrawRange(offset, original.index.count - offset);
        batches.push({ mesh: object, original, replacement });
    });
    for (const { mesh, replacement } of batches)
        mesh.geometry = replacement;
    return () => {
        for (const { mesh, original, replacement } of batches) {
            mesh.geometry = original;
            replacement.dispose();
        }
    };
}
