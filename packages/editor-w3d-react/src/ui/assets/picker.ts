import type { AssetRecord } from '@w3d/contracts';

const extensions: Record<string, string[]> = { model: ['glb', 'gltf', 'fbx', 'obj', 'stl'], splat: ['ply', 'splat', 'ksplat', 'spz'], texture: ['png', 'jpg', 'jpeg', 'webp', 'ktx2', 'dds', 'bmp', 'tga'], hdr: ['hdr', 'exr'], geojson: ['geojson', 'json'], image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'] };
export const assetKey = (asset: AssetRecord) => typeof asset.id + ':' + String(asset.id);
export function assetExtension(asset: AssetRecord): string {
    for (const value of [asset.fileName, asset.name, asset.url]) {
        const text = String(value || '').trim().toLowerCase().split(/[?#]/)[0], index = text.lastIndexOf('.');
        if (index >= 0 && index < text.length - 1) return text.slice(index + 1);
    }
    return /^[a-z0-9]+$/i.test(asset.type || '') ? String(asset.type).toLowerCase() : '';
}
export function inAssetCategory(asset: AssetRecord, category: string): boolean {
    const target = category.trim().toLowerCase();
    return !target || asset.category?.trim().toLowerCase() === target || Boolean(extensions[target]?.includes(assetExtension(asset)));
}
export function fuzzyAsset(asset: AssetRecord, keyword: string): boolean {
    const raw = keyword.trim().toLowerCase(), normalize = (value: string) => value.toLowerCase().replace(/[\s_\-./\\]+/g, ''), query = normalize(raw);
    if (!raw) return true;
    return [asset.name, asset.fileName, asset.url].some(value => {
        if (!value) return false;
        if (value.toLowerCase().includes(raw)) return true;
        const text = normalize(value); let at = 0;
        for (const char of text) if (char === query[at]) at++;
        return at === query.length;
    });
}
export function matchesCurrentAsset(asset: AssetRecord, value: string): boolean {
    return Boolean(value.trim()) && [asset.url, asset.id, asset.resourceId, asset.fileName, asset.name].some(item => item !== undefined && String(item).trim() === value.trim());
}
export function assetSize(bytes: number): string { return bytes < 1024 ? bytes + ' B' : bytes < 1024 * 1024 ? (bytes / 1024).toFixed(2) + ' KB' : (bytes / 1024 / 1024).toFixed(2) + ' MB'; }
