import { type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, FieldRow, NumericField } from '@w3d/ui';
import { normalizeLayerValue } from '../w3d/layer-visibility';

export function ComponentLayer({ component, session, topLevel, disabled, run }: { component: ScreenComponent; session: ScreenSession; topLevel: boolean; disabled: boolean; run: (action: () => unknown) => void }) {
    const layer = normalizeLayerValue(component.layer), presets = [...new Set([0, ...session.getSnapshot().document.componentList.map(item => normalizeLayerValue(item.layer))])].sort((a, b) => a - b).slice(0, 12);
    const change = (value: unknown) => run(() => session.updateComponent(component.id, target => { target.layer = normalizeLayerValue(value); }, { label: '修改组件显示层' }));
    return <section className="inspector-section" aria-label="组件显示层设置">
        <FieldRow className="screen-property-row" label="显示层"><div className="screen-layer-fields">
            <NumericField aria-label="组件显示层" value={layer} min={0} step={1} disabled={disabled || !topLevel} onValueCommit={change} />
            {topLevel && <div className="screen-layer-presets">{presets.map(value => <Button key={value} size="sm" disabled={disabled} aria-pressed={value === layer} onClick={() => change(value)}>L{value}</Button>)}</div>}
        </div></FieldRow>
        <p className="muted">{topLevel ? '0 常驻显示，其余层按画布当前显示层显示。' : '当前对象跟随顶层父级的显示层。'}</p>
    </section>;
}
