import { record, type DataRecord } from '@w3d/screen-core';
export { previewDocument } from '@w3d/screen-core';

export interface PreviewSize {
    width: number;
    height: number;
}
export type PreviewMode = 'fit' | 'cover' | 'scrollY' | 'scrollX' | 'full' | 'none';
const modes: PreviewMode[] = ['fit', 'cover', 'scrollY', 'scrollX', 'full', 'none'];
export const previewMode = (value: unknown): PreviewMode =>
    modes.includes(value as PreviewMode) ? (value as PreviewMode) : 'fit';

export function previewViewport(canvas: PreviewSize, host: PreviewSize, mode: PreviewMode) {
    const x = host.width / canvas.width,
        y = host.height / canvas.height;
    const fit = Math.min(x, y),
        cover = Math.max(x, y);
    const scales: Record<PreviewMode, [number, number]> = {
        fit: [fit, fit],
        cover: [cover, cover],
        scrollY: [x, x],
        scrollX: [y, y],
        full: [x, y],
        none: [1, 1]
    };
    const [scaleX, scaleY] = scales[mode];
    const width = canvas.width * scaleX,
        height = canvas.height * scaleY;
    const centered = ['fit', 'cover', 'full'].includes(mode);
    return {
        scaleX,
        scaleY,
        width,
        height,
        left: centered ? (host.width - width) / 2 : 0,
        top: centered ? (host.height - height) / 2 : 0,
        overflowX: mode === 'scrollX' || mode === 'none' ? ('auto' as const) : ('hidden' as const),
        overflowY: mode === 'scrollY' || mode === 'none' ? ('auto' as const) : ('hidden' as const)
    };
}

export function previewProfile(config: DataRecord, size: PreviewSize) {
    const profiles =
        config.responsiveEnabled && Array.isArray(config.responsiveProfiles)
            ? config.responsiveProfiles
                  .map(record)
                  .map((profile) => ({
                      ...profile,
                      width: Math.max(1, Number(profile.width || 0)),
                      height: Math.max(1, Number(profile.height || 0))
                  }))
                  .filter((profile) => Boolean(profile.width && profile.height))
            : [];
    const ratio = size.width / Math.max(1, size.height);
    const rank = (profile: DataRecord) => {
        const profileRatio = Number(profile.width) / Number(profile.height);
        const landscape = profileRatio >= 1,
            targetLandscape = ratio >= 1;
        return [
            Number(landscape !== targetLandscape),
            Math.abs(profileRatio - ratio),
            Math.abs(Number(profile.width) * Number(profile.height) - size.width * size.height)
        ];
    };
    return profiles.reduce<DataRecord | null>((best, current) => {
        if (!best) return current;
        const previous = rank(best),
            next = rank(current);
        const index = next.findIndex((value, index) => value !== previous[index]);
        return index >= 0 && next[index] < previous[index] ? current : best;
    }, null);
}

export function previewFilter(config: DataRecord) {
    if (!config.filterShow) return {};
    return {
        opacity: typeof config.opacity === 'number' ? config.opacity : 1,
        filter: `saturate(${config.saturate ?? 1}) contrast(${config.contrast ?? 1}) hue-rotate(${config.hueRotate ?? 0}deg) brightness(${config.brightness ?? 1})`
    };
}
