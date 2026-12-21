import * as THREE from 'three';

export function roundedFlowPath(points, radius = 14) {
    const vertices = points.map((point) => new THREE.Vector3(...point)).filter((point, index, all) => !index || point.distanceToSquared(all[index - 1]) > 0.001);
    if (vertices.length < 2 || !vertices.every(point => point.toArray().every(Number.isFinite))) throw new Error('生产路径至少需要两个不同的有效坐标');
    const curve = new THREE.CurvePath();
    let previous = vertices[0];
    for (let index = 1; index < vertices.length - 1; index++) {
        const corner = vertices[index];
        const next = vertices[index + 1];
        const inset = Math.min(radius, previous.distanceTo(corner) * 0.4, corner.distanceTo(next) * 0.4);
        const entry = corner.clone().lerp(previous, inset / previous.distanceTo(corner));
        const exit = corner.clone().lerp(next, inset / next.distanceTo(corner));
        if (previous.distanceToSquared(entry) > 0.001) curve.add(new THREE.LineCurve3(previous, entry));
        curve.add(new THREE.QuadraticBezierCurve3(entry, corner, exit));
        previous = exit;
    }
    curve.add(new THREE.LineCurve3(previous, vertices.at(-1)));
    const length = curve.getLength();
    const samples = curve.getSpacedPoints(Math.max(32, Math.ceil(length / 3)));
    // 线路、物料和跟随镜头共用同一张弧长表，圆角处也保持匀速与朝向一致。
    function sample(distance, position, tangent) {
        const offset = THREE.MathUtils.clamp(distance / length, 0, 1) * (samples.length - 1);
        const index = Math.min(samples.length - 2, Math.floor(offset));
        position.lerpVectors(samples[index], samples[index + 1], offset - index);
        if (tangent) tangent.subVectors(samples[index + 1], samples[index]).normalize();
        return position;
    }
    return { samples, length, sample };
}
