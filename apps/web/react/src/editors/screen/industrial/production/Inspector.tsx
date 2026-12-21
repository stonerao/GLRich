import { useState } from 'react';
import { findComponentById, walkComponents, type DataRecord } from '@w3d/screen-core';
import { FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import type { ScreenInspectorProps } from '../../types';
import { insightThemeOptions } from '../../charts/analysis/themes';

export function ProductionInspector({ component, session, disabled }: ScreenInspectorProps) {
    const option = component.option, [error, setError] = useState('');
    const edit = (patch: DataRecord) => { try { session.updateComponent(component.id, draft => { if (findComponentById(session.getSnapshot().document, component.id)?.option !== option) throw Error('配置已变化，请重新操作'); Object.assign(draft.option, structuredClone(patch)); }, { label: '修改生产演示控制配置' }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '配置修改失败'); } };
    const field = (key: string, label: string, kind: ValueFieldDefinition['kind'] = 'text', settings: Partial<ValueFieldDefinition> = {}) => <FieldRow key={key} label={label}><ValueField definition={{ label: '生产控制 ' + label, kind, ...settings }} value={option[key]} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    const scenes = [...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor'), sceneRef = String(option.sceneRef || '');
    return <div className="inspector-section">{field('heading', '标题')}{field('themePreset', '主题', 'select', { options: insightThemeOptions })}{field('density', '密度', 'select', { options: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }] })}{field('dataMode', '数据模式', 'select', { options: [{ value: 'pending', label: '待接入' }, { value: 'sample', label: '示例展示' }, { value: 'bound', label: '绑定场景实例' }] })}
        <FieldRow label="三维场景"><Select label="生产控制 三维场景" value={sceneRef ? JSON.stringify(sceneRef) : 'auto'} disabled={disabled} options={[{ value: 'auto', label: '同页唯一场景' }, ...scenes.map(item => ({ value: JSON.stringify(item.id), label: String(item.chartConfig?.title || item.id) })), ...(sceneRef && !scenes.some(item => item.id === sceneRef) ? [{ value: JSON.stringify(sceneRef), label: '当前引用：' + sceneRef }] : [])]} onValueChange={value => edit({ sceneRef: value === 'auto' ? '' : JSON.parse(value) })} /></FieldRow>
        {field('featureRef', '生产实例引用')}{field('showBranches', '显示支路', 'boolean')}{field('showCargo', '显示物料控制', 'boolean')}{field('showDetails', '显示工序说明', 'boolean')}<p className="muted">时间、章节、支路和物料读取实际场景实例。退出演示会恢复运行与相机；示例模式不发送控制命令。</p>{error && <p role="alert" className="form-error">{error}</p>}
    </div>;
}
