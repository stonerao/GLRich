import type { ImgHTMLAttributes } from 'react';
import { useAssetUrl } from '../../../api/assets/provider';

export function layoutClass(...values: unknown[]): string {
    return values.flatMap(value => typeof value === 'string' ? [value] : Array.isArray(value) ? [layoutClass(...value)] : value && typeof value === 'object' ? Object.entries(value).filter(([, enabled]) => enabled).map(([key]) => key) : []).filter(Boolean).join(' ');
}
export function layoutItems(value: unknown): unknown[] {
    return Array.isArray(value) ? value : typeof value === 'number' && Number.isFinite(value) ? Array.from({ length: Math.max(0, Math.floor(value)) }, (_, index) => index + 1) : value && typeof value === 'object' ? Object.values(value) : [];
}
export function layoutText(value: unknown): string {
    return value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
}
export function LayoutImage({ src = '', alt = '', ...props }: ImgHTMLAttributes<HTMLImageElement>) {
    const { url, error } = useAssetUrl(src);
    return <img {...props} src={url || undefined} alt={alt} title={error || props.title} />;
}
