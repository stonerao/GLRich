import type { CSSProperties } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { option } from '../../components/Decorates/Mores/Number/defaults';

export type NumberOption = typeof option;
export type NumberRule = NumberOption['conditionalRender']['rules'][number] & DataRecord;
export function numberRule(value: number | null, configuration: unknown): NumberRule | null {
    const config = configuration as NumberOption['conditionalRender'] | undefined;
    if (value === null || !config?.enabled) return null;
    for (const rule of config.rules || []) {
        if (!rule.enabled) continue;
        const threshold = rule.value;
        const matches =
            rule.operator === 'gte'
                ? value >= threshold
                : rule.operator === 'gt'
                  ? value > threshold
                  : rule.operator === 'lte'
                    ? value <= threshold
                    : rule.operator === 'lt'
                      ? value < threshold
                      : rule.operator === 'eq'
                        ? value === threshold
                        : rule.operator === 'neq' && value !== threshold;
        if (matches) return rule as NumberRule;
    }
    return null;
}
export function numberTextStyle(color: string, end: string, angle: number): CSSProperties {
    return end && end !== color
        ? {
              background: `linear-gradient(${angle}deg,${color},${end})`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text'
          }
        : { color };
}
export function formatNumber(value: number | null, precision: number, separator: boolean) {
    return value === null
        ? '—'
        : new Intl.NumberFormat('en-US', {
              useGrouping: separator,
              minimumFractionDigits: Math.max(0, Math.min(100, Math.trunc(precision))),
              maximumFractionDigits: Math.max(0, Math.min(100, Math.trunc(precision)))
          }).format(value);
}
