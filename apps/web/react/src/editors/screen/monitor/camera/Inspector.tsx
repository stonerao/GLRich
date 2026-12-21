import { useState } from 'react';
import { findComponentById, record, walkComponents, type DataRecord } from '@w3d/screen-core';
import { CommitTextField, FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { insightThemeOptions } from '../../charts/analysis/themes';
import type { ScreenInspectorProps } from '../../types';

export function CameraBrowserInspector({ component, session, disabled }: ScreenInspectorProps) {
    const option = component.option, [error, setError] = useState('');
    const edit = (patch: DataRecord) => {
        try {
            session.updateComponent(component.id, draft => {
                if (findComponentById(session.getSnapshot().document, component.id)?.option !== option) throw Error('组件配置已变化，请重新操作');
                Object.assign(draft.option, structuredClone(patch));
            }, { label: '修改摄像头目录配置' }); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '配置修改失败'); }
    };
    const field = (key: string, label: string, kind: ValueFieldDefinition['kind'] = 'text', settings: Partial<ValueFieldDefinition> = {}) => <FieldRow label={label} key={key}><ValueField definition={{ label: '摄像头目录 ' + label, kind, ...settings }} value={option[key]} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    const selection = (key: 'sceneRef' | 'wallRef', label: string, type: string) => {
        const targets = [...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === type), ref = String(option[key] || '');
        return <FieldRow label={label}><Select label={'摄像头目录 ' + label} value={ref ? JSON.stringify(ref) : 'auto'} disabled={disabled} options={[{ value: 'auto', label: '同页唯一' + (type === 'W3DEditor' ? '场景' : '视频墙') }, ...targets.map(item => ({ value: JSON.stringify(item.id), label: String(item.chartConfig?.title || item.id) })), ...(ref && !targets.some(item => item.id === ref) ? [{ value: JSON.stringify(ref), label: '当前引用：' + ref }] : [])]} onValueChange={value => edit({ [key]: value === 'auto' ? '' : JSON.parse(value) })} /></FieldRow>;
    };
    return <div className="inspector-section screen-control-inspector">
        {field('heading', '标题')}{field('dataMode', '数据模式', 'select', { options: [{ value: 'pending', label: '待接入' }, { value: 'sample', label: '示例界面' }, { value: 'bound', label: '绑定真实配置' }] })}
        {selection('sceneRef', '三维场景', 'W3DEditor')}{selection('wallRef', '目标视频墙', 'VideoWall')}
        {field('interactionScope', '联动组')}{field('nearbyEntityRef', '附近对象引用')}
        {field('mode', '初始范围', 'select', { options: [{ value: 'all', label: '全厂' }, { value: 'nearby', label: '附近' }, { value: 'favorites', label: '收藏' }, { value: 'patrol', label: '轮巡' }] })}
        {field('pageSize', '每页行数', 'number', { min: 4, max: 50, step: 1 })}{field('tourIntervalSeconds', '轮巡间隔（秒）', 'number', { min: 1, max: 3600 })}{field('showActions', '业务入口', 'boolean')}
        {field('themePreset', '主题', 'select', { options: insightThemeOptions })}{field('density', '密度', 'select', { options: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }] })}
        <FieldRow label="当前摄像头"><CommitTextField label="当前摄像头（运行状态）" value={record(option).currentCamera ?? ''} disabled onValueCommit={() => {}} /></FieldRow>
        <p className="muted">目录来自工业配置与当前 CameraPointManager，模拟、规划、正式来源分别标注。附近每5秒更新，进入45、退出65、改善12个模型单位才切换。收藏保存在当前浏览器；任务和记录经授权业务面板提交。</p>
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
