import type { InsightTheme, Palette } from './theme-types'

export const insightThemes: Record<InsightTheme, Palette> = {
  'bi-light': {
    background: '#ffffff', surface: '#f3f6fa', text: '#172b44', muted: '#53677f', border: '#dce4ee',
    accent: '#2468c7', success: '#168060', warning: '#a8680a', danger: '#c44040',
    colors: ['#2468c7', '#168060', '#b5741b', '#677f9d', '#c44040', '#208399']
  },
  'industrial-dark': {
    background: '#0d1b2c', surface: '#14273d', text: '#e2ecf8', muted: '#9bb0c9', border: '#29435e',
    accent: '#6cb6ff', success: '#57cfab', warning: '#e8b95b', danger: '#ff8282',
    colors: ['#6cb6ff', '#57cfab', '#e8b95b', '#af9fe8', '#ff8282', '#73d4df']
  },
  'command-dark': {
    background: '#102223', surface: '#173234', text: '#e0f2ee', muted: '#9cbbb6', border: '#315452',
    accent: '#6ed7ba', success: '#88d592', warning: '#e4c46e', danger: '#ff9191',
    colors: ['#6ed7ba', '#88b9e8', '#e4c46e', '#b6a1df', '#ff9191', '#a7c78c']
  },
  alumina: {
    background: '#001924', surface: 'rgba(14, 35, 48, 0.6)', text: '#e2e8f0', muted: '#a8d8ff', border: 'rgba(58, 124, 168, 0.3)',
    accent: '#00f7ee', success: '#53d5b2', warning: '#ffb454', danger: '#f6ad55',
    colors: ['#00f7ee', '#63b3ed', '#68d391', '#f6ad55', '#dc9273', '#b9e8ff']
  }
}

export const insightThemeOptions = [
  { label: '浅色 BI', value: 'bi-light' }, { label: '深色工业', value: 'industrial-dark' },
  { label: '深色指挥', value: 'command-dark' }, { label: '铝厂源主题', value: 'alumina' }
]

export function insightStyle(theme: InsightTheme, density: string, presentation?: 'production') {
  const palette = insightThemes[theme] || insightThemes['bi-light']
  return {
    '--insight-bg': palette.background, '--insight-surface': palette.surface, '--insight-text': palette.text,
    '--insight-muted': palette.muted, '--insight-border': palette.border, '--insight-accent': palette.accent,
    '--insight-success': palette.success, '--insight-warning': palette.warning, '--insight-danger': palette.danger,
    '--insight-gap': density === 'compact' ? '8px' : density === 'comfortable' ? '20px' : '12px',
    '--insight-row': density === 'compact' ? '28px' : density === 'comfortable' ? '44px' : '36px',
    ...(theme === 'alumina' ? {
      '--insight-panel-bg': 'linear-gradient(90deg, rgba(0, 25, 36, 0.88), rgba(0, 25, 36, 0.6))',
      '--insight-font-size': '14px', '--insight-line-height': '1.5',
      '--insight-title-font': 'youshebiaoti, "Microsoft YaHei", sans-serif', '--insight-title-size': '20px', '--insight-title-weight': '400', '--insight-title-line-height': '1.5',
      '--insight-radius': '4px', '--insight-control-bg': 'rgba(26, 32, 44, 0.45)',
      '--insight-hover-bg': 'rgba(49, 130, 206, 0.2)', '--insight-scrollbar': '#315567 transparent', '--insight-scrollbar-width': 'thin',
      ...(presentation === 'production' ? {
        '--insight-bg': 'rgba(5, 26, 37, 0.93)', '--insight-panel-bg': 'rgba(5, 26, 37, 0.93)', '--insight-surface': '#0b2632', '--insight-text': '#edf7fa',
        '--insight-muted': '#b5d1db', '--insight-accent': '#63e8ef', '--insight-border': '#335561',
        '--insight-line-height': '1.6', '--insight-detail-title-size': '25px', '--insight-detail-metric-size': '20px',
        '--insight-detail-padding': '0', '--insight-detail-body-padding': '16px 20px 20px', '--insight-detail-toggle-padding': '12px 18px',
        '--insight-detail-border': '1px solid #335561', '--insight-detail-border-left': '1px solid #335561', '--insight-detail-radius': '5px',
        '--insight-detail-description-size': '12px', '--insight-detail-description-line': '1.9', '--insight-detail-unit-size': '10px',
        '--insight-detail-metrics-display': 'grid', '--insight-detail-metrics-columns': 'repeat(2, minmax(0, 1fr))', '--insight-detail-metric-display': 'grid',
        '--insight-shipping-background': '#133b43', '--insight-shipping-color': '#bcebd5', '--insight-shipping-padding': '9px 12px', '--insight-shipping-size': '11px',
        '--insight-control-bg': '#0b2632', '--insight-hover-bg': '#153b46', '--insight-scrollbar': '#456e7c transparent'
      } : {})
    } : {})
  }
}
