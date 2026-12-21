// 双相平流与梯度法线参考用户提供的 Where the River Goes（@P_Malin），哈希沿用原作标注的 Dave Hoskins 思路。
export const flowShader = `
    vec2 waterHash2(float seed) {
        vec3 p = fract(vec3(seed) * vec3(0.1031, 0.1030, 0.0973));
        p += dot(p, p.yzx + 19.19);
        return fract((p.xx + p.yz) * p.zy);
    }

    vec3 waterNoiseDxy(vec2 uv) {
        vec2 cell = floor(uv);
        vec2 f = fract(uv);
        float seed = cell.x + cell.y * 57.0;
        vec4 seeds = seed + vec4(0.0, 1.0, 57.0, 58.0);
        vec4 hx = fract(seeds * 4.438975);
        vec4 hy = fract(seeds * 3.972973);
        vec4 h = hy * (hx + 19.19) + hx * (hy + 19.19);
        vec4 corners = fract((hx + h) * (hy + h));
        vec2 blend = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        vec2 derivative = 30.0 * f * f * (f - 1.0) * (f - 1.0);
        float crossTerm = corners.x - corners.y - corners.z + corners.w;
        float value = corners.x + (corners.y - corners.x) * blend.x
            + (corners.z - corners.x) * blend.y + crossTerm * blend.x * blend.y;
        return vec3(
            (corners.y - corners.x + crossTerm * blend.y) * derivative.x,
            (corners.z - corners.x + crossTerm * blend.x) * derivative.y,
            value
        );
    }

    vec3 waterFbmDxy(vec2 uv, vec2 flow, float detailFade) {
        vec3 result = vec3(0.0);
        float amplitude = 1.0;
        float total = 0.0;
        mat2 rotation = mat2(0.8, -0.6, 0.6, 0.8);
        mat2 orientation = mat2(1.0);
        for (int octave = 0; octave < 3; octave++) {
            uv -= flow;
            flow *= -0.75;
            vec3 field = waterNoiseDxy(uv);
            float weight = amplitude * (octave == 0 ? 1.0 : detailFade);
            result.xy += (field.xy * orientation) * weight;
            result.z += field.z * weight;
            total += weight;
            uv += field.xy * 0.22;
            uv = rotation * uv * 2.03 + vec2(8.7, 3.5);
            orientation = rotation * orientation;
            amplitude *= 0.64;
        }
        return result / total;
    }

    vec3 sampleFlowingWater(vec2 uv, vec2 flow, float animationTime, float detailFade) {
        vec2 progress = fract(animationTime + vec2(0.0, 0.5));
        vec2 cycle = floor(animationTime + vec2(0.0, 0.5));
        vec3 first = waterFbmDxy(uv + waterHash2(cycle.x) * 2.0,
            flow * (progress.x - 0.5), detailFade);
        vec3 second = waterFbmDxy(uv + waterHash2(cycle.y) * 2.0,
            flow * (progress.y - 0.5), detailFade);
        float weight = smoothstep(0.0, 1.0, abs(progress.x - 0.5) * 2.0);
        return mix(first, second, weight);
    }

    vec3 travelingWaterRipples(vec2 uv, float distance, float phase, float detailFade) {
        vec3 angles = 6.2831853 * (vec3(
            uv.x,
            dot(uv, vec2(0.78, 0.63)) * 1.73,
            dot(uv, vec2(0.92, -0.39)) * 3.11
        ) - distance * vec3(1.0, 1.29, 1.76)) + phase;
        vec3 slopes = cos(angles) * vec3(0.6, 0.28, 0.12 * detailFade);
        vec2 gradient = vec2(slopes.x, 0.0)
            + vec2(0.78, 0.63) * slopes.y
            + vec2(0.92, -0.39) * slopes.z;
        float height = dot(sin(angles), vec3(0.55, 0.3, 0.15 * detailFade));
        return vec3(gradient, height);
    }
`;
