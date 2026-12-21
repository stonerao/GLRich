import { CanvasTexture, CircleGeometry, ExtrudeGeometry, Group, MeshBasicMaterial, PlaneGeometry, RingGeometry, Shape, SRGBColorSpace, TorusGeometry, } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { batch, part } from './batches.js';
import { palette as p } from './palette.js';
const width = 2.14;
const height = 3.9;
const depth = 1.52;
const screenWidth = 1.43;
const bodyBottom = 0.45;
const bodyTop = 3.2;
const signBottom = 2.275;
const frontZ = depth / 2;
const doorHalfWidth = 0.733;
const recessDepth = 0.43;
const markedPositions = [
    [16.6, 9.9, -185.2], [16.9, 9.72, -80.3], [17.6, 9.72, 2.4], [17.5, 9.72, 99.3],
    [-9.7, 9.9, -122.8], [-9.4, 9.72, -39.3], [-8, 9.72, 60.4],
];
export const featuredPylonPosition = markedPositions[2];
export const fireCabinetPosition = markedPositions[3];
function cabinetShell(bottom = bodyBottom, top = bodyTop, recessed = false) {
    const x = width / 2;
    const z = depth / 2;
    const radius = 0.21;
    const opening = (screenWidth + 0.052) / 2;
    const contour = new Shape();
    contour.moveTo(-x + radius, -z);
    if (recessed) {
        contour.lineTo(-doorHalfWidth, -z);
        contour.lineTo(-doorHalfWidth, -z + recessDepth);
        contour.lineTo(doorHalfWidth, -z + recessDepth);
        contour.lineTo(doorHalfWidth, -z);
    }
    contour.lineTo(x - radius, -z);
    contour.quadraticCurveTo(x, -z, x, -z + radius);
    contour.lineTo(x, z - radius);
    contour.quadraticCurveTo(x, z, x - radius, z);
    contour.lineTo(opening, z);
    contour.lineTo(opening, z - 0.105);
    contour.lineTo(-opening, z - 0.105);
    contour.lineTo(-opening, z);
    contour.lineTo(-x + radius, z);
    contour.quadraticCurveTo(-x, z, -x, z - radius);
    contour.lineTo(-x, -z + radius);
    contour.quadraticCurveTo(-x, -z, -x + radius, -z);
    const shell = new ExtrudeGeometry(contour, { depth: top - bottom, bevelEnabled: false, curveSegments: 9 });
    shell.rotateX(-Math.PI / 2);
    return toCreasedNormals(shell, Math.PI / 4);
}
function checkInGraphics() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1864;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff9e7';
    ctx.textBaseline = 'middle';
    ctx.beginPath();
    ctx.moveTo(221, 112);
    ctx.lineTo(260, 153);
    ctx.lineTo(260, 179);
    ctx.lineTo(234, 154);
    ctx.lineTo(234, 214);
    ctx.lineTo(208, 214);
    ctx.lineTo(208, 154);
    ctx.lineTo(182, 179);
    ctx.lineTo(182, 153);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0873d3';
    ctx.beginPath();
    ctx.roundRect(285, 108, 115, 115, 15);
    ctx.fill();
    ctx.fillStyle = '#fff9e7';
    ctx.beginPath();
    ctx.arc(324, 141, 10, 0, Math.PI * 2);
    ctx.arc(367, 141, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(313, 154, 20, 37);
    ctx.fillRect(309, 184, 39, 8);
    ctx.fillRect(358, 154, 19, 52);
    ctx.fillRect(341, 160, 25, 7);
    ctx.font = 'bold 71px "Microsoft YaHei", sans-serif';
    ctx.fillText('检票口', 425, 149);
    ctx.font = 'bold 37px Arial, sans-serif';
    ctx.fillText('Check in', 427, 208);
    ctx.fillStyle = '#ffc526';
    ctx.font = 'bold 200px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('4-21', 512, 352);
    ctx.textAlign = 'left';
    const labels = [['消火栓', 'FIRE HYDRANT'], ['火警119', 'FIRE ALARM'], ['灭火器', 'FIRE EXTINGUISHER']];
    for (const [index, [chinese, english]] of labels.entries()) {
        const y = 880 + index * 282;
        ctx.fillStyle = '#8f2423';
        ctx.fillRect(111, y, 63, 63);
        ctx.fillStyle = '#f5e5da';
        ctx.font = 'bold 42px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(['栓', '☎', '灭'][index], 142, y + 33);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#8f2423';
        ctx.font = 'bold 48px "Microsoft YaHei", sans-serif';
        ctx.fillText(chinese, 193, y + 19);
        ctx.font = 'bold 24px Arial, sans-serif';
        ctx.fillText(english, 194, y + 51);
    }
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 8;
    return new MeshBasicMaterial({ name: '检票与消防标识', map, transparent: true, depthWrite: false, toneMapped: false });
}
function createFireCabinet(pylon, graphics) {
    const [shell, seams, labels] = ['圆角柜身与竖屏槽口', '柜门分缝', '检票口 4-21 与消防标识']
        .map(name => pylon.getObjectByName(name));
    pylon.remove(shell, seams, labels);
    part(pylon, p.cream, [1, 1, 1], [0, signBottom, 0], cabinetShell(signBottom, bodyTop)).name = shell.name;
    part(pylon, p.cream, [1, 1, 1], [0, bodyBottom, 0], cabinetShell(bodyBottom, signBottom, true)).name = '消防储物柜围板';
    part(pylon, p.graphite, [doorHalfWidth * 2, signBottom - bodyBottom, 0.01], [0, (signBottom + bodyBottom) / 2, frontZ - recessDepth + 0.01]).name = '消防储物柜内衬';
    part(pylon, p.aluminium, [doorHalfWidth * 2, 0.026, recessDepth - 0.047], [0, 0.647, frontZ - (recessDepth + 0.047) / 2]).name = '灭火器托板';
    function addGraphics(parent, left, right, bottom, top, hinge = 0) {
        const geometry = new PlaneGeometry(1, 1);
        const uv = geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) {
            const x = left + (right - left) * uv.getX(i);
            const y = bottom + (top - bottom) * uv.getY(i);
            uv.setXY(i, x / 1.48 + 0.5, (y - bodyBottom) / (bodyTop - bodyBottom));
        }
        part(parent, graphics, [right - left, top - bottom, 1], [(left + right) / 2 - hinge, (bottom + top) / 2,
            hinge ? 0.017 : frontZ + 0.002], geometry).name = '柜门与导视标识';
    }
    addGraphics(pylon, -0.74, 0.74, signBottom, bodyTop);
    const doors = [-1, 1].map(side => {
        const hinge = side * doorHalfWidth;
        const door = new Group();
        door.name = side === -1 ? '消防柜左门' : '消防柜右门';
        door.position.set(hinge, 0, frontZ - 0.015);
        pylon.add(door);
        const half = (-hinge - side * 0.004) / 2;
        part(door, p.cream, [doorHalfWidth - 0.004, signBottom - bodyBottom - 0.007, 0.03], [half, (signBottom + bodyBottom) / 2, 0]);
        part(door, p.aluminium, [0.029, 0.088, 0.028], [-hinge + side * 0.083, 1.32, 0.025]).name = '消防柜门拉手';
        addGraphics(door, side === -1 ? hinge : 0.004, side === -1 ? -0.004 : hinge, bodyBottom, signBottom, hinge);
        return door;
    });
    return {
        root: pylon,
        setOpening(amount) {
            doors[0].rotation.y = -1.38 * amount;
            doors[1].rotation.y = 1.38 * amount;
        },
    };
}
export function addWayfindingPylons(hall, poster) {
    const pylon = new Group();
    part(pylon, p.cream, [1, 1, 1], [0, bodyBottom, 0], cabinetShell()).name = '圆角柜身与竖屏槽口';
    part(pylon, p.graphite, [1, 1, 1], [0, 0.237, 0], new RoundedBoxGeometry(width - 0.028, 0.42, depth - 0.028, 3, 0.1)).name = '底部深色风口衬底';
    const grilleSlat = new Group();
    part(grilleSlat, p.black, [1, 1, 1], [0, 0, 0], new RoundedBoxGeometry(width, 0.023, depth, 3, 0.011));
    batch(pylon, '水平格栅条', grilleSlat, Array.from({ length: 10 }, (_, index) => ({
        id: String(index + 1), position: [0, 0.086 + 0.035 * index, 0],
    })));
    for (const y of [0.036, bodyBottom - 0.016]) {
        part(pylon, p.cream, [1, 1, 1], [0, y, 0], new RoundedBoxGeometry(width + 0.035, 0.072, depth + 0.025, 3, 0.033))
            .name = '底座收边';
    }
    part(pylon, p.cream, [1, 1, 1], [0, 3.46, 0], new RoundedBoxGeometry(width + 0.026, 0.58, depth + 0.02, 3, 0.115)).name = '顶部圆弧风口带';
    part(pylon, p.cream, [1, 1, 1], [0, height - 0.104, 0], new RoundedBoxGeometry(width + 0.14, 0.208, depth + 0.11, 3, 0.095)).name = '圆弧顶盖';
    const ring = new TorusGeometry(0.141, 0.022, 8, 24);
    const vent = new CircleGeometry(0.129, 24);
    for (const side of [-1, 1]) {
        for (const x of [-0.55, 0, 0.55]) {
            part(pylon, p.aluminium, [1, 1, 1], [x, 3.45, side * 0.782], ring).name = '环形风口边框';
            part(pylon, p.graphite, [1, 1, 1], [x, 3.45, side * 0.772], vent).rotation.y = side === 1 ? 0 : Math.PI;
        }
    }
    const face = new PlaneGeometry(1, 1);
    const signBackground = new MeshBasicMaterial({ color: '#7e817f', name: '检票灯字底板' });
    part(pylon, signBackground, [1.462, bodyTop - signBottom, 1], [0, (signBottom + bodyTop) / 2, frontZ + 0.0013], face);
    const seam = new MeshBasicMaterial({ color: '#777977', name: '柜门分缝' });
    const seams = new Group();
    seams.name = seam.name;
    pylon.add(seams);
    for (const x of [-doorHalfWidth, 0, doorHalfWidth]) {
        const baseY = x === 0 ? 1.38 : 1.825;
        part(seams, seam, [0.006, x === 0 ? 1.79 : 2.75, 1], [x, baseY, frontZ + 0.0008], face);
    }
    part(seams, seam, [1.462, 0.007, 1], [0, signBottom, frontZ + 0.0008], face);
    const graphics = checkInGraphics();
    part(pylon, graphics, [1.48, bodyTop - bodyBottom, 1], [0, (bodyTop + bodyBottom) / 2, frontZ + 0.002], face).name = '检票口 4-21 与消防标识';
    part(pylon, p.graphite, [screenWidth + 0.046, bodyTop - bodyBottom, 0.057], [0, (bodyTop + bodyBottom) / 2, -0.685])
        .name = '竖屏内框';
    if (poster) {
        const material = new MeshBasicMaterial({ map: poster, toneMapped: false, name: '兆讯传媒竖屏' });
        const screen = part(pylon, material, [screenWidth, bodyTop - bodyBottom - 0.024, 1], [0, (bodyTop + bodyBottom) / 2, -0.719], face);
        screen.name = '嵌入式竖屏画面';
        screen.rotation.y = Math.PI;
    }
    const instances = markedPositions.map((position, index) => {
        const instance = pylon.clone();
        instance.name = 'F2/候车导视柱/' + (index + 4);
        instance.position.set(...position);
        hall.add(instance);
        return instance;
    });
    return createFireCabinet(instances[markedPositions.indexOf(fireCabinetPosition)], graphics);
}
export function createWayfindingMarkers() {
    const root = new Group();
    root.name = 'F2/新增导视柱位置标记';
    root.visible = false;
    const ring = new RingGeometry(1.62, 1.99, 32);
    ring.rotateX(-Math.PI / 2);
    const prototype = new Group();
    const color = new MeshBasicMaterial({ name: '导视柱青色位置标记', color: '#008e98', toneMapped: false });
    part(prototype, color, [1, 1, 1], [0, 0, 0], ring);
    batch(root, '导视柱标记', prototype, markedPositions.map(([x, y, z], index) => ({
        id: String(index + 1), position: [x, y + 0.019, z],
    })));
    return root;
}
