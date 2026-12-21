import { definiteLayoutHeight, editableSelection, hasIntrinsicHeight, itemSize, record, setLayoutPosition,
    type ComponentLocation, type LayoutItem, type LayoutPosition, type LayoutSize, type ScreenSession } from '@w3d/screen-core';
import { FieldRow, NumericField, Select } from '@w3d/ui';

const positions = [
    { value: 'inherit', label: '跟随父级' }, { value: 'flow', label: '普通（文档流）' },
    { value: 'absolute', label: '绝对定位' }, { value: 'fixed', label: '固定定位' }
];

export function ItemLayoutFields({ location, session, disabled, run }: {
    location: ComponentLocation; session: ScreenSession; disabled: boolean; run: (action: () => unknown) => void;
}) {
    const { component, parent } = location;
    if (parent?.groupList === location.list) return null;
    const legacy = location.layout === 'legacy-flex' || location.layout === 'grid';
    const canvas = session.getSnapshot().document.editCanvasConfig;
    const parentHasHeight = definiteLayoutHeight(canvas, location.ancestors);
    const vertical = String(record(record(parent?.containerConfig).flexConfig).direction).startsWith('column');
    const update = (patch: Partial<LayoutItem>) => run(() => session.updateComponent(component.id, draft => {
        draft.layoutItem = { ...draft.layoutItem, ...patch };
    }, { label: '修改组件布局' }));
    const setPosition = (position: LayoutPosition) => run(() => session.execute({ label: '修改组件定位' }, document => {
        const [target] = editableSelection(document, [component.id]);
        if (!target) throw new Error('组件已被移除');
        setLayoutPosition(target.component, position);
        if (position === 'flow' && target.parent?.childrenList === target.list && target.layout === 'free') {
            target.parent.containerConfig = { ...record(target.parent.containerConfig), layoutEngine: 'css', layout: 'free' };
        }
    }, [component.id]));
    return <>
        <FieldRow label={component.childrenList ? '自身定位' : '定位'}><Select label="组件定位"
            value={(legacy && location.position !== 'fixed' ? 'inherit' : component.layoutItem?.position) || 'inherit'} disabled={disabled}
            options={legacy ? positions.filter(option => option.value === 'inherit' || option.value === 'fixed') : positions}
            onValueChange={value => setPosition(value as LayoutPosition)} /></FieldRow>
        {location.position === 'fixed' && <>
            <FieldRow label="水平锚点"><Select label="水平锚点" value={component.layoutItem?.horizontalAnchor || 'left'} disabled={disabled}
                options={[{ value: 'left', label: '左边' }, { value: 'right', label: '右边' }]}
                onValueChange={value => update({ horizontalAnchor: value as LayoutItem['horizontalAnchor'] })} /></FieldRow>
            <FieldRow label="垂直锚点"><Select label="垂直锚点" value={component.layoutItem?.verticalAnchor || 'top'} disabled={disabled}
                options={[{ value: 'top', label: '顶部' }, { value: 'bottom', label: '底部' }]}
                onValueChange={value => update({ verticalAnchor: value as LayoutItem['verticalAnchor'] })} /></FieldRow>
        </>}
        {location.position === 'flow' && (['width', 'height'] as const).map(axis => {
            const rule = itemSize(component, axis), label = axis === 'width' ? '宽度' : '高度';
            const ratio = axis === 'height' && !hasIntrinsicHeight(component);
            const fills = location.layout === 'flex' && (axis === 'height' ? vertical && parentHasHeight : !vertical);
            const modes = [{ value: 'px', label: '固定 px' }, { value: 'percent', label: '百分比 %' }, { value: 'auto', label: ratio ? '按宽高比' : '自动' }];
            if (fills || rule.mode === 'fill') modes.push({ value: 'fill', label: '填充剩余空间' });
            const modeChange = (mode: LayoutSize['mode']) => {
                if (mode === 'auto') update({ [axis]: { mode }, ...(ratio ? { aspectRatio: component.layoutItem?.aspectRatio || component.attr.w / Math.max(1, component.attr.h) } : {}) });
                else update({ [axis]: { mode, value: mode === 'fill' ? 1 : mode === 'percent' ? 100 : component.attr[axis === 'width' ? 'w' : 'h'] } });
            };
            return <div key={axis} className="screen-layout-size">
                <FieldRow label={label + '模式'}><Select label={label + '模式'} value={rule.mode} options={modes} disabled={disabled}
                    onValueChange={value => modeChange(value as LayoutSize['mode'])} /></FieldRow>
                {rule.mode !== 'auto' && <FieldRow label={rule.mode === 'fill' ? label + '权重' : label}>
                    <NumericField aria-label={label + (rule.mode === 'fill' ? '权重' : '')} value={rule.value} disabled={disabled}
                        min={rule.mode === 'px' ? 1 : 0.01} step={rule.mode === 'percent' ? 1 : rule.mode === 'fill' ? .1 : 1}
                        unit={rule.mode === 'percent' ? '%' : rule.mode === 'px' ? 'px' : undefined}
                        onValueCommit={value => { if (value !== null) update({ [axis]: { mode: rule.mode, value } }); }} />
                </FieldRow>}
                {rule.mode === 'auto' && ratio && <FieldRow label="宽高比"><NumericField aria-label="宽高比" value={component.layoutItem?.aspectRatio ?? component.attr.w / Math.max(1, component.attr.h)}
                    min={.01} step={.01} disabled={disabled} onValueCommit={value => { if (value !== null) update({ aspectRatio: value }); }} /></FieldRow>}
                {axis === 'height' && !parentHasHeight && (rule.mode === 'percent' || rule.mode === 'fill') &&
                    <p className="muted inspector-note">父级高度随内容变化。可设置明确的父级高度，或选择自动高度。</p>}
            </div>;
        })}
    </>;
}
