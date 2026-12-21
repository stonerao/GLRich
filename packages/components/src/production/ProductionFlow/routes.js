import * as THREE from 'three';

function ribbonGeometry(path) {
    const positions = [];
    const directions = [];
    const sides = [];
    const distances = [];
    const indices = [];
    const direction = new THREE.Vector3();
    path.samples.forEach((point, index, samples) => {
        direction.subVectors(samples[Math.min(index + 1, samples.length - 1)], samples[Math.max(0, index - 1)]).normalize();
        for (const side of [-1, 1]) {
            positions.push(...point.toArray());
            directions.push(...direction.toArray());
            sides.push(side);
            distances.push(index / (samples.length - 1) * path.length);
        }
        if (index) {
            const offset = index * 2;
            indices.push(offset - 2, offset - 1, offset, offset - 1, offset + 1, offset);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('direction', new THREE.Float32BufferAttribute(directions, 3));
    geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1));
    geometry.setAttribute('distanceAlong', new THREE.Float32BufferAttribute(distances, 1));
    geometry.setIndex(indices);
    return geometry;
}

function ribbonMaterial(color, width, time, viewport, arrows = false, depthTest = true) {
    return new THREE.ShaderMaterial({
        uniforms: {
            tint: { value: new THREE.Color(color) }, width: { value: width }, flowTime: time, viewport: { value: viewport },
            opacity: { value: 1 }, arrows: { value: arrows ? 1 : 0 }, speed: { value: 18 }
        },
        vertexShader: `attribute vec3 direction; attribute float side; attribute float distanceAlong;
            uniform float width; uniform vec2 viewport;
            varying float vSide; varying float vDistance;
            void main() {
                vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                vec4 next = projectionMatrix * modelViewMatrix * vec4(position + direction, 1.0);
                vec2 delta = (next.xy / next.w - clip.xy / clip.w) * viewport;
                vec2 normal = vec2(-delta.y, delta.x) / max(length(delta), 0.001);
                clip.xy += normal * side * width / viewport * clip.w;
                gl_Position = clip;
                vSide = side; vDistance = distanceAlong;
            }`,
        fragmentShader: `uniform vec3 tint; uniform float opacity; uniform float flowTime; uniform float arrows; uniform float speed;
            varying float vSide; varying float vDistance;
            void main() {
                float edge = 1.0 - smoothstep(0.82, 1.0, abs(vSide));
                float phase = fract((vDistance - flowTime * speed + abs(vSide) * 4.2) / 26.0);
                float arrow = (1.0 - smoothstep(0.045, 0.095, abs(phase - 0.5))) * (1.0 - smoothstep(0.68, 0.9, abs(vSide))) * arrows;
                vec3 color = tint * mix(0.76, 1.0, 1.0 - abs(vSide) * 0.5);
                color = mix(color, vec3(0.88, 1.0, 1.0), arrow * 0.9);
                gl_FragColor = vec4(color, opacity * edge);
                #include <colorspace_fragment>
            }`,
        transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide, toneMapped: false
    });
}

export function createFlowRoute(link, time, viewport, flowColors) {
    const group = new THREE.Group();
    group.name = `production-route-${link.id}`;
    const geometry = ribbonGeometry(link.path);
    const color = flowColors[link.kind];
    const ghost = new THREE.Mesh(geometry, ribbonMaterial(color, 6, time, viewport, false, false));
    const casing = new THREE.Mesh(geometry, ribbonMaterial('#06232d', 12, time, viewport));
    const body = new THREE.Mesh(geometry, ribbonMaterial(color, 8, time, viewport, true));
    [ghost, casing, body].forEach((mesh, index) => {
        mesh.frustumCulled = false;
        mesh.renderOrder = 6 + index;
        group.add(mesh);
    });
    function present(opacity, active, selected, arrows) {
        const width = selected ? 11 : active ? 9 : link.kind === 'main' ? 7 : 5;
        ghost.material.uniforms.width.value = width;
        ghost.material.uniforms.opacity.value = opacity * 0.2;
        casing.material.uniforms.width.value = width + 4;
        casing.material.uniforms.opacity.value = opacity * 0.96;
        body.material.uniforms.width.value = width;
        body.material.uniforms.opacity.value = opacity;
        body.material.uniforms.arrows.value = arrows ? 1 : 0;
    }
    return { group, body, present };
}
