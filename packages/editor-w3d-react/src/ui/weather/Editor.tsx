import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, ColorField, FieldRow, NumericField, Select } from '@w3d/ui';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DProject, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ComponentReference } from '../references/Select.js';
import { ComponentReferences } from '../references/Many.js';
import { assertWeatherFresh, createWeatherDraft, visualModes, visualStates } from './data.js';
import { useWeatherStatus } from './Status.js';

export function WeatherEditor({ component, project, session, runtime }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null }) {
    const baseline = useRef(component.config), [draft, setDraft] = useState(() => createWeatherDraft(component.config)), [changed, setChanged] = useState(false), [error, setError] = useState('');
    const status = useWeatherStatus(runtime, component.name), visual = draft.visual, fog = asRecord(visual.fog), clock = asRecord(visual.clock), disabled = component.locked;
    useEffect(() => { if (!changed && (component.config.visual !== baseline.current.visual || component.config.visualPreset !== baseline.current.visualPreset)) { baseline.current = component.config; setDraft(createWeatherDraft(component.config)); } }, [component.config, changed]);
    const update = (patch: Config) => { setDraft(previous => ({ ...previous, visual: mergeConfig(previous.visual, patch) })); setChanged(true); setError(''); };
    const reload = () => { baseline.current = component.config; setDraft(createWeatherDraft(component.config)); setChanged(false); setError(''); };
    const save = () => {
        setError('');
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current) throw new Error('气象组件已移除');
            assertWeatherFresh(current.config, baseline.current);
            session.execute({ type: 'update_component', id: component.id, config: { visualPreset: draft.visualPreset, visual: draft.visual } });
            baseline.current = session.getSnapshot().document.components.find(item => item.id === component.id)!.config; setChanged(false);
        } catch (reason) { setError(reason instanceof Error ? reason.message : '应用视觉模式失败'); }
    };
    const external = component.config.visual !== baseline.current.visual || component.config.visualPreset !== baseline.current.visualPreset;
    return <section className="w3dr-weather-editor" aria-label="场景视觉模式"><p className="w3dr-property-message">同一场景切换原始、结构与晴天效果。天空和环境光共用已有天空组件，模型材质按原始基准切换。</p>
        {(error || status.state === 'error') ? <p role="alert" className="w3dr-error">{error || String(status.error || '应用失败')}</p> : <p role="status" className="w3dr-weather-status">{visualStates[String(status.state)] || '等待组件'}{Array.isArray(status.waiting) && status.waiting.length > 0 ? '：' + status.waiting.join('；') : ''}</p>}
        {external && changed && <p role="alert" className="w3dr-error">当前视觉配置已在外部更新，草稿仍保留；请重新载入后编辑。</p>}
        {changed && <p className="w3dr-property-message">有未应用的视觉配置。</p>}
        <FieldRow label="视觉模式"><Select label="视觉模式" value={draft.visualPreset} options={visualModes} disabled={disabled} onValueChange={value => { setDraft(previous => ({ ...previous, visualPreset: value })); setChanged(true); setError(''); }} /></FieldRow>
        {draft.visualPreset !== 'weather' && <><FieldRow label="天空组件"><ComponentReference label="天空组件" type="WeatherClouds" value={visual.cloudsRef} components={project.components} disabled={disabled} onChange={value => update({ cloudsRef: value })} /></FieldRow><FieldRow label="后期组件"><ComponentReference label="后期组件" type="PostProcessing" value={visual.postProcessingRef} components={project.components} disabled={disabled} onChange={value => update({ postProcessingRef: value })} /></FieldRow>
            <FieldRow label="厂区模型"><ComponentReferences label="厂区模型" type="ModelLoader" values={Array.isArray(visual.modelRefs) ? visual.modelRefs as string[] : []} components={project.components} disabled={disabled} onChange={values => update({ modelRefs: values })} /></FieldRow><FieldRow label="同步水面"><ComponentReferences label="同步水面" type="WaterEffect" values={Array.isArray(visual.waterRefs) ? visual.waterRefs as string[] : []} components={project.components} disabled={disabled} onChange={values => update({ waterRefs: values })} /></FieldRow>
            <FieldRow label="环境光强度"><NumericField aria-label="环境光强度" value={Number(visual.environmentIntensity)} min={0} step={0.05} disabled={disabled} onValueCommit={value => { if (value !== null) update({ environmentIntensity: value }); }} /></FieldRow><FieldRow label="太阳位置"><div className="w3dr-weather-vector">{['X', 'Y', 'Z'].map((axis, index) => <NumericField key={axis} aria-label={'太阳 ' + axis} value={Number((visual.sunPosition as number[])[index])} step={1} disabled={disabled} onValueCommit={value => { if (value !== null) { const next = [...visual.sunPosition as number[]]; next[index] = value; update({ sunPosition: next }); } }} />)}</div></FieldRow>
            <FieldRow label="雾颜色"><ColorField label="雾颜色" value={String(fog.color)} disabled={disabled} onValueChange={color => update({ fog: { color } })} /></FieldRow><FieldRow label="雾近端"><NumericField aria-label="雾近端" value={Number(fog.near)} min={0} step={1} disabled={disabled} onValueCommit={value => { if (value !== null) update({ fog: { near: value } }); }} /></FieldRow><FieldRow label="雾远端"><NumericField aria-label="雾远端" value={Number(fog.far)} min={1} step={1} disabled={disabled} onValueCommit={value => { if (value !== null) update({ fog: { far: value } }); }} /></FieldRow>
            <FieldRow label="隔离其他灯光" hint="使用该模式灯光，临时停用其他场景灯光"><Checkbox aria-label="隔离其他场景灯光" checked={visual.isolateSceneLights === true} disabled={disabled} onCheckedChange={value => update({ isolateSceneLights: value === true })} /></FieldRow><FieldRow label="暂停装饰动画"><Checkbox aria-label="暂停云与水面的装饰动画" checked={clock.paused === true} disabled={disabled} onCheckedChange={value => update({ clock: { paused: value === true } })} /></FieldRow>
            <FieldRow label="固定装饰时间" hint="秒；留空使用运行时间"><NumericField aria-label="固定装饰时间（秒）" value={typeof clock.timeSeconds === 'number' ? clock.timeSeconds : null} nullable min={0} step={0.1} disabled={disabled} onValueCommit={value => update({ clock: { timeSeconds: value } })} /></FieldRow><p className="w3dr-property-message">固定秒数可在暂停后继续调整，便于对照相同画面；清空后从当前时刻继续。业务时间独立运行。</p></>}
        <div className="w3dr-weather-actions"><Button disabled={disabled} onClick={reload}>重新载入当前配置</Button><Button variant="primary" disabled={disabled} onClick={save}>保存并应用</Button></div>
    </section>;
}
