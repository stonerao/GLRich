import type { AssetRecord } from '@w3d/contracts';
import { createDocumentComponent, type W3DCommand, type W3DProject } from '../../core/index.js';

export function assetFormat(asset: AssetRecord): string {
    const fileDetails = asset.metadata?.fileDetails as Record<string, unknown> | undefined;
    const allowed = asset.category === 'splat' ? ['ply', 'splat', 'ksplat', 'spz'] : ['glb', 'gltf', 'fbx'];
    const extensions = [asset.fileName, asset.name, asset.url].map(value => {
        const name = String(value || '').split(/[?#]/)[0], dot = name.lastIndexOf('.');
        return dot < 0 ? '' : name.slice(dot + 1);
    });
    for (const candidate of [asset.type, fileDetails?.fileType, ...extensions]) {
        const format = String(candidate || '').toLowerCase().replace(/^\./, '');
        if (allowed.includes(format)) return format;
    }
    return '';
}

/** 手动使用与画布拖放复用同一文档命令，资源 URL 始终来自宿主。 */
export function assetCommand(asset: AssetRecord, project: W3DProject, position = [0, 0, 0]): W3DCommand {
    if (asset.category === 'hdr' || asset.category === 'image') return { type: 'update_scene', config: {
        background: { type: asset.category, [asset.category === 'hdr' ? 'hdrUrl' : 'imageUrl']: asset.url }
    } };
    const type = ({ model: 'ModelLoader', splat: 'GaussianSplatLoader', geojson: 'GeoJSONLoader' } as Record<string, string>)[asset.category];
    if (!type) throw new Error('该资源类型暂不支持直接使用');
    const component = createDocumentComponent(type, project.components), format = assetFormat(asset);
    component.config = { ...component.config, url: asset.url, position, ...(format ? { format } : {}),
        ...(asset.category === 'model' || asset.category === 'splat' ? { scale: 1 } : {}),
        ...(asset.category === 'splat' ? { gpuAcceleratedSort: false, sharedMemoryForWorkers: false } : {}),
        ...(asset.category === 'geojson' ? { sourceType: 'url', data: null } : {}) };
    return { type: 'add_component', component };
}
