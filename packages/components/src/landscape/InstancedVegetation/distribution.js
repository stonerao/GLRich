import * as THREE from 'three';
import { terrainHeight } from './terrain.js';

export function seededRandom(initialSeed) {
    let seed = initialSeed >>> 0;
    return () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
}

export function captureGrassMask(model, renderer, config) {
    model.updateWorldMatrix(true, true);
    const grass = [], scene = new THREE.Scene(), bounds = new THREE.Box3();
    const pattern = new RegExp(config.grassPattern);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const black = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
    model.traverse(mesh => {
        if (!mesh.isMesh) return;
        const isGrass = pattern.test(`${mesh.parent?.name || ''} ${mesh.name}`);
        if (isGrass) { grass.push(mesh); bounds.expandByObject(mesh); }
        const silhouette = new THREE.Mesh(mesh.geometry, isGrass ? white : black);
        silhouette.matrixAutoUpdate = false;
        silhouette.matrix.copy(mesh.matrixWorld);
        silhouette.matrixWorldNeedsUpdate = true;
        scene.add(silhouette);
    });
    if (bounds.isEmpty()) { white.dispose(); black.dispose(); throw new Error('厂区模型没有匹配的草地，无法生成植被覆盖图'); }
    const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
    if (![size.x, size.z].every(value => Number.isFinite(value) && value > 0)) { white.dispose(); black.dispose(); throw new Error('草地区域必须具有有效的水平面积'); }
    const resolution = config.maskResolution, target = new THREE.WebGLRenderTarget(resolution, resolution);
    const camera = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.z / 2, -size.z / 2, 1, 2000);
    camera.position.set(center.x, 1000, center.z); camera.up.set(0, 0, -1); camera.lookAt(center.x, 0, center.z);
    const previousTarget = renderer.getRenderTarget(), clearColor = renderer.getClearColor(new THREE.Color()), clearAlpha = renderer.getClearAlpha();
    const pixels = new Uint8Array(resolution * resolution * 4);
    try {
        renderer.setRenderTarget(target); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, resolution, resolution, pixels);
    } finally {
        renderer.setRenderTarget(previousTarget); renderer.setClearColor(clearColor, clearAlpha);
        target.dispose(); white.dispose(); black.dispose();
    }
    return { grass, bounds, pixels, resolution };
}

export function generateTreePoints(mask, config, terrain) {
    const { grass, bounds, pixels, resolution } = mask;
    const size = bounds.getSize(new THREE.Vector3()), random = seededRandom(config.seed);
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
    const points = [], clearance = Math.max(1, Math.ceil(config.clearance / Math.min(size.x, size.z) * resolution));
    const between = range => range[0] + random() * (range[1] - range[0]);
    const inside = (x, z, range) => x > range[0] && x < range[1] && z > range[2] && z < range[3];
    for (let x = bounds.min.x + config.margin; x < bounds.max.x - config.margin; x += config.spacing) {
        for (let z = bounds.min.z + config.margin; z < bounds.max.z - config.margin; z += config.spacing) {
            const px = x + (random() - 0.5) * config.jitter, pz = z + (random() - 0.5) * config.jitter;
            const patch = Math.sin(px * 0.006) * Math.cos(pz * 0.008);
            if (random() > (inside(px, pz, config.plantBounds) ? config.plantDensity : config.outerDensity + patch * config.outerVariation)) continue;
            const ix = Math.floor((px - bounds.min.x) / size.x * resolution), iy = Math.floor((bounds.max.z - pz) / size.z * resolution);
            let clear = true;
            for (let dx = -clearance; dx <= clearance; dx += clearance) {
                for (let dy = -clearance; dy <= clearance; dy += clearance) {
                    if (pixels[((iy + dy) * resolution + ix + dx) * 4] < 240) clear = false;
                }
            }
            if (!clear) continue;
            ray.ray.origin.set(px, 500, pz);
            const hit = ray.intersectObjects(grass, false)[0];
            if (!hit) continue;
            points.push({ position: hit.point, scale: between(config.scale), rotation: random() * Math.PI * 2, tint: between(config.tint) });
        }
    }
    const forest = config.forestBounds;
    for (let x = forest[0]; x < forest[1]; x += config.forestSpacing) {
        for (let z = forest[2]; z < forest[3]; z += config.forestSpacing) {
            const px = x + (random() - 0.5) * config.forestJitter, pz = z + (random() - 0.5) * config.forestJitter;
            if (px > bounds.min.x - 25 && px < bounds.max.x + 25 && pz > bounds.min.z - 25 && pz < bounds.max.z + 25) continue;
            const patch = Math.sin(px * 0.003 + Math.sin(pz * 0.002)) * Math.cos(pz * 0.004);
            if (random() > config.forestDensity + patch * config.forestVariation) continue;
            points.push({ position: new THREE.Vector3(px, terrainHeight(px, pz, terrain), pz), scale: between(config.forestScale), rotation: random() * Math.PI * 2, tint: between(config.tint) });
        }
    }
    // 最后过滤特定占道树，保持其余实例的随机序列与源项目一致。
    return points.filter(({ position }) => !config.exclusions.some(exclusion => Math.hypot(position.x - exclusion.position[0], position.z - exclusion.position[1]) <= exclusion.radius))
        .map((point, index) => ({ ...point, id: `tree:${index}` }));
}
