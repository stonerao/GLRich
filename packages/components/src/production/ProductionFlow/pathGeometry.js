import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export function createPathLine(color, time) {
    const material = new LineMaterial({
        color, linewidth: 2.5, worldUnits: false, dashed: false,
        transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false
    });
    material.uniforms.flowTime = time;
    material.onBeforeCompile = (shader) => {
        shader.vertexShader = `attribute float instanceDistanceStart;
            attribute float instanceDistanceEnd;
            varying float vFlowDistance;
            ${shader.vertexShader}`.replace('void main() {', `void main() {
                vFlowDistance = position.y < 0.5 ? instanceDistanceStart : instanceDistanceEnd;`);
        shader.fragmentShader = `uniform float flowTime;
            varying float vFlowDistance;
            ${shader.fragmentShader}`.replace(
            'gl_FragColor = vec4( diffuseColor.rgb, alpha );',
            `float phase = fract(vFlowDistance / 24.0 - flowTime * 0.35);
            float pulse = smoothstep(0.1, 0.65, phase) * (1.0 - smoothstep(0.78, 1.0, phase));
            vec3 flowColor = mix(diffuseColor.rgb * 0.55, mix(diffuseColor.rgb, vec3(1.0), 0.5), pulse);
            gl_FragColor = vec4(flowColor, alpha * mix(0.35, 1.0, pulse));`
        );
    };
    material.customProgramCacheKey = () => 'cockpit-flow-line-v1';
    const line = new Line2(new LineGeometry(), material);
    line.frustumCulled = false;
    return line;
}

export function updatePathGeometry(line, points, height = 0) {
    let start = line.geometry.attributes.instanceStart;
    const segments = points.length - 1;
    if (!start || start.count < segments) {
        const capacity = Math.max(16, 2 ** Math.ceil(Math.log2(points.length)));
        line.geometry.dispose();
        line.geometry = new LineGeometry().setPositions(new Float32Array(capacity * 3));
        start = line.geometry.attributes.instanceStart;
        start.data.setUsage(THREE.DynamicDrawUsage);
        const distances = new THREE.InstancedInterleavedBuffer(new Float32Array((capacity - 1) * 2), 2, 1);
        distances.setUsage(THREE.DynamicDrawUsage);
        line.geometry.setAttribute('instanceDistanceStart', new THREE.InterleavedBufferAttribute(distances, 1, 0));
        line.geometry.setAttribute('instanceDistanceEnd', new THREE.InterleavedBufferAttribute(distances, 1, 1));
    }
    const end = line.geometry.attributes.instanceEnd;
    let count = 0;
    for (let index = 0; index < segments; index++) {
        const from = points[index];
        const to = points[index + 1];
        // 停车、悬停会产生重复采样点，Line2 仅提交有长度的线段。
        if (from[0] === to[0] && from[1] === to[1] && from[2] === to[2]) continue;
        start.setXYZ(count, from[0], from[1] + height, from[2]);
        end.setXYZ(count, to[0], to[1] + height, to[2]);
        count++;
    }
    line.geometry.instanceCount = count;
    if (!count) return;
    start.data.addUpdateRange(0, count * 6);
    start.data.needsUpdate = true;
    updatePathDistances(line);
}

function updatePathDistances(line) {
    const { instanceStart: start, instanceEnd: end, instanceDistanceStart: from, instanceDistanceEnd: to } = line.geometry.attributes;
    const count = line.geometry.instanceCount;
    let distance = 0;
    for (let index = 0; index < count; index++) {
        from.setX(index, distance);
        distance += Math.hypot(end.getX(index) - start.getX(index),
            end.getY(index) - start.getY(index), end.getZ(index) - start.getZ(index));
        to.setX(index, distance);
    }
    from.data.addUpdateRange(0, count * 2);
    from.data.needsUpdate = true;
}

export function updatePathEndpoint(line, point, first, height = 0) {
    if (!line.geometry.instanceCount) return;
    const position = first ? line.geometry.attributes.instanceStart : line.geometry.attributes.instanceEnd;
    const index = first ? 0 : line.geometry.instanceCount - 1;
    const [x, y, z] = point;
    if (position.getX(index) === Math.fround(x)
        && position.getY(index) === Math.fround(y + height)
        && position.getZ(index) === Math.fround(z)) return;
    position.setXYZ(index, x, y + height, z);
    position.data.addUpdateRange(index * 6 + (first ? 0 : 3), 3);
    position.data.needsUpdate = true;
    updatePathDistances(line);
}
