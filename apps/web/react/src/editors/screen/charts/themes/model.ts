import { record, type DataRecord } from '@w3d/screen-core';

export const defaultPalette = ['#4992ff', '#7cffb2', '#fddd60', '#ff6e76', '#58d9f9', '#05c091', '#ff8a45', '#8d48e3', '#dd79ff', '#f56c6c'];
export const systemThemeIds = new Set(['dark', 'customed', 'macarons', 'walden', 'purplePassion', 'vintage', 'chalk', 'westeros', 'wonderland', 'essos', 'shine', 'roma']);

export function primaryColor(value: unknown, fallback: string) {
    if (typeof value === 'string' && value) return value;
    const stops = record(value).colorStops;
    return String(record(Array.isArray(stops) ? stops[0] : null).color || fallback);
}

export function listThemes(collection: unknown) {
    return Array.isArray(collection)
        ? collection.flatMap((value, index) => record(value).id ? [{ key: String(index), id: String(record(value).id), theme: record(value) }] : [])
        : Object.entries(record(collection)).filter(([, value]) => value !== null && typeof value === 'object' && !Array.isArray(value))
            .map(([key, value]) => ({ key, id: key, theme: record(value) }));
}

export function addThemes(collection: unknown, themes: DataRecord[]): unknown {
    return Array.isArray(collection) || !collection ? [...(Array.isArray(collection) ? collection : []), ...themes]
        : { ...record(collection), ...Object.fromEntries(themes.map(theme => [String(theme.id), theme])) };
}

export function changeTheme(collection: unknown, key: string, theme: DataRecord): unknown {
    if (Array.isArray(collection)) return collection.map((value, index) => String(index) === key ? theme : value);
    return { ...record(collection), [key]: theme };
}

export function removeThemes(collection: unknown, keys: string[]): unknown {
    return Array.isArray(collection) ? collection.filter((_, index) => !keys.includes(String(index)))
        : Object.fromEntries(Object.entries(record(collection)).filter(([key]) => !keys.includes(key)));
}

function legacyColor(value: unknown, fallback: unknown): unknown {
    const config = record(value), angle = Number(config.angle ?? 90);
    if (config.type === 'solid') return config.value || fallback || defaultPalette[0];
    if (config.type !== 'linear' && config.type !== 'radial') return fallback || defaultPalette[0];
    const colorStops = Array.isArray(config.stops) ? config.stops.map(value => ({ ...record(value), offset: Number(record(value).offset) / 100 }))
        : [{ offset: 0, color: defaultPalette[0] }, { offset: 1, color: defaultPalette[1] }];
    if (config.type === 'radial') return { ...config, type: 'radial', x: config.x ?? .5, y: config.y ?? .5, r: config.r ?? .5, colorStops };
    // 保留旧主题百分比色标和线性渐变方向，零度也是有效角度。
    const dx = Math.cos(angle * Math.PI / 180), dy = Math.sin(angle * Math.PI / 180);
    const coordinates = Math.abs(dx) > Math.abs(dy)
        ? dx > 0 ? { x: 0, y: .5, x2: 1, y2: .5 + dy * .5 } : { x: 1, y: .5, x2: 0, y2: .5 - dy * .5 }
        : dy > 0 ? { x: .5, y: 0, x2: .5 + dx * .5, y2: 1 } : { x: .5, y: 1, x2: .5 - dx * .5, y2: 0 };
    return { ...config, ...coordinates, colorStops };
}

export function themePalette(theme: DataRecord): unknown[] {
    const colors = Array.isArray(theme.color) ? theme.color : [];
    return Array.isArray(theme.colorConfigs) && theme.colorConfigs.length
        ? theme.colorConfigs.map((value, index) => legacyColor(value, colors[index])) : colors;
}

export function normalizeChartColors(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(normalizeChartColors);
    if (!value || typeof value !== 'object') return value;
    const result = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeChartColors(item)]));
    if (result.type === 'linear' && Array.isArray(result.colorStops) && result.angle !== undefined) {
        const angle = Number(result.angle) * Math.PI / 180;
        return { ...result, x: .5 - Math.cos(angle) * .5, y: .5 - Math.sin(angle) * .5, x2: .5 + Math.cos(angle) * .5, y2: .5 + Math.sin(angle) * .5 };
    }
    return result;
}

export function renderTheme(theme: DataRecord): DataRecord {
    if (!Array.isArray(theme.colorConfigs) || !theme.colorConfigs.length) return normalizeChartColors(theme) as DataRecord;
    // 旧 colorConfigs 已按旧算法算好坐标，不能再用现代 angle 算法覆盖。
    return { ...normalizeChartColors(theme) as DataRecord, color: themePalette(theme).map(value => {
        if (!value || typeof value !== 'object') return value;
        const projected = { ...record(value) }; delete projected.angle; delete projected.stops;
        return projected;
    }) };
}

export type PaletteAction = { type: 'update' | 'remove' | 'add'; index: number };

export function editThemePalette(theme: DataRecord, colors: unknown[], action: PaletteAction): DataRecord {
    if (!Array.isArray(theme.colorConfigs) || !theme.colorConfigs.length) return { ...theme, color: colors };
    const configs = [...theme.colorConfigs];
    if (action.type === 'remove') configs.splice(action.index, 1);
    else {
        const value = colors[action.index], gradient = record(value), old = record(configs[action.index]);
        configs[action.index] = typeof value === 'string' ? { ...old, type: 'solid', value }
            : { ...old, ...gradient, stops: (Array.isArray(gradient.colorStops) ? gradient.colorStops : []).map(stop => ({ ...record(stop), offset: Number(record(stop).offset) * 100 })) };
        delete record(configs[action.index]).colorStops;
    }
    return { ...theme, colorConfigs: configs, color: colors.map(value => typeof value === 'string' ? value : record((record(value).colorStops as unknown[] || [])[0]).color || defaultPalette[0]) };
}

export function resetThemePalette(theme: DataRecord, colors: string[] = defaultPalette): DataRecord {
    const next: DataRecord = { ...theme, color: [...colors] }; delete next.colorConfigs;
    return next;
}

export function parseThemeFile(contents: string): DataRecord[] {
    const parsed: unknown = JSON.parse(contents), list = Array.isArray(parsed) ? parsed : [parsed];
    if (!list.length) throw Error('文件中没有主题');
    return list.map(value => {
        const theme = record(value), colors = themePalette(theme);
        if (!colors.length || !colors.every(color => typeof color === 'string' || color !== null && typeof color === 'object')) throw Error('主题需要非空 color 或 colorConfigs 数组');
        return { ...theme, id: crypto.randomUUID(), name: String(theme.name || '导入主题') };
    });
}
