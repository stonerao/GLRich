import type { AlarmStatus } from '../../runtime/alarms/runtime.js';

const labels: Record<AlarmStatus, string> = { idle: '正常', 'evaluation-paused': '编辑态暂停告警', active: '告警中', 'pending-trigger': '等待触发', 'pending-recover': '等待恢复', disabled: '已停用', muted: '已抑制', 'missing-variable': '变量未配置或不存在', 'missing-threshold': '阈值未配置', 'unsupported-source': '数据源模式未接入', 'missing-source': '数据源未配置或不存在', 'disabled-source': '数据源已停用', 'source-loading': '数据加载中', 'source-waiting': '等待首条消息', 'source-error': '数据源连接失败' };
export const alarmStatusLabel = (status: AlarmStatus | undefined) => status ? labels[status] : '规则不存在';
