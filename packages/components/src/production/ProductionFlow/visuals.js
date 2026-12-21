import * as THREE from 'three';
import { createPathLine, updatePathGeometry } from './pathGeometry.js';
import { createProductionLabel } from './labels.js';
import { createProcessingVisual } from './processing.js';

export function createNodeVisual(node, time, flowColors, layer, fontFamily) {
    const group = new THREE.Group();
    const color = flowColors[node.kind || 'main'];
    const marker = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.8, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
    marker.rotation.x = -Math.PI / 2;
    marker.position.copy(node.anchor);
    marker.userData.flowNode = node.id;
    group.add(marker);
    const label = createProductionLabel(node.name, color, node.kind ? '↗' : String(node.stage + 1).padStart(2, '0'), fontFamily);
    label.position.copy(node.anchor);
    label.position.y += 7;
    label.userData.flowNode = node.id;
    group.add(label);
    const pin = createPathLine(color, { value: 0 });
    pin.material.linewidth = 1.2;
    updatePathGeometry(pin, [node.anchor.toArray(), [node.anchor.x, node.anchor.y + 7, node.anchor.z]]);
    group.add(pin);

    const { min, max } = node.bounds;
    const outline = createPathLine(color, { value: 0 });
    outline.material.linewidth = 1.2;
    outline.material.opacity = 0.7;
    const y = Math.max(0.8, min.y + 0.8);
    updatePathGeometry(outline, [[min.x, y, min.z], [max.x, y, min.z], [max.x, y, max.z], [min.x, y, max.z], [min.x, y, min.z]]);
    group.add(outline);

    const highlight = new THREE.Group();
    const highlightMaterial = new THREE.ShaderMaterial({
        uniforms: { tint: { value: new THREE.Color(color) }, lower: { value: min }, upper: { value: max }, flowTime: time },
        vertexShader: `varying vec3 worldPosition; varying vec3 worldNormal;
            void main() {
                vec4 world = modelMatrix * vec4(position, 1.0);
                worldPosition = world.xyz;
                worldNormal = normalize(mat3(modelMatrix) * normal);
                gl_Position = projectionMatrix * viewMatrix * world;
            }`,
        fragmentShader: `uniform vec3 tint; uniform vec3 lower; uniform vec3 upper; uniform float flowTime;
            varying vec3 worldPosition; varying vec3 worldNormal;
            void main() {
                if (any(lessThan(worldPosition, lower - 0.1)) || any(greaterThan(worldPosition, upper + 0.1))) discard;
                vec3 viewDirection = normalize(cameraPosition - worldPosition);
                float rim = pow(1.0 - abs(dot(normalize(worldNormal), viewDirection)), 2.5);
                float scan = pow(0.5 + 0.5 * sin(worldPosition.y * 0.2 - flowTime * 1.8), 12.0);
                gl_FragColor = vec4(tint, 0.009 + rim * 0.16 + scan * 0.025);
            }`,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        blending: THREE.AdditiveBlending,
        toneMapped: false
    });
    node.objects.forEach((object) => object.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const shell = new THREE.Mesh(mesh.geometry, highlightMaterial);
        shell.matrixAutoUpdate = false;
        shell.matrix.copy(mesh.matrixWorld);
        shell.matrixWorldNeedsUpdate = true;
        highlight.add(shell);
    }));
    group.add(highlight);
    const processing = createProcessingVisual(node, time, color);
    group.add(processing.mesh, processing.ports);
    group.traverse((object) => object.layers.set(layer));
    return { group, marker, label, pin, outline, highlight, highlightMaterial, processing };
}
