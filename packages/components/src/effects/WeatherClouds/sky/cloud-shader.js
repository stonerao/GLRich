export const cloudVertexShader = /* glsl */`
    varying vec2 cloudUv;
    void main() {
        cloudUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

export const cloudFragmentShader = /* glsl */`
    uniform float time;
    uniform sampler3D cloudNoise;
    uniform vec3 sunDirection;
    varying vec2 cloudUv;

    float cloudDensity(vec3 point, float coverage, float lod) {
        float height = (point.y - 1.8) / 1.3;
        if (height <= 0.0 || height >= 1.0) return 0.0;
        vec3 domain = vec3(point.x * 0.3, height * 0.4 + time * 0.00065, point.z * 0.3);
        vec4 shape = textureLod(cloudNoise, domain, lod);
        float billows = shape.r * 0.65 + shape.g * 0.35;
        float detailFade = 1.0 - smoothstep(0.5, 2.5, lod);
        float wisps = textureLod(cloudNoise, domain * 2.03 + vec3(0.17), lod + 0.5).b;
        float erosion = ((1.0 - shape.b) * 0.09 + (1.0 - shape.a) * 0.06
            + (1.0 - wisps) * 0.045) * detailFade;
        float threshold = 0.55 + (0.5 - coverage) * 0.28 + height * height * 0.07;
        float profile = smoothstep(0.0, 0.12, height) * (1.0 - smoothstep(0.7, 1.0, height));
        return smoothstep(threshold, threshold + 0.06, billows - erosion) * profile;
    }

    void main() {
        // 把更多纹理像素分配给低仰角，保留厂区总览中地平线附近的云形。
        float elevation = pow(cloudUv.y, 2.5);
        float azimuth = (cloudUv.x - 0.5) * 6.28318530718;
        float horizontal = sqrt(max(1.0 - elevation * elevation, 0.0));
        vec3 direction = vec3(cos(azimuth) * horizontal, elevation, sin(azimuth) * horizontal);
        vec2 projected = direction.xz / (elevation + 0.18);
        vec2 wind = time * vec2(0.008, 0.0025);
        vec2 footprint = fwidth(projected * 2.45 * 0.3) * 64.0;
        float lod = clamp(log2(max(length(footprint), 1.0)), 0.0, 4.0);
        if (elevation <= 0.025) {
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
        vec2 coverageUv = (projected * 2.45 - wind) * 0.035;
        float coverage = textureLod(cloudNoise, vec3(coverageUv.x, 0.62, coverageUv.y), lod).r;
        vec3 scattered = vec3(0.0);
        float transmission = 1.0;
        float stepLength = 1.3 / (64.0 * max(elevation, 0.2));
        float sunAlignment = max(dot(direction, sunDirection), 0.0);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        for (int i = 0; i < 64; i++) {
            if (transmission < 0.01) break;
            float height = (float(i) + jitter) / 64.0;
            vec3 point = vec3(projected.x * (1.8 + height * 1.3) - wind.x,
                1.8 + height * 1.3, projected.y * (1.8 + height * 1.3) - wind.y);
            float density = cloudDensity(point, coverage, lod);
            if (density < 0.001) continue;
            float sunDensity = cloudDensity(point + sunDirection * 0.16, coverage, lod) * 0.5
                + cloudDensity(point + sunDirection * 0.4, coverage, lod) * 0.7
                + cloudDensity(point + sunDirection * 0.8, coverage, lod);
            float sunTransmission = exp(-sunDensity * 2.0);
            vec3 ambient = vec3(0.38, 0.48, 0.65) * (0.65 + height * 0.35);
            vec3 sunlight = vec3(1.65, 1.59, 1.48) * (0.2 + sunTransmission * 0.7);
            float silver = pow(sunAlignment, 12.0) * exp(-density * 2.0) * 0.3;
            float opacity = 1.0 - exp(-density * stepLength * 9.0);
            scattered += transmission * opacity * (ambient + sunlight + silver);
            transmission *= 1.0 - opacity;
        }
        vec2 upperUv = projected * vec2(0.07, 0.19) - wind * 0.045;
        vec4 upper = textureLod(cloudNoise, vec3(upperUv.x, 0.71 + time * 0.0002, upperUv.y), lod);
        float veil = smoothstep(0.61, 0.79, upper.r + upper.b * 0.13) * 0.18;
        scattered += transmission * veil * vec3(1.05, 1.13, 1.25);
        transmission *= 1.0 - veil;
        float horizonFade = smoothstep(0.025, 0.12, elevation);
        gl_FragColor = vec4(scattered * horizonFade, mix(1.0, transmission, horizonFade));
    }
`;
