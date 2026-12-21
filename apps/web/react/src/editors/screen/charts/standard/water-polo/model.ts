import { record, type DataRecord } from '@w3d/screen-core';

export function readWaterPoloStyle(value: unknown): DataRecord {
    const series = structuredClone(record(value)), outline = record(series.outline), background = record(series.backgroundStyle);
    return { amplitude: 5, waveCount: 1, waveAnimation: true, animationDuration: 1000, period: 2000, ...series,
        outline: { show: true, borderDistance: 5, ...outline, itemStyle: { borderWidth: 5, borderColor: '#1473dc', ...record(outline.itemStyle) } },
        backgroundStyle: { color: 'rgba(51, 66, 127, 0.7)', ...background }
    };
}

export function waterPoloBackground(series: DataRecord): string {
    const color = record(series.backgroundStyle).color;
    return typeof color === 'string' && color ? color : String(record((Array.isArray(record(color).colorStops) ? record(color).colorStops as unknown[] : [])[0]).color || 'rgba(51, 66, 127, 0.7)');
}

function readGradient(option: DataRecord, name: 'waveGradient' | 'innerGradient'): DataRecord {
    const config = structuredClone(record(option[name])), series = record(Array.isArray(option.series) ? option.series[0] : option.series);
    const fallback = name === 'waveGradient' ? config.startColor || (Array.isArray(series.color) ? series.color[0] : undefined) || '#446bf5' : record(series.backgroundStyle).color ?? config.startColor ?? 'rgba(51, 66, 127, 0.7)';
    const paint = config.enabled ? { type: 'linear', angle: config.angle ?? 180, colorStops: [{ color: config.startColor || '#446bf5' }, { color: config.endColor || '#2ca3e2' }] } : fallback;
    const gradient = record(paint), stops = Array.isArray(gradient.colorStops) ? gradient.colorStops : [];
    const angle = gradient.angle ?? (Math.atan2(Number(gradient.y2 ?? 1) - Number(gradient.y ?? 0), Number(gradient.x2 ?? 0) - Number(gradient.x ?? 0)) * 180 / Math.PI + 360) % 360;
    return { ...config, enabled: typeof paint !== 'string', startColor: typeof paint === 'string' ? paint : record(stops[0]).color || '#446bf5', endColor: record(stops[1]).color || config.endColor || '#2ca3e2', angle: typeof paint === 'string' ? config.angle ?? 180 : angle };
}

export function readWaveGradient(option: DataRecord): DataRecord { return readGradient(option, 'waveGradient'); }
export function readInnerGradient(option: DataRecord): DataRecord { return readGradient(option, 'innerGradient'); }

export function setWaveGradient(option: DataRecord, patch: DataRecord) {
    const config = { ...readWaveGradient(option), ...patch };
    option.waveGradient = config;
    const series = record(Array.isArray(option.series) ? option.series[0] : option.series);
    series.color = config.enabled ? [{ type: 'linear', angle: config.angle, colorStops: [{ offset: 0, color: config.startColor }, { offset: 1, color: config.endColor }] }] : [config.startColor];
}

export function syncWaterPoloInnerGradient(option: DataRecord) {
    const config = record(option.innerGradient), series = record(Array.isArray(option.series) ? option.series[0] : option.series);
    series.backgroundStyle = { ...record(series.backgroundStyle), color: config.enabled ? { type: 'linear', angle: config.angle ?? 180, colorStops: [{ offset: 0, color: config.startColor || '#446bf5' }, { offset: 1, color: config.endColor || '#2ca3e2' }] } : config.startColor || 'rgba(51, 66, 127, 0.7)' };
}
