import { useState } from 'react';
import { findComponentById, type DataRecord } from '@w3d/screen-core';
import { FieldRow, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { insightThemeOptions } from '../../../../charts/analysis/themes';
import type { ScreenInspectorProps } from '../../../../types';
import { option as defaults } from './defaults';

export function SceneViewPanelInspector({ component, session, disabled }: ScreenInspectorProps) {
    const source = component.option, option = { ...defaults, ...source }, [error, setError] = useState('');
    const edit = (patch: DataRecord) => {
        try { session.updateComponent(component.id, draft => { if (findComponentById(session.getSnapshot().document, component.id)?.option !== source) throw Error('配置已变化，请重新操作'); Object.assign(draft.option, structuredClone(patch)); }, { label: '修改三维画面配置' }); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '画面配置修改失败'); }
    };
    const field = (key: keyof typeof option, label: string, kind: ValueFieldDefinition['kind'] = 'text', settings: Partial<ValueFieldDefinition> = {}) => <FieldRow key={key} label={label}><ValueField definition={{ label: '三维画面 ' + label, kind, ...settings }} value={option[key]} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    return <div className="inspector-section">
        {field('heading', '标题')}{field('themePreset', '主题', 'select', { options: insightThemeOptions })}
        {field('density', '密度', 'select', { options: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }] })}
        {field('dataMode', '画面模式', 'select', { options: [{ value: 'pending', label: '待接入' }, { value: 'sample', label: '示例面板' }, { value: 'bound', label: '绑定真实画面' }] })}
        {field('sceneRef', '目标场景', 'text', { placeholder: '同页唯一场景可留空' })}{field('viewRef', '画面源引用', 'text', { placeholder: '读取已注册来源，不填写摄像头 URL' })}
        {field('showSourcePicker', '来源选择', 'boolean')}{field('showStatus', '状态栏', 'boolean')}
        <p className="muted">复用目标场景的画面服务，480 × 300、最高 10 FPS。多个场景或来源时需明确选择；暂停或离线保留同一来源末帧，切换来源后等待首帧。</p>
        <p className="muted">当前主体和首帧状态为只读运行输出，画面连接不会写入工程或撤销历史。</p>
        {error && <p role="alert" className="form-error">{error}</p>}
    </div>;
}
