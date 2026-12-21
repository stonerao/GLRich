import { record, type DataRecord } from '@w3d/screen-core';

export function basicTitleFallback(value: unknown, fallback: string) {
    return value == null || typeof value === 'function' ? fallback : String(value);
}

export function basicColumnTitle(key: string, fallback: string, value: unknown) {
    const titles = record(value);
    return Object.hasOwn(titles, key) && typeof titles[key] === 'string' ? titles[key] : fallback;
}

export function setBasicColumnTitle(option: DataRecord, key: string, title: string | null) {
    const previous = record(option.columnTitles);
    if (title === null && !Object.hasOwn(previous, key)) return;
    const titles = { ...previous };
    if (title === null) delete titles[key];
    else Object.defineProperty(titles, key, { value: title, enumerable: true, configurable: true, writable: true });
    if (Object.keys(titles).length) option.columnTitles = titles; else delete option.columnTitles;
}
