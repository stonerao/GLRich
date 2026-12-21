import * as THREE from 'three';
import { aluminaSurfaceDefaults } from '../../../catalog/defaults/ModelLoaderSurfaces.js';
import { configureSurfaceShader } from './shaders.js';
import { normalizeSurfaceProfile } from './configuration.js';
export { normalizeBakeTone, normalizeSurfaceProfile, configureModelSurface, validateBakedLightingConfig } from './configuration.js';

export function compileSurfaceProfiles(config) {
    const compile = rules => rules.map(rule => ({ ...aluminaSurfaceDefaults.defaultSurface, ...rule, matcher: new RegExp(rule.match), meshMatcher: rule.meshPattern ? new RegExp(rule.meshPattern) : null }));
    const surfaces = compile(config.rules ?? aluminaSurfaceDefaults.surfaceProfiles);
    const whiteSurfaces = compile(config.whiteBuildingSurfaces ?? aluminaSurfaceDefaults.whiteBuildingSurfaces);
    const whiteNames = new Set(config.whiteBuildingNames ?? aluminaSurfaceDefaults.whiteBuildingNames);
    const matches = (rule, mesh, material) => rule.matcher.test(material.name)
        && (!rule.meshNames || rule.meshNames.includes(mesh.name) || rule.meshNames.includes(mesh.parent?.name))
        && (!rule.meshMatcher || rule.meshMatcher.test(`${mesh.name} ${mesh.parent?.name || ''}`));
    return (mesh, material) => ((whiteNames.has(mesh.name) || whiteNames.has(mesh.parent?.name)) && whiteSurfaces.find(rule => matches(rule, mesh, material)))
        || surfaces.find(rule => matches(rule, mesh, material)) || aluminaSurfaceDefaults.defaultSurface;
}

export function restoreSurfaceShader(material) {
    const profile = material.userData.w3dSurfaceProfile;
    if (profile) configureSurfaceShader(material, profile.surface);
}

export async function applySurfaceProfile(model, value, loadTexture, renderer, isActive = () => true) {
    const config = normalizeSurfaceProfile(value);
    if (!config.enabled) return { materials: 0, meshes: 0 };
    const resolve = compileSurfaceProfiles(config), assignments = [];
    let needsGrass = false;
    model.traverse(mesh => {
        if (!mesh.isMesh) return;
        const originals = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const profiles = originals.map(material => resolve(mesh, material));
        needsGrass ||= profiles.some(profile => profile.surface === 'grass');
        assignments.push({ mesh, originals, profiles, array: Array.isArray(mesh.material) });
    });
    let grassTextures = [];
    if (needsGrass) {
        const { color, normal, roughness } = config.grassTextures;
        if (!color || !normal || !roughness) throw new Error('草地表面需要颜色、法线和粗糙度三个真实资源引用');
        grassTextures = await Promise.all([loadTexture(color, true, 'srgb'), loadTexture(normal, true, 'none'), loadTexture(roughness, true, 'none')]);
    }
    if (!isActive()) throw new Error('工业表面配置已失效');
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    grassTextures.forEach(texture => { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = anisotropy; });
    if (grassTextures[0]) grassTextures[0].colorSpace = THREE.SRGBColorSpace;
    const originalsToDispose = new Set(), cache = new Map();
    for (const { mesh, originals, profiles, array } of assignments) {
        const next = originals.map((original, index) => {
            originalsToDispose.add(original);
            let variants = cache.get(original);
            if (!variants) { variants = new Map(); cache.set(original, variants); }
            const profile = profiles[index];
            if (variants.has(profile)) return variants.get(profile);
            const material = new THREE.MeshStandardMaterial();
            if (original.isMeshStandardMaterial) material.copy(original);
            else {
                for (const key of ['name', 'map', 'alphaMap', 'transparent', 'opacity', 'alphaTest', 'side', 'depthWrite', 'depthTest', 'vertexColors']) if (original[key] !== undefined) material[key] = original[key];
                if (original.color) material.color.copy(original.color);
            }
            material.aoMap = null;
            material.color.multiply(new THREE.Color(profile.color));
            material.roughness = profile.roughness; material.metalness = profile.metalness; material.defines = { STANDARD: '' };
            material.envMapIntensity = profile.envMapIntensity ?? (profile.ground ? 0.22 : 0.4);
            material.emissive.set(0x000000); material.emissiveMap = null; material.normalScale.set(0.55, 0.55);
            if (material.normalMap && material.normalMap.source === material.map?.source) material.normalMap = null;
            if (profile.surface === 'grass') {
                [material.map, material.normalMap, material.roughnessMap] = grassTextures;
                material.normalScale.set(0.18, -0.18); material.bumpMap = null;
            }
            if (/栏杆|围栏|围墙|铁丝网|网网/.test(material.name) && material.transparent) { material.alphaTest = 0.45; material.transparent = false; material.depthWrite = true; }
            for (const texture of [material.map, material.normalMap, material.bumpMap]) if (texture) { texture.anisotropy = anisotropy; if (texture.image) texture.needsUpdate = true; }
            material.userData.w3dSurfaceProfile = { surface: profile.surface || null, bakeTone: profile.bakeTone || {} };
            configureSurfaceShader(material, profile.surface);
            variants.set(profile, material);
            return material;
        });
        mesh.material = array ? next : next[0];
        mesh.castShadow = false; mesh.receiveShadow = false;
    }
    originalsToDispose.forEach(material => material.dispose());
    return { materials: [...cache.values()].reduce((count, variants) => count + variants.size, 0), meshes: assignments.length };
}
