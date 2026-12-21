import * as THREE from 'three';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export class SceneRenderPass extends RenderPass {
    constructor(scene, camera, overlayLayer, samples = 0, dynamicLayer = null, backgroundLayer = null) {
        super(scene, camera);
        this.overlayLayer = overlayLayer;
        this.dynamicLayer = dynamicLayer;
        this.backgroundLayer = backgroundLayer;
        this.target = new THREE.WebGLRenderTarget(1, 1, {
            type: THREE.HalfFloatType,
            samples
        });
        if (overlayLayer !== null || dynamicLayer !== null || backgroundLayer !== null) {
            this.target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
        }
        this.depthTexture = this.target.depthTexture;
        this.copyMaterial = new THREE.ShaderMaterial({
            uniforms: { tDiffuse: { value: this.target.texture } },
            vertexShader: `varying vec2 vUv;
                void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: `uniform sampler2D tDiffuse;
                varying vec2 vUv;
                void main() { gl_FragColor = texture2D(tDiffuse, vUv); }`,
            depthTest: false,
            depthWrite: false,
            blending: THREE.NoBlending,
            toneMapped: false
        });
        this.quad = new FullScreenQuad(this.copyMaterial);
    }

    setSize(width, height) {
        this.target.setSize(width, height);
    }

    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
        const mask = this.camera.layers.mask;
        if (this.overlayLayer !== null) this.camera.layers.disable(this.overlayLayer);
        if (this.dynamicLayer !== null) this.camera.layers.disable(this.dynamicLayer);
        try {
            // 天空参与首次 MSAA，保留树叶和建筑边缘的背景色；后续只重绘最远深度的天空。
            // 深度留在独立目标中，后期交换缓冲仅处理颜色。
            super.render(renderer, writeBuffer, this.target, deltaTime, maskActive);
            renderer.setRenderTarget(readBuffer);
            this.quad.render(renderer);
        } finally {
            this.camera.layers.mask = mask;
        }
    }

    dispose() {
        this.target.dispose();
        this.copyMaterial.dispose();
        this.quad.dispose();
    }
}

export class BloomPass extends UnrealBloomPass {
    constructor(...args) {
        super(...args);
        // 模型中孤立的非有限 HDR 像素会被多级模糊扩散成黑块；位检测也兼容 ANGLE 优化。
        this.materialHighPassFilter.fragmentShader =
            this.materialHighPassFilter.fragmentShader.replace(
                'vec4 texel = texture2D( tDiffuse, vUv );',
                `vec4 texel = texture2D( tDiffuse, vUv );
                if ((floatBitsToUint(texel.r) & 0x7f800000u) == 0x7f800000u) texel.r = 0.0;
                if ((floatBitsToUint(texel.g) & 0x7f800000u) == 0x7f800000u) texel.g = 0.0;
                if ((floatBitsToUint(texel.b) & 0x7f800000u) == 0x7f800000u) texel.b = 0.0;`
            );
    }

    dispose() {
        this.materialHighPassFilter.dispose();
        super.dispose();
    }
}

export class LayeredGTAOPass extends GTAOPass {
    constructor(scene, camera, width, height, { resolutionScale, layer }) {
        super(scene, camera, width, height);
        this.resolutionScale = resolutionScale;
        this.layer = layer;
    }

    setSize(width, height) {
        const scale = this.resolutionScale ?? 1;
        super.setSize(
            Math.max(1, Math.round(width * scale)),
            Math.max(1, Math.round(height * scale))
        );
    }

    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
        const mask = this.camera.layers.mask;
        if (this.layer !== null) this.camera.layers.set(this.layer);
        try {
            super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
        } finally {
            this.camera.layers.mask = mask;
        }
    }

    dispose() {
        this.gtaoMaterial.dispose();
        this.blendMaterial.dispose();
        super.dispose();
    }
}

export class OverlayPass extends Pass {
    constructor(scene, camera, layer, scenePass, dynamicLayer = null, backgroundLayer = null) {
        super();
        this.scene = scene;
        this.camera = camera;
        this.layer = layer;
        this.dynamicLayer = dynamicLayer;
        this.backgroundLayer = backgroundLayer;
        this.scenePass = scenePass;
        this.material = new THREE.ShaderMaterial({
            uniforms: { tDiffuse: { value: null }, tDepth: { value: null } },
            vertexShader: `varying vec2 vUv;
                void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: `uniform sampler2D tDiffuse;
                uniform sampler2D tDepth;
                varying vec2 vUv;
                void main() {
                    gl_FragColor = texture2D(tDiffuse, vUv);
                    gl_FragDepth = texture2D(tDepth, vUv).r;
                }`,
            depthTest: true,
            depthWrite: true,
            depthFunc: THREE.AlwaysDepth,
            blending: THREE.NoBlending,
            toneMapped: false
        });
        this.quad = new FullScreenQuad(this.material);
    }

    render(renderer, writeBuffer, readBuffer) {
        this.inputBuffer = readBuffer;
        const mask = this.camera.layers.mask;
        const autoClear = renderer.autoClear;
        const toneMapping = renderer.toneMapping;
        const background = this.scene.background;
        renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
        renderer.autoClear = false;
        this.material.uniforms.tDiffuse.value = readBuffer.texture;
        this.material.uniforms.tDepth.value = this.scenePass.depthTexture;
        try {
            // 同时恢复主场景深度，标签避开后期且仍被建筑遮挡，无需再绘制一遍厂区。
            this.quad.render(renderer);
            this.scene.background = null;
            if (this.backgroundLayer !== null) {
                this.camera.layers.set(this.backgroundLayer);
                renderer.render(this.scene, this.camera);
            }
            if (this.dynamicLayer !== null) {
                this.camera.layers.set(this.dynamicLayer);
                renderer.render(this.scene, this.camera);
            }
            if (this.layer !== null) {
                renderer.toneMapping = THREE.NoToneMapping;
                this.camera.layers.set(this.layer);
                renderer.render(this.scene, this.camera);
            }
        } finally {
            this.camera.layers.mask = mask;
            this.scene.background = background;
            renderer.autoClear = autoClear;
            renderer.toneMapping = toneMapping;
        }
    }

    dispose() {
        this.material.dispose();
        this.quad.dispose();
    }
}

export const colorGradeShader = {
    uniforms: {
        tDiffuse: { value: null },
        warmth: { value: 0 },
        saturation: { value: 1 },
        contrast: { value: 1 }
    },
    vertexShader: `varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse;
        uniform float warmth;
        uniform float saturation;
        uniform float contrast;
        varying vec2 vUv;
        void main() {
            vec4 source = texture2D(tDiffuse, vUv);
            vec3 color = source.rgb * vec3(1.0 + warmth, 1.0, 1.0 - warmth);
            float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
            color = mix(vec3(luminance), color, saturation);
            color = pow(max(color, vec3(0.0)) / 0.18, vec3(contrast)) * 0.18;
            gl_FragColor = vec4(color, source.a);
        }`
};
