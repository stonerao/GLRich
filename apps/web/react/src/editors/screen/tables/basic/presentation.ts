import { record, type DataRecord } from '@w3d/screen-core';
import { chartTableColumnPresentationActionSchema } from '@w3d/contracts/schemas';

export const presentationKinds = ['text', 'number', 'badge', 'action', 'image', 'resource'] as const;
export type PresentationKind = typeof presentationKinds[number];

export function basicPresentationCommand(input: unknown): DataRecord | null {
    const result = chartTableColumnPresentationActionSchema.safeParse(input);
    if (!result.success) throw Error('表格列显示操作参数无效');
    const { target: _target, field: _field, kind, ...options } = result.data;
    return kind === 'source' ? null : { kind, ...options };
}

export function basicColumnPresentation(value: unknown, key: string): DataRecord | null {
    const entries = record(value);
    if (!Object.hasOwn(entries, key)) return null;
    const presentation = record(entries[key]);
    return presentationKinds.includes(presentation.kind as PresentationKind) ? presentation : null;
}

export function patchBasicColumnPresentation(option: DataRecord, key: string, patch: DataRecord | null) {
    const entries = { ...record(option.columnPresentation) };
    if (patch === null) delete entries[key];
    else Object.defineProperty(entries, key, { value: { ...record(Object.hasOwn(entries, key) ? entries[key] : undefined), ...patch }, enumerable: true, configurable: true, writable: true });
    if (Object.keys(entries).length) option.columnPresentation = entries; else delete option.columnPresentation;
}

export function formatBasicPresentation(value: unknown, presentation: DataRecord, rawText: string) {
    if (presentation.kind === 'image' || presentation.kind === 'resource') {
        return String(presentation.label || (presentation.kind === 'image' ? '表格图片' : '打开资源'));
    }
    let text = rawText;
    if (presentation.kind === 'number' && value !== null && value !== undefined && value !== '') {
        const numeric = typeof value === 'number' || typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
        const digits = typeof value === 'string' ? value.replace(/[^0-9]/g, '').replace(/^0+/, '').length : 0;
        const precision = Number(presentation.precision), fixed = presentation.precision !== null && presentation.precision !== undefined && Number.isInteger(precision) && precision >= 0 && precision <= 12;
        if (Number.isFinite(numeric) && digits <= 15 && (fixed || presentation.grouping === true)) {
            text = new Intl.NumberFormat('zh-CN', { useGrouping: presentation.grouping === true, ...(fixed ? { minimumFractionDigits: precision, maximumFractionDigits: precision } : { maximumFractionDigits: 20 }) }).format(numeric);
        }
    }
    if (value === null || value === undefined) return text;
    return String(presentation.prefix ?? '') + text + String(presentation.suffix ?? '');
}
