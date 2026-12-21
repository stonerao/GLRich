import { useState } from 'react';
import { Button, Checkbox, Input } from '@w3d/ui';
import { AnalysisFrame } from '../../../charts/analysis/Frame';
import type { ScreenRendererProps } from '../../../types';
import type { SceneControl } from '../scene';
import { useSceneControl } from './useSceneControl';
import './style.css';

export function SceneControlRenderer(props: ScreenRendererProps) {
    const model = useSceneControl(props), kind = props.component.key || props.component.chartConfig?.key, [search, setSearch] = useState(''), [selected, setSelected] = useState<{ instance: unknown; ref: string } | null>(null);
    const features = model.snapshot?.features.filter(item => `${item.name} ${item.type}`.toLowerCase().includes(search.toLowerCase())) || [];
    const run = async (control: SceneControl, ref: string) => { const instance = model.instance; if (await model.execute(control, { type: 'sceneControl', value: ref, data: control })) setSelected({ instance, ref }); };
    return <div className="screen-scene-controls" data-runtime-control={!props.editing || props.interacting || undefined}><AnalysisFrame option={model.option} toolbar={<Button size="sm" disabled={model.busy || !model.interactive} onClick={() => { void model.refresh(); }}>刷新</Button>} footer={model.snapshot && kind === 'SceneLayerControl' ? `${model.snapshot.features.filter(item => item.visible).length} / ${model.snapshot.features.length} 个图层可见` : undefined}>
        {model.message && <p role="status">{model.message}</p>}{model.snapshot && (kind === 'SceneLayerControl' ? <>
            <Input aria-label="搜索场景图层" placeholder="搜索图层或类型" value={search} onChange={event => setSearch(event.target.value)} />
            <div className="scene-control-scroll" role="region" aria-label="场景图层列表" tabIndex={props.editing && !props.interacting ? -1 : 0}>
                {features.map(feature => <label className="scene-layer-row" key={feature.ref}><Checkbox aria-label={feature.name + ' 显示'} checked={feature.visible} disabled={model.disabled} onCheckedChange={checked => { void run({ type: 'visibility', ref: feature.ref, visible: checked === true }, feature.ref); }} /><span>{feature.name}<small>{feature.type}</small></span><span>{feature.visible ? '显示' : '隐藏'}</span></label>)}
                {!features.length && <p>没有匹配图层</p>}
            </div>
        </> : <>
            <Button size="sm" disabled={model.disabled} onClick={() => { void run({ type: 'overview' }, '总览'); }}>回到初始视角</Button>
            <div className="scene-control-scroll" role="region" aria-label="场景视角列表" tabIndex={props.editing && !props.interacting ? -1 : 0}>
                <div className="scene-view-grid">{model.snapshot.views.map(view => <Button key={view.ref} size="sm" variant={selected !== null && selected.instance === model.instance && selected.ref === view.ref ? 'secondary' : 'ghost'} aria-pressed={selected !== null && selected.instance === model.instance && selected.ref === view.ref} disabled={model.disabled} onClick={() => { void run({ type: 'view', ref: view.ref }, view.ref); }}>{view.name}</Button>)}</div>
                {!model.snapshot.views.length && <p>尚无保存视角，请先在三维编辑器中保存视角。</p>}
            </div>
        </>)}
    </AnalysisFrame></div>;
}
