import { asRecord, type Config } from '../../core/index.js';
import { alarmPathSegments } from './path.js';

export interface AlarmRule extends Config { id: string; name: string; sourceMode: string; variableName: string; sourcePath: string; operator: string; threshold: unknown; severity: string; enabled: boolean; muted: boolean; triggerDelayMs: number; recoverDelayMs: number; autoClear: boolean; titleTemplate: string; messageTemplate: string; filter: { enabled: boolean; path: string; operator: string; threshold: unknown } }
const severityPriority: Record<string, number> = { critical: 4, major: 3, warning: 2, info: 1 };
export const alarmSeverityPriority = (value: string) => severityPriority[value] || 0;
export function alarmValueText(value: unknown): string { if (value === null || value === undefined) return ''; if (typeof value === 'string') return value; if (typeof value === 'number' || typeof value === 'boolean') return String(value); try { return JSON.stringify(value); } catch { return String(value); } }
const numeric = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
export function compareAlarmValues(value: unknown, operator: string, threshold: unknown, previous: unknown): boolean {
    if (operator === 'changed') return previous !== undefined && alarmValueText(value) !== alarmValueText(previous);
    if (operator === 'contains') return Array.isArray(value) ? value.some(item => alarmValueText(item) === alarmValueText(threshold)) : alarmValueText(value).includes(String(threshold ?? ''));
    const a = numeric(value), b = numeric(threshold);
    if (a !== null && b !== null) { switch (operator) { case '>': return a > b; case '>=': return a >= b; case '<': return a < b; case '<=': return a <= b; case '==': return a === b; case '!=': return a !== b; default: return false; } }
    return operator === '==' ? alarmValueText(value) === alarmValueText(threshold) : operator === '!=' ? alarmValueText(value) !== alarmValueText(threshold) : false;
}
export function alarmNestedValue(value: unknown, path: string): unknown { const keys = alarmPathSegments(path); return keys ? keys.reduce<unknown>((current, key) => current === null || current === undefined ? undefined : (Object(current) as Config)[key], value) : undefined; }
export const hasAlarmThreshold = (operator: string, value: unknown) => operator === 'changed' || value !== null && value !== undefined && (typeof value !== 'string' || value.trim() !== '');
const delay = (value: unknown) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
export function readAlarmRules(value: unknown): AlarmRule[] {
    const rows = Array.isArray(value) ? value : asRecord(value).rules;
    return (Array.isArray(rows) ? rows : []).map((value, index) => { const raw = asRecord(value), filter = asRecord(raw.filter); return { ...raw, id: String(raw.id || 'legacy-alarm-' + index), name: String(raw.name || `${raw.variableName || '变量'}告警`), sourceMode: String(raw.sourceMode || (raw.sourceId ? 'data-source' : 'variable')), variableName: String(raw.variableName || ''), sourcePath: String(raw.sourcePath || ''), operator: String(raw.operator || '>'), threshold: raw.threshold ?? '', severity: String(raw.severity || 'warning'), enabled: raw.enabled !== false, muted: raw.muted === true, triggerDelayMs: delay(raw.triggerDelayMs), recoverDelayMs: delay(raw.recoverDelayMs), autoClear: raw.autoClear !== false, titleTemplate: String(raw.titleTemplate || '{ruleName}'), messageTemplate: String(raw.messageTemplate || '{ruleName} 触发，变量 {variableName} 当前值为 {value}'), filter: { enabled: filter.enabled === true, path: String(filter.path || '').trim(), operator: ['>', '>=', '<', '<=', '==', '!=', 'contains', 'changed'].includes(String(filter.operator)) ? String(filter.operator) : '==', threshold: filter.threshold ?? '' } }; });
}
export function alarmTemplate(template: string, rule: AlarmRule, value: unknown): string {
    const severities: Record<string, string> = { critical: '严重', major: '重要', warning: '告警', info: '提示' }, values: Config = { ruleName: rule.name, variableName: rule.variableName, value: alarmValueText(value), threshold: alarmValueText(rule.threshold), severity: severities[rule.severity] || rule.severity, operator: rule.operator, sourceId: rule.sourceId || '', sourcePath: rule.sourcePath };
    return template.replace(/\{(ruleName|variableName|value|threshold|severity|operator|sourceId|sourcePath)\}/g, (match, key: string) => String(values[key] ?? match));
}
