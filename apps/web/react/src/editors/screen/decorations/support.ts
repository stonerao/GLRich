import type { CSSProperties } from 'react';
import { color } from 'echarts/core';

export const alpha = (value: string, opacity: number) => color.modifyAlpha(value, opacity) || value;
export function parseStyle(value: string): CSSProperties {
    return Object.fromEntries(
        value
            .split(';')
            .map((part) => {
                const colon = part.indexOf(':');
                return [
                    part
                        .slice(0, colon)
                        .trim()
                        .replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
                    part.slice(colon + 1).trim()
                ];
            })
            .filter(([name]) => name)
    );
}
