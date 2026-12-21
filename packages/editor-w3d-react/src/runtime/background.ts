import { CanvasTexture, Color, EquirectangularReflectionMapping, SRGBColorSpace, type Texture } from 'three';
import { w3dGradientDefaults, w3dSceneDefaults } from '@w3d/contracts';
import type { Scene } from '@w3d/engine';
import { HDRLoader } from '@w3d/components/HDRLoader';
import type { Config } from '../core/types.js';
import { parseEnvironment } from './environment.js';
import type { AssetUrlResolver } from '@w3d/engine';
import { sceneBackgroundTransparent } from './options.js';

export function createBackground(scene: Scene) {
    const name = '__react_editor_hdr_background__';
    let managed: Texture | null = null;
    let environment: Texture | null = null;
    let version = 0;
    let disposed = false;
    let pending: AbortController | null = null;
    const clear = () => {
        pending?.abort(); pending = null;
        scene.remove(name); scene.scene.environment = null; scene.scene.background = null;
        managed?.dispose(); managed = null;
        environment?.dispose(); environment = null;
    };
    scene.registerComponent('HDRLoader', HDRLoader);
    return {
        async update(config: Config) {
            const current = ++version;
            clear();
            const transparent = sceneBackgroundTransparent({ background: config });
            scene.renderer.instance.setClearAlpha(transparent ? 0 : 1);
            const loadEnvironment = async (url: string) => {
                const operation = new AbortController(); pending = operation;
                const resolver = scene.options.assetUrlResolver as AssetUrlResolver | undefined;
                const response = resolver ? await resolver.fetch(url, { signal: operation.signal }) : await fetch(url, { signal: operation.signal });
                if (!response.ok) throw new Error('环境资源加载失败 (' + response.status + ')');
                const buffer = await response.arrayBuffer();
                if (pending === operation) pending = null;
                if (disposed || version !== current) return null;
                environment = parseEnvironment(buffer);
                scene.scene.environment = environment;
                scene.scene.environmentIntensity = typeof config.environmentIntensity === 'number' ? config.environmentIntensity : 1;
                return environment;
            };
            if (config.type !== 'hdr' && typeof config.environmentUrl === 'string' && config.environmentUrl) {
                if (!await loadEnvironment(config.environmentUrl)) return;
            }
            if (transparent) return;
            if (config.type === 'hdr' && typeof config.hdrUrl === 'string' && config.hdrUrl) {
                const texture = await loadEnvironment(config.hdrUrl);
                if (texture && !disposed && version === current) {
                    scene.scene.background = texture;
                    scene.scene.backgroundIntensity = 1;
                }
                return;
            }
            if (config.type === 'image' && typeof config.imageUrl === 'string' && config.imageUrl) {
                const texture = await scene.loaderManager.getTextureLoader().load(config.imageUrl, () => undefined) as Texture;
                if (disposed || version !== current) { texture.dispose(); return; }
                if (config.projection === 'equirectangular') {
                    texture.mapping = EquirectangularReflectionMapping;
                    texture.colorSpace = SRGBColorSpace;
                }
                managed = texture; scene.scene.background = texture; return;
            }
            if (config.type === 'gradient') {
                const canvas = document.createElement('canvas'); canvas.width = 2; canvas.height = 256;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('无法创建场景渐变背景');
                const gradient = context.createLinearGradient(0, 0, 0, 256);
                gradient.addColorStop(0, String(config.gradientTop || w3dGradientDefaults.gradientTop));
                gradient.addColorStop(1, String(config.gradientBottom || w3dGradientDefaults.gradientBottom));
                context.fillStyle = gradient; context.fillRect(0, 0, 2, 256);
                managed = new CanvasTexture(canvas);
                managed.colorSpace = SRGBColorSpace;
                scene.scene.background = managed; return;
            }
            scene.scene.background = new Color(typeof config.color === 'string' ? config.color : w3dSceneDefaults.background.color);
        },
        dispose() { disposed = true; version++; clear(); }
    };
}
