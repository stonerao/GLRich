import { useSyncExternalStore } from 'react';
import { editorStorageKey, readEditorStorage } from '../../../shared/editor-storage';

interface Preferences { recent: string[]; error: string }
const recentsKey = editorStorageKey('chartRecents');
let snapshot: Preferences | undefined;
const listeners = new Set<() => void>();
function readRecents() {
    try {
        const value: unknown = JSON.parse(readEditorStorage('chartRecents') || '[]');
        return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string' && Boolean(item)))] : [];
    } catch { return []; }
}
const read = (): Preferences => ({ recent: readRecents().slice(0, 20), error: '' });
const getSnapshot = () => snapshot ??= read();
function publish(next: Preferences) { snapshot = next; listeners.forEach(listener => listener()); }
function storageChanged(event: StorageEvent) { if (event.storageArea === localStorage && (!event.key || event.key === recentsKey)) publish(read()); }
function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1) window.addEventListener('storage', storageChanged);
    return () => { listeners.delete(listener); if (!listeners.size) window.removeEventListener('storage', storageChanged); };
}
export function recordLibraryUse(key: string) {
    const recent = [key, ...getSnapshot().recent.filter(value => value !== key)].slice(0, 20);
    const next = { recent, error: '' };
    try { localStorage.setItem(recentsKey, JSON.stringify(recent)); }
    catch { next.error = '组件库偏好暂存于当前会话，浏览器存储写入失败'; }
    publish(next);
}
export const useLibraryPreferences = () => useSyncExternalStore(subscribe, getSnapshot);
