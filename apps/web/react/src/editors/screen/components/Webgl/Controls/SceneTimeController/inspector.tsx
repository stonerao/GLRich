import { useState } from 'react';
import { findComponentById, walkComponents, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Select, Textarea, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { insightThemeOptions } from '../../../../charts/analysis/themes';
import type { ScreenInspectorProps } from '../../../../types';
import { option as defaults } from './defaults';
import { useSceneTimeDrafts } from './drafts';
import { timeSample, validateHistoryData, type SceneTimeOption } from './model';

export function SceneTimeControllerInspector({ component, session, disabled }: ScreenInspectorProps) {
    const source = component.option, option = { ...defaults, ...source } as SceneTimeOption, [error, setError] = useState(''), scenes = [...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor');
    const drafts = useSceneTimeDrafts(), input = drafts.entries.get(component.id), serialized = JSON.stringify(option.dataset ?? [], null, 2);
    const write = (patch: DataRecord) => session.updateComponent(component.id, draft => { if (findComponentById(session.getSnapshot().document, component.id)?.option !== source) throw Error('配置已变化，请重新操作'); Object.assign(draft.option, structuredClone(patch)); }, { label: '修改场景时间配置' });
    const edit = (patch: DataRecord) => { try {
        if (drafts.get(component.id) && ['dataset', 'dataMode', 'runtimeMode'].some(key => Object.hasOwn(patch, key))) throw Error('请先修正历史快照输入，或按 Esc 放弃');
        write(patch); setError(''); return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : '时间配置修改失败'); return false; } };
    const applyHistory = () => {
        const pending = drafts.get(component.id); if (!pending) return;
        try {
            if (pending.base !== serialized) throw Error('历史快照已变化，请按 Esc 放弃输入后重新编辑');
            const value: unknown = JSON.parse(pending.text); validateHistoryData(value);
            write({ dataset: value, dataMode: 'bound', updatedAt: new Date().toISOString() }); drafts.discard(component.id); setError('');
        } catch (reason) { drafts.setError(component.id, reason instanceof Error ? reason.message : '历史数据无效'); }
    };
    const field = (key: keyof typeof option, label: string, kind: ValueFieldDefinition['kind'] = 'text', settings: Partial<ValueFieldDefinition> = {}) => <FieldRow key={key} label={label}><ValueField definition={{ label: '场景时间 ' + label, kind, ...settings }} value={option[key]} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    const ref = String(option.sceneRef || '');
    return <div className="inspector-section">
        {field('heading', '标题')}{field('themePreset', '主题', 'select', { options: insightThemeOptions })}{field('density', '密度', 'select', { options: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }] })}
        <FieldRow label="目标场景"><Select label="场景时间 目标场景" disabled={disabled} value={ref ? JSON.stringify(ref) : 'auto'} options={[{ value: 'auto', label: '同页唯一场景' }, ...scenes.map(scene => ({ value: JSON.stringify(scene.id), label: String(scene.chartConfig?.title || scene.id) })), ...(ref && !scenes.some(scene => scene.id === ref) ? [{ value: JSON.stringify(ref), label: '当前引用：' + ref }] : [])]} onValueChange={value => edit({ sceneRef: value === 'auto' ? '' : JSON.parse(value) })} /></FieldRow>
        {field('runtimeMode', '运行模式', 'select', { options: [{ value: 'generic', label: '通用历史快照' }, { value: 'industrial', label: '工业运行与生产时间' }] })}
        {option.runtimeMode === 'industrial' ? <>
            {field('presentation', '运行呈现', 'select', { options: [{ value: 'standard', label: '标准操作面板' }, { value: 'alumina-cockpit', label: '铝厂驾驶舱' }] })}{field('timeOrigin', '运行时钟起点', 'text', { placeholder: 'HH:mm:ss；留空使用相对运行时间' })}
            {field('dataMode', '数据状态', 'select', { options: [{ value: 'pending', label: '待接入' }, { value: 'sample', label: '示例说明' }, { value: 'bound', label: '已绑定工业场景' }] })}{field('productionRef', '生产实例引用', 'text', { placeholder: 'ProductionFlow config.id；唯一实例可留空' })}
            <p className="muted">运行与生产使用独立时间域；可用动作来自当前工业会话。回放只读，正式记录沿用宿主和服务端权限。</p>
        </> : <>
            {field('trackerRef', '实体跟踪目标', 'text', { placeholder: '目标引用或名称；唯一目标可留空' })}{field('timeScope', '时间联动组', 'text', { placeholder: '同页相同名称共享时间' })}
            {field('timeZone', '显示时区', 'select', { options: ['Asia/Shanghai', 'UTC', 'Asia/Tokyo', 'Europe/London', 'America/New_York'].map(value => ({ value, label: value })) })}{field('staleAfterSeconds', '过期秒数', 'number', { min: 0, step: 1 })}
            <div className="screen-time__actions"><Button size="sm" disabled={disabled} onClick={() => edit({ dataset: timeSample(), dataMode: 'sample', updatedAt: '' })}>载入示例</Button><Button size="sm" disabled={disabled} onClick={() => edit({ dataset: null, dataMode: 'pending', updatedAt: '' })}>待接入</Button></div>
            <p className="muted">完整快照包含 at 与 entities；时间使用毫秒或含时区日期，实体包含稳定 id 和本地 position.x/y/z。空实体数组表示该帧确实无实体；接口沿用公共数据接入。</p>
            <Textarea aria-label="历史快照数据" data-scene-time-draft={component.id} aria-invalid={Boolean(input?.error) || undefined} rows={4} value={input?.text ?? serialized} disabled={disabled} onChange={event => { drafts.setText(component.id, event.target.value, serialized); setError(''); }} onBlur={applyHistory} onKeyDown={event => {
                if (event.key === 'Escape') { drafts.discard(component.id); setError(''); event.stopPropagation(); event.currentTarget.blur(); }
                else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); event.currentTarget.blur(); }
            }} />
            {input?.error && <p className="form-error" role="alert">{input.error}</p>}
            {input && <p role="status" className="muted">历史快照输入尚未应用；修正后失焦，或按 Esc 放弃。</p>}
            <p role="status" className="muted">当前：{option.dataMode === 'sample' ? '示例，不控制实际场景' : option.dataMode === 'pending' ? '待接入' : '已配置数据'}</p>
        </>}{error && <p role="alert" className="form-error">{error}</p>}
    </div>;
}
