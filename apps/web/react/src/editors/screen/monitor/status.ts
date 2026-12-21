export type StatusTone = 'normal' | 'warning' | 'danger' | 'offline' | 'unknown'
export interface StatusRule { value: string; label: string; tone: StatusTone }
export const defaultStatusRules: StatusRule[] = [
  { value: 'running', label: '运行', tone: 'normal' }, { value: 'idle', label: '空闲', tone: 'normal' },
  { value: 'maintenance', label: '检修', tone: 'warning' }, { value: 'alarm', label: '告警', tone: 'danger' },
  { value: 'offline', label: '离线', tone: 'offline' }
]
export function resolveStatus(value: unknown, rules: StatusRule[]): StatusRule {
  if (value !== null && value !== undefined && value !== '') {
    const rule = rules.find(item => item.value === String(value))
    if (rule) return rule
  }
  return { value: 'unknown', label: '未知', tone: 'unknown' }
}
export const statusSymbols: Record<StatusTone, string> = { normal: '●', warning: '▲', danger: '!', offline: '○', unknown: '?' }
