import { asRecord, type Config, type W3DProject } from '../../core/index.js';
import { readAlarmRules, type AlarmRule } from '../../runtime/alarms/values.js';
import type { AlarmHistoryRecord } from '../../runtime/alarms/runtime.js';

export const alarmSeverities = [{ value: 'critical', label: '严重' }, { value: 'major', label: '重要' }, { value: 'warning', label: '告警' }, { value: 'info', label: '提示' }];
export const alarmOperators = ['>', '>=', '<', '<=', '==', '!=', 'contains', 'changed'].map(value => ({ value, label: value === 'contains' ? '包含' : value === 'changed' ? '值变化' : value }));
export const alarmModes = [{ value: 'variable', label: '工程变量' }, { value: 'public-source', label: '公共接口' }, { value: 'data-source', label: '数据接入（兼容）' }, { value: 'websocket', label: '组件 WebSocket' }];
export const severityLabel = (value: string) => alarmSeverities.find(item => item.value === value)?.label || value;
export const alarmTime = (value: number | null) => value === null ? '—' : new Date(value).toLocaleString('zh-CN', { hour12: false });
const historyLabels: Record<string, string> = { triggered: '已触发', 'evaluation-paused': '暂停自动评估', acknowledged: '已确认', cleared: '已恢复', 'cleared-manual': '手动清除', disabled: '已停用', suppressed: '已静默', deleted: '规则删除', 'missing-variable': '变量缺失', 'missing-source': '来源缺失', 'disabled-source': '来源停用', 'missing-threshold': '阈值缺失', 'unsupported-source': '来源不支持' };
export const alarmHistoryLabel = (value: string) => historyLabels[value] || value;
export function alarmDraft(raw?: Config): AlarmRule {
    const rule = readAlarmRules([raw || { id: crypto.randomUUID(), name: '', sourceMode: 'variable', variableName: '', operator: '>', threshold: 0 }])[0];
    return { ...structuredClone(rule), ...(raw ? {} : { name: '' }), filter: { ...asRecord(raw?.filter), ...rule.filter } };
}
export function alarmSourceOptions(project: W3DProject, rule: AlarmRule) {
    const config = asRecord(project.dataSourceConfig), component = project.components.find(item => item.id === rule.sourceComponentId), binding = asRecord(component?.dataBinding);
    const rows = rule.sourceMode === 'public-source' ? config.publicDataSources : binding.sources;
    return (Array.isArray(rows) ? rows.map(asRecord) : []).filter(row => row.id && (rule.sourceMode !== 'websocket' || row.mode === 'websocket')).map(row => ({ value: String(row.id), label: String(row.name || row.id) + (row.enabled === false ? '（停用）' : '') }));
}
export const keepAlarmOption = (options: { value: string; label: string }[], value: string) => value && !options.some(item => item.value === value) ? [...options, { value, label: value + '（未找到）' }] : options;
export function exportAlarmHistory(history: AlarmHistoryRecord[]) {
    const cell = (value: unknown) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
    const csv = '\uFEFF' + [['规则', '等级', '状态', '标题', '消息', '时间'], ...history.map(row => [row.ruleName, severityLabel(row.severity), alarmHistoryLabel(row.status), row.title, row.message, alarmTime(row.eventAt)])].map(row => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), anchor = document.createElement('a'); anchor.href = url; anchor.download = '告警历史.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 0);
}
