import { useState } from 'react';
import { Button, CommitTextField, FieldRow, NumericField, Select, ValueField } from '@w3d/ui';
import { record, walkComponents, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../types';
import { StructuredFields } from '../layout/Structured';
import { insightThemeOptions } from '../charts/analysis/themes';
import { monitorDefaults, monitorProps } from './defaults';
import { mapMonitorSample, monitorSample } from './samples';
import type { MonitorKind } from './types';
import { RecordEditor } from './RecordEditor';
import { changeRecordDataset } from './record-data';
import { resolvePondRequest, sourceMode } from '../data/request';
import { useCurrentModelResponse } from '../data/provider';

const labels: Record<string, string> = { heading: '标题', themePreset: '主题', density: '密度', dataMode: '数据模式', dataset: '数据记录', fields: '字段映射', interactionScope: '实体联动组', filterScope: '筛选作用域', filterFields: '筛选字段映射', qualityFields: '质量必需字段', timeScope: '时间联动组', timeFilter: '时间过滤', updatedAt: '来源更新时间', staleAfterSeconds: '过期秒数', timeZone: '显示时区', selectDescendants: '选择包含下属', matrixColumns: '最大列数', maxRecords: '最多保留事件数', selectionMode: '选择粒度', linkScene: '启用场景联动', sceneRef: '目标三维组件', followSelection: '接收场景选择', selectionFields: '场景实体映射', requireEntitySelection: '需要先选择一个实体', entityField: '实体引用字段', labelField: '实体名称字段', statusField: '状态字段', updatedAtField: '数据更新时间字段', timeField: '最新记录时间字段' };
const fieldLabels: Record<string, string> = { entity: '实体引用', parent: '父实体引用', name: '实体名称', status: '状态', time: '时间', eventId: '事件 ID', message: '事件说明', feature: '场景来源字段', sceneEntity: '场景实体字段', label: '显示名称', category: '类别', record: '记录 ID', start: '开始时间', end: '结束时间' };
const tones = [{ value: 'normal', label: '正常' }, { value: 'warning', label: '警告' }, { value: 'danger', label: '告警' }, { value: 'offline', label: '离线' }, { value: 'unknown', label: '未知' }];
export function MonitorInspector({ component, session, disabled }: ScreenInspectorProps) {
    const [error, setError] = useState(''), key = (component.key || component.chartConfig?.key) as keyof typeof monitorDefaults, option = monitorProps({ component }).component.option;
    const response = useCurrentModelResponse(component), request = record(component.request), remote = sourceMode(request) !== 0;
    let leaf = request, sourceError = '';
    try { leaf = resolvePondRequest(request, record(session.getSnapshot().document.requestGlobalConfig)); }
    catch (reason) { sourceError = reason instanceof Error ? reason.message : '公共接口配置无效'; }
    const sample = option.dataMode === 'sample', modelSource = sourceMode(leaf) === 3 && !sample;
    const preserveSample = sample && (remote || component.option.monitorSourcePaused === true);
    const edit = (patch: DataRecord) => { try { session.updateComponent(component.id, draft => {
        draft.option = { ...draft.option, ...structuredClone(patch) };
        if (Object.hasOwn(patch, 'dataMode')) {
            if (['sample', 'pending'].includes(String(patch.dataMode))) draft.option.monitorSourcePaused = true;
            else if (patch.dataMode === 'bound') delete draft.option.monitorSourcePaused;
        }
    }, { label: '修改监控组件配置' }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '配置修改失败'); } };
    const choices: Record<string, { value: string; label: string }[]> = { themePreset: insightThemeOptions, density: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }], dataMode: [{ value: 'sample', label: '示例数据' }, { value: 'pending', label: '待接入' }, { value: 'bound', label: '已绑定' }], selectionMode: [{ value: 'entities', label: '实体' }, { value: 'records', label: '独立事件记录' }], timeFilter: [{ value: 'none', label: '不跟随' }, { value: 'range', label: '时间范围' }, { value: 'cursor', label: '时间游标' }], timeZone: ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'].map(value => ({ value, label: value })) };
    const scenes = [...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor');
    const rules = (Array.isArray(option.statusRules) ? option.statusRules : []).map(record);
    const limits: Record<string, { min: number; max?: number }> = { matrixColumns: { min: 1, max: 16 }, maxRecords: { min: 10, max: 10000 }, staleAfterSeconds: { min: 0 } };
    const mappings = record(option.fields), fields = [...new Set((key === 'StatusIndicator' ? [option.entityField, option.labelField, option.statusField, option.timeField, option.updatedAtField] : Object.values(mappings)).filter((value): value is string => typeof value === 'string' && Boolean(value)))];
    const identityFields = (key === 'StatusIndicator' ? [option.entityField] : [mappings.entity, mappings.parent, mappings.eventId]).filter((value): value is string => typeof value === 'string' && Boolean(value));
    return <div className="inspector-section screen-control-inspector"><div className="dialog-actions"><Button size="sm" disabled={disabled} onClick={() => {
        const dataset = key === 'StatusIndicator' ? structuredClone(monitorDefaults.StatusIndicator.option.dataset) : monitorSample(key as MonitorKind);
        const mappings = key === 'StatusIndicator' ? { entity: option.entityField, name: option.labelField, status: option.statusField, time: option.timeField, updatedAt: option.updatedAtField } : record(option.fields);
        edit({ dataset: mapMonitorSample(dataset, mappings, record(option.filterFields)), dataMode: 'sample', updatedAt: '' });
    }}>载入示例</Button><Button size="sm" disabled={disabled} onClick={() => edit({ dataset: null, dataMode: 'pending', updatedAt: '' })}>设为待接入</Button>
        {option.monitorSourcePaused === true && <Button size="sm" disabled={disabled || !remote && option.dataset == null} onClick={() => edit({ dataMode: 'bound' })}>{remote ? '启用数据来源' : '使用当前数据'}</Button>}</div>
        {option.monitorSourcePaused === true && <p role="status" className="muted">{sample ? '当前为示例数据。' : '当前为待接入。'}{remote ? '自动请求已暂停，启用后恢复。' : sample ? '可选择使用当前数据。' : '等待配置数据来源。'}</p>}
        {sourceError && !sample && <p role="status" className="muted">{sourceError}</p>}
        {Object.entries(option).filter(([field]) => field !== 'statusRules' && field !== 'monitorSourcePaused' && (key !== 'StatusIndicator' || field !== 'fields' || Object.hasOwn(component.option, 'fields'))).map(([field, value]) => {
            const label = labels[field] || field;
            if (field === 'dataset') return <details key={field}><summary>{label}</summary><RecordEditor dataset={value} modelSource={modelSource} request={leaf} response={response} fields={fields} identityFields={identityFields} disabled={disabled || Boolean(sourceError && !sample)} change={change => { try { edit({ dataset: changeRecordDataset(value, modelSource, change), dataMode: preserveSample ? 'sample' : 'bound', ...preserveSample ? {} : { updatedAt: new Date().toISOString() } }); } catch (reason) { setError(reason instanceof Error ? reason.message : '数据修改失败'); } }} /></details>;
            if (field === 'sceneRef') { const ref = String(value || ''), sceneValue = (id: string) => JSON.stringify(['scene', id]); return <FieldRow key={field} label={label}><Select label={label} value={ref ? sceneValue(ref) : 'auto'} disabled={disabled} options={[{ value: 'auto', label: '同页唯一场景' }, ...scenes.map(scene => ({ value: sceneValue(scene.id), label: String(scene.chartConfig?.title || scene.id) })), ...(ref && !scenes.some(scene => scene.id === ref) ? [{ value: sceneValue(ref), label: '当前引用：' + ref }] : [])]} onValueChange={value => edit({ sceneRef: value === 'auto' ? '' : JSON.parse(value)[1] })} /></FieldRow>; }
            const objectMapping = ['fields', 'selectionFields'].includes(field) && value !== null && typeof value === 'object' && !Array.isArray(value);
            if (field === 'filterFields' || (field === 'selectionFields' && key === 'EntityTree') || objectMapping) {
                const mapping = record(value), standard = field === 'filterFields' ? ['entity', 'label', 'category', 'status', 'time', 'start', 'end', 'record']
                    : field === 'selectionFields' && key === 'EntityTree' ? ['entity', 'feature', 'sceneEntity'] : [];
                const names = [...new Set([...standard, ...Object.keys(mapping)])];
                return <details key={field}><summary>{label}</summary>{names.map(name => <FieldRow key={name} label={fieldLabels[name] || name}><CommitTextField label={label + ' · ' + (fieldLabels[name] || name)} value={mapping[name]} disabled={disabled} onValueCommit={value => edit({ [field]: { ...record(option[field]), [name]: value } })} /></FieldRow>)}</details>;
            }
            if (typeof value === 'object' || value === undefined) return <details key={field}><summary>{label}</summary><StructuredFields label={label} value={value} disabled={disabled} change={value => edit({ [field]: value })} /></details>;
            const integer = ['matrixColumns', 'maxRecords'].includes(field) || (field === 'staleAfterSeconds' && key !== 'StatusIndicator');
            if (integer && typeof value === 'number') return <FieldRow key={field} label={label}><NumericField aria-label={label} value={value} precision={0} {...limits[field]} disabled={disabled} onValueCommit={value => edit({ [field]: value })} /></FieldRow>;
            return <FieldRow key={field} label={label}><ValueField definition={{ label, kind: choices[field] ? 'select' : typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'text', options: choices[field], ...limits[field] }} value={value} disabled={disabled} onValueCommit={value => edit(field === 'dataMode' && value === 'pending' ? { dataMode: value, dataset: null, updatedAt: '' } : field === 'linkScene' && value ? { linkScene: true, selectionFields: option.selectionFields || { entity: String(record(option.fields).entity || 'entity'), feature: 'sceneFeature', sceneEntity: 'sceneEntity' }, followSelection: option.followSelection ?? true } : { [field]: value })} /></FieldRow>;
        })}
        <details><summary>状态映射</summary>{rules.map((rule, index) => <div className="monitor-status-rule" key={index}>
            <CommitTextField label={`状态 ${index + 1} 原始值`} value={rule.value} disabled={disabled} onValueCommit={value => edit({ statusRules: rules.map((rule, i) => i === index ? { ...rule, value } : rule) })} />
            <CommitTextField label={`状态 ${index + 1} 名称`} value={rule.label} disabled={disabled} onValueCommit={label => edit({ statusRules: rules.map((rule, i) => i === index ? { ...rule, label } : rule) })} />
            <Select label={`状态 ${index + 1} 语义`} value={String(rule.tone)} options={tones} disabled={disabled} onValueChange={tone => edit({ statusRules: rules.map((rule, i) => i === index ? { ...rule, tone } : rule) })} /><Button size="sm" disabled={disabled} onClick={() => edit({ statusRules: rules.filter((_, i) => i !== index) })}>删除</Button>
        </div>)}<Button size="sm" disabled={disabled} onClick={() => edit({ statusRules: [...rules, { value: '', label: '', tone: 'unknown' }] })}>添加状态</Button><p className="muted">未匹配的状态显示“未知”，不会自动判为离线。</p></details>
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
