import { Vector2, Vector3 } from 'three';

export function windowScatteringUniforms(config, mask, worldToModel) {
    const { origin, spacing, width, bottom, height, wall, count, tile, distance, direction, intensity = 1 } = config;
    return {
        uW3DWindowMask: { value: mask },
        uW3DWindowWorldToModel: { value: worldToModel },
        uW3DWindowSun: { value: new Vector3(...direction).normalize() },
        uW3DWindowOrigin: { value: new Vector3(origin, bottom, wall) },
        uW3DWindowSize: { value: new Vector2(width, height) },
        uW3DWindowLayout: { value: new Vector3(spacing, count, tile) },
        uW3DWindowDistance: { value: distance },
        uW3DWindowStrength: { value: intensity },
    };
}

const fragment = /* glsl */ `
    uniform sampler2D uW3DWindowMask;
    uniform mat4 uW3DWindowWorldToModel;
    uniform vec3 uW3DWindowSun;
    uniform vec3 uW3DWindowOrigin;
    uniform vec2 uW3DWindowSize;
    uniform vec3 uW3DWindowLayout;
    uniform float uW3DWindowDistance;
    uniform float uW3DWindowStrength;
    varying vec3 vW3DWindowWorldPosition;

    vec3 w3dWindowAperture(vec3 position) {
        vec3 local = (uW3DWindowWorldToModel * vec4(position, 1.0)).xyz - uW3DWindowOrigin;
        float travel = local.z / uW3DWindowSun.z;
        return vec3(local.xy - uW3DWindowSun.xy * travel, travel);
    }

    float w3dWindowDensity(vec3 point) {
        float spacing = uW3DWindowLayout.x;
        float count = uW3DWindowLayout.y;
        float tile = uW3DWindowLayout.z;
        float windowIndex = floor(point.x / spacing + 0.5);
        vec2 uv = vec2((point.x - windowIndex * spacing) / uW3DWindowSize.x + 0.5, point.y / uW3DWindowSize.y);
        vec2 edge = min(uv, 1.0 - uv);
        if (min(edge.x, edge.y) <= 0.0 || windowIndex < 0.0 || windowIndex >= count) return 0.0;
        float maskX = (windowIndex * tile + uv.x * (tile - 1.0) + 0.5) / (count * tile);
        float limit = texture2D(uW3DWindowMask, vec2(maskX, uv.y)).r * uW3DWindowDistance;
        return smoothstep(0.0, 0.065, edge.x) * smoothstep(0.0, 0.05, edge.y)
            * smoothstep(-0.18, 0.32, limit - point.z)
            * (1.0 - smoothstep(uW3DWindowDistance * 0.52, uW3DWindowDistance, point.z));
    }

    vec3 w3dWindowScattering() {
        vec3 eye = w3dWindowAperture(cameraPosition);
        vec3 surface = w3dWindowAperture(vW3DWindowWorldPosition);
        vec3 ray = surface - eye;
        vec3 divisor = mix(vec3(0.000001), ray, greaterThan(abs(ray), vec3(0.000001)));
        float halfWidth = uW3DWindowSize.x * 0.5;
        float lastWindow = uW3DWindowLayout.x * (uW3DWindowLayout.y - 1.0);
        vec3 enter = (vec3(-halfWidth, 0.0, 0.0) - eye) / divisor;
        vec3 leave = (vec3(lastWindow + halfWidth, uW3DWindowSize.y, uW3DWindowDistance) - eye) / divisor;
        vec3 first = min(enter, leave);
        vec3 last = max(enter, leave);
        float start = max(0.0, max(first.x, max(first.y, first.z)));
        // 表面深度是积分终点，柜体、立柱等前景几何会自然遮住身后的散射光。
        float end = min(1.0, min(last.x, min(last.y, last.z)));
        if (end <= start) return vec3(0.0);

        const int samples = 18;
        float stride = (end - start) / float(samples);
        float density = 0.0;
        for (int i = 0; i < samples; ++i) density += w3dWindowDensity(eye + ray * (start + (float(i) + 0.5) * stride));

        float lengthInLight = density * stride * distance(vW3DWindowWorldPosition, cameraPosition);
        vec3 directionInModel = normalize((uW3DWindowWorldToModel * vec4(cameraPosition - vW3DWindowWorldPosition, 0.0)).xyz);
        float facing = mix(0.58, 1.0, smoothstep(0.0, 0.85, dot(directionInModel, uW3DWindowSun)));
        return vec3(0.92, 0.70, 0.48) * (1.0 - exp(-lengthInLight * 0.084)) * facing * uW3DWindowStrength;
    }
`;

export function applyWindowScattering(shader, uniforms) {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vW3DWindowWorldPosition;\n${shader.vertexShader}`.replace('#include <worldpos_vertex>', `
        #include <worldpos_vertex>
        vec4 windowPosition = vec4(transformed, 1.0);
        #ifdef USE_BATCHING
            windowPosition = batchingMatrix * windowPosition;
        #endif
        #ifdef USE_INSTANCING
            windowPosition = instanceMatrix * windowPosition;
        #endif
        vW3DWindowWorldPosition = (modelMatrix * windowPosition).xyz;
    `);
    shader.fragmentShader = `${fragment}\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
        outgoingLight += w3dWindowScattering();
        #include <opaque_fragment>
    `);
}
