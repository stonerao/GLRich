import { record, type DataRecord } from '@w3d/screen-core';

export const defaultDepthTools = { exportImage: false, zoomPreview: false, backgroundColor: '', dataZoom: false };
export const defaultBarParticle = { enabled: false, count: 30, size: 2, speed: 1, color: 'rgba(255, 255, 255, 0.8)' };
export const depthToolRoots: Record<string, string> = { Bar25D: 'bar25D', Mixed25D: 'mixed25D', Pie25D: 'pie25D' };

export function readDepthTools(option: DataRecord, root: string) {
    const tools = { ...record(record(option[root]).tools) };
    for (const [key, value] of Object.entries(defaultDepthTools)) if (tools[key] === undefined && !(root === 'pie25D' && key === 'dataZoom')) tools[key] = value;
    return tools as DataRecord & typeof defaultDepthTools;
}

export function readBarParticle(option: DataRecord) {
    const particle = { ...record(record(option.bar25D).particle) };
    for (const [key, value] of Object.entries(defaultBarParticle)) if (particle[key] === undefined) particle[key] = value;
    return particle as DataRecord & { enabled: boolean; count: number | null; size: number | null; speed: number | null; color: string };
}
