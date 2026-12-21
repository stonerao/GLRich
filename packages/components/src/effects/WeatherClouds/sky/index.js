import * as THREE from 'three';
import { withRendererState } from '@w3d/core';
import { createCloudLayer } from './targets.js';
import { skyVertexShader, skyFragmentShader } from './sky-shader.js';

/** 源晴空和环境光共用着色器；时间只由组件 onUpdate 驱动。 */
export function createSkyClouds(owner) {
    const scene = owner.scene.scene;
    if (scene.userData.weatherSkyOwner) throw new Error('场景只能启用一个晴空环境');
    const renderer = owner.scene.renderer.instance;
    const config = owner.config.sky;
    const direction = new THREE.Vector3().fromArray(owner.config.sunDirection).normalize();
    const target = new THREE.Vector3();
    const clouds = createCloudLayer(renderer, direction, config);
    const geometry = new THREE.SphereGeometry(1, 32, 16);
    const material = new THREE.ShaderMaterial({
        name: '晴空与流云', side: THREE.BackSide, depthWrite: false,
        uniforms: { ...clouds.uniforms, sunDirection: { value: direction }, zenithColor: { value: new THREE.Color(config.zenithColor) }, horizonColor: { value: new THREE.Color(config.horizonColor) }, groundColor: { value: new THREE.Color(config.groundColor) } },
        vertexShader: skyVertexShader, fragmentShader: skyFragmentShader
    });
    const sky = new THREE.Mesh(geometry, material);
    sky.frustumCulled = false;
    sky.renderOrder = -100;
    sky.layers.set(config.layer);
    const releaseLayer = owner.scene.getRuntimeService('render').acquireCameraLayer(owner, config.layer);
    scene.add(sky);
    const environmentScene = new THREE.Scene();
    const environmentSky = new THREE.Mesh(geometry, material);
    environmentSky.frustumCulled = false;
    environmentScene.add(environmentSky);
    let generator;
    let environment;
    try {
        generator = new THREE.PMREMGenerator(renderer);
        environment = withRendererState(renderer, () => generator.fromScene(environmentScene, config.pmrem.sigma, config.pmrem.near, config.pmrem.far));
    }
    catch (error) { releaseLayer(); sky.removeFromParent(); geometry.dispose(); material.dispose(); clouds.dispose(); throw error; }
    finally { generator?.dispose(); }
    const previousEnvironment = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    scene.environment = environment.texture;
    scene.environmentIntensity = config.environmentIntensity;
    scene.userData.weatherSkyOwner = owner;
    owner.scene.getRuntimeService('render')?.invalidate('sky-environment');
    return {
        sky,
        update(time) {
            const sun = scene.userData.directLight || scene.children.find(light => light.isDirectionalLight);
            if (sun) { sun.getWorldPosition(direction); sun.target.getWorldPosition(target); direction.sub(target).normalize(); }
            clouds.update(time * owner.config.sky.animationSpeed);
        },
        dispose() {
            releaseLayer();
            sky.removeFromParent();
            if (scene.environment === environment.texture) { scene.environment = previousEnvironment; scene.environmentIntensity = previousIntensity; }
            if (scene.userData.weatherSkyOwner === owner) delete scene.userData.weatherSkyOwner;
            environment.dispose();
            geometry.dispose();
            material.dispose();
            clouds.dispose();
            owner.scene.getRuntimeService('render')?.invalidate('sky-dispose');
        }
    };
}
