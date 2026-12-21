import { NoBlending, ShaderMaterial, Vector2, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

export const stationOutputColor = `
    #include <tonemapping_fragment>
    float luminance = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor.rgb *= mix(0.89, 1.06, luminance);
    #include <colorspace_fragment>
`;

export function supportedStationSamples(renderer, halfFloat) {
    const gl = renderer.getContext();
    const counts = format => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? [];
    const depth = counts(gl.DEPTH_COMPONENT32F);
    return Array.from(counts(halfFloat ? gl.RGBA16F : gl.RGBA8))
        .filter(count => count > 1 && count <= renderer.capabilities.maxSamples && depth.includes(count));
}

export function stationAntialias(quality, supported) {
    const requested = quality === 'high' ? 4 : quality === 'balanced' ? 2 : 0;
    const samples = Math.max(0, ...supported.filter(count => count <= requested));
    return { samples, fxaa: requested > 0 && samples === 0 };
}

export function createStationFxaa(type) {
    const target = new WebGLRenderTarget(1, 1, { type, depthBuffer: false });
    const material = new ShaderMaterial({
        uniforms: { tDiffuse: { value: target.texture }, resolution: { value: new Vector2() } },
        vertexShader: FXAAShader.vertexShader,
        fragmentShader: FXAAShader.fragmentShader.replace('gl_FragColor = ApplyFXAA( tDiffuse, resolution.xy, vUv );', `
            gl_FragColor = ApplyFXAA( tDiffuse, resolution.xy, vUv );
            ${stationOutputColor}
        `),
        depthTest: false, depthWrite: false, blending: NoBlending,
    });
    const quad = new FullScreenQuad(material);
    return {
        render(renderer, output, width, height) {
            target.setSize(width, height);
            material.uniforms.resolution.value.set(1 / width, 1 / height);
            renderer.setRenderTarget(target);
            output.render(renderer);
            renderer.setRenderTarget(null);
            quad.render(renderer);
        },
        dispose() {
            quad.dispose();
            material.dispose();
            target.dispose();
        },
    };
}
