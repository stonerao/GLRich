import { useSyncExternalStore } from 'react';
import { editorStorageKey, readEditorStorage } from '../../shared/editor-storage';

export interface SystemSettings {
    asideAllCollapsed: boolean;
    changeLangReload: boolean;
    chartToolsStatusHide: boolean;
    chartMoveDistance: number;
    chartAlignRange: number;
}
export const systemSettingsKey = editorStorageKey('systemSettings');
const defaults: SystemSettings = { asideAllCollapsed: true, changeLangReload: false, chartToolsStatusHide: false, chartMoveDistance: 5, chartAlignRange: 10 };
let previousRaw: string | null | undefined, snapshot = defaults;
const listeners = new Set<() => void>();
function readStored(): Record<string, unknown> {
    try { const value: unknown = JSON.parse(readEditorStorage('systemSettings') || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
    catch { return {}; }
}
export function getSystemSettings(): SystemSettings {
    const raw = readEditorStorage('systemSettings');
    if (raw !== previousRaw) {
        const stored = readStored(), next = { ...defaults };
        for (const key of ['asideAllCollapsed', 'changeLangReload', 'chartToolsStatusHide'] as const) if (typeof stored[key] === 'boolean') next[key] = stored[key];
        for (const [key, min] of [['chartMoveDistance', 1], ['chartAlignRange', 10]] as const) { const value = stored[key]; if (typeof value === 'number' && Number.isFinite(value) && value >= min) next[key] = value; }
        previousRaw = raw; snapshot = next;
    }
    return snapshot;
}
export function setSystemSettings(patch: Partial<SystemSettings>) {
    localStorage.setItem(systemSettingsKey, JSON.stringify({ ...readStored(), ...getSystemSettings(), ...patch }));
    listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
    const changed = (event: StorageEvent) => { if (event.storageArea === localStorage && (event.key === systemSettingsKey || event.key === null)) listener(); };
    listeners.add(listener); window.addEventListener('storage', changed);
    return () => { listeners.delete(listener); window.removeEventListener('storage', changed); };
}
export function useSystemSettings() { return useSyncExternalStore(subscribe, getSystemSettings); }
