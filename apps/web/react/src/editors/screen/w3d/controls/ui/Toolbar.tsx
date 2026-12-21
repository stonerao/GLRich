import { useLayoutEffect, useState } from 'react';
import { Button, Select, type SelectOption } from '@w3d/ui';
import { AnalysisFrame } from '../../../charts/analysis/Frame';
import type { ScreenRendererProps } from '../../../types';
import type { SceneControl } from '../scene';
import { operationFeature } from './model';
import { useSceneControl } from './useSceneControl';
import { useSceneSelection } from './selection';
import './style.css';

function referenceOptions(items: { ref: string; name: string }[]): SelectOption[] {
    const counts = new Map<string, number>();
    for (const { name } of items) counts.set(name, (counts.get(name) ?? 0) + 1);
    return items.map(({ ref, name }) => ({
        value: JSON.stringify(ref),
        label: counts.get(name) === 1 ? name : name + ' · ' + ref
    }));
}

export function GenericSceneToolbar(props: ScreenRendererProps) {
    const controlMode = props.component.option.controlMode, operation = controlMode === 'patrol' || controlMode === 'tracking' || controlMode === 'camera';
    const model = useSceneControl(props, false, '', operation), { option, snapshot, disabled, setTrackingTarget } = model, { selection, location, resolvedLocation, mappingError } = useSceneSelection(props.component.id, model);
    const mode = option.controlMode || 'overview', identity = JSON.stringify([option.sceneRef, option.featureRef, mode, option.interactionScope]);
    const [focus, setFocus] = useState<{ instance: unknown; ref: string } | null>(null), [chosen, setChosen] = useState<{ instance: unknown; identity: string; ref: string } | null>(null);
    const features: { ref: string; name: string }[] = mode === 'patrol' ? snapshot?.patrols || [] : mode === 'camera' ? snapshot?.cameras || [] : snapshot?.trackers || [], configured = chosen && chosen.instance === model.instance && chosen.identity === identity ? chosen.ref : option.featureRef || '';
    const featureOptions = [{ value: 'auto', label: '唯一目标时自动绑定' }, ...referenceOptions(features)];
    if (configured && !features.some(item => item.ref === configured)) {
        featureOptions.push({ value: JSON.stringify(configured), label: '当前引用不可用 · ' + configured, disabled: true });
    }
    const picked = operationFeature(features, configured, selection, option.selectionFields?.feature || 'sceneFeature'), ref = picked.target?.ref;
    const patrol = snapshot?.patrols.find(item => item.ref === ref), tracker = snapshot?.trackers.find(item => item.ref === ref), camera = snapshot?.cameras.find(item => item.ref === ref), mapped = location.target?.ref === ref ? location.target : null;
    const retained = mode === 'tracking' && resolvedLocation.target?.ref === ref ? resolvedLocation.target : null;
    useLayoutEffect(() => { setTrackingTarget(retained); }, [setTrackingTarget, retained?.ref, retained?.entityRef]);
    const focusable = snapshot?.features.filter(item => item.canFocus) ?? [];
    const focusRef = focus && focus.instance === model.instance && focusable.some(item => item.ref === focus.ref) ? focus.ref : '';
    const run = (control: SceneControl, value: string) => model.execute(control, operation ? { type: 'sceneOperation', value, data: { mode, ref } } : { type: 'sceneControl', value, data: control });
    const chooseFeature = async (next: string) => {
        if (tracker?.owner === model.owner && !await model.execute({ type: 'tracking', ref: tracker.ref, owner: model.owner, action: 'release' })) return;
        setChosen({ instance: model.instance, identity, ref: next });
    };
    const message = model.message || mappingError || (operation ? picked.error || (mode === 'patrol' ? patrol && !patrol.ready ? '巡检路线尚未就绪' : '' : location.error) : '');
    return <div className="screen-scene-controls" data-runtime-control={!props.editing || props.interacting || undefined}><AnalysisFrame option={option} toolbar={<Button size="sm" disabled={!model.interactive || model.busy} onClick={() => { void model.refresh(); }}>刷新</Button>}>
        <div className="scene-control-scroll scene-control-content" role="region" aria-label="场景操作内容" tabIndex={props.editing && !props.interacting ? -1 : 0}>
        {message && <p role="status">{message}</p>}{snapshot && (operation ? <>
            <Select label="场景功能" value={configured ? JSON.stringify(configured) : 'auto'} disabled={disabled} options={featureOptions} onValueChange={value => { void chooseFeature(value === 'auto' ? '' : JSON.parse(value)); }} />
            {mode === 'patrol' && patrol ? <><dl className="scene-operation-facts"><dt>路线点</dt><dd>{patrol.routePoints}</dd><dt>场景播放状态</dt><dd>{patrol.isInspecting ? 'SDK 演示检测中' : patrol.isPaused ? '已暂停' : patrol.isPlaying ? '播放中' : '已停止'}</dd><dt>路线进度</dt><dd>{(patrol.progress * 100).toFixed(1)}%</dd></dl><div className="scene-control-actions">{(['start', 'pause', 'resume', 'stop'] as const).map((action, index) => <Button key={action} size="sm" disabled={disabled || action === 'start' && !patrol.ready || action === 'pause' && (!patrol.isPlaying || patrol.isInspecting) || action === 'resume' && !patrol.isPaused} onClick={() => { void run({ type: 'patrol', ref: patrol.ref, action }, action); }}>{['从起点播放', '暂停', '继续', '停止'][index]}</Button>)}</div><p>仅播放已配置的场景路线；任务派发、检测结果与设备控制由真实业务服务提供。</p></> : mode !== 'patrol' && <>
                <p>{selection?.label || '请先在同组列表选择一个实体'}</p><div className="scene-control-actions"><Button size="sm" disabled={disabled || !mapped} onClick={() => { if (mapped) void run({ type: 'entity', ...mapped, focus: true }, 'locate'); }}>{mode === 'camera' ? '定位所选摄像头' : '定位所选实体'}</Button>{mode === 'tracking' && <><Button size="sm" disabled={disabled || !mapped} onClick={() => { if (mapped) void run({ type: 'tracking', ...mapped, owner: model.owner, action: 'follow' }, 'follow'); }}>跟随所选实体</Button><Button size="sm" disabled={disabled || tracker?.owner !== model.owner} onClick={() => { if (tracker) void run({ type: 'tracking', ref: tracker.ref, owner: model.owner, action: 'release' }, 'release'); }}>释放跟随</Button></>}</div>{tracker && <p>{tracker.entities} 个跟踪实体 · {tracker.following === null ? '未启用视角跟随' : `当前跟随 ${tracker.following}`}</p>}{camera && <p>{camera.points} 个已有摄像头点位 · 视频地址由已授权通道来源提供</p>}
            </>}
        </> : <>
            {option.followSelection && <section aria-label="所选实体定位"><strong>联动实体</strong><p role="status">{location.error || selection?.label || '已选择实体'}</p><Button size="sm" disabled={disabled || !location.target} onClick={() => { if (location.target) void run({ type: 'entity', ...location.target, focus: true }, selection?.label || '所选实体'); }}>定位选中实体</Button></section>}
            <Button size="sm" disabled={disabled} onClick={() => { void run({ type: 'overview' }, '总览'); }}>回到总览</Button>
            {!option.followSelection && <><Select label="定位对象" value={focusRef ? JSON.stringify(focusRef) : 'choose'} disabled={disabled} options={[{ value: 'choose', label: '请选择定位对象', disabled: true }, ...referenceOptions(focusable)]} onValueChange={value => setFocus({ instance: model.instance, ref: JSON.parse(value) })} /><Button size="sm" disabled={disabled || !focusRef} onClick={() => { void run({ type: 'focus', ref: focusRef }, focusRef); }}>定位所选</Button>{snapshot.tours.map(tour => <section key={tour.ref} aria-label={tour.name}><strong>{tour.name}</strong><div className="scene-control-actions">{(['start', 'pause', 'resume', 'stop'] as const).map((action, index) => <Button key={action} size="sm" disabled={disabled} onClick={() => { void run({ type: 'tour', ref: tour.ref, action }, ['开始', '暂停', '继续', '停止'][index]); }}>{['开始', '暂停', '继续', '停止'][index]}</Button>)}</div></section>)}{!snapshot.tours.length && <p>当前场景未配置巡游。</p>}</>}
        </>)}
        </div>
    </AnalysisFrame></div>;
}
