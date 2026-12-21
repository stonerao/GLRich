import { useState } from 'react';
import { Button, Checkbox, Select } from '@w3d/ui';
import { AnalysisFrame } from '../../../charts/analysis/Frame';
import type { ScreenRendererProps } from '../../../types';
import type { SceneControl } from '../scene';
import { useSceneControl } from './useSceneControl';
import './style.css';

export function BuildingFloorRenderer(props: ScreenRendererProps) {
    const model = useSceneControl(props), [chosen, setChosen] = useState<{ instance: unknown; ref: string } | null>(null), buildings = model.snapshot?.buildings || [];
    const picked = chosen && chosen.instance === model.instance && buildings.some(item => item.ref === chosen.ref) ? chosen.ref : buildings.length === 1 ? buildings[0].ref : '', building = buildings.find(item => item.ref === picked);
    const run = (control: SceneControl) => model.execute(control, { value: 'floorRef' in control ? control.floorRef : null, data: control });
    return <div className="screen-scene-controls" data-runtime-control={!props.editing || props.interacting || undefined}><AnalysisFrame option={model.option} toolbar={<Button size="sm" disabled={model.busy || !model.interactive} onClick={() => { void model.refresh(); }}>刷新</Button>} footer={building && `${building.floors.filter(item => item.loaded).length} / ${building.floors.length} 层已加载`}>
        {model.message && <p role="status">{model.message}</p>}{model.snapshot && <><Select label="选择楼栋" value={picked ? JSON.stringify(picked) : 'choose'} disabled={model.disabled} options={[{ value: 'choose', label: '请选择楼栋', disabled: true }, ...buildings.map(item => ({ value: JSON.stringify(item.ref), label: item.name }))]} onValueChange={value => setChosen({ instance: model.instance, ref: JSON.parse(value) })} />
            {!buildings.length && <p>场景尚未配置楼层映射，请在三维编辑器中配置楼层爆炸组件。</p>}{building && <>
                <div className="scene-control-actions">{([{ action: 'showAll', label: '显示全部' }, { action: building.exploded ? 'reset' : 'explode', label: building.exploded ? '恢复原位' : '展开楼层' }, { action: 'clear', label: '取消高亮' }, { action: 'prepare', label: '同步楼层' }] as const).map(item => <Button key={item.action} size="sm" disabled={model.disabled || item.action === 'prepare' && building.exploded} onClick={() => { void run({ type: 'building', ref: building.ref, action: item.action }); }}>{item.label}</Button>)}</div>
                {building.floors.map(floor => <div className="scene-floor-row" key={floor.ref}><Checkbox aria-label={floor.name + ' 显示'} checked={floor.mixed ? 'indeterminate' : floor.visible} disabled={model.disabled || !floor.loaded} onCheckedChange={checked => { void run({ type: 'floorVisibility', ref: building.ref, floorRef: floor.ref, visible: checked === true }); }} /><Button size="sm" variant={floor.selected ? 'secondary' : 'ghost'} aria-pressed={floor.selected} disabled={model.disabled || !floor.loaded} onClick={() => { void run({ type: 'floor', ref: building.ref, floorRef: floor.ref, action: 'select' }); }}>{floor.name}</Button>{floor.loaded ? <Button size="sm" disabled={model.disabled} aria-label={'单层查看 ' + floor.name} onClick={() => { void run({ type: 'floor', ref: building.ref, floorRef: floor.ref, action: 'isolate' }); }}>单层查看</Button> : <span>待加载</span>}</div>)}{!building.floors.length && <p>尚无结构化楼层配置</p>}
            </>}
        </>}
    </AnalysisFrame></div>;
}
