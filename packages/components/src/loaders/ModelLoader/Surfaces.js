import * as THREE from 'three';
import { surfaceShaders } from './surfaceShaders.js';

export async function applySurfaceEffects(model, effects, loadTexture) {
    for (const effect of effects || []) {
        const texture = effect.config.texture ? await loadTexture(effect.config.texture) : null;
        const preset = surfaceShaders[texture ? effect.type : 'glass'];
        if (!preset) continue;
        model.traverse(mesh => {
            if (!mesh.isMesh) return;
            let target = mesh;
            while (target && target.name !== effect.name && !target.name.startsWith(`${effect.name}_`)) target = target.parent;
            if (!target) return;
            for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
                const previous = material.onBeforeCompile;
                const cacheKey = material.customProgramCacheKey;
                material.onBeforeCompile = (shader, renderer) => {
                    previous.call(material, shader, renderer);
                    Object.assign(shader.uniforms, {
                        uGrassColor: { value: new THREE.Color(effect.config.color) },
                        uGrassTextureColor: { value: new THREE.Color(effect.config.textureColor) },
                        uGrassTexture: { value: texture }, uGrassScale: { value: effect.config.scale }
                    });
                    shader.vertexShader = `varying vec2 vModelSurfaceUv;\n${shader.vertexShader}`.replace('void main() {', 'void main() {\nvModelSurfaceUv = uv;');
                    shader.fragmentShader = `varying vec2 vModelSurfaceUv;\n${preset.before}\n${preset.functions}\n${shader.fragmentShader}`;
                    const marker = shader.fragmentShader.includes('#ifdef USE_LIGHTMAP\nvec3 bakeCol') ? '#ifdef USE_LIGHTMAP\nvec3 bakeCol' : '#include <opaque_fragment>';
                    shader.fragmentShader = shader.fragmentShader.replace(marker, `${preset.after.replaceAll('vUv1', 'vModelSurfaceUv')}\n${marker}`);
                };
                material.customProgramCacheKey = () => `${cacheKey.call(material)}|surface:${JSON.stringify(effect)}`;
                material.needsUpdate = true;
            }
        });
    }
}
