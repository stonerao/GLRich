import { Button, CommitTextField, FieldRow, Select } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../charts/Fields';
import { number, select, text, toggle } from '../charts/schema';
import { monitorFields } from '../monitor/samples';
import { defaultStatusRules } from '../monitor/status';
import { processSample } from './model';

export function ProcessSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <><ChartSection title="工艺流程"><ChartFields option={option} edit={edit} fields={[
        text('heading', '标题', '工艺流程'), select('themePreset', '主题', [['bi-light', '浅色 BI'], ['industrial-dark', '深色工业'], ['command-dark', '深色指挥'], ['alumina', '铝厂源主题']], 'industrial-dark'),
        select('density', '密度', [['compact', '紧凑'], ['standard', '标准'], ['comfortable', '宽松']], 'standard'), toggle('showPortLabels', '端口标签'), text('interactionScope', '实体联动组'), text('sceneRef', '目标场景'),
        select('dataMode', '数据模式', [['pending', '待接入'], ['sample', '示例'], ['bound', '真实来源']], 'pending'),
        number('staleAfterSeconds', '过期阈值（秒，0 不检查）', 120, 0), text('updatedAt', '可信更新时间'), select('timeZone', '显示时区', ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'], 'Asia/Shanghai')
    ]} /><div className="dialog-actions"><Button size="sm" onClick={() => edit(draft => { Object.assign(draft, processSample(), { fields: structuredClone(monitorFields), statusRules: structuredClone(defaultStatusRules), dataMode: 'sample', updatedAt: '', currentNode: null, currentEdge: null }); })}>载入示例工艺</Button><Button size="sm" onClick={() => edit(draft => { draft.dataMode = 'pending'; draft.dataset = null; draft.updatedAt = ''; })}>状态设为待接入</Button></div><p className="muted">工艺结构与状态数据分别保存。示例和待接入模式暂停远程状态查询；示例不会控制真实三维场景。</p></ChartSection>
        <ChartSection title="设备状态字段"><ChartFields option={option} edit={edit} fields={[text('fields.entity', '实体引用字段', 'entity'), text('fields.name', '实体名称字段', 'name'), text('fields.status', '状态字段', 'status')]} /></ChartSection>
    </>;
}
export function ProcessStatusRules({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const rules = (Array.isArray(option.statusRules) ? option.statusRules : []).map(record), tones = [['normal', '正常'], ['warning', '警告'], ['danger', '告警'], ['offline', '离线'], ['unknown', '未知']].map(([value, label]) => ({ value, label }));
    const change = (index: number, patch: DataRecord) => edit(draft => { draft.statusRules = rules.map((item, i) => i === index ? { ...item, ...patch } : item); });
    return <ChartSection title="状态映射">{rules.map((rule, index) => <fieldset key={index} className="process-status-rule"><legend>状态 {index + 1}</legend>
        <FieldRow label="原始状态"><CommitTextField label={`状态 ${index + 1} 原始值`} value={rule.value} onValueCommit={value => change(index, { value })} /></FieldRow>
        <FieldRow label="显示名称"><CommitTextField label={`状态 ${index + 1} 显示名称`} value={rule.label} onValueCommit={label => change(index, { label })} /></FieldRow>
        <FieldRow label="语义"><Select label={`状态 ${index + 1} 语义`} value={String(rule.tone || 'unknown')} options={tones} onValueChange={tone => change(index, { tone })} /></FieldRow>
        <Button size="sm" onClick={() => edit(draft => { draft.statusRules = rules.filter((_, i) => i !== index); })}>删除状态映射 {index + 1}</Button>
    </fieldset>)}<Button size="sm" onClick={() => edit(draft => { draft.statusRules = [...rules, { value: '', label: '', tone: 'unknown' }]; })}>添加状态映射</Button><p className="muted">未匹配的原始状态显示未知。影响传播只标注来源，不更改设备原始状态。</p></ChartSection>;
}
