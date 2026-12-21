import { DataTexture, LinearFilter, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';

function solidTexture(red, green, blue) {
    const texture = new DataTexture(new Uint8Array([red, green, blue, 255]), 1, 1);
    texture.needsUpdate = true;
    return texture;
}

export async function loadStationTextures(signal, embedded = undefined) {
    const loader = new TextureLoader();
    const entries = embedded?.atlases ?? [];
    const images = {
        stoneColor: solidTexture(185, 185, 185),
        stoneNormal: solidTexture(128, 128, 255),
        stoneRoughness: solidTexture(150, 150, 150),
        wallColor: solidTexture(225, 225, 225),
        wallNormal: solidTexture(128, 128, 255),
    };
    const sources = [...entries.map(atlas => atlas.texture ?? atlas.url), ...Object.values(images)];
    if (embedded?.sunrise) sources.push(embedded.sunrise);
    const results = await Promise.allSettled(sources.map(source => typeof source === 'string' ? loader.loadAsync(source) : source));
    const allTextures = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    const dispose = () => allTextures.forEach(texture => texture.dispose());
    if (signal?.aborted || allTextures.length !== sources.length) {
        dispose();
        signal?.throwIfAborted();
        throw new Error('车站光照或材质贴图加载失败');
    }
    for (const texture of Object.values(images)) {
        texture.wrapS = texture.wrapT = RepeatWrapping;
        texture.anisotropy = 8;
    }
    images.stoneColor.colorSpace = images.wallColor.colorSpace = SRGBColorSpace;
    const sunrise = embedded?.sunrise ? allTextures.at(-1) : null;
    if (sunrise) {
        sunrise.generateMipmaps = false;
        sunrise.minFilter = LinearFilter;
    }
    return {
        lighting: createBakedLighting(entries.map((entry, index) => {
            const texture = allTextures[index];
            texture.colorSpace = SRGBColorSpace;
            texture.anisotropy = 8;
            return { entry, texture };
        }), sunrise),
        stone: { color: images.stoneColor, normal: images.stoneNormal, roughness: images.stoneRoughness },
        wall: { color: images.wallColor, normal: images.wallNormal },
        dispose,
    };
}

const glsl = value => value.toFixed(7);

function createBakedLighting(atlasesWithTextures, sunrise) {
    const maps = atlasesWithTextures.filter(({ entry }) => entry.surface !== 'ceiling');
    const roof = atlasesWithTextures.find(({ entry }) => entry.surface === 'ceiling');
    const enabled = { value: true };
    const chartCode = maps.map(({ entry }, index) => {
        const [left, start, right, end] = entry.bounds;
        const [low, high] = entry.elevation;
        const sharedEdge = (value, side) => maps.some(({ entry: other }) =>
            other !== entry && other.elevation[0] === low && other.bounds[side] === value);
        const startMask = sharedEdge(start, 3) ? 'step(0.0, chartUv.y)' : 'smoothstep(0.0, 0.008, chartUv.y)';
        const endMask = sharedEdge(end, 1) ? '(1.0 - step(1.0, chartUv.y))' : 'smoothstep(0.0, 0.008, 1.0 - chartUv.y)';
        return `
            if (height >= ${glsl(low)} && height <= ${glsl(high)}) {
                vec2 chartUv = (floorMeters - vec2(${glsl(left)}, ${glsl(start)}))
                    / vec2(${glsl(right - left)}, ${glsl(end - start)});
                float weight = smoothstep(0.0, 0.013, min(chartUv.x, 1.0 - chartUv.x)) * ${startMask} * ${endMask};
                if (weight > 0.0) {
                    chartUv = clamp(chartUv, 0.0, 1.0) * ${glsl(1 - 2 * entry.inset)} + ${glsl(entry.inset)};
                    return vec4(texture2D(stationBake${index}, chartUv).rgb * ${glsl(entry.scale)}, weight);
                }
            }`;
    }).join('\n');
    return {
        sunrise,
        setEnabled(value) { enabled.value = value; },
        applyCeiling(ceiling) {
            if (!roof) return () => {};
            return applyCeilingLighting(ceiling, roof, enabled);
        },
        apply(shader) {
            shader.uniforms.stationDaylightBake = enabled;
            for (const [index, { texture }] of maps.entries()) shader.uniforms['stationBake' + index] = { value: texture };
            shader.fragmentShader = `
                uniform bool stationDaylightBake;
                ${maps.map((_, index) => 'uniform sampler2D stationBake' + index + ';').join('\n')}
                vec4 stationFloorLighting(float height, vec2 floorMeters) {
                    ${chartCode}
                    return vec4(0.0);
                }
            ` + shader.fragmentShader.replace('vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;', `
                vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
                if (stationDaylightBake) {
                    vec4 bakedFloor = stationFloorLighting(stationPosition.y, stationPosition.xz);
                    totalDiffuse = mix(totalDiffuse, bakedFloor.rgb * material.diffuseContribution,
                        bakedFloor.a * smoothstep(0.91, 0.985, stationUp) * 0.81);
                }
            `);
        },
    };
}

function applyCeilingLighting(ceiling, { entry, texture }, enabled) {
    const [x0, z0, x1, z1] = entry.bounds;
    const materials = new Map(), changes = [];
    ceiling.traverse(mesh => {
        if (!mesh.isMesh || !mesh.material?.isMeshStandardMaterial
            || !/^(铝格栅(?:渲染面)?|吊顶曲面饰带)\//.test(mesh.name)) return;
        const original = mesh.material;
        let baked = materials.get(original);
        if (!baked) {
            baked = original.clone();
            baked.customProgramCacheKey = () => original.customProgramCacheKey() + ':station-ceiling-baked';
            baked.onBeforeCompile = (shader, renderer) => {
                original.onBeforeCompile(shader, renderer);
                shader.uniforms.stationRoofBake = { value: texture };
                shader.uniforms.stationDaylightBake = enabled;
                shader.vertexShader = `
                    varying vec2 stationRoofUV;
                    varying float stationRoofDown;
                ` + shader.vertexShader.replace('#include <begin_vertex>', `
                    #include <begin_vertex>
                    vec4 roofPosition = vec4(transformed, 1.0);
                    vec3 roofNormal = objectNormal;
                    #ifdef USE_INSTANCING
                        roofPosition = instanceMatrix * roofPosition;
                        roofNormal = mat3(instanceMatrix) * roofNormal;
                    #endif
                    roofNormal = normalize(mat3(modelMatrix) * roofNormal);
                    vec2 roofMeters = (modelMatrix * roofPosition).xz;
                    stationRoofDown = -roofNormal.y;
                    stationRoofUV = (roofMeters - vec2(${glsl(x0)}, ${glsl(z0)})) / vec2(${glsl(x1 - x0)}, ${glsl(z1 - z0)});
                `);
                shader.fragmentShader = `
                    varying vec2 stationRoofUV;
                    varying float stationRoofDown;
                    uniform sampler2D stationRoofBake;
                    uniform bool stationDaylightBake;
                ` + shader.fragmentShader.replace('vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;', `
                    vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
                    if (stationDaylightBake) {
                        float edge = min(min(stationRoofUV.x, 1.0 - stationRoofUV.x), min(stationRoofUV.y, 1.0 - stationRoofUV.y));
                        vec2 uv = stationRoofUV * ${glsl(1 - 2 * entry.inset)} + ${glsl(entry.inset)};
                        vec3 bakedRoof = texture2D(stationRoofBake, uv).rgb * ${glsl(entry.scale)};
                        float strength = smoothstep(0.0, 0.008, edge) * smoothstep(0.88, 0.97, stationRoofDown) * 0.56;
                        totalDiffuse = mix(totalDiffuse, bakedRoof * material.diffuseContribution, strength);
                    }
                `);
            };
            materials.set(original, baked);
        }
        mesh.material = baked;
        changes.push({ mesh, original, baked });
    });
    return () => {
        for (const { mesh, original, baked } of changes) if (mesh.material === baked) mesh.material = original;
        for (const material of materials.values()) material.dispose();
    };
}
