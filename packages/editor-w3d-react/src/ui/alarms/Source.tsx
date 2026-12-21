import { Checkbox, FieldRow, Input, Select } from '@w3d/ui';
import { asRecord, availableVariables, type AvailableVariable, type W3DProject } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { AlarmRule } from '../../runtime/alarms/values.js';
import { alarmModes, alarmSourceOptions, keepAlarmOption } from './data.js';
import { AlarmAccessCatalog } from './Catalog.js';

export function AlarmSourceFields({ rule, project, variables, runtime, update }: { rule: AlarmRule; project: W3DProject; variables?: AvailableVariable[]; runtime: W3DRuntime | null; update(patch: Partial<AlarmRule>): void }) {
    const names = [...new Set([...(variables ?? availableVariables(project)).map(item => item.name), ...runtime?.variables.list('project').map(item => item.ref.name) || []])], sourceOptions = keepAlarmOption(alarmSourceOptions(project, rule), String(rule.sourceId || ''));
    const components = project.components.filter(component => { const binding = asRecord(component.dataBinding); return (Array.isArray(binding.sources) ? binding.sources.map(asRecord) : []).some(source => source.mode === 'websocket'); }).map(component => ({ value: component.id, label: component.name }));
    return <fieldset className="w3dr-alarm-section"><legend>数据来源</legend><FieldRow label="数据模式"><Select label="告警数据模式" value={rule.sourceMode} options={alarmModes} onValueChange={sourceMode => update({ sourceMode, sourceId: '', sourceComponentId: '' })} /></FieldRow>
        {rule.sourceMode === 'variable' ? <FieldRow label="变量"><Select label="告警变量" value={rule.variableName ? 'variable:' + rule.variableName : 'none'} options={[{ value: 'none', label: '请选择变量' }, ...keepAlarmOption(names.map(value => ({ value, label: value })), rule.variableName).map(item => ({ ...item, value: 'variable:' + item.value }))]} onValueChange={value => update({ variableName: value === 'none' ? '' : value.slice(9) })} /></FieldRow> : <>
            {rule.sourceMode === 'websocket' && <FieldRow label="所属组件"><Select label="告警来源组件" value={rule.sourceComponentId ? 'component:' + String(rule.sourceComponentId) : 'none'} options={[{ value: 'none', label: '请选择组件' }, ...keepAlarmOption(components, String(rule.sourceComponentId || '')).map(item => ({ ...item, value: 'component:' + item.value }))]} onValueChange={value => update({ sourceComponentId: value === 'none' ? '' : value.slice(10), sourceId: '' })} /></FieldRow>}
            {rule.sourceMode === 'data-source' && <AlarmAccessCatalog runtime={runtime} value={String(rule.sourceId || '')} onChange={sourceId => update({ sourceId })} />}<FieldRow label={rule.sourceMode === 'data-source' ? '接入编码' : '数据源'}>{rule.sourceMode === 'data-source' ? <Input aria-label="告警数据接入编码" value={String(rule.sourceId || '')} placeholder="已有数据接入的 accessCode" onChange={event => update({ sourceId: event.target.value })} /> : <Select label="告警数据源" value={rule.sourceId ? 'source:' + String(rule.sourceId) : 'none'} options={[{ value: 'none', label: '请选择数据源' }, ...sourceOptions.map(item => ({ ...item, value: 'source:' + item.value }))]} onValueChange={value => update({ sourceId: value === 'none' ? '' : value.slice(7) })} />}</FieldRow>
        </>}
        <FieldRow label="取值路径"><Input aria-label="告警取值路径" value={rule.sourcePath} placeholder="例如 data.status 或 items[0].value" onChange={event => update({ sourcePath: event.target.value })} /></FieldRow>
        <FieldRow label="启用规则"><Checkbox aria-label="启用告警规则" checked={rule.enabled} onCheckedChange={value => update({ enabled: value === true })} /></FieldRow><FieldRow label="静默规则"><Checkbox aria-label="静默告警规则" checked={rule.muted} onCheckedChange={value => update({ muted: value === true })} /></FieldRow>
    </fieldset>;
}
