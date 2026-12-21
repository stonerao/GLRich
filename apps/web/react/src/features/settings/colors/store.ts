import { useSyncExternalStore } from 'react';
import type { ColorSwatch } from '@w3d/ui';
import { editorStorageKey, readEditorStorage } from '../../../shared/editor-storage';
import { storedAccent } from './model';

export const appAccentKey = editorStorageKey('design');
const listeners = new Set<() => void>();
let previousRaw: string | null | undefined;
let snapshot: ColorSwatch | null = null;

function readStored(raw: string | null): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(raw || '{}');
        return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    } catch { return {}; }
}

export function getLegacyDesignSettings() { return readStored(readEditorStorage('design')); }

export function getAppAccent() {
    const raw = readEditorStorage('design');
    if (raw !== previousRaw) {
        snapshot = storedAccent(readStored(raw));
        previousRaw = raw;
    }
    return snapshot;
}

export function setAppAccent(color: ColorSwatch | null) {
    const stored = getLegacyDesignSettings();
    if (color) Object.assign(stored, { appTheme: color.hex, appThemeDetail: color });
    else {
        delete stored.appTheme;
        delete stored.appThemeDetail;
    }
    localStorage.setItem(appAccentKey, JSON.stringify(stored));
    listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
    const changed = (event: StorageEvent) => {
        if (event.storageArea === localStorage && (event.key === appAccentKey || event.key === null)) listener();
    };
    listeners.add(listener);
    window.addEventListener('storage', changed);
    return () => { listeners.delete(listener); window.removeEventListener('storage', changed); };
}

export function useAppAccent() { return useSyncExternalStore(subscribe, getAppAccent); }
