import { applyWindowScattering } from './WindowScattering.js';

export function readDualAtlasSlots(meshes) {
    const ids = new Set();
    const slots = [];
    for (const mesh of meshes) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        if (!materials.some(material => material.userData?.yiwu_bake_atlas)) continue;
        for (const material of materials) {
            const id = material.userData?.yiwu_bake_atlas;
            if (!id) continue;
            if (!material.isMeshStandardMaterial || !mesh.geometry.hasAttribute('uv1')) {
                throw new Error(`烘焙材质缺少 PBR 或 UV2 数据：${mesh.name}`);
            }
            ids.add(id);
        }
        slots.push({ mesh, materials });
    }
    if (!ids.size) throw new Error('模型缺少烘焙图集引用');
    return { slots, ids };
}

export async function prepareDualAtlas(meshes, config, loadTexture, fetchResource) {
    const { manifestUrl, diffuseUrl, radianceUrl } = config;
    const { slots, ids } = readDualAtlasSlots(meshes);
    const response = await fetchResource(manifestUrl);
    if (!response.ok) throw new Error(`漫反射图集清单加载失败 (${response.status})`);
    const scales = await response.json();
    const revision = typeof scales._revision === 'string' ? '?v=' + encodeURIComponent(scales._revision) : '';
    const atlasPath = (directory, id) => `${directory.replace(/\/$/, '')}/${encodeURIComponent(id)}.jpg${revision}`;
    for (const id of ids) {
        if (!Number.isFinite(scales[id]) || scales[id] <= 0) throw new Error(`图集 ${id} 缺少有效的漫反射系数`);
    }
    const atlas = new Map(await Promise.all([...ids].map(async id => {
        const [diffuse, radiance] = await Promise.all([
            loadTexture(atlasPath(diffuseUrl, id)),
            loadTexture(atlasPath(radianceUrl, id)),
        ]);
        return [id, { diffuse, radiance, scale: scales[id] }];
    })));
    return { slots, atlas };
}

// 站房的两套图集有数十张大图。材质替换前分批上传，避免首次绘制同步处理整套纹理。
export async function uploadDualAtlas(renderer, atlas, current) {
    let started = performance.now();
    for (const { diffuse, radiance } of atlas.values()) {
        for (const texture of [diffuse, radiance]) {
            if (!current()) return;
            renderer.initTexture(texture);
            if (performance.now() - started >= 8) {
                await (globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0)));
                started = performance.now();
            }
        }
    }
}

export function createDualAtlasMaterial(original, atlas, intensity, windowScattering = null) {
    const material = original.clone();
    material.lightMap = atlas.diffuse;
    material.lightMapIntensity = 0;
    const customProgramCacheKey = material.customProgramCacheKey();
    material.onBeforeCompile = shader => {
        shader.uniforms.uW3DBakeRadiance = { value: atlas.radiance };
        shader.uniforms.uW3DBakeScale = { value: atlas.scale * 0.65 };
        shader.uniforms.uW3DBakeMix = { value: intensity };
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <lightmap_pars_fragment>', `#include <lightmap_pars_fragment>
uniform sampler2D uW3DBakeRadiance;
uniform float uW3DBakeScale;
uniform float uW3DBakeMix;`)
            .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += texture2D(uW3DBakeRadiance, vLightMapUv).rgb * uW3DBakeMix;`)
            .replace('#include <aomap_fragment>', `#include <aomap_fragment>
// 图集包含直接和间接漫反射，保留实时镜面反射。
vec3 bakedDiffuse = material.diffuseContribution * (texture2D(lightMap, vLightMapUv).rgb * uW3DBakeScale + 0.07) * max(1.0, uW3DBakeMix);
#ifdef USE_AOMAP
    bakedDiffuse *= ambientOcclusion;
#endif
reflectedLight.indirectDiffuse = mix(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, bakedDiffuse, clamp(uW3DBakeMix, 0.0, 1.0));
reflectedLight.directDiffuse = vec3(0.0);`);
        if (windowScattering && !material.transparent) applyWindowScattering(shader, windowScattering);
    };
    material.customProgramCacheKey = () => `${customProgramCacheKey}|w3d-dual-atlas${windowScattering && !material.transparent ? '|window-scattering' : ''}`;
    return material;
}
