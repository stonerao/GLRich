const keys = {
    accessToken: ['GLRICH_ACCESS_TOKEN', 'GO_ACCESS_TOKEN'],
    runtimeAccessToken: ['GLRICH_RUNTIME_ACCESS_TOKEN', 'GO_RUNTIME_ACCESS_TOKEN'],
    rememberedAccount: ['GLRICH_REMEMBERED_ACCOUNT', 'GO_REMEMBERED_ACCOUNT'],
    systemSettings: ['GLRICH_SYSTEM_SETTINGS', 'GO_SYSTEM_SETTING'],
    design: ['GLRICH_DESIGN', 'GO_DESIGN'],
    panel: ['GLRICH_PANEL_CONFIG', 'GO_PANEL_CONFIG'],
    chartLayout: ['GLRICH_CHART_LAYOUT', 'GO_CHART_LAYOUT_STORE', 'GO_CHART_LAYOUT'],
    chartRecents: ['GLRICH_CHART_RECENTS', 'GO_CHART_RECENTS'],
    expandedFolders: ['GLRICH_PROJECT_PAGE_TREE_EXPANDED', 'GO_PROJECT_PAGE_TREE_EXPANDED'],
    customComponents: ['GLRICH_CUSTOM_COMPONENTS', 'GO_CUSTOM_COMPONENTS'],
    blenderPairing: ['glrich-blender-pair', 'vfd-blender-pair']
} as const;

type StorageName = keyof typeof keys;

export function editorStorageKey(name: StorageName, suffix = '') {
    return keys[name][0] + suffix;
}

type EditorStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function readEditorStorage(name: StorageName, suffix = '', storage: EditorStorage = localStorage): string | null {
    const key = editorStorageKey(name, suffix);
    const current = storage.getItem(key);
    if (current !== null) return current;
    for (const alias of keys[name].slice(1)) {
        const oldKey = alias + suffix;
        const value = storage.getItem(oldKey);
        if (value === null) continue;
        try {
            storage.setItem(key, value);
            storage.removeItem(oldKey);
        } catch {
            // 存储空间不足时仍可继续使用旧值，下次读取会重试。
        }
        return value;
    }
    return null;
}

export function removeEditorStorage(name: StorageName) {
    for (const key of keys[name]) localStorage.removeItem(key);
}
