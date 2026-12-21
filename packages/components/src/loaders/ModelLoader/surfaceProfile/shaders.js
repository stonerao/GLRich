import { applyGrassShader } from '../../../landscape/InstancedVegetation/grass.js';

export function configureSurfaceShader(material, surface) {
    material.customProgramCacheKey = () => `industrial-daylight-v6-${surface || 'building'}-bake-${Boolean(material.bakeMap)}`;
    material.onBeforeCompile = (shader) => {


        if (surface === 'grass') {
            applyGrassShader(shader);
            return;
        }
        if (surface) {
            shader.vertexShader = `varying vec3 vGroundPosition;\n${shader.vertexShader}`.replace(
                '#include <project_vertex>',
                `#include <project_vertex>
                vGroundPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`
            );
            shader.fragmentShader = `
                varying vec3 vGroundPosition;
                float groundNoise(vec2 p) {
                    vec2 cell = floor(p);
                    vec2 f = fract(p);
                    f = f * f * (3.0 - 2.0 * f);
                    vec4 h = fract(sin(vec4(
                        dot(cell, vec2(127.1, 311.7)),
                        dot(cell + vec2(1.0, 0.0), vec2(127.1, 311.7)),
                        dot(cell + vec2(0.0, 1.0), vec2(127.1, 311.7)),
                        dot(cell + vec2(1.0), vec2(127.1, 311.7))
                    )) * 43758.5453);
                    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
                }
                ${shader.fragmentShader}
            `.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                float groundVariation = groundNoise(vGroundPosition.xz * 0.025) * 0.65
                    + groundNoise(vGroundPosition.xz * 0.11) * 0.35;
                diffuseColor.rgb *= mix(0.94, 1.04, groundVariation);
                ${
                    surface === 'concrete'
                        ? `
                vec2 slabUv = vGroundPosition.xz / 6.0;
                vec2 edgeDistance = min(fract(slabUv), 1.0 - fract(slabUv));
                vec2 seam = 1.0 - smoothstep(vec2(0.002), vec2(0.002) + fwidth(slabUv), edgeDistance);
                diffuseColor.rgb *= 1.0 - max(seam.x, seam.y) * 0.09;`
                        : ''
                }`
            );
        }
    };
    material.needsUpdate = true;
}

