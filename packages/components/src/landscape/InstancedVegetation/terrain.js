import * as THREE from 'three';
import { applyGrassShader } from './grass.js';

export function terrainHeight(x, z, config) {
    const edge = Math.max(Math.abs(x) - config.flatX, Math.abs(z) - config.flatZ, 0);
    const rise = THREE.MathUtils.smoothstep(edge, 0, config.riseDistance);
    return config.baseY + rise * (35 + Math.sin(x * 0.0018 + z * 0.0007) * 20 + Math.sin(z * 0.0031 - x * 0.0012) * 12);
}

export function createTerrain(model, config) {
    const grass = model.getObjectByName(config.grassMesh)?.material;
    if (!grass?.map || !grass.normalMap || !grass.roughnessMap) throw new Error(`地面材质缺少颜色、法线或粗糙度贴图: ${config.grassMesh}`);
    const geometry = new THREE.PlaneGeometry(config.width, config.depth, config.segments, config.segments).rotateX(-Math.PI / 2);
    const positions = geometry.attributes.position;
    for (let index = 0; index < positions.count; index++) positions.setY(index, terrainHeight(positions.getX(index), positions.getZ(index), config));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({ map: grass.map, normalMap: grass.normalMap, roughnessMap: grass.roughnessMap, normalScale: grass.normalScale.clone(), color: 0xd3dec0, roughness: 1, metalness: 0, envMapIntensity: 0.22 });
    material.onBeforeCompile = applyGrassShader;
    material.customProgramCacheKey = () => 'stochastic-grass-v2';
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = '外围连续地面';
    return { mesh, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); } };
}
