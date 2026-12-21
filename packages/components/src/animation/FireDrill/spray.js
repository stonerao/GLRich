import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
export function createSpray(source) {
    const geometry = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(1, 1);
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('uv', quad.attributes.uv);
    const count = 360;
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
        seeds.set([(i + 0.5) / count, (i * 0.6180339) % 1, (i * 0.7548777) % 1, (i * 0.5698403) % 1], i * 4);
    }
    geometry.setAttribute('mistSeed', new InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = count;
    const material = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
            nozzle: { value: new Vector3() }, source: { value: source },
            sinceStart: { value: 0 }, sinceStop: { value: -0.14 },
        },
        vertexShader: /* glsl */ `
      attribute vec4 mistSeed;
      uniform vec3 nozzle, source;
      uniform float sinceStart, sinceStop;
      varying vec2 mistUv;
      varying float mistOpacity, mistVariation;

      void main() {
        float flight = mix(0.69, 1.02, mistSeed.y);
        float progress = fract(mistSeed.x + sinceStart / flight);
        float age = progress * flight;
        vec3 axis = normalize(source - nozzle);
        vec3 side = normalize(cross(axis, vec3(0.0, 1.0, 0.0)));
        vec3 up = cross(side, axis);
        float angle = mistSeed.z * 6.28318 + progress * (mistSeed.w - 0.5) * 2.2;
        float radius = (0.012 + 0.38 * progress * progress) * pow(mistSeed.y, 0.8);
        vec3 center = mix(nozzle, source, progress) + (side * cos(angle) + up * sin(angle)) * radius;
        center.y += 0.16 * progress * progress;

        vec4 viewPosition = viewMatrix * vec4(center, 1.0);
        float size = mix(0.096, 0.48, progress) * mix(0.62, 1.38, mistSeed.w);
        viewPosition.xy += position.xy * size * vec2(1.18, 1.0);
        gl_Position = projectionMatrix * viewPosition;
        mistUv = uv * 2.0 - 1.0;
        mistVariation = mistSeed.z;
        float running = step(age, sinceStart) * smoothstep(sinceStop, sinceStop + 0.14, age);
        mistOpacity = running * smoothstep(0.0, 0.06, progress)
          * (1.0 - smoothstep(0.44, 1.0, progress)) * mix(0.09, 0.20, mistSeed.w);
      }
    `,
        fragmentShader: /* glsl */ `
      varying vec2 mistUv;
      varying float mistOpacity, mistVariation;

      void main() {
        vec2 p = mistUv;
        float distanceFromCenter = length(p);
        float variation = 0.79 + 0.21 * sin(5.2 * p.x + 3.1 * p.y + mistVariation * 6.28318);
        float alpha = pow(1.0 - smoothstep(0.0, 1.0, distanceFromCenter), 1.9) * variation * mistOpacity;
        gl_FragColor = vec4(0.85, 0.92, 0.96, alpha);
        #include <colorspace_fragment>
      }
    `,
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = '消防喷雾';
    mesh.position.copy(source);
    mesh.frustumCulled = false;
    mesh.visible = false;
    return {
        mesh,
        update(time, start, end, nozzle) {
            mesh.visible = Boolean(nozzle) || (mesh.visible && time >= end && time < end + 1.02);
            if (!mesh.visible)
                return;
            if (nozzle)
                material.uniforms.nozzle.value.copy(nozzle);
            material.uniforms.sinceStart.value = time - start;
            material.uniforms.sinceStop.value = Math.max(-0.14, time - end);
        },
    };
}
