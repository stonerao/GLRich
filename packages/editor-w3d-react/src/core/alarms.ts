import { asRecord } from './document.js';
import type { Config, W3DProject } from './types.js';

export type AlarmRuleCommand = { type: 'upsert_alarm_rule'; rule: Config; expectedRule?: unknown } | { type: 'remove_alarm_rule'; id: string; expectedRule?: unknown } | { type: 'update_alarm_rule_state'; id: string; patch: { enabled?: boolean; muted?: boolean }; expectedRule?: unknown };
export interface AlarmAction extends Config { type: string; componentId?: string; meshName?: string; labelId?: string; color?: string; intensity?: number; blink?: boolean; backgroundColor?: string; borderColor?: string; opacity?: number; durationMs?: number; blinkCount?: number }
export interface AlarmNotificationSettings extends Config { browserEnabled: boolean; soundEnabled: boolean; soundFrequency: number; soundDurationMs: number }
export interface AlarmNotificationsCommand { type: 'update_alarm_notifications'; settings: Config; expectedSettings?: unknown }
const actionNumber = (value: unknown, fallback: number) => Number.isFinite(Number(value)) ? Number(value) : fallback;
export function readAlarmAction(value: unknown, target = ''): AlarmAction | null {
    const action = asRecord(value), type = String(action.type || '').trim(), color = (fallback: string) => String(action.color || '').trim() || fallback, componentId = String(action.componentId || target).trim();
    if (type === 'highlight-model') return { ...action, type, componentId, meshName: String(action.meshName || '').trim(), color: color('#ef4444'), intensity: Math.max(0, actionNumber(action.intensity, 0.45)), blink: Boolean(action.blink) };
    if (type === 'highlight-label3d') return { ...action, type, componentId, labelId: String(action.labelId || '').trim(), color: color('#ffffff'), backgroundColor: String(action.backgroundColor || '').trim() || 'rgba(239, 68, 68, 0.82)', borderColor: String(action.borderColor || '').trim() || '#fecaca', blink: Boolean(action.blink) };
    if (type === 'toast') return { ...action, type, durationMs: Math.max(1200, actionNumber(action.durationMs, 3000)) };
    if (type === 'modal') return { ...action, type };
    if (type === 'screen-flash') return { ...action, type, color: color('#ef4444'), opacity: Math.min(1, Math.max(0.02, actionNumber(action.opacity, 0.22))), durationMs: Math.max(300, actionNumber(action.durationMs, 1600)), blinkCount: Math.max(1, Math.round(actionNumber(action.blinkCount, 2))) };
    return null;
}
export const readAlarmActions = (rule: Config) => (Array.isArray(rule.actions) ? rule.actions : []).map(value => readAlarmAction(value, String(rule.targetComponentId || ''))).filter((action): action is AlarmAction => action !== null);
export function alarmNotificationSettings(value: unknown): AlarmNotificationSettings { const raw = asRecord(asRecord(value).notificationSettings); return { ...raw, browserEnabled: raw.browserEnabled === true, soundEnabled: raw.soundEnabled === true, soundFrequency: Math.max(220, actionNumber(raw.soundFrequency ?? 880, 880)), soundDurationMs: Math.max(60, actionNumber(raw.soundDurationMs ?? 180, 180)) }; }
export function updateAlarmNotifications(project: W3DProject, command: AlarmNotificationsCommand): W3DProject {
    const previous = asRecord(project.alarmRules).notificationSettings;
    if (Object.hasOwn(command, 'expectedSettings') && command.expectedSettings !== previous) throw new Error('告警通知设置已变化，请重试');
    const settings = { ...asRecord(previous), ...structuredClone(command.settings) };
    for (const key of ['soundFrequency', 'soundDurationMs']) if (settings[key] !== undefined && !Number.isFinite(Number(settings[key]))) throw new Error('声音参数必须为有限数值');
    return { ...project, alarmRules: { ...(Array.isArray(project.alarmRules) ? { rules: project.alarmRules } : asRecord(project.alarmRules)), notificationSettings: alarmNotificationSettings({ notificationSettings: settings }) } };
}
export const storedAlarmRules = (value: unknown): Config[] => { const rules = Array.isArray(value) ? value : asRecord(value).rules; return (Array.isArray(rules) ? rules : []).map(asRecord); };
const operators = ['>', '>=', '<', '<=', '==', '!=', 'contains', 'changed'];
const thresholdPresent = (operator: unknown, threshold: unknown) => operator === 'changed' || threshold !== undefined && threshold !== null && (typeof threshold !== 'string' || threshold.trim() !== '');
export function updateAlarmRule(project: W3DProject, command: AlarmRuleCommand): W3DProject {
    const rules = storedAlarmRules(project.alarmRules), id = String(command.type === 'upsert_alarm_rule' ? command.rule.id || '' : command.id), previous = rules.find(rule => rule.id === id);
    if (!id) throw new Error('告警规则 ID 不能为空');
    if (Object.hasOwn(command, 'expectedRule') && command.expectedRule !== previous) throw new Error('告警规则已变化，请重新打开编辑');
    let next: Config[];
    if (command.type === 'remove_alarm_rule') { if (!previous) throw new Error('告警规则已移除'); next = rules.filter(rule => rule.id !== id); }
    else if (command.type === 'update_alarm_rule_state') { if (!previous) throw new Error('告警规则已移除'); next = rules.map(rule => rule === previous ? { ...rule, ...command.patch, updatedAt: Date.now() } : rule); }
    else {
        const rule: Config = { ...previous, ...structuredClone(command.rule), id }, sourceMode = String(rule.sourceMode || (rule.sourceId ? 'data-source' : 'variable')), filter = asRecord(rule.filter);
        if (!String(rule.name || '').trim()) throw new Error('请输入规则名称');
        if (!['variable', 'data-source', 'public-source', 'websocket'].includes(sourceMode)) throw new Error('请选择支持的数据模式');
        if (sourceMode === 'variable' ? !String(rule.variableName || '').trim() : !String(rule.sourceId || '').trim()) throw new Error(sourceMode === 'variable' ? '请选择变量' : '请选择数据源或输入接入编码');
        if (sourceMode === 'websocket' && !String(rule.sourceComponentId || '').trim()) throw new Error('请选择 WebSocket 所属组件');
        if (!operators.includes(String(rule.operator))) throw new Error('请选择比较运算');
        if (!thresholdPresent(rule.operator, rule.threshold)) throw new Error('请输入告警阈值');
        if (filter.enabled === true && (!operators.includes(String(filter.operator)) || !thresholdPresent(filter.operator, filter.threshold))) throw new Error('请配置过滤运算和阈值');
        if (!['critical', 'major', 'warning', 'info'].includes(String(rule.severity))) throw new Error('请选择告警等级');
        for (const action of readAlarmActions(rule)) { if (['highlight-model', 'highlight-label3d'].includes(action.type) && !action.componentId) throw new Error('请选择告警动作关联组件'); if (action.type === 'highlight-model' && !action.meshName) throw new Error('请选择高亮 Mesh'); if (action.type === 'highlight-label3d' && !action.labelId) throw new Error('请选择高亮标签'); }
        for (const key of ['triggerDelayMs', 'recoverDelayMs', 'pollingIntervalMs']) if (rule[key] !== undefined && (!Number.isFinite(Number(rule[key])) || Number(rule[key]) < 0)) throw new Error('延时和轮询时间必须为非负数');
        const polling = Number(rule.pollingIntervalMs ?? 30000), now = Date.now();
        Object.assign(rule, { name: String(rule.name).trim(), sourceMode, pollingIntervalMs: polling > 0 ? Math.max(1000, Math.round(polling)) : 0, createdAt: previous?.createdAt ?? rule.createdAt ?? now, updatedAt: now });
        next = previous ? rules.map(item => item === previous ? rule : item) : [...rules, rule];
    }
    return { ...project, alarmRules: Array.isArray(project.alarmRules) ? next : { ...asRecord(project.alarmRules), rules: next } };
}
