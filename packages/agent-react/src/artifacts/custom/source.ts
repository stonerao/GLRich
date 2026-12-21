import type { DataRecord } from '@w3d/screen-core';

export interface CustomSource { template: string; script: string; style: string; manifest: DataRecord }
export interface CustomComponent extends CustomSource {
    id: string; name: string; description: string | null; previewImage: string | null;
    status: 'draft' | 'published' | 'archived'; version: number; createdBy: string | null;
    createdAt: string; updatedAt: string; publishedAt: string | null;
}
export interface CustomVersion extends CustomSource { id: string; componentId: string; version: number; previewImage: string | null; summary: string; createdAt: string; name?: string; description?: string | null }
export function normalizeManifest(value: unknown): DataRecord {
    const manifest = value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
    return { dataSchema: [], visualChannels: [], events: [], exposedProperties: [], ...manifest };
}
export function parseManifest(text: string): DataRecord {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Manifest 必须为对象');
    return normalizeManifest(value);
}
export function stableJson(value: unknown): string {
    if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, child]) => JSON.stringify(key) + ':' + stableJson(child)).join(',') + '}';
    return JSON.stringify(value) ?? 'undefined';
}
async function hashText(text: string): Promise<string> {
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(value => value.toString(16).padStart(2, '0')).join('');
}
export async function hashCustomSource(source: CustomSource): Promise<string> {
    return hashText(stableJson({ template: source.template || '', script: source.script || '', style: source.style || '', manifest: normalizeManifest(source.manifest) }));
}
export async function hashCustomState(component: CustomComponent): Promise<string> {
    return hashText(stableJson({ name: component.name, description: component.description ?? null, previewImage: component.previewImage ?? null,
        version: Number(component.version || 0), status: component.status, template: component.template || '', script: component.script || '',
        style: component.style || '', manifest: normalizeManifest(component.manifest) }));
}
export const defaultReactSource: CustomSource = {
    template: '<div class="custom-card"></div>',
    script: `export default function CustomCard({ ctx }) {
  const value = ctx.value;
  return h('div', { className: 'custom-card' },
    h('span', null, ctx.option.componentName || '自定义组件'),
    h('strong', null, value !== null && typeof value === 'object'
      ? JSON.stringify(value) : String(value ?? '—')));
}`,
    style: '.custom-card{height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:12px;padding:20px;color:#e5edf5;background:#14232f;border-radius:12px}.custom-card span{font-size:13px;color:#8ea6b9}.custom-card strong{font-size:24px;overflow-wrap:anywhere}',
    manifest: normalizeManifest({ framework: 'react' })
};
