const grassFunctions = /* glsl */`
    float grassHash(vec2 p) {
        vec3 h = fract(vec3(p.xyx) * 0.1031);
        h += dot(h, h.yzx + 33.33);
        return fract((h.x + h.y) * h.z);
    }

    float grassNoise(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        return mix(
            mix(grassHash(cell), grassHash(cell + vec2(1.0, 0.0)), u.x),
            mix(grassHash(cell + vec2(0.0, 1.0)), grassHash(cell + 1.0), u.x),
            u.y
        );
    }

    float filteredGrassNoise(vec2 p) {
        float footprint = max(length(dFdx(p)), length(dFdy(p)));
        return mix(grassNoise(p), 0.5, smoothstep(0.25, 0.85, footprint));
    }

    vec2 grassOffset(vec2 cell) {
        return vec2(grassHash(cell), grassHash(cell + vec2(47.2, 13.9)));
    }

    vec4 sampleGrass(sampler2D source, vec2 uv0, vec2 uv1, vec2 uv2,
        vec3 weights, vec2 dx, vec2 dy) {
        return textureGrad(source, uv0, dx, dy) * weights.x
            + textureGrad(source, uv1, dx, dy) * weights.y
            + textureGrad(source, uv2, dx, dy) * weights.z;
    }
`;

export function applyGrassShader(shader) {
    shader.vertexShader = `varying vec3 vGroundPosition;\n${shader.vertexShader}`.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vGroundPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vNormalMapUv = vGroundPosition.xz / 7.0;`
    );
    shader.fragmentShader = `varying vec3 vGroundPosition;\n${grassFunctions}${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */`
        vec2 grassPosition = vGroundPosition.xz;
        vec2 grassWarp = vec2(
            filteredGrassNoise(grassPosition * 0.035 + vec2(17.3, 9.2)),
            filteredGrassNoise(grassPosition * 0.035 + vec2(-41.8, 27.6))
        ) - 0.5;
        vec2 grassDomain = grassPosition + grassWarp * 14.0;
        float grassMacro = filteredGrassNoise(grassDomain * 0.018);
        mat2 grassRotation = mat2(0.8, -0.6, 0.6, 0.8);
        float grassPatch = filteredGrassNoise(grassRotation * grassDomain * 0.21 + 31.7);
        float grassBlend = grassMacro * 0.65 + grassPatch * 0.35;

        vec2 grassUv = grassPosition / 7.0;
        vec2 grassDx = dFdx(grassUv);
        vec2 grassDy = dFdy(grassUv);
        vec2 grassSkew = vec2(grassUv.x - grassUv.y * 0.57735027, grassUv.y * 1.15470054);
        vec2 grassCell = floor(grassSkew);
        vec2 grassFraction = fract(grassSkew);
        vec2 grassCell0;
        vec2 grassCell1;
        vec2 grassCell2;
        vec3 grassWeights;
        if (grassFraction.x + grassFraction.y < 1.0) {
            grassCell0 = grassCell;
            grassCell1 = grassCell + vec2(1.0, 0.0);
            grassCell2 = grassCell + vec2(0.0, 1.0);
            grassWeights = vec3(1.0 - grassFraction.x - grassFraction.y, grassFraction);
        } else {
            grassCell0 = grassCell + 1.0;
            grassCell1 = grassCell + vec2(0.0, 1.0);
            grassCell2 = grassCell + vec2(1.0, 0.0);
            grassWeights = vec3(grassFraction.x + grassFraction.y - 1.0, 1.0 - grassFraction);
        }
        grassWeights = grassWeights * grassWeights * grassWeights;
        grassWeights /= dot(grassWeights, vec3(1.0));
        vec2 grassUv0 = grassUv + grassOffset(grassCell0);
        vec2 grassUv1 = grassUv + grassOffset(grassCell1);
        vec2 grassUv2 = grassUv + grassOffset(grassCell2);
        vec3 grassColor = sampleGrass(map, grassUv0, grassUv1, grassUv2,
            grassWeights, grassDx, grassDy).rgb;
        vec3 grassMean = vec3(0.059, 0.108, 0.022);
        grassColor = max(vec3(0.0), grassMean
            + (grassColor - grassMean) * inversesqrt(dot(grassWeights, grassWeights)));
        diffuseColor.rgb *= grassColor * mix(vec3(0.92, 0.94, 0.88), vec3(1.08, 1.06, 1.02), grassBlend);
        `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        /* glsl */`
        float roughnessFactor = roughness * sampleGrass(roughnessMap, grassUv0, grassUv1, grassUv2,
            grassWeights, grassDx, grassDy).g;
        `
    );
    // 三张贴图共用随机偏移和混合权重；显式梯度避免采样偏移边界导致 mip 模糊。
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        /* glsl */`
        vec3 grassNormal = sampleGrass(normalMap, grassUv0, grassUv1, grassUv2,
            grassWeights, grassDx, grassDy).xyz * 2.0 - 1.0;
        grassNormal.xy *= normalScale;
        normal = normalize(tbn * grassNormal);
        `
    );
}
