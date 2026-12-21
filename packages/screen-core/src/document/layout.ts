import type { DataRecord, LayoutPosition, LayoutSize, ScreenComponent, ScreenDocument } from './types.js';

export type ChildLayout = 'free' | 'flow' | 'flex' | 'legacy-flex' | 'grid';
export type EffectivePosition = 'absolute' | 'flow' | 'fixed';

export function childLayout(canvas: ScreenDocument['editCanvasConfig'], parent?: ScreenComponent): ChildLayout {
    if (!parent) return canvas.layoutMode === 'flow' ? 'flow' : 'free';
    const config = parent.containerConfig as DataRecord | undefined;
    if (config?.layout === 'grid') return 'grid';
    if (config?.layout === 'flex') return config.layoutEngine === 'css' ? 'flex' : 'legacy-flex';
    return config?.layout === 'flow' && config.layoutEngine === 'css' ? 'flow' : 'free';
}

export function effectivePosition(component: ScreenComponent, layout: ChildLayout, grouped = false): EffectivePosition {
    if (grouped) return 'absolute';
    const position = component.layoutItem?.position;
    if (position === 'fixed') return 'fixed';
    if (layout === 'legacy-flex' || layout === 'grid') return 'absolute';
    if (position === 'absolute') return 'absolute';
    if (position === 'flow' || layout === 'flow' || layout === 'flex') return 'flow';
    return 'absolute';
}

export function hasIntrinsicHeight(component: ScreenComponent) {
    return ['Container', 'FlexContainer', 'TextCommon', 'TextParagraph', 'TextGradient', 'InputsButton',
        'InputsInput', 'InputsSelect', 'InputsTab', 'InputsSelectGroup'].includes(component.key || component.chartConfig?.key || '');
}

export function itemSize(component: ScreenComponent, axis: 'width' | 'height'): LayoutSize {
    return component.layoutItem?.[axis] || { mode: 'px', value: component.attr[axis === 'width' ? 'w' : 'h'] };
}

export function definiteLayoutHeight(canvas: ScreenDocument['editCanvasConfig'], ancestors: readonly ScreenComponent[]) {
    let definite = canvas.layoutMode !== 'flow';
    let parent: ScreenComponent | undefined;
    for (const component of ancestors) {
        const layout = childLayout(canvas, parent);
        const size = itemSize(component, 'height');
        const flex = (parent?.containerConfig as DataRecord | undefined)?.flexConfig as DataRecord | undefined;
        const position = effectivePosition(component, layout, Boolean(parent?.groupList?.includes(component)));
        if (position !== 'flow' || size.mode === 'px' || component.layoutItem?.aspectRatio) definite = true;
        else if (size.mode === 'fill') definite = definite && layout === 'flex' && String(flex?.direction).startsWith('column');
        else if (size.mode === 'auto') definite = definite && layout === 'flex' && !String(flex?.direction).startsWith('column') && flex?.alignItems === 'stretch' && flex.wrap !== true;
        parent = component;
    }
    return definite;
}

export function initializeFlowSize(component: ScreenComponent) {
    const auto = hasIntrinsicHeight(component);
    component.layoutItem = {
        width: auto ? { mode: 'auto' } : { mode: 'percent', value: 100 },
        height: auto ? { mode: 'auto' } : itemSize(component, 'height'),
        ...component.layoutItem
    };
    if (component.childrenList?.length === 0 && component.key === 'Container' && !(component.containerConfig as DataRecord | undefined)?.layoutEngine) {
        applyContainerLayout(component, 'flow');
    }
}

export function setLayoutPosition(component: ScreenComponent, position: LayoutPosition) {
    component.layoutItem = { ...component.layoutItem, position };
}

export function applyContainerLayout(component: ScreenComponent, layout: 'free' | 'flow' | 'flex' | 'legacy-flex' | 'grid') {
    if (!component.childrenList) throw new Error('该组件没有子项布局');
    const current = component.containerConfig as DataRecord | undefined;
    const next = { ...current, layout: layout === 'legacy-flex' ? 'flex' : layout };
    const native = layout === 'flow' || layout === 'flex' || layout === 'free' && current?.layoutEngine === 'css';
    component.containerConfig = { ...next, layoutEngine: native ? 'css' : undefined };
    if (layout !== 'flex' || current?.layout !== 'flex' || current.layoutEngine === 'css' || current.flexItemAutoWidth !== true) return;
    const vertical = String((current.flexConfig as DataRecord | undefined)?.direction).startsWith('column');
    for (const child of component.childrenList) {
        if (effectivePosition(child, 'flex') !== 'flow' || child.layoutItem?.width) continue;
        child.layoutItem = { ...child.layoutItem, width: vertical ? { mode: 'auto' } : { mode: 'fill', value: 1 } };
    }
    if (vertical) component.containerConfig = { ...next, layoutEngine: 'css', flexConfig: { ...current.flexConfig as DataRecord, alignItems: 'stretch' } };
}
