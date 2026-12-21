import { componentText, datasetHeaderCount, datasetRows, record, type ScreenComponent } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';

export const mediaSourceReady = (data?: ScreenRendererProps['dataState']) =>
    !data?.remote || (!data.loading && !data.error);

export function carouselSources(component: ScreenComponent): string[] {
    const data = component.option.dataset, rows = Array.isArray(data) ? data : record(data).source;
    if (!Array.isArray(rows)) return typeof data === 'string' && data ? [data] : [];
    const headerCount = datasetHeaderCount(data, true);
    const dimensions = record(data).dimensions;
    const inferred = headerCount && (!Array.isArray(dimensions) || !dimensions.length) ? datasetRows(data, true).dimensions : undefined;
    return rows.slice(headerCount).map(row => {
        const dataset = Array.isArray(data) ? [row] : { ...record(data), ...(inferred ? { dimensions: inferred } : {}), sourceHeader: false, source: [row] };
        return componentText({ ...component, option: { ...component.option, dataset } }, 'url');
    });
}

export function frameUrl(value: string, base?: string) {
    try {
        const url = new URL(value.trim(), base);
        return ['http:', 'https:'].includes(url.protocol) && url.hostname ? value.trim() : '';
    } catch { return ''; }
}
