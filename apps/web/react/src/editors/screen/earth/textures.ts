import { CanvasTexture, Texture } from 'three';

type Marker = 'label' | 'aperture' | 'glow' | 'light_column';
export type EarthTextures = Record<'earth' | Marker, Texture>;

function markerTexture(key: Marker) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d')!;
    const gradient = key === 'light_column'
        ? context.createLinearGradient(0, 128, 0, 0)
        : context.createRadialGradient(64, 64, 0, 64, 64, 64);
    if (key === 'aperture') gradient.addColorStop(.8, 'transparent');
    gradient.addColorStop(key === 'aperture' ? .87 : 0, 'white');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    return new CanvasTexture(canvas);
}

export async function loadEarthTextures(signal: AbortSignal) {
    const url = new URL('../maps/svg3d/assets/blue-marble-2004-08.jpg', import.meta.url);
    const response = await fetch(url, { signal });
    if (!response.ok) throw Error('地球纹理读取失败 (' + response.status + ')');
    const bitmap = await createImageBitmap(await response.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    if (signal.aborted) { bitmap.close(); signal.throwIfAborted(); }
    const earth = new Texture(bitmap);
    earth.flipY = false;
    earth.needsUpdate = true;
    const textures: EarthTextures = {
        earth, label: markerTexture('label'), aperture: markerTexture('aperture'),
        glow: markerTexture('glow'), light_column: markerTexture('light_column')
    };
    const dispose = () => {
        for (const texture of Object.values(textures)) texture.dispose();
        bitmap.close();
    };
    return { textures, dispose };
}
