import type { AssetRecord, AssetScope } from '@w3d/contracts';
import { createComponentMetadata } from '@w3d/components/catalog';
import { fieldPatch, readPath, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import type { AssetPickerRequest } from '../ResourcePicker.js';
import { assetFormat } from '../assets/use.js';
import { geojsonSourcePatch } from '../geojson/data.js';

export interface ComponentAssetPickerParams { componentId?: string; id?: string; field?: string; category?: string; scope?: string; keyword?: string; path?: string }
export function componentAssetRequest(project: W3DProject, selection: string | null, params: ComponentAssetPickerParams): AssetPickerRequest & { componentId: string } {
    const id = String(params.componentId || params.id || selection || '').trim();
    const component = project.components.find(item => item.id === id);
    if (!component) throw new Error(id ? '未找到组件：' + id : '请先选择一个组件');
    const field = String(params.field || 'url').trim() || 'url', category = String(params.category || (component.type === 'HDRLoader' ? 'hdr' : 'model')).trim();
    const scope = String(params.scope || 'project').trim();
    if (!['project', 'public', 'all'].includes(scope)) throw new Error('无效的资源范围');
    const metadata = createComponentMetadata(component.type)?.configSchema?.find(item => item.key === field);
    return { componentId: component.id, field, category, scope: scope as AssetScope, keyword: String(params.keyword || '').trim(), path: params.path, label: metadata?.label || '组件资源', currentValue: String(readPath(component.config, field) ?? '').trim() };
}
export function componentAssetPatch(component: W3DComponent, field: string, asset: AssetRecord): Config {
    if (field === 'url' && component.type === 'GeoJSONLoader') return geojsonSourcePatch('url', asset.url);
    const patch = fieldPatch(field, asset.url);
    if (field === 'url' && ['ModelLoader', 'GaussianSplatLoader'].includes(component.type)) {
        const format = assetFormat({ ...asset, category: component.type === 'GaussianSplatLoader' ? 'splat' : 'model' });
        if (format) patch.format = format;
    }
    return patch;
}
