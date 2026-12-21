import type { DataRecord } from '@w3d/screen-core';

export function legendPosition(legend: DataRecord, axis: 'x' | 'y'): string {
    const [alias, near, far] = axis === 'x' ? ['x', 'left', 'right'] : ['y', 'top', 'bottom'];
    if (legend[alias] !== undefined && legend[alias] !== null) return axis === 'y' && legend[alias] === 'middle' ? 'center' : String(legend[alias]);
    if (legend[near] !== undefined && legend[near] !== null) return String(legend[near]);
    return legend[far] !== undefined && legend[far] !== null ? far + ':' + legend[far] : '';
}

export function setLegendPosition(legend: DataRecord, axis: 'x' | 'y', raw: string | number | null) {
    const [alias, near, far] = axis === 'x' ? ['x', 'left', 'right'] : ['y', 'top', 'bottom'];
    delete legend[alias]; delete legend[near]; delete legend[far];
    const value = String(raw ?? '').trim();
    if (!value) return;
    const lower = value.toLowerCase(), normalized = axis === 'y' && lower === 'middle' ? 'center' : lower;
    if ((axis === 'x' ? ['left', 'center', 'right'] : ['top', 'center', 'bottom']).includes(normalized)) { legend[alias] = normalized; return; }
    const match = value.match(axis === 'x' ? /^right\s*:\s*(.+)$/i : /^bottom\s*:\s*(.+)$/i), payload = match ? match[1].trim() : value;
    legend[match ? far : near] = /^-?\d+(\.\d+)?$/.test(payload) ? Number(payload) : payload;
}
