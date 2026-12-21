import { ArcCurve, BufferAttribute, BufferGeometry, Color, Group, Line, LineBasicMaterial, Points, PointsMaterial, Quaternion, Vector3, type Object3D } from 'three';
import { lon2xyz } from './geometry';
import type { EarthPoint } from './model';

export interface EarthFlight { root: Object3D; update: (frames: number) => void }
const angle = (a: Vector3, b: Vector3, origin: Vector3) => Math.acos(Math.max(-1, Math.min(1, a.clone().sub(origin).normalize().dot(b.clone().sub(origin).normalize()))));
function tail(geometry: BufferGeometry) {
    const count = geometry.getAttribute('position').count;
    geometry.setAttribute('percent', new BufferAttribute(Float32Array.from({ length: count }, (_, i) => i / count), 1));
    const material = new PointsMaterial({ color: 0xff7714, size: 1.3, transparent: true, depthWrite: false });
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float percent;\nvoid main() {').replace('gl_PointSize = size;', 'gl_PointSize = percent * size;');
    };
    return new Points(geometry, material);
}
function antipodal(start: Vector3, end: Vector3): EarthFlight {
    const u = start.clone().normalize(), axes = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)].sort((a, b) => Math.abs(u.dot(a)) - Math.abs(u.dot(b))), v = new Vector3().crossVectors(u, axes[0]).normalize();
    const points = Array.from({ length: 121 }, (_, i) => { const t = i / 120; return u.clone().multiplyScalar(Math.cos(Math.PI * t)).addScaledVector(v, Math.sin(Math.PI * t)).multiplyScalar(50 + Math.sin(Math.PI * t) * Math.PI * 10); });
    points[0].copy(start); points[120].copy(end);
    const root = new Group(), line = new Line(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({ color: 0xf3ae76 })), particle = tail(new BufferGeometry().setFromPoints(points.slice(0, 17))); root.add(line, particle); let progress = 0;
    return { root, update: frames => { progress = (progress + .004 * frames / Math.PI * 120) % 104; const offset = Math.floor(progress), position = particle.geometry.getAttribute('position'); for (let i = 0; i < 17; i++) position.setXYZ(i, points[offset + i].x, points[offset + i].y, points[offset + i].z); position.needsUpdate = true; particle.geometry.computeBoundingSphere(); } };
}
export function createEarthFlight(start: EarthPoint, end: EarthPoint): EarthFlight | null {
    const a = lon2xyz(50, start.E, start.N), b = lon2xyz(50, end.E, end.N), normal = new Vector3().crossVectors(a.clone().normalize(), b.clone().normalize());
    if (normal.lengthSq() < 1e-12) return a.dot(b) > 0 ? null : antipodal(a, b);
    const q1 = new Quaternion().setFromUnitVectors(normal.normalize(), new Vector3(0, 0, 1)), ax = a.clone().applyQuaternion(q1), bx = b.clone().applyQuaternion(q1), q2 = new Quaternion().setFromUnitVectors(ax.clone().add(bx).normalize(), new Vector3(0, 1, 0)), p1 = ax.applyQuaternion(q2), p2 = bx.applyQuaternion(q2);
    const top = p1.clone().add(p2).multiplyScalar(.5).normalize().multiplyScalar(50 + angle(p1, p2, new Vector3()) * 10), l1 = p1.lengthSq(), l2 = p2.lengthSq(), l3 = top.lengthSq();
    const area = p1.x * p2.y + p2.x * top.y + top.x * p1.y - p1.x * top.y - p2.x * p1.y - top.x * p2.y;
    const center = new Vector3((l2 * top.y + l1 * p2.y + l3 * p1.y - l2 * p1.y - l3 * p2.y - l1 * top.y) / area / 2, (l3 * p2.x + l2 * p1.x + l1 * top.x - l1 * p2.x - l2 * top.x - l3 * p1.x) / area / 2, 0);
    const radius = Math.abs(center.y - top.y), startAngle = -Math.PI / 2 + angle(p1, new Vector3(0, -1, 0), center), endAngle = Math.PI - startAngle, length = (endAngle - startAngle) / 7;
    const root = new Line(new BufferGeometry().setFromPoints(new ArcCurve(center.x, center.y, radius, startAngle, endAngle, false).getSpacedPoints(80)), new LineBasicMaterial({ color: new Color(0xf3ae76) }));
    const particle = tail(new BufferGeometry().setFromPoints(new ArcCurve(0, 0, radius, startAngle, startAngle + length, false).getSpacedPoints(100))); particle.position.y = center.y; root.add(particle); root.quaternion.copy(q1.clone().invert().multiply(q2.clone().invert()));
    return { root, update: frames => { particle.rotation.z += .004 * frames; if (particle.rotation.z >= endAngle - startAngle - length) particle.rotation.z = 0; } };
}
