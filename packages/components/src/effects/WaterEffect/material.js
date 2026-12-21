import * as THREE from 'three';
import { flowShader } from './flow.js';
import { seascapeShader } from './seascape.js';

export function createWaterMaterial(config, phase, timeUniform = { value: 0 }) {
    const material = new THREE.ShaderMaterial({
        name: 'WaterEffect',
        defines: config.waveModel === 'seascape' ? { WATER_SEASCAPE: 1 } : {},
        lights: true,
        fog: true,
        side: THREE.DoubleSide,
        uniforms: THREE.UniformsUtils.merge([
            THREE.UniformsLib.fog,
            THREE.UniformsLib.lights,
            {
                waterColor: { value: new THREE.Color(config.color) },
                waveLength: { value: config.waveLength },
                waveStrength: { value: config.waveStrength },
                waveSpeed: { value: config.waveSpeed },
                choppiness: { value: config.choppiness ?? 2.2 },
                rippleContrast: { value: config.rippleContrast },
                flowDirection: { value: new THREE.Vector2(...config.flowDirection).normalize() },
                flowSpeed: { value: config.flowSpeed },
                roughness: { value: config.roughness },
                turbidity: { value: config.turbidity },
                reflectionStrength: { value: config.reflectionStrength },
                refractionStrength: { value: config.refractionStrength },
                phase: { value: phase },
                grading: { value: new THREE.Vector3(0, 1, 1) },
                sunDirection: { value: new THREE.Vector3(0.4, 0.8, 0.2).normalize() },
                sunColor: { value: new THREE.Color(1, 1, 1) },
                reflectionMap: { value: null },
                reflectionMatrix: { value: new THREE.Matrix4() },
                hasReflection: { value: false },
                sceneColor: { value: null },
                sceneDepth: { value: null },
                hasRefraction: { value: false },
                resolution: { value: new THREE.Vector2(1, 1) },
                cameraNear: { value: 0.1 },
                cameraFar: { value: 2000 },
                orthographicCamera: { value: false },
                waterDepth: { value: config.depth ?? -1 }
            }
        ]),
        vertexShader: `
            #include <common>
            #include <fog_pars_vertex>
            #include <shadowmap_pars_vertex>
            #include <logdepthbuf_pars_vertex>
            varying vec4 waterWorldPosition;
            void main() {
                waterWorldPosition = modelMatrix * vec4(position, 1.0);
                vec4 worldPosition = waterWorldPosition;
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mvPosition;
                #include <beginnormal_vertex>
                #include <defaultnormal_vertex>
                #include <logdepthbuf_vertex>
                #include <fog_vertex>
                #include <shadowmap_vertex>
            }
        `,
        fragmentShader: `
            #include <common>
            #include <packing>
            #include <fog_pars_fragment>
            #include <lights_pars_begin>
            #include <shadowmap_pars_fragment>
            #include <shadowmask_pars_fragment>
            #include <logdepthbuf_pars_fragment>
            uniform float time;
            uniform vec3 waterColor;
            uniform float waveLength;
            uniform float waveStrength;
            uniform float waveSpeed;
            uniform float choppiness;
            uniform float rippleContrast;
            uniform vec2 flowDirection;
            uniform float flowSpeed;
            uniform float roughness;
            uniform float turbidity;
            uniform float reflectionStrength;
            uniform float refractionStrength;
            uniform float phase;
            uniform vec3 grading;
            uniform vec3 sunDirection;
            uniform vec3 sunColor;
            uniform sampler2D reflectionMap;
            uniform mat4 reflectionMatrix;
            uniform bool hasReflection;
            uniform sampler2D sceneColor;
            uniform sampler2D sceneDepth;
            uniform bool hasRefraction;
            uniform vec2 resolution;
            uniform float cameraNear;
            uniform float cameraFar;
            uniform bool orthographicCamera;
            uniform float waterDepth;
            varying vec4 waterWorldPosition;

            ${flowShader}
            #ifdef WATER_SEASCAPE
                ${seascapeShader}
            #endif

            float viewDepth(float depth) {
                return orthographicCamera
                    ? -orthographicDepthToViewZ(depth, cameraNear, cameraFar)
                    : -perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
            }

            void main() {
                #include <logdepthbuf_fragment>
                vec2 acrossFlow = vec2(-flowDirection.y, flowDirection.x);
                vec2 surfaceUv = vec2(dot(waterWorldPosition.xz, flowDirection),
                    dot(waterWorldPosition.xz, acrossFlow)) / waveLength;
                float detailFade = 1.0 - smoothstep(0.3, 1.1, length(fwidth(surfaceUv)) * 4.0);
                float cycleDuration = 4.0;
                // 平流坐标持续推进，双相混合只负责细节过渡，不抵消整体运动。
                vec2 advectedUv = surfaceUv - vec2(time * flowSpeed / waveLength, 0.0);
                #ifdef WATER_SEASCAPE
                    vec3 flowing = sampleSeascapeWater(advectedUv,
                        time * waveSpeed / waveLength, phase, length(fwidth(surfaceUv)), choppiness);
                    vec2 gradient = flowing.xy;
                    float rippleHeight = flowing.z;
                #else
                    vec3 flowing = sampleFlowingWater(advectedUv,
                        vec2(flowSpeed * cycleDuration / waveLength, 0.0),
                        (time + phase) / cycleDuration, detailFade);
                    vec3 ripples = travelingWaterRipples(surfaceUv,
                        time * waveSpeed / waveLength, phase, detailFade);
                    vec2 gradient = flowing.xy + ripples.xy * 0.65;
                    float rippleHeight = ripples.z;
                #endif
                vec2 slope = (flowDirection * gradient.x + acrossFlow * gradient.y) * waveStrength;
                vec3 surfaceNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
                // 正交相机的观察方向处处平行；透视相机使用实际相机到水面像素的方向。
                vec3 eyeDirection = orthographicCamera
                    ? normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))
                    : normalize(cameraPosition - waterWorldPosition.xyz);
                float fresnel = 0.02 + 0.98 * pow(1.0 - max(dot(eyeDirection, surfaceNormal), 0.0), 5.0);
                float shadow = getShadowMask();
                float rippleLight = (dot(flowing.xy, vec2(0.1, 0.05))
                    + rippleHeight * 0.35) * rippleContrast;
                vec3 scatter = waterColor * (0.55 + 0.35 * shadow)
                    * (1.0 + rippleLight);
                vec3 transmitted = scatter;
                if (hasRefraction) {
                    vec2 uv = gl_FragCoord.xy / resolution;
                    vec3 viewNormal = mat3(viewMatrix) * surfaceNormal;
                    vec2 refractedUv = clamp(uv + viewNormal.xy * refractionStrength, vec2(0.001), vec2(0.999));
                    float bottomDepth = texture2D(sceneDepth, refractedUv).r;
                    // 折射采样碰到水面前方的池壁或栈桥时，退回当前像素。
                    if (bottomDepth < gl_FragCoord.z) {
                        refractedUv = uv;
                        bottomDepth = texture2D(sceneDepth, uv).r;
                    }
                    float depth = waterDepth >= 0.0 ? waterDepth
                        : max(0.0, viewDepth(bottomDepth) - viewDepth(gl_FragCoord.z));
                    vec3 absorption = vec3(0.45, 0.18, 0.28) * 0.35
                        + vec3(1.8, 1.5, 1.7) * turbidity * turbidity * 4.0;
                    vec3 transmission = exp(-absorption * depth);
                    transmitted = mix(scatter, texture2D(sceneColor, refractedUv).rgb, transmission);
                }
                vec3 reflected = mix(vec3(0.42, 0.56, 0.62), sunColor * 0.45, 0.18);
                if (hasReflection) {
                    vec4 mirror = reflectionMatrix * waterWorldPosition;
                    #ifdef WATER_SEASCAPE
                        vec4 distortion = reflectionMatrix * vec4(surfaceNormal.x, 0.0, surfaceNormal.z, 0.0);
                        mirror += distortion * waveLength * 0.7;
                    #endif
                    vec2 uv = mirror.xy / mirror.w;
                    #ifdef WATER_SEASCAPE
                        reflected = texture2D(reflectionMap, clamp(uv, vec2(0.001), vec2(0.999)), roughness * 4.0).rgb;
                    #else
                        uv += surfaceNormal.xz * 0.025 * (1.0 - roughness);
                        reflected = texture2D(reflectionMap, clamp(uv, vec2(0.001), vec2(0.999))).rgb;
                    #endif
                }
                vec3 halfDirection = normalize(eyeDirection + sunDirection);
                float nDotL = max(dot(surfaceNormal, sunDirection), 0.0);
                float nDotV = max(dot(surfaceNormal, eyeDirection), 0.0);
                float nDotH = max(dot(surfaceNormal, halfDirection), 0.0);
                float vDotH = max(dot(eyeDirection, halfDirection), 0.0);
                float alpha = max(0.045, roughness * roughness);
                #ifdef WATER_SEASCAPE
                    vec2 slopeDx = dFdx(slope);
                    vec2 slopeDy = dFdy(slope);
                    float variance = dot(slopeDx, slopeDx) + dot(slopeDy, slopeDy);
                    alpha = sqrt(alpha * alpha + min(0.18, variance * 0.25));
                #endif
                float alphaSquared = alpha * alpha;
                float denominator = nDotH * nDotH * (alphaSquared - 1.0) + 1.0;
                float distribution = alphaSquared / (3.14159265 * denominator * denominator);
                float k = (roughness + 1.0) * (roughness + 1.0) * 0.125;
                float visibility = 1.0 / (4.0 * (nDotV * (1.0 - k) + k) * (nDotL * (1.0 - k) + k));
                float sunFresnel = 0.02 + 0.98 * pow(1.0 - vDotH, 5.0);
                float highlight = distribution * visibility * sunFresnel * nDotL;
                vec3 color = mix(transmitted, reflected, fresnel * reflectionStrength);
                color += sunColor * highlight * shadow;
                color *= vec3(1.0 + grading.x, 1.0, 1.0 - grading.x);
                float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
                color = mix(vec3(luminance), color, grading.y);
                color = pow(max(color, vec3(0.0)) / 0.18, vec3(grading.z)) * 0.18;
                gl_FragColor = vec4(color, 1.0);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
                #include <fog_fragment>
            }
        `
    });
    material.uniforms.time = timeUniform;
    material.userData.waterEffect = true;
    return material;
}
