import { ColorField, Button, FieldRow } from '@w3d/ui';
import { asRecord, type W3DComponent, type W3DSession } from '../../../core/index.js';
import { CameraNumber, CameraVector } from '../../camera/Fields.js';
import { markerStates, markerStateStyles, updateMarkerState } from './settings.js';

export function MarkerStateStyles({ component, session, typeId, run }: { component: W3DComponent; session: W3DSession; typeId: string; run(action: () => void): void }) {
    const styles = markerStateStyles(component.config, typeId);
    return <details className="w3dr-marker-state-styles"><summary>当前类型状态样式</summary><Button size="sm" disabled={component.locked} onClick={() => run(() => updateMarkerState(session, component.id, typeId, null))}>重置当前类型状态样式</Button>
        <div className="w3dr-marker-state-grid">{markerStates.map(state => { const value = asRecord(styles[state.value]); const update = (patch: Record<string, unknown>) => run(() => updateMarkerState(session, component.id, typeId, { [state.value]: patch })); return <section key={state.value}><h4>{state.label}</h4><FieldRow label="颜色"><ColorField label={state.label + '颜色'} value={String(value.color || '')} disabled={component.locked} onValueChange={color => update({ color: color || null })} /></FieldRow><CameraNumber label={state.label + '缩放倍率'} value={value.scaleMultiplier} disabled={component.locked} onChange={scaleMultiplier => update({ scaleMultiplier })} /><CameraNumber label={state.label + '透明度'} value={value.opacity} disabled={component.locked} onChange={opacity => update({ opacity })} /><CameraVector label={state.label + '偏移'} value={value.offset} disabled={component.locked} onChange={offset => update({ offset })} /></section>; })}</div>
    </details>;
}
