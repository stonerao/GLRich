import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, FieldRow, NumericField, Select } from '@w3d/ui';
import { asRecord, fieldPatch, mergeConfig, readPath, type Config, type W3DComponent, type W3DProject, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ComponentReference } from '../references/Select.js';
import { useRuntimeState } from '../runtime/State.js';
import { trackerDraft, trackerFlags, trackerStates } from './data.js';
import { TrackerModels } from './Models.js';
import { TrackerVisibility, type TrackerInstance } from './Visibility.js';

const events = ['modelReady', 'modelError', 'entityUpdate', 'entitySelected', 'clusterExpanded', 'visibilityChange', 'timeChange'] as const, read = (instance: TrackerInstance | null): Config => instance?.getStatus() || {};
export function TrackerEditor({ component, project, session, runtime }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null }) {
    const baseline = useRef(component.config.industrial), [draft, setDraft] = useState(() => trackerDraft(component.config.industrial)), [changed, setChanged] = useState(false), [error, setError] = useState(''), { instance, data: status } = useRuntimeState<TrackerInstance, Config>(runtime, component.name, events, read), disabled = component.locked;
    useEffect(() => { if (!changed && component.config.industrial !== baseline.current) { baseline.current = component.config.industrial; setDraft(trackerDraft(component.config.industrial)); } }, [component.config.industrial, changed]);
    const update = (patch: Config) => { setDraft(previous => mergeConfig(previous, patch)); setChanged(true); setError(''); };
    const reload = () => { baseline.current = component.config.industrial; setDraft(trackerDraft(component.config.industrial)); setChanged(false); setError(''); };
    const current = (cleanup = false) => { const target = session.getSnapshot().document.components.find(item => item.id === component.id); if (!target || !instance || runtime?.getScene()?.componentManager.get(target.name) !== instance as unknown) throw new Error('实体跟踪组件尚未就绪'); if (target.locked && !cleanup) throw new Error('请先解锁实体跟踪组件'); return instance; };
    const run = (action: (target: TrackerInstance) => unknown, cleanup = false) => { try { action(current(cleanup)); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '实体跟踪操作失败'); } };
    const save = () => {
        try {
            const target = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!target) throw new Error('实体跟踪组件已移除');
            if (target.config.industrial !== baseline.current) throw new Error('工业跟踪配置已被其他操作修改，请重新载入后编辑');
            if (asRecord(target.config.industrial).enabled !== draft.enabled && instance?.getTimeState().mode === 'history') throw new Error('切换跟踪时间来源前请退出历史回放');
            session.execute({ type: 'update_component', id: component.id, config: { industrial: draft } }); baseline.current = session.getSnapshot().document.components.find(item => item.id === component.id)!.config.industrial; setChanged(false); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存工业跟踪配置失败'); }
    };
    const conflict = changed && component.config.industrial !== baseline.current;
    return <section className="w3dr-tracker-editor" aria-label="实时实体跟踪配置"><p className="w3dr-property-message">工业模式使用项目运行会话，保留车辆和人员源模型比例。播放、暂停与回放由共享时间控制器管理。</p>
        {Boolean(error || status.error) && <p role="alert" className="w3dr-error">{error || String(status.error)}</p>}{conflict && !error && <p role="alert" className="w3dr-error">当前工业配置已在外部更新，草稿仍保留；请重新载入后编辑。</p>}
        <p role="status" className="w3dr-tracker-status">{trackerStates[String(status.state)] || '等待组件'}{status.waitingReason ? '：' + String(status.waitingReason) : ''} · 实体 {String(status.count || 0)}</p>
        <FieldRow label="使用工业会话"><Checkbox aria-label="使用工业会话" checked={draft.enabled === true} disabled={disabled} onCheckedChange={value => update({ enabled: value === true })} /></FieldRow>
        {draft.enabled === true && <><FieldRow label="厂区模型"><ComponentReference label="实体厂区模型" type="ModelLoader" value={draft.factoryModelRef} components={project.components} disabled={disabled} onChange={value => update({ factoryModelRef: value })} /></FieldRow><TrackerModels config={draft} project={project} disabled={disabled} update={update} />
            <FieldRow label="显示分类"><Select label="实体显示分类" value={String(draft.category)} options={[{ value: 'all', label: '全部' }, { value: 'vehicle', label: '车辆' }, { value: 'person', label: '人员' }, { value: 'device', label: '装置' }]} disabled={disabled} onValueChange={value => update({ category: value })} /></FieldRow>
            <TrackerVisibility componentId={component.id} instance={instance} status={status} disabled={disabled} run={run} />
            {trackerFlags.map(field => <FieldRow key={field.key} label={field.label}><Checkbox aria-label={field.label} checked={readPath(draft, field.key) === true} disabled={disabled} onCheckedChange={value => update(fieldPatch(field.key, value === true))} /></FieldRow>)}
            <FieldRow label="聚合距离"><NumericField aria-label="人员聚合距离" value={Number(asRecord(draft.aggregation).distance)} min={1} disabled={disabled} onValueCommit={value => { if (value !== null) update({ aggregation: { distance: value } }); }} /></FieldRow>
            <p className="w3dr-property-message">默认车辆 LOD 为 0 / 85 / 220，人员为 0 / 20 / 65。缺模型或节点时显示错误；无人机与机器人由巡视组件呈现。</p>
        </>}{changed && <p className="w3dr-property-message">有未应用的跟踪设置。</p>}<div className="w3dr-tracker-actions"><Button size="sm" variant="primary" disabled={disabled} onClick={save}>保存并应用</Button><Button size="sm" disabled={disabled || !instance} onClick={() => run(target => target.refreshBindings())}>重试绑定</Button><Button size="sm" onClick={reload}>重新载入设置</Button></div>
    </section>;
}
