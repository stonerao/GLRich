import { ExtrudeGeometry, Group, Mesh, Shape, Vector2 } from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { part, place } from '../../animation/FireDrill/geometry/batches.js';
import { serviceDesks } from './locations.js';
import { palette as p } from '../../animation/FireDrill/geometry/palette.js';
const counterRadius = 4.05;
const front = counterRadius * Math.sqrt(3) / 2;
const counter = Array.from({ length: 6 }, (_, index) => {
    const angle = (index * 2 - 1) * Math.PI / 6;
    return new Vector2(Math.sin(angle), Math.cos(angle)).multiplyScalar(counterRadius);
});
const entranceSide = 1;
const entranceWidth = 1.10;
const edges = counter.map((corner, index) => {
    const next = counter[(index + 1) % counter.length];
    const tangent = next.clone().sub(corner).normalize();
    return { tangent, normal: new Vector2(-tangent.y, tangent.x), center: corner.clone().lerp(next, 0.5) };
});
function openCounterOutline(inset) {
    const corners = counter.map((corner, index) => {
        const previous = edges[(index + counter.length - 1) % counter.length].normal;
        const current = edges[index].normal;
        return corner.clone().addScaledVector(previous.clone().add(current), -inset / (1 + previous.dot(current)));
    });
    const { center, normal, tangent } = edges[entranceSide];
    const openingCenter = center.clone().addScaledVector(normal, -inset);
    const nextCorner = entranceSide + 1;
    // 内外边共用入口中心线，台面、柜体及踢脚的开口端面保持齐平。
    return [openingCenter.clone().addScaledVector(tangent, entranceWidth / 2),
        ...corners.slice(nextCorner), ...corners.slice(0, nextCorner),
        openingCenter.clone().addScaledVector(tangent, -entranceWidth / 2)];
}
function prism(parent, name, outline, bottom, height, material) {
    const shape = new Shape(outline.map(({ x, y }) => new Vector2(x, -y)));
    const geometry = new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.position.y = bottom;
    parent.add(mesh);
}
function roundedCounterOutline(outline, radius) {
    const points = outline.map(({ x, y }) => new Vector2(x, -y));
    const shape = new Shape();
    for (const [index, point] of points.entries()) {
        const back = points[(index + points.length - 1) % points.length].clone().sub(point).normalize();
        const forward = points[(index + 1) % points.length].clone().sub(point).normalize();
        const halfAngle = back.angleTo(forward) / 2;
        const tangentDistance = radius / Math.tan(halfAngle);
        const start = point.clone().addScaledVector(back, tangentDistance);
        const end = point.clone().addScaledVector(forward, tangentDistance);
        const bisector = back.clone().add(forward).normalize();
        const center = point.clone().addScaledVector(bisector, radius / Math.sin(halfAngle));
        if (index === 0)
            shape.moveTo(start.x, start.y);
        const from = start.sub(center);
        const to = end.sub(center);
        shape.absarc(center.x, center.y, radius, from.angle(), to.angle(), from.cross(to) < 0);
    }
    shape.closePath();
    return shape;
}
function counterLayer(desk, { name, outer, inner, bottom, height, radius, edgeRoll, material }) {
    const outline = [...openCounterOutline(outer), ...openCounterOutline(inner).reverse()];
    const shape = roundedCounterOutline(outline, radius);
    const geometry = new ExtrudeGeometry(shape, {
        depth: height - 2 * edgeRoll, curveSegments: 4, bevelSegments: 3,
        bevelThickness: edgeRoll, bevelSize: edgeRoll, bevelOffset: -edgeRoll,
    });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new Mesh(toCreasedNormals(geometry), material);
    mesh.name = name;
    mesh.position.y = bottom + edgeRoll;
    desk.add(mesh);
}
function informationColumn(desk, addSign) {
    const column = place(desk, '中央三面信息柱', [0, 0, 0]);
    const faceWidth = 2.26;
    const faceOffset = faceWidth / (2 * Math.sqrt(3));
    const yaws = [0, 2 * Math.PI / 3, 4 * Math.PI / 3];
    const outline = yaws.map(yaw => {
        const corner = yaw + Math.PI / 3;
        return new Vector2(Math.sin(corner), Math.cos(corner)).multiplyScalar(faceOffset * 2);
    });
    prism(column, '三角形踢脚', outline, 0, 0.12, p.graphite);
    prism(column, '三角形柱身', outline, 0.12, 5.71, p.cream);
    prism(column, '三面问询灯箱', outline, 5.83, 0.97, p.graphite);
    for (const [index, yaw] of yaws.entries()) {
        const offset = faceOffset + 0.009;
        const face = place(column, '信息面/' + (index + 1), [Math.sin(yaw) * offset, 0, Math.cos(yaw) * offset], yaw);
        addSign(face, 'help', 1.02, 0.62, [0, 6.32, 0], 0, false);
        addSign(face, 'poster', 2.04, 2.7, [0, 4.43, 0], 0, false);
        addSign(face, 'service', 2.04, 0.44, [0, 2.846, 0], 0, false);
        addSign(face, 'departures', 2.04, 0.92, [0, 2.15, 0], 0, false);
    }
}
export function addServiceDesks(hall, addSign, placements = serviceDesks) {
    const desk = new Group();
    counterLayer(desk, { name: '六边形踢脚', outer: 0.06, inner: 0.80, bottom: 0, height: 0.11,
        radius: 0.31, edgeRoll: 0.012, material: p.graphite });
    counterLayer(desk, { name: '六边形柜体', outer: 0.045, inner: 0.86, bottom: 0.11, height: 0.925,
        radius: 0.36, edgeRoll: 0.016, material: p.cream });
    counterLayer(desk, { name: '六边形台面', outer: 0, inner: 0.92, bottom: 1.035, height: 0.09,
        radius: 0.38, edgeRoll: 0.031, material: p.cream });
    part(desk, p.whiteLight, [3.22, 0.038, 0.036], [0, 0.24, front - 0.035]);
    addSign(desk, 'help', 0.85, 0.52, [0, 0.635, front - 0.037], 0, false);
    for (const x of [-1.2, 1.2]) {
        part(desk, p.graphite, [0.2, 0.034, 0.17], [x, 1.142, front - 0.48]);
        part(desk, p.graphite, [0.47, 0.32, 0.12], [x, 1.32, front - 0.48]).rotation.x = -0.18;
    }
    informationColumn(desk, addSign);
    for (const { id, position } of placements) {
        const instance = desk.clone();
        instance.name = 'F2/旅客服务岛/' + id;
        instance.position.set(...position);
        hall.add(instance);
    }
}
