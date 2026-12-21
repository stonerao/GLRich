import { asRecord, type Config, type W3DProject } from '../../core/index.js';
import type { AlarmRule } from '../alarms/values.js';

export const alarmSourceKey = (rule: AlarmRule) => JSON.stringify([rule.sourceMode, rule.sourceMode === 'websocket' ? rule.sourceComponentId || '' : '', rule.sourceId || '']);
export function alarmSourceDefinition(project: W3DProject, rule: AlarmRule): { source: Config | null; status: 'ready' | 'missing-source' | 'disabled-source' | 'unsupported-source'; error: string } {
    const config = asRecord(project.dataSourceConfig), sourceId = String(rule.sourceId || '').trim(); let source: Config | undefined;
    const fail = (status: 'missing-source' | 'disabled-source' | 'unsupported-source', error: string) => ({ source: null, status, error });
    if (!sourceId) return fail('missing-source', '数据源未配置');
    if (rule.sourceMode === 'data-source') source = { mode: 'data-access', accessCode: sourceId };
    else if (rule.sourceMode === 'public-source') source = (Array.isArray(config.publicDataSources) ? config.publicDataSources.map(asRecord) : []).find(item => item.id === sourceId);
    else if (rule.sourceMode === 'websocket') { const component = project.components.find(item => item.id === rule.sourceComponentId), binding = asRecord(component?.dataBinding); source = (Array.isArray(binding.sources) ? binding.sources.map(asRecord) : []).find(item => item.id === sourceId); }
    else return fail('unsupported-source', '不支持的数据源模式');
    if (!source) return fail('missing-source', '数据源或所属组件不存在');
    if (source.enabled === false) return fail('disabled-source', '数据源已停用');
    source = { ...source, mode: source.mode || 'http', ...(source.mode === 'websocket' && rule.sourceMode === 'public-source' ? { url: source.websocketUrl || source.url || '' } : {}) };
    if (!['http', 'data-access', 'websocket'].includes(String(source.mode)) || rule.sourceMode === 'websocket' && source.mode !== 'websocket') return fail('unsupported-source', '数据源模式不匹配');
    return { source, status: 'ready', error: '' };
}
