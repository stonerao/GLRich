import type { CSSProperties } from 'react';
import { insightStyle, insightThemes } from '../../charts/analysis/themes';
import type { InsightTheme } from '../../charts/analysis/theme-types';

export function workspaceAppearance(theme: unknown, density: unknown): CSSProperties {
    const name = typeof theme === 'string' && Object.hasOwn(insightThemes, theme) ? theme as InsightTheme : 'bi-light';
    return {
        ...insightStyle(name, typeof density === 'string' ? density : 'standard'),
        '--mogl-bg': 'var(--insight-bg)', '--mogl-surface': 'var(--insight-bg)', '--mogl-surface-raised': 'var(--insight-surface)', '--mogl-surface-hover': 'var(--insight-border)',
        '--mogl-border': 'var(--insight-border)', '--mogl-border-strong': 'var(--insight-accent)', '--mogl-text': 'var(--insight-text)', '--mogl-text-secondary': 'var(--insight-muted)', '--mogl-text-muted': 'var(--insight-muted)',
        '--mogl-accent': 'var(--insight-accent)', '--mogl-accent-ink': 'var(--insight-bg)', '--mogl-accent-subtle': 'var(--insight-surface)', '--mogl-danger': 'var(--insight-danger)', '--mogl-danger-subtle': 'var(--insight-surface)',
        '--mogl-error': 'var(--insight-danger)', '--mogl-success': 'var(--insight-success)', '--mogl-warning': 'var(--insight-warning)', colorScheme: name === 'bi-light' ? 'light' : 'dark'
    } as CSSProperties;
}
