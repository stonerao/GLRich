import * as THREE from 'three';
import { formatProductionValue } from '@w3d/industrial/alumina';

const nameTextures = new WeakMap();

function labelTexture(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    return texture;
}

export const createStepTexture = () => labelTexture(264, 164);

export function createProductionLabel(name, color, number = '', fontFamily = 'Microsoft YaHei') {
    const texture = labelTexture(148, 30);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: false, depthWrite: false, toneMapped: false }));
    sprite.name = 'production-screen-label';
    sprite.frustumCulled = false;
    sprite.center.set(0.5, 0);
    sprite.renderOrder = 20;
    sprite.userData.labelName = name;
    sprite.userData.labelColor = color;
    sprite.userData.labelNumber = number;
    sprite.userData.fontFamily = fontFamily;
    nameTextures.set(sprite, texture);
    updateProductionLabel(sprite);
    return sprite;
}

export function updateProductionLabel(sprite, data = null, cardTexture) {
    const key = data ? `${data.index}:${data.branch}` : 'name';
    if (sprite.userData.labelKey === key) return;
    const width = data ? 264 : 148;
    const height = data ? 164 : 30;
    const texture = data ? cardTexture : nameTextures.get(sprite);
    sprite.material.map = texture;
    sprite.material.needsUpdate = true;
    // GPU 已使用的纹理不能改尺寸；名称独立缓存，当前卡片共享固定尺寸纹理。
    if (data || sprite.userData.labelKey === undefined) drawProductionLabel(sprite, data, texture, width, height);
    sprite.userData.labelKey = key;
    sprite.userData.pixelSize = [width, height];
    sprite.userData.currentStep = Boolean(data);
}

function drawProductionLabel(sprite, data, texture, width, height) {
    const canvas = texture.image;
    const context = canvas.getContext('2d');
    context.setTransform(2, 0, 0, 2, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = data ? 'rgba(4, 24, 35, 0.97)' : 'rgba(6, 29, 40, 0.94)';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = sprite.userData.labelColor;
    context.lineWidth = 1;
    context.strokeRect(0.5, 0.5, width - 1, height - 1);
    context.textBaseline = 'middle';
    if (data) {
        context.textAlign = 'left';
        context.fillStyle = sprite.userData.labelColor;
        context.font = `11px ${sprite.userData.fontFamily}`;
        context.fillText(`当前步骤 ${String(data.index + 1).padStart(2, '0')} / ${data.chapterCount || 9}${data.branch ? ' · 回用支路' : ''}`, 14, 17);
        context.fillStyle = '#edf7fa';
        context.font = `bold 17px ${sprite.userData.fontFamily}`;
        context.fillText(data.title, 14, 41, width - 28);
        context.font = `11px ${sprite.userData.fontFamily}`;
        context.fillStyle = '#c2dde6';
        context.fillText(`输入  ${data.input}`, 14, 65, width - 28);
        context.fillText(`输出  ${data.output}`, 14, 84, width - 28);
        context.fillStyle = '#335561';
        context.fillRect(14, 99, width - 28, 1);
        data.metrics.slice(0, 2).forEach((metric, index) => {
            const x = 14 + index * 123;
            context.fillStyle = '#b5d1db';
            context.font = `10px ${sprite.userData.fontFamily}`;
            context.fillText(metric.name, x, 114, 112);
            context.fillStyle = '#edf7fa';
            context.font = `bold 16px ${sprite.userData.fontFamily}`;
            context.fillText(`${formatProductionValue(metric)} ${metric.unit}`, x, 136, 112);
        });
        context.fillStyle = '#9ebecb';
        context.font = `9px ${sprite.userData.fontFamily}`;
        context.fillText('本地演示 · 工序参考数据', 14, 155);
    } else {
        const number = sprite.userData.labelNumber;
        context.textAlign = number ? 'left' : 'center';
        context.font = `11px ${sprite.userData.fontFamily}`;
        context.fillStyle = '#d4f4f5';
        context.fillText(sprite.userData.labelName, number ? 37 : width / 2, height / 2, width - (number ? 44 : 16));
        if (number) {
            context.fillStyle = sprite.userData.labelColor;
            context.fillRect(0, 0, 28, height);
            context.fillStyle = '#092a34';
            context.font = `bold 12px ${sprite.userData.fontFamily}`;
            context.textAlign = 'center';
            context.fillText(number, 14, height / 2);
        }
    }
    texture.needsUpdate = true;
}

export function setLabelPixelSize(sprite, camera, viewport) {
    const [width, height] = sprite.userData.pixelSize;
    // 关闭透视距离衰减，并抵消 FOV / zoom，标签严格使用 CSS 像素尺寸。
    sprite.scale.set(2 * width / (viewport.x * camera.projectionMatrix.elements[0]), 2 * height / (viewport.y * camera.projectionMatrix.elements[5]), 1);
}
