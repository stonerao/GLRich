import { BoxGeometry, CanvasTexture, ClampToEdgeWrapping, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import { incident, point } from './scenario.js';
import { createSpray } from './spray.js';
const clamp = (n) => Math.max(0, Math.min(1, n));
const fract = (n) => n - Math.floor(n);
const hash = (x, y) => fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function noise(x, y) {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = fract(x);
    const v = fract(y);
    const a = u * u * (3 - 2 * u);
    const b = v * v * (3 - 2 * v);
    const low = hash(i, j) * (1 - a) + hash(i + 1, j) * a;
    const high = hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a;
    return low * (1 - b) + high * b;
}
function particleTexture(smoke) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    const pixels = context.createImageData(size, size);
    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const x = i / size * 2 - 1;
            const y = j / size * 2 - 1;
            const turbulence = noise(x * 4.5 + 9, y * 4.5 + 8) * 0.72 + noise(x * 12 + 7, y * 12 + 2) * 0.28;
            const radius = Math.hypot(x, y);
            const intensity = clamp(1.28 - 1.35 * radius + (turbulence - 0.5) * 0.92);
            let alpha = clamp((1 - radius) * 5) * intensity ** 1.4;
            const offset = (j * size + i) * 4;
            if (smoke) {
                const tone = 21 + turbulence * 42 + Math.max(0, -y) * 15;
                pixels.data[offset] = tone;
                pixels.data[offset + 1] = tone;
                pixels.data[offset + 2] = tone + 2;
            }
            else {
                const width = 0.36 + 0.52 * (y + 1) / 2;
                alpha = clamp(1 - Math.abs(x + (turbulence - 0.5) * 0.55) / width) * clamp((1 - Math.abs(y)) * 4);
                pixels.data[offset] = 255;
                pixels.data[offset + 1] = 55 + 190 * alpha * (0.5 + 0.5 * clamp(y + 0.5));
                pixels.data[offset + 2] = 8 + 80 * alpha;
            }
            pixels.data[offset + 3] = alpha * 255;
        }
    }
    context.putImageData(pixels, 0, 0);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    return texture;
}
function particles(root, count, map) {
    return Array.from({ length: count }, () => {
        const sprite = new Sprite(new SpriteMaterial({ map, depthWrite: false, toneMapped: false }));
        root.add(sprite);
        return sprite;
    });
}
function routeGuide(x, z, heading) {
    const geometry = new BoxGeometry(0.055, 0.018, 0.44);
    const material = new MeshBasicMaterial({ color: '#44edab', transparent: true, opacity: 0.86, depthWrite: false });
    const group = new Group();
    for (let index = 0; index < 6; index++) {
        for (const wing of [-1, 1]) {
            const mark = new Mesh(geometry, material);
            const distance = index * 1.32;
            mark.position.set(...point(x + Math.sin(heading) * distance + Math.cos(heading) * wing * 0.14, z + Math.cos(heading) * distance - Math.sin(heading) * wing * 0.14, 0.024));
            mark.rotation.y = heading - wing * 0.65;
            group.add(mark);
        }
    }
    return group;
}
export function createEffects(root) {
    const [x, y, z] = incident;
    const source = new Vector3(x, y - 0.13, z);
    const smoke = particles(root, 44, particleTexture(true));
    const flames = particles(root, 9, particleTexture(false));
    const marker = new Mesh(new RingGeometry(0.82, 0.90, 40), new MeshBasicMaterial({
        color: '#ec713d', transparent: true, depthWrite: false, side: DoubleSide,
    }));
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(...point(x, z, 0.027));
    const north = routeGuide(15.35, 91, Math.PI);
    const center = routeGuide(9.4, 103, Math.PI);
    const west = routeGuide(8, 105, -Math.PI / 2);
    const south = routeGuide(12.0, 110, -0.55);
    const spray = createSpray(source);
    root.add(marker, north, center, west, south, spray.mesh);
    return (time, { blocked, sprayStart, fireOut, checked, retrySpray }, nozzle) => {
        const smokeAmount = (0.45 + 0.55 * clamp(time / 7)) * (1 - clamp((time - fireOut) / 7));
        const drift = blocked && time >= 17 && time < fireOut ? 1.35 : 1;
        for (const [index, sprite] of smoke.entries()) {
            const age = (time - index * 0.105) % 5.2;
            sprite.visible = age >= 0 && smokeAmount > 0;
            if (!sprite.visible)
                continue;
            const height = age / 5.2;
            const phase = index * 1.57 + height * 3.7;
            const spread = 0.13 + height * (0.5 + hash(index, 5) * 0.38);
            sprite.position.set(x - height * 1.1 + Math.cos(phase) * spread, y + (0.18 + height * 4.4) * drift, z - height * 0.44 + Math.sin(phase) * spread);
            sprite.scale.set((0.53 + height * 2.2) * drift, 0.55 + height * 2, 1);
            sprite.material.rotation = index * 2.39 + time * (index % 2 ? 0.27 : -0.21);
            sprite.material.opacity = 0.64 * smokeAmount * clamp(age * 4) * (1 - height) ** 0.82;
        }
        const fireSize = clamp((time - 11) / 2.7) * (1 - clamp((time - sprayStart) / (fireOut - sprayStart)));
        for (const [index, sprite] of flames.entries()) {
            sprite.visible = fireSize > 0;
            if (!sprite.visible)
                continue;
            const flicker = 0.7 + 0.3 * Math.sin(time * (11 + index * 1.1) + index * 2.3);
            const height = (0.53 + 0.87 * flicker) * fireSize;
            sprite.position.set(x + (hash(index, 4) - 0.5) * 0.86, y - 0.06 + height * 0.38, z + (hash(index, 9) - 0.5) * 0.43);
            sprite.scale.set((0.24 + 0.25 * flicker) * fireSize, height, 1);
            sprite.material.opacity = 0.71 * fireSize;
            sprite.material.rotation = 0.21 * Math.sin(time * 9 + index);
        }
        const sprayingAgain = retrySpray && time >= retrySpray.start;
        spray.update(time, sprayingAgain ? retrySpray.start : sprayStart, sprayingAgain ? retrySpray.end : fireOut, nozzle);
        north.visible = center.visible = west.visible = time >= 6 && time < checked;
        south.visible = north.visible && !blocked;
        marker.visible = time < checked;
        marker.material.opacity = 0.72 + Math.sin(time * 3) * 0.2;
    };
}
