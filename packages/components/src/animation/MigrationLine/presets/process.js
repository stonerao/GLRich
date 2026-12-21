import * as THREE from 'three';

export function createProcessPreset({ entity, from, to, curve, color, effect = '', index = 0, layer = 2 }) {
    const group = new THREE.Group(), effects = [], hitTargets = [];
    const context = {
        THREE, curve, effect, effects, hitTargets, flowColor: color,
        renderer: { domElement: { height: 1 }, getPixelRatio: () => 1 },
        colorFor: () => color,
        material: (tint, opacity = 1) => new THREE.MeshBasicMaterial({ color: tint, opacity, transparent: opacity < 1, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
        add(object, entityId) {
            object.traverse(child => child.layers.set(layer)); object.renderOrder = 100;
            if (entityId) object.userData.entityId = entityId;
            group.add(object);
        }
    };
    if (entity) region(context, entity); else connection(context, from, to, index);
    group.userData.processEffects = effects; group.userData.hitTargets = hitTargets;
    return group;
}

export function updateProcessPreset(group, seconds, renderer) {
    const time = seconds * 1000;
    for (const effect of group.userData.processEffects || []) {
        if (effect.type === 'pulse') {
            effect.mesh.scale.setScalar(1 + (Math.sin(time / 550) + 1) * 0.5);
            effect.mesh.material.opacity = 0.65 + Math.sin(time / 550) * 0.3;
        } else if (effect.type === 'scan') effect.mesh.material.uniforms.progress.value = ((time / 3200) % 1 + 1) % 1;
        else if (effect.type === 'particles') {
            const uniforms = effect.mesh.material.uniforms;
            uniforms.elapsed.value = seconds;
            uniforms.pointScale.value = (renderer?.domElement?.height || 1) / 2;
            uniforms.pixelRatio.value = renderer?.getPixelRatio?.() || 1;
        }
    }
}

export function region(scene, entity) {
    const T = scene.THREE;
    const [x, height, z] = entity.position;
    const [width, depth] = entity.size;
    const color = scene.colorFor(entity);
    const rise = Math.min(22, Math.max(10, width * 0.12));
    const wallMaterial = new T.ShaderMaterial({
        uniforms: {
            tint: { value: new T.Color(color) },
            progress: { value: 0 },
            rise: { value: rise }
        },
        vertexShader:
            'varying float level; uniform float rise; void main(){level=position.y/rise+0.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader:
            'varying float level; uniform vec3 tint; uniform float progress; void main(){float band=1.0-smoothstep(0.0,0.12,abs(level-progress));float alpha=(1.0-level)*0.12+band*0.18;gl_FragColor=vec4(tint,alpha);}',
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: T.DoubleSide
    });
    const wall = new T.Mesh(new T.BoxGeometry(width, rise, depth), wallMaterial);
    wall.position.set(x, 8 + rise / 2, z);
    scene.add(wall, entity.id);
    scene.effects.push({ type: 'scan', mesh: wall });
    const outlinePoints = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
    ].map(([a, b]) => new T.Vector3(x + (a * width) / 2, 8, z + (b * depth) / 2));
    const outline = new T.LineLoop(
        new T.BufferGeometry().setFromPoints(outlinePoints),
        new T.LineDashedMaterial({
            color,
            dashSize: entity.state === 'maintenance' ? 6 : 1000,
            gapSize: 4,
            transparent: true,
            opacity: 0.7,
            depthTest: false,
            depthWrite: false
        })
    );
    outline.computeLineDistances();
    scene.add(outline, entity.id);
    const corners = [];
    const arm = Math.min(width, depth) * 0.2;
    for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
    ]) {
        const px = x + (a * width) / 2;
        const pz = z + (b * depth) / 2;
        corners.push(
            px - a * arm,
            9,
            pz,
            px,
            9,
            pz,
            px,
            9,
            pz - b * arm,
            px,
            9,
            pz,
            px,
            9,
            pz,
            px,
            9 + rise,
            pz
        );
    }
    const cornerGeometry = new T.BufferGeometry();
    cornerGeometry.setAttribute('position', new T.Float32BufferAttribute(corners, 3));
    scene.add(
        new T.LineSegments(
            cornerGeometry,
            new T.LineBasicMaterial({ color, depthTest: false, depthWrite: false })
        ),
        entity.id
    );
    const area = new T.Mesh(new T.PlaneGeometry(width, depth), scene.material(color, 0.055));
    area.rotation.x = -Math.PI / 2;
    area.position.set(x, 8, z);
    scene.add(area, entity.id);
    scene.hitTargets.push(area);
    const radius = Math.min(11, Math.max(5, width * 0.065));
    const ring = new T.Mesh(
        new T.RingGeometry(radius * 0.78, radius, 48),
        scene.material(color, 0.85)
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, height + 3, z);
    scene.add(ring, entity.id);
    const core = new T.Mesh(
        new T.CylinderGeometry(radius * 0.2, radius * 0.2, 2, 16),
        scene.material(color)
    );
    core.position.set(x, height + 3, z);
    scene.add(core, entity.id);
    scene.hitTargets.push(core);
    if (entity.issue || entity.inspectionState === '发现问题')
        scene.effects.push({ type: 'pulse', mesh: ring });
    if (scene.effect === 'tasks' && entity.taskCount) {
        const flag = new T.Mesh(new T.ConeGeometry(4, 10, 3), scene.material(color));
        flag.position.set(x, height + 16, z);
        flag.rotation.z = Math.PI;
        scene.add(flag, entity.id);
    }
}

export function connection(scene, from, to, index = 0) {
    const T = scene.THREE;
    const a = new T.Vector3(...from.position).add(new T.Vector3(0, 15, 0));
    const b = new T.Vector3(...to.position).add(new T.Vector3(0, 15, 0));
    const mid = a.clone().lerp(b, 0.5);
    mid.y += Math.min(80, a.distanceTo(b) * 0.18);
    const curve = scene.curve || new T.CatmullRomCurve3([a, mid, b]);
    const color = scene.flowColor || (from.issue || to.issue ? '#f6ad55' : '#63b3ed');
    scene.add(
        new T.Mesh(new T.TubeGeometry(curve, 64, 0.65, 6, false), scene.material(color, 0.22))
    );
    const path = curve.getSpacedPoints(64);
    const count = 144;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const spreads = new Float32Array(count * 2);
    const strengths = new Float32Array(count);
    for (let i = 0; i < count; i++) {
        const age = (i % 48) / 48;
        const phase = (((Math.floor(i / 48) / 3 - age * 0.19 + index * 0.09) % 1) + 1) % 1;
        const sample = phase * 64;
        const segment = Math.floor(sample);
        path[segment]
            .clone()
            .lerp(path[segment + 1], sample - segment)
            .toArray(positions, i * 3);
        phases[i] = phase;
        const angle = i * 2.399963;
        const radius = 0.6 + (Math.sin(i * 17.13) * 0.5 + 0.5) * 2.8;
        spreads[i * 2] = Math.cos(angle) * radius;
        spreads[i * 2 + 1] = Math.sin(angle) * radius;
        strengths[i] = 1 - age * 0.78;
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
    geometry.setAttribute('phase', new T.BufferAttribute(phases, 1));
    geometry.setAttribute('spread', new T.BufferAttribute(spreads, 2));
    geometry.setAttribute('strength', new T.BufferAttribute(strengths, 1));
    // 等弧长采样供 GPU 插值，粒子沿业务路径匀速前进，每帧仅更新时间。
    const material = new T.ShaderMaterial({
        uniforms: {
            path: { value: path },
            tint: { value: new T.Color(color) },
            elapsed: { value: 0 },
            duration: { value: Math.max(4.5, Math.min(10, curve.getLength() / 90)) },
            pointScale: { value: scene.renderer.domElement.height / 2 },
            pixelRatio: { value: scene.renderer.getPixelRatio() }
        },
        vertexShader: `
      uniform vec3 path[65];
      uniform float elapsed, duration, pointScale, pixelRatio;
      attribute float phase, strength;
      attribute vec2 spread;
      varying float opacity;
      void main() {
        float progress = fract(phase + elapsed / duration);
        float sampleIndex = progress * 64.0;
        int segment = int(floor(sampleIndex));
        vec3 direction = normalize(path[segment + 1] - path[segment]);
        vec3 side = normalize(cross(direction, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(side, direction);
        vec3 point = mix(path[segment], path[segment + 1], fract(sampleIndex)) + side * spread.x + up * spread.y;
        vec4 viewPosition = modelViewMatrix * vec4(point, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        gl_PointSize = clamp((3.0 + strength * 3.0) * pointScale * projectionMatrix[1][1] / max(1.0, -viewPosition.z), 2.2 * pixelRatio, 8.0 * pixelRatio);
        opacity = strength * smoothstep(0.0, 0.035, progress) * (1.0 - smoothstep(0.96, 1.0, progress));
      }`,
        fragmentShader: `
      uniform vec3 tint;
      varying float opacity;
      void main() {
        float radius = length(gl_PointCoord - 0.5) * 2.0;
        if (radius > 1.0) discard;
        float halo = pow(1.0 - radius, 1.5);
        float core = 1.0 - smoothstep(0.0, 0.38, radius);
        gl_FragColor = vec4(mix(tint, vec3(0.88, 0.97, 1.0), core * 0.65), (halo * 0.65 + core * 0.35) * opacity);
      }`,
        transparent: true,
        blending: T.AdditiveBlending,
        depthTest: false,
        depthWrite: false
    });
    const particles = new T.Points(geometry, material);
    particles.name = `flow-particles-${from.id}-${to.id}`;
    particles.frustumCulled = false;
    scene.add(particles);
    scene.effects.push({ type: 'particles', mesh: particles, start: 0 });
}

