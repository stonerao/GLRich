import * as THREE from 'three';

export function createProcessingVisual(node, time, color) {
    const size = node.bounds.getSize(new THREE.Vector3());
    const radius = THREE.MathUtils.clamp(Math.min(size.x, size.z) * 0.22, 6, 13);
    const material = new THREE.ShaderMaterial({
        uniforms: { flowTime: time, tint: { value: new THREE.Color(color) }, activity: { value: 0 }, offset: { value: node.stage * 0.47 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float flowTime; uniform vec3 tint; uniform float activity; uniform float offset; varying vec2 vUv;
            void main() {
                vec2 p = vUv * 2.0 - 1.0;
                float r = length(p); float a = atan(p.y, p.x);
                float cycle = fract(flowTime / 4.0 - offset);
                float ring = (1.0 - smoothstep(0.025, 0.06, abs(r - 0.84)));
                float ticks = step(0.38, fract(a / 6.28318 * 24.0)) * (1.0 - smoothstep(0.015, 0.045, abs(r - 0.97)));
                float sweep = pow(max(0.0, cos(a - flowTime * 1.6)), 12.0) * (1.0 - smoothstep(0.05, 0.12, abs(r - 0.68))) * activity;
                float pulse = (1.0 - smoothstep(0.025, 0.07, abs(r - cycle * 0.7))) * (1.0 - cycle) * activity * 0.32;
                float alpha = ring * mix(0.34, 0.9, activity) + ticks * 0.5 + sweep + pulse;
                if (alpha < 0.01) discard;
                gl_FragColor = vec4(mix(tint, vec3(1.0, 0.71, 0.32), activity * ${node.id === 'calcination' ? '0.8' : '0.0'}), min(alpha, 0.95));
                #include <colorspace_fragment>
            }`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), material);
    mesh.name = `production-processing-${node.id}`;
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(node.anchor);
    mesh.renderOrder = 10;
    const ports = new THREE.Group();
    for (const point of node.ports) {
        const port = new THREE.Mesh(new THREE.RingGeometry(1.2, 2.4, 16), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
        port.rotation.x = -Math.PI / 2;
        port.position.fromArray(point);
        port.position.y += 0.2;
        ports.add(port);
    }
    return { mesh, ports, material };
}
