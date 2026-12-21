import { record, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Checkbox, FieldRow, NumericField, PanelHeader, Select } from '@w3d/ui';
import { memo, useId } from 'react';

export const ResponsiveConstraints = memo(function ResponsiveConstraints({ id, responsive: input, session, disabled, run }: { id: string; responsive: ScreenComponent['responsive']; session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void }) {
    const responsive = record(input), enabledId = useId();
    const change = (key: string, value: unknown) => run(() => session.updateComponent(id, target => {
        const next = { ...record(target.responsive) };
        if (value === null) delete next[key]; else next[key] = value;
        target.responsive = next;
    }, { label: '修改组件响应式约束' }));
    return <section aria-label="组件响应式约束">
        <PanelHeader title={<label htmlFor={enabledId}>响应式约束</label>}
            actions={<Checkbox id={enabledId} aria-label="启用组件约束" disabled={disabled} checked={responsive.enabled === true} onCheckedChange={value => change('enabled', value === true)} />} />
        {responsive.enabled === true && <div className="inspector-section">
            {(['x', 'y'] as const).map(axis => <FieldRow key={axis} label={axis === 'x' ? '水平' : '垂直'}><Select label={axis === 'x' ? '响应式水平约束' : '响应式垂直约束'} disabled={disabled} value={String(responsive[axis + 'Mode'] || 'scale')}
                options={[{ value: 'scale', label: '按比例缩放' }, { value: 'start', label: axis === 'x' ? '左侧固定' : '顶部固定' }, { value: 'center', label: '居中固定' }, { value: 'end', label: axis === 'x' ? '右侧固定' : '底部固定' }, { value: 'stretch', label: axis === 'x' ? '左右拉伸' : '上下拉伸' }]}
                onValueChange={value => change(axis + 'Mode', value)} /></FieldRow>)}
            <FieldRow label="保持原始宽高比"><Checkbox aria-label="保持原始宽高比" disabled={disabled} checked={responsive.keepAspectRatio === true} onCheckedChange={value => change('keepAspectRatio', value === true)} /></FieldRow>
            <div className="screen-property-pair">
                {([['minWidth', '最小宽度'], ['maxWidth', '最大宽度'], ['minHeight', '最小高度'], ['maxHeight', '最大高度']] as const).map(([key, label]) => <FieldRow key={key} label={label}><NumericField aria-label={'响应式' + label} value={typeof responsive[key] === 'number' ? responsive[key] : null} nullable disabled={disabled} unit="px" onValueCommit={value => change(key, value)} /></FieldRow>)}
            </div>
            <p className="muted">约束跨档案共享。位置尺寸和显隐覆写仅作用于当前档案。</p>
        </div>}
    </section>;
});
