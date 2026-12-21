import { applyToneBakeShader } from './surfaceProfile/bake.js';

const BAKE_PATCH_KEY = '__w3dBakePatched';
const BAKE_SHADER_KEY = '__w3dBakeShader';
const BAKE_INTENSITY_KEY = '__w3dBakeIntensity';
const BAKE_EXPONENT_KEY = '__w3dBakeExponent';
const BAKE_CACHE_KEY = 'w3d-bake-v3';

function ensureBakeUserData(material) {
    if (!material.userData) {
        material.userData = {};
    }
    return material.userData;
}

function updateBakeUniform(material) {
    const shader = material?.userData?.[BAKE_SHADER_KEY];
    if (shader?.uniforms?.uBakeIntensity) {
        shader.uniforms.uBakeIntensity.value = material.userData[BAKE_INTENSITY_KEY] ?? 1.0;
        shader.uniforms.uBakeExponent.value = material.userData[BAKE_EXPONENT_KEY] ?? 1.0;
    }
}

function patchBakeShader(material) {
    const userData = ensureBakeUserData(material);
    if (userData[BAKE_PATCH_KEY]) {
        updateBakeUniform(material);
        return;
    }

    const previousOnBeforeCompile = material.onBeforeCompile;
    const previousCustomProgramCacheKey = material.customProgramCacheKey;

    material.onBeforeCompile = (shader, renderer) => {
        if (typeof previousOnBeforeCompile === 'function') {
            previousOnBeforeCompile.call(material, shader, renderer);
        }

        shader.uniforms.uBakeIntensity = {
            value: material.userData[BAKE_INTENSITY_KEY] ?? 1.0
        };
        shader.uniforms.uBakeExponent = { value: material.userData[BAKE_EXPONENT_KEY] ?? 1.0 };
        material.userData[BAKE_SHADER_KEY] = shader;
        // Basic 材质只有贴图提供间接颜色，强度归零会让后续乘算始终为黑色。
        if (material.isMeshBasicMaterial) {
            shader.fragmentShader = shader.fragmentShader.replace(
                'reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;',
                'reflectedLight.indirectDiffuse += vec3( 1.0 );'
            );
        }

        if (!shader.fragmentShader.includes('uniform float uBakeIntensity;')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <lightmap_pars_fragment>',
                `#include <lightmap_pars_fragment>
uniform float uBakeIntensity;
uniform float uBakeExponent;`
            );
        }

        if (!shader.fragmentShader.includes('outgoingLight *= bakeCol;')) {
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <opaque_fragment>',
                `#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif

#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif

#ifdef USE_LIGHTMAP
vec3 bakeCol = pow( texture2D( lightMap, vLightMapUv ).rgb, vec3( uBakeExponent ) ) * uBakeIntensity;
outgoingLight *= bakeCol;
#endif

gl_FragColor = vec4( outgoingLight, diffuseColor.a );`
            );
        }
    };

    material.customProgramCacheKey = function customProgramCacheKey() {
        const previous = typeof previousCustomProgramCacheKey === 'function'
            ? previousCustomProgramCacheKey.call(this)
            : '';
        return `${previous}|${BAKE_CACHE_KEY}`;
    };

    userData[BAKE_PATCH_KEY] = true;
}

export const handleBake = ({ mesh, material: inputMaterial, texture, intensity = 1.0, exponent = 1.0 }) => {
    const material = inputMaterial || mesh?.material;
    if (!material || Array.isArray(material)) return;

    const userData = ensureBakeUserData(material);
    userData[BAKE_INTENSITY_KEY] = intensity;
    userData[BAKE_EXPONENT_KEY] = exponent;

    // Reuse three.js built-in lightMap UV pipeline and neutralize the
    // default additive lightMap effect by setting intensity to 0.
    material.lightMap = texture;
    material.lightMapIntensity = 0;

    patchBakeShader(material);
    updateBakeUniform(material);
};

const tonePatched = new WeakSet();
const toneShaders = new WeakMap();

export function handleToneBake({ material, texture, tone }) {
    material.bakeMap = texture;
    material.bakeScale = tone.scale;
    material.bakeSaturation = tone.saturation;
    material.bakeStrength = tone.strength;
    material.lightMap = null;
    material.aoMap = null;
    if (!tonePatched.has(material)) {
        const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
        material.onBeforeCompile = (shader, renderer) => {
            previous.call(material, shader, renderer);
            applyToneBakeShader(shader, material);
            toneShaders.set(material, shader);
        };
        material.customProgramCacheKey = () => `${previousKey.call(material)}|w3d-bake-tone-v1:uv${material.bakeMap.channel}`;
        tonePatched.add(material);
    }
    const shader = toneShaders.get(material);
    if (shader) {
        shader.uniforms.bakeMap.value = texture;
        shader.uniforms.bakeScale.value = tone.scale;
        shader.uniforms.bakeSaturation.value = tone.saturation;
        shader.uniforms.bakeStrength.value = tone.strength;
    }
}
