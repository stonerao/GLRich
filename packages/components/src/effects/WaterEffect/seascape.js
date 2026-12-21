// 风向波谱叠加缓慢变化的噪声，保留连续波浪，避免噪声等高线形成丝状高光。
export const seascapeShader = `
    vec3 seascapeNoiseCorner(vec2 cell, vec2 offset) {
        vec2 gradient = waterHash2(dot(cell, vec2(127.1, 311.7))) * 2.0 - 1.0;
        float falloff = max(0.5 - dot(offset, offset), 0.0);
        float cubed = falloff * falloff * falloff;
        float fourth = cubed * falloff;
        float height = dot(gradient, offset);
        return vec3(fourth * gradient - 8.0 * cubed * height * offset,
            fourth * height) * 70.0;
    }

    vec3 seascapeNoiseDxy(vec2 uv) {
        vec2 cell = floor(uv + (uv.x + uv.y) * 0.3660254);
        vec2 first = uv - cell + (cell.x + cell.y) * 0.211324865;
        vec2 stepCorner = first.x > first.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
        return seascapeNoiseCorner(cell, first)
            + seascapeNoiseCorner(cell + stepCorner, first - stepCorner + 0.211324865)
            + seascapeNoiseCorner(cell + 1.0, first - 1.0 + 0.42264973);
    }

    vec3 sampleSeascapeWater(vec2 uv, float animationTime, float phase,
        float pixelFootprint, float choppiness) {
        vec2 drift = vec2(-animationTime * 0.09, animationTime * 0.04);
        vec3 swell = seascapeNoiseDxy(uv * 0.23 + drift + vec2(phase, 0.0));
        vec3 detail = seascapeNoiseDxy(uv * 0.61 - drift * 0.7 + vec2(7.3, phase));
        vec3 result = vec3(0.0);
        float total = 0.0;
        float harmonic = choppiness * 0.055;
        for (int band = 0; band < 24; band++) {
            vec2 random = waterHash2(float(band) * 13.37 + 1.7);
            float frequency = exp2(float(band) * 0.16) * (0.85 + random.x * 0.3);
            float angle = (random.y - 0.5) * 2.7;
            vec2 direction = vec2(cos(angle), sin(angle));
            float modulation = 2.5 + random.x * 1.5;
            float wavePhase = 6.2831853 * (dot(uv, direction) * frequency
                - animationTime * sqrt(frequency)) + random.y * 37.0 + phase
                + swell.z * modulation + detail.z * 1.2;
            vec2 phaseGradient = direction * frequency
                + (swell.xy * (0.23 * modulation) + detail.xy * (0.61 * 1.2)) / 6.2831853;
            float amplitude = pow(frequency, -1.65) * (0.75 + random.y * 0.5);
            float envelope = 0.85 + swell.z * 0.15;
            float height = sin(wavePhase) + harmonic * sin(wavePhase * 2.0);
            vec2 gradient = phaseGradient * (cos(wavePhase) + harmonic * 2.0 * cos(wavePhase * 2.0));
            gradient = gradient * envelope + swell.xy * (0.23 * 0.15 / 6.2831853) * height;
            // 每个频段按像素覆盖范围衰减，保留大波，过滤掠射远景中的细线。
            float resolved = 1.0 - smoothstep(0.12, 0.45, pixelFootprint * frequency);
            result.xy += gradient * amplitude * resolved;
            result.z += height * envelope * amplitude * resolved;
            total += amplitude;
        }
        float noiseResolved = 1.0 - smoothstep(0.12, 0.45, pixelFootprint * 0.61);
        return result / total + vec3(detail.xy * (0.61 / 6.2831853), detail.z) * (0.65 * noiseResolved);
    }
`;
