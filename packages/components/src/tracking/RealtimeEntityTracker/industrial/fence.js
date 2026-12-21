import * as THREE from 'three';

function ribbon(width, depth, thickness, color, opacity) {
    const outline = (w, d, Path = THREE.Shape) => new Path()
        .moveTo(-w / 2, -d / 2).lineTo(w / 2, -d / 2)
        .lineTo(w / 2, d / 2).lineTo(-w / 2, d / 2).closePath();
    const shape = outline(width, depth);
    shape.holes.push(outline(width - thickness * 2, depth - thickness * 2, THREE.Path));
    return new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
}

export function createSelectionFence(bounds, { animated = true } = {}) {
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const width = Math.max(4, size.x + 7);
    const depth = Math.max(4, size.z + 7);
    const height = THREE.MathUtils.clamp(size.y * 0.65, 8, 15);
    const color = '#43e8ff';
    const group = new THREE.Group();
    group.name = 'selected-region-fence';
    group.userData.style = 'holographic';
    group.position.set(center.x, Math.max(0, bounds.min.y) + 0.18, center.z);
    const corners = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]];
    const positions = [];
    const uvs = [];
    const indices = [];
    const elapsed = { value: 0 };
    let perimeter = 0;
    corners.forEach(([x, z], index) => {
        const [nextX, nextZ] = corners[(index + 1) % 4];
        const length = Math.hypot(nextX - x, nextZ - z);
        positions.push(x, 0, z, nextX, 0, nextZ, x, height, z, nextX, height, nextZ);
        uvs.push(perimeter, 0, perimeter + length, 0, perimeter, 1, perimeter + length, 1);
        const offset = index * 4;
        indices.push(offset, offset + 1, offset + 2, offset + 2, offset + 1, offset + 3);
        perimeter += length;
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const wall = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
        uniforms: { elapsed },
        vertexShader: 'varying vec2 energyUv;void main(){energyUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `
            varying vec2 energyUv;
            uniform float elapsed;
            float band(float y, float center, float width) {
                return exp(-pow((y - center) / width, 2.0));
            }
            void main() {
                float y = energyUv.y;
                float fade = pow(1.0 - y, 1.2);
                float rails = band(y, 0.06, 0.018) + band(y, 0.57, 0.012) * 0.65
                    + band(y, 0.93, 0.008) * 0.8;
                float arrowY = (y - 0.34) * 7.0;
                float arrowX = fract(energyUv.x / 8.0 - elapsed * 0.15);
                float chevron = (1.0 - smoothstep(0.025, 0.07,
                    abs(arrowX - (0.68 - abs(arrowY) * 0.34))))
                    * (1.0 - smoothstep(0.7, 0.9, abs(arrowY)));
                float vertical = exp(-pow((fract(energyUv.x / 10.0) - 0.5) / 0.025, 2.0));
                float scan = band(y, fract(elapsed * 0.1), 0.025) * fade;
                vec2 cell = vec2(fract(energyUv.x / 1.8), fract(y * 10.0)) - 0.5;
                float dots = (1.0 - smoothstep(0.045, 0.085, length(cell))) * fade;
                float alpha = clamp(0.025 * fade + rails * 0.58 + chevron * 0.75
                    + vertical * fade * 0.17 + scan * 0.16 + dots * 0.19, 0.0, 0.88);
                vec3 tint = mix(vec3(0.035, 0.28, 1.0), vec3(0.05, 0.82, 1.0), y);
                tint = mix(tint, vec3(0.68, 1.0, 1.0), clamp(rails * 0.5 + chevron * 0.35, 0.0, 1.0));
                gl_FragColor = vec4(tint, alpha);
                #include <colorspace_fragment>
            }`,
        transparent: true, depthTest: true, depthWrite: false,
        side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false
    }));
    wall.name = 'holographic-wall';
    group.add(wall);
    const base = ribbon(width + 0.5, depth + 0.5, 0.24, color, 0.75);
    const halo = ribbon(width + 3.2, depth + 3.2, 1.6, '#1288ff', 0.08);
    base.position.y = 0.035;
    halo.position.y = 0.015;
    group.add(halo, base);
    const brackets = [];
    const rings = [];
    const targets = [];
    const ringGeometry = new THREE.RingGeometry(0.85, 1.08, 32, 1, 0.15 * Math.PI, 1.7 * Math.PI).rotateX(-Math.PI / 2);
    const targetGeometry = new THREE.OctahedronGeometry(0.45);
    const accent = new THREE.MeshBasicMaterial({ color: '#b4fbff', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    const beamGeometry = new THREE.PlaneGeometry(1.4, height + 0.8);
    const beamMaterial = new THREE.ShaderMaterial({
        uniforms: { elapsed },
        vertexShader: 'varying vec2 beamUv;void main(){beamUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: `varying vec2 beamUv;uniform float elapsed;
            void main(){
                float core=exp(-pow((beamUv.x-0.5)*14.0,2.0));
                float glow=exp(-pow((beamUv.x-0.5)*4.5,2.0))*0.2;
                float pulse=0.78+0.22*sin(elapsed*1.6+beamUv.y*8.0);
                gl_FragColor=vec4(vec3(0.12,0.75,1.0),(core+glow)*pulse*(0.9-beamUv.y*0.45));
                #include <colorspace_fragment>
            }`,
        transparent: true, depthWrite: false, toneMapped: false,
        side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending
    });
    const arm = Math.min(5, Math.min(width, depth) * 0.2);
    corners.forEach(([x, z]) => {
        brackets.push(x - Math.sign(x) * arm, 0.09, z, x, 0.09, z,
            x, 0.09, z, x, 0.09, z - Math.sign(z) * arm);
        for (const angle of [0, Math.PI / 2]) {
            const beam = new THREE.Mesh(beamGeometry, beamMaterial);
            beam.position.set(x, (height + 0.8) / 2, z);
            beam.rotation.y = angle;
            group.add(beam);
        }
        const ring = new THREE.Mesh(ringGeometry, accent);
        ring.position.set(x, 0.07, z);
        rings.push(ring);
        const target = new THREE.Mesh(targetGeometry, accent);
        target.position.set(x, height + 0.8, z);
        targets.push(target);
        group.add(ring, target);
    });
    group.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(brackets, 3)),
        new THREE.LineBasicMaterial({ color: '#c2ffff', toneMapped: false, depthWrite: false })));
    group.userData.updateTime = (time) => {
        const value = animated ? time : 0;
        elapsed.value = value;
        rings.forEach((ring, index) => { ring.rotation.y = value * 0.45 + index * Math.PI / 2; });
        targets.forEach((target, index) => {
            target.rotation.y = value * 0.6;
            target.position.y = height + 0.8 + Math.sin(value * 1.3 + index) * 0.18;
        });
    };
    group.userData.updateTime(0);
    return group;
}
