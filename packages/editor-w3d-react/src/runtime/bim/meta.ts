import { DEFAULT_BIM_RUNTIME_STYLE } from '@w3d/model';
import type { BimBinding, BimElement, Config } from '../../core/index.js';
import type { ActiveAlarm, AlarmSnapshot } from '../alarms/runtime.js';
import { alarmSeverityPriority } from '../alarms/values.js';

export function isBimVariableActive(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
    if (typeof value === 'string') return value.trim() !== '' && value !== '0' && value.toLowerCase() !== 'false';
    if (Array.isArray(value)) return value.length > 0;
    if (value && typeof value === 'object') return Object.keys(value).length > 0;
    return Boolean(value);
}
export interface BimElementMeta { status: string; label: string; color: string; priority: number; emissiveIntensity: number; style: Config; variableValue: unknown; activeAlarm: ActiveAlarm | null; activeAlarmCount: number; unavailableRules: string[]; pendingRules: string[] }
export function bimElementMeta(binding: BimBinding, element: BimElement, value: unknown, alarms: AlarmSnapshot): BimElementMeta {
    const style: Config = { ...DEFAULT_BIM_RUNTIME_STYLE, ...binding.runtimeStyleDefaults, ...element.runtimeStyle }, ids = new Set(element.binding.alarmRuleIds), active = alarms.activeAlarms.filter(alarm => ids.has(alarm.ruleId)).sort((a, b) => alarmSeverityPriority(b.severity) - alarmSeverityPriority(a.severity)), unavailableRules = [...ids].filter(id => { const rule = alarms.rules.find(rule => rule.id === id); return !rule || ['unsupported-source', 'missing-variable', 'missing-threshold', 'missing-source', 'disabled-source', 'source-loading', 'source-waiting', 'source-error'].includes(rule.status); }), pendingRules = [...ids].filter(id => alarms.rules.some(rule => rule.id === id && ['pending-trigger', 'pending-recover'].includes(rule.status)));
    const common = { style, variableValue: value, activeAlarm: active[0] || null, activeAlarmCount: active.length, unavailableRules, pendingRules };
    if (active.length) { const alarm = active[0], color = String(style[alarm.severity + 'Color'] || '#ef4444'), intensity = Number(style[alarm.severity + 'EmissiveIntensity'] ?? style.warningEmissiveIntensity); return { ...common, status: alarm.severity || 'warning', label: `告警中 · ${alarm.ruleName || '规则'}`, color, priority: 10 + alarmSeverityPriority(alarm.severity), emissiveIntensity: intensity }; }
    if (element.binding.variableName) { const active = isBimVariableActive(value); return { ...common, status: active ? 'active' : 'standby', label: active ? '变量激活' : '变量待机', color: String(active ? style.activeColor : style.idleColor), priority: active ? 5 : 1, emissiveIntensity: active ? Number(style.activeEmissiveIntensity) : 0 }; }
    return { ...common, status: 'idle', label: unavailableRules.length ? '告警未就绪' : pendingRules.length ? '告警延时中' : [...ids].some(id => alarms.rules.some(rule => rule.id === id && rule.status === 'evaluation-paused')) ? '编辑态暂停告警' : '未联动', color: String(style.idleColor), priority: 0, emissiveIntensity: 0 };
}
export interface BimVisualStyle { color: string; emissive: string; emissiveIntensity: number; transparent: boolean; opacity: number }
export function bimVisualStyle(meta: BimElementMeta): BimVisualStyle | null { return meta.status === 'active' || ['critical', 'major', 'warning', 'info'].includes(meta.status) ? { color: meta.color, emissive: meta.color, emissiveIntensity: meta.emissiveIntensity, transparent: false, opacity: 1 } : null; }
