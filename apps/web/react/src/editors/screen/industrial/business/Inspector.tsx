import { useState } from 'react';
import { findComponentById, walkComponents, type DataRecord } from '@w3d/screen-core';
import { Checkbox, FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { insightThemeOptions } from '../../charts/analysis/themes';
import type { ScreenInspectorProps } from '../../types';
import { actionLabels } from './model';

export function IndustrialPanelInspector({ component, session, disabled }: ScreenInspectorProps) {
    const option = component.option, [error, setError] = useState('');
    const edit = (patch: DataRecord) => {
        try {
            session.updateComponent(component.id, draft => {
                if (findComponentById(session.getSnapshot().document, component.id)?.option !== option) throw Error('组件配置已变化，请重新操作');
                Object.assign(draft.option, structuredClone(patch));
            }, { label: '修改工业业务面板配置' }); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '配置修改失败'); }
    };
    const field = (key: string, label: string, kind: ValueFieldDefinition['kind'] = 'text', settings: Partial<ValueFieldDefinition> = {}) => <FieldRow key={key} label={label}><ValueField definition={{ label: '业务面板 ' + label, kind, ...settings }} value={option[key]} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    const targets = [...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor'), ref = String(option.sceneRef || ''), task = (component.key || component.chartConfig?.key) === 'TaskWorkbench';
    const allowed = Array.isArray(option.allowedActionRefs) ? option.allowedActionRefs : [];
    return <div className="inspector-section screen-control-inspector">
        {field('heading', '标题')}{field('themePreset', '主题', 'select', { options: insightThemeOptions })}
        {field('density', '密度', 'select', { options: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }] })}
        {field('dataMode', '数据模式', 'select', { options: [{ value: 'pending', label: '待接入' }, { value: 'sample', label: '示例展示' }, { value: 'bound', label: '绑定业务会话' }] })}
        <FieldRow label="目标场景"><Select label="业务面板 目标场景" value={ref ? JSON.stringify(ref) : 'auto'} disabled={disabled} options={[{ value: 'auto', label: '同页唯一场景' }, ...targets.map(item => ({ value: JSON.stringify(item.id), label: String(item.chartConfig?.title || item.id) })), ...(ref && !targets.some(item => item.id === ref) ? [{ value: JSON.stringify(ref), label: '当前引用：' + ref }] : [])]} onValueChange={value => edit({ sceneRef: value === 'auto' ? '' : JSON.parse(value) })} /></FieldRow>
        {field('origin', '业务来源', 'select', { options: [{ value: 'operations', label: '运行来源' }, { value: 'business', label: '工序来源' }] })}
        {field('interactionScope', '实体联动组')}{field('followSelection', '跟随选中对象', 'boolean')}
        <fieldset className="business-panel-actions"><legend>显示的操作</legend>{Object.entries(actionLabels).filter(([action]) => task === action.startsWith('task.')).map(([action, label]) => <label key={action}><Checkbox aria-label={'业务面板 ' + label} disabled={disabled} checked={allowed.includes(action)} onCheckedChange={checked => edit({ allowedActionRefs: checked === true ? [...allowed, action] : allowed.filter(value => value !== action) })} />{label}</label>)}</fieldset>
        <FieldRow label="当前任务"><ValueField definition={{ label: '业务面板 当前任务（运行状态）', kind: 'text' }} value={option.currentTask} disabled onValueCommit={() => {}} /></FieldRow>
        <FieldRow label="当前对象"><ValueField definition={{ label: '业务面板 当前对象（运行状态）', kind: 'text' }} value={option.currentEntity} disabled onValueCommit={() => {}} /></FieldRow>
        <p className="muted">正式操作由场景会话权限和当前可用动作共同决定。示例、本地演示和历史查看不写正式记录；恢复本人历史会话需要独立预览。任务和巡视表单完整填写后才能提交。</p>
        {error && <p role="alert" className="form-error">{error}</p>}
    </div>;
}
