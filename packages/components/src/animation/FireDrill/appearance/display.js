import { DepthTexture, FloatType, HalfFloatType, ShaderMaterial, SpotLight, Vector2, WebGLRenderTarget, Group } from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createStationFxaa, stationAntialias, stationOutputColor, supportedStationSamples } from './antialias.js';
import { createSunriseVolume, sunriseScattering } from './sunrise.js';

export function createDayFixtures() {
    const fixtures = new Group();
    fixtures.name = '候车厅日间补光';
    for (const [position, aim, intensity, distance] of [
        [[52, 22, -18], [4, 10, -55], 2850, 124],
        [[-51, 22, -135], [-4, 10, -164], 2380, 114],
        [[-27, 21, 208], [2, 1, 183], 360, 76],
    ]) {
        const light = new SpotLight('#ffeed9', intensity, distance, 0.88, 0.92);
        light.position.set(...position);
        light.target.position.set(...aim);
        fixtures.add(light, light.target);
    }
    return fixtures;
}

export function createStationDisplay(renderer, scene, camera, reflection, lighting, readConfig, antialiasEnabled) {
    const halfFloat = renderer.extensions.has('EXT_color_buffer_float');
    const depth = new DepthTexture(1, 1, FloatType);
    const target = new WebGLRenderTarget(1, 1, { depthTexture: depth, type: halfFloat ? HalfFloatType : undefined });
    const supported = antialiasEnabled ? supportedStationSamples(renderer, halfFloat) : [];
    let fxaaPass, appliedQuality;
    let antialias = stationAntialias(undefined, supported);
    const ao = new GTAOPass(scene, camera, 1, 1, { depthTexture: depth });
    ao.gtaoRenderTarget.texture.type = ao.pdRenderTarget.texture.type = target.texture.type;
    ao.output = GTAOPass.OUTPUT.Off;
    ao.updateGtaoMaterial({ radius: 1.5, thickness: 0.9, distanceFallOff: 0.85, samples: 24 });
    ao.updatePdMaterial({ radius: 4, lumaPhi: 0.65, depthPhi: 0.24, normalPhi: 5, samples: 8 });
    const sunrise = createSunriseVolume();
    const applyAO = { value: true };
    const finishColor = { value: true };
    const material = new ShaderMaterial({
        uniforms: { sceneColor: { value: target.texture }, sceneDepth: { value: depth }, occlusion: { value: ao.gtaoMap },
            applyAO, finishColor, ...sunrise.uniforms },
        depthTest: false,
        depthWrite: false,
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = vec4(position.xy, 0.0, 1.0);
            }
        `,
        fragmentShader: `
            varying vec2 vUv;
            uniform sampler2D sceneColor;
            uniform highp sampler2D sceneDepth;
            uniform sampler2D occlusion;
            uniform bool applyAO;
            uniform bool finishColor;
            ${sunriseScattering}
            void main() {
                gl_FragColor = texture2D(sceneColor, vUv);
                float depth = texture2D(sceneDepth, vUv).r;
                #ifdef USE_REVERSED_DEPTH_BUFFER
                    bool hasSurface = depth > 0.0;
                #else
                    bool hasSurface = depth < 1.0;
                #endif
                if (applyAO && hasSurface) gl_FragColor.rgb *= mix(1.0, texture2D(occlusion, vUv).r, 0.68);
                vec3 dawn = sunriseAir(vUv, depth);
                gl_FragColor.rgb = gl_FragColor.rgb * exp(-vec3(0.27, 0.73, 1.55) * dawn.r) + dawn * 1.35;
                if (finishColor) {
                    ${stationOutputColor}
                }
            }
        `,
    });
    const output = new FullScreenQuad(material);
    const size = new Vector2();
    const resize = () => {
        renderer.getDrawingBufferSize(size);
        if (size.x === target.width && size.y === target.height) return;
        target.setSize(size.x, size.y);
        ao.setSize(Math.ceil(size.x * 0.5), Math.ceil(size.y * 0.5));
    };
    return {
        resize,
        antialiasStatus() { return antialias; },
        render(content, view) {
            const { bakedLighting, reflectionStrength, ambientOcclusion, renderQuality } = readConfig();
            lighting.setEnabled(bakedLighting);
            view.updateMatrixWorld();
            reflection.render(content, view, reflectionStrength, performance.now());
            const { x, y, z } = view.position;
            const useVolume = bakedLighting && view.isPerspectiveCamera && y < 24 && x > -69 && x < 75 && z > -252 && z < 216;
            applyAO.value = ambientOcclusion && view.isPerspectiveCamera;
            if (!useVolume && !applyAO.value) {
                renderer.render(content, view);
                return;
            }
            const quality = antialiasEnabled ? renderQuality : 'performance';
            if (quality !== appliedQuality) {
                appliedQuality = quality;
                antialias = stationAntialias(quality, supported);
                if (target.samples !== antialias.samples) {
                    target.dispose();
                    target.samples = antialias.samples;
                }
                if (!antialias.fxaa) {
                    fxaaPass?.dispose();
                    fxaaPass = undefined;
                }
            }
            resize();
            renderer.setRenderTarget(target);
            renderer.render(content, view);
            if (applyAO.value) {
                ao.camera = view;
                ao.render(renderer, target, target, 0, false);
            }
            sunrise.set(lighting.sunrise, useVolume);
            sunrise.update(view);
            finishColor.value = !antialias.fxaa;
            if (antialias.fxaa) {
                fxaaPass ??= createStationFxaa(target.texture.type);
                fxaaPass.render(renderer, output, target.width, target.height);
            } else {
                renderer.setRenderTarget(null);
                output.render(renderer);
            }
        },
        dispose() {
            fxaaPass?.dispose();
            target.dispose();
            ao.dispose();
            output.dispose();
            material.dispose();
        },
    };
}
