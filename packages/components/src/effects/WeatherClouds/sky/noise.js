import * as THREE from 'three';

function randomCell(x, y, z, seed) {
    let value = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
        ^ Math.imul(z, 1442695041) ^ seed;
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

function createGrid(size) {
    const values = new Float32Array(size ** 3);
    const points = new Float32Array(size ** 3 * 3);
    for (let z = 0; z < size; z++) {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const index = (z * size + y) * size + x;
                values[index] = randomCell(x, y, z, 71);
                for (let axis = 0; axis < 3; axis++) {
                    points[index * 3 + axis] = 0.15 + randomCell(x, y, z, 137 + axis * 59) * 0.7;
                }
            }
        }
    }
    return { size, values, points };
}

function sampleValue(x, y, z, { size, values }) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fade = (f) => f * f * f * (f * (f * 6 - 15) + 10);
    const fx = fade(x - ix);
    const fy = fade(y - iy);
    const fz = fade(z - iz);
    let value = 0;
    for (let dz = 0; dz < 2; dz++) {
        for (let dy = 0; dy < 2; dy++) {
            for (let dx = 0; dx < 2; dx++) {
                const index = (((iz + dz) % size) * size + (iy + dy) % size) * size + (ix + dx) % size;
                value += values[index] * (dx ? fx : 1 - fx)
                    * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
            }
        }
    }
    return value;
}

function sampleCells(x, y, z, { size, points }) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    let distance = 3;
    for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const index = ((((iz + dz + size) % size) * size
                    + (iy + dy + size) % size) * size + (ix + dx + size) % size) * 3;
                const px = ix + dx + points[index] - x;
                const py = iy + dy + points[index + 1] - y;
                const pz = iz + dz + points[index + 2] - z;
                distance = Math.min(distance, px * px + py * py + pz * pz);
            }
        }
    }
    return Math.max(0, 1 - Math.sqrt(distance) * 0.85);
}

export function createCloudNoise() {
    const size = 64;
    const data = new Uint8Array(size ** 3 * 4);
    const coarse = createGrid(4);
    const medium = createGrid(8);
    const fine = createGrid(16);
    for (let z = 0; z < size; z++) {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const u = (x + 0.5) / size;
                const v = (y + 0.5) / size;
                const w = (z + 0.5) / size;
                const index = ((z * size + y) * size + x) * 4;
                const detail = sampleValue(u * 16, v * 16, w * 16, fine);
                data[index] = Math.round(255 * (sampleValue(u * 4, v * 4, w * 4, coarse) * 0.62
                    + sampleValue(u * 8, v * 8, w * 8, medium) * 0.26 + detail * 0.12));
                data[index + 1] = Math.round(255 * sampleCells(u * 4, v * 4, w * 4, coarse));
                data[index + 2] = Math.round(255 * sampleCells(u * 8, v * 8, w * 8, medium));
                data[index + 3] = Math.round(255 * detail);
            }
        }
    }
    // 周期性三维场分别存储大云团、圆润团块和细节，动画只采样纹理，不逐像素重算细胞噪声。
    const texture = new THREE.Data3DTexture(data, size, size, size);
    texture.name = '晴天云团噪声';
    texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}
