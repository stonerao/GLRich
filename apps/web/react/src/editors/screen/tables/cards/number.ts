import type { CardSlotConfig } from './types';

export function formatCardNumber(value: unknown, config?: CardSlotConfig['numberConfig']) {
    if (value === null || value === undefined || value === '') return '—';
    const numeric = typeof value === 'number' ? value : parseFloat(String(value));
    if (!Number.isFinite(numeric)) return String(value);
    const text = config?.precision === undefined ? String(numeric) : numeric.toFixed(Math.max(0, Math.min(100, config.precision)));
    return config?.showSeparator ? text.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : text;
}
