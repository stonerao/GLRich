import * as THREE from 'three';
import { createCloudNoise } from './noise.js';
import { cloudVertexShader, cloudFragmentShader } from './cloud-shader.js';
import { withRendererState } from '@w3d/core';

export function createCloudLayer(renderer, sunDirection, options = {}) {
    const width = options.width || 2048;
    const height = options.height || 512;
    const tileCount = options.tileCount || 8;
    const interval = options.interval || 0.75;
    const noise = createCloudNoise();
    const targets = Array.from({ length: 3 }, () => new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        wrapS: THREE.RepeatWrapping,
        depthBuffer: false,
        stencilBuffer: false
    }));
    const material = new THREE.ShaderMaterial({
        name: '云层分片缓存',
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
            time: { value: 0 },
            cloudNoise: { value: noise },
            sunDirection: { value: sunDirection.clone() }
        },
        vertexShader: cloudVertexShader,
        fragmentShader: cloudFragmentShader
    });
    const geometry = new THREE.PlaneGeometry(2, 2);
    const scene = new THREE.Scene();
    scene.name = '云层分片缓存';
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.Camera();
    const renderTile = (target, time, tile = 0, count = 1) => withRendererState(renderer, () => {
        material.uniforms.time.value = time;
        renderer.autoClear = false;
        // 铝厂预设沿用原云形采样比例。r187 的离屏 viewport/scissor 使用物理像素。
        const ratio = options.pixelRatioMode === 'renderer' ? renderer.getPixelRatio() : 1;
        target.viewport.set(0, 0, width, height).multiplyScalar(ratio).round();
        target.scissor.set(0, tile * height / count, width, height / count).multiplyScalar(ratio).round();
        target.scissorTest = true;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
    });
    let [from, to, pending] = targets;
    const dispose = () => {
        targets.forEach(target => target.dispose());
        geometry.dispose();
        material.dispose();
        noise.dispose();
    };
    try { renderTile(from, 0); renderTile(to, interval); }
    catch (error) { dispose(); throw error; }
    const uniforms = {
        cloudFrom: { value: from.texture },
        cloudTo: { value: to.texture },
        cloudBlend: { value: 0 }
    };
    let segmentStart = 0;
    let tile = 0;
    let previousTime = 0;
    return {
        uniforms,
        update(time) {
            if (time < previousTime || time - previousTime > interval * 2) {
                renderTile(from, time);
                renderTile(to, time + interval);
                segmentStart = time;
                tile = 0;
            }
            previousTime = time;
            const elapsed = time - segmentStart;
            if (elapsed >= interval && tile === tileCount) {
                [from, to, pending] = [to, pending, from];
                uniforms.cloudFrom.value = from.texture;
                uniforms.cloudTo.value = to.texture;
                segmentStart = time;
                tile = 0;
            }
            const progress = (time - segmentStart) / interval;
            uniforms.cloudBlend.value = Math.min(progress, 1);
            // 第三张纹理分八帧生成，完整后才参与混合；每次只绘制一个条带。
            if (tile < tileCount && tile <= progress * tileCount) {
                if (tile === 0) material.uniforms.sunDirection.value.copy(sunDirection);
                renderTile(pending, segmentStart + interval * 2, tile, tileCount);
                tile++;
            }
        },
        dispose
    };
}
