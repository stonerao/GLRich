import { useEffect, useLayoutEffect, useRef } from 'react';
import { findComponentById, record, walkComponents } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { useControl } from '../useControl';
import { useControlClock, usePageVisibility } from '../clock';
import { ControlMessage } from '../Basic';
import { useNavigator } from './Context';
import { isNavigationButton } from './configuration';

export function NavigationController(props: ScreenRendererProps) {
    const control = useControl(props), { component, editing } = props, option = component.option, { error, go } = useNavigator(), visible = usePageVisibility();
    const context = control.context, enabled = Boolean(context?.eventsEnabled && !editing && control.canInteract), rawIds = Array.isArray(option.buttonComponentIds) ? option.buttonComponentIds.map(String) : [], ids = [...new Set(rawIds)];
    const document = context?.scope.events.project(context.document), controllers = document ? [...walkComponents(document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'InputsNavigation') : [];
    const invalidIds = ids.filter(id => { const button = document && findComponentById(document, id); return !button || !isNavigationButton(button); });
    const conflictingIds = ids.filter(id => controllers.some(item => item.id !== component.id && Array.isArray(item.option.buttonComponentIds) && item.option.buttonComponentIds.includes(id)));
    const invalid = invalidIds[0], conflicting = conflictingIds[0], availableIds = ids.filter(id => !invalidIds.includes(id) && !conflictingIds.includes(id)), availableKey = JSON.stringify(availableIds);
    const configurationError = invalid ? '关联按钮不存在：' + invalid : conflicting ? '同一按钮关联了多个导航控制器：' + conflicting : '';
    const generation = useRef(0);
    useEffect(() => () => { generation.current++; }, [context?.scope, component.id]);
    const activate = async (id: string, navigate: boolean) => {
        if (!context || !enabled || !availableIds.includes(id)) return;
        const current = context.scope.events.project(context.document), controller = findComponentById(current, component.id); if (!controller) return;
        const previous = controller.option.activeComponentId, patches = availableIds.map(buttonId => ({ id: buttonId, option: { active: buttonId === id, toggleOnClick: false } }));
        if (previous !== id && !control.patch({ activeComponentId: id }, 'activeComponentId')) return;
        context.scope.events.updateOptions(patches);
        if (previous === id) return;
        const sequence = ++generation.current;
        const mapping = (Array.isArray(controller.option.buttonMappings) ? controller.option.buttonMappings : []).map(record).find(item => item.componentId === id);
        const url = String(mapping?.url || ''), newWindow = mapping?.openMode === 'new';
        if (navigate && url && newWindow) void go(url, 'new');
        const chartKey = String(component.chartConfig?.chartKey || 'V' + component.key), data = { type: 'navigationChange', source: 'navigationChange', componentId: id, sourceComponentId: component.id, value: id, url, index: rawIds.indexOf(id), timestamp: Date.now() }, options = { payloadComponentId: id };
        await Promise.all([context.scope.events.emit(component.id, chartKey + ':change', data, undefined, options), context.scope.events.emit(component.id, 'dataChange', data, undefined, options)]);
        if (navigate && url && !newWindow && sequence === generation.current && findComponentById(context.scope.events.project(context.document), component.id)?.option.activeComponentId === id) void go(url, 'current');
    };
    const latest = useRef(activate); useLayoutEffect(() => { latest.current = activate; });
    useEffect(() => {
        if (!context || !enabled || !availableIds.length) return;
        return context.scope.events.onEvent(event => { if (event.trigger === 'click') void latest.current(event.componentId, true); });
    }, [context?.scope, enabled, availableKey, component.id]);
    const configured = JSON.stringify([availableIds, option.activeComponentId]);
    useEffect(() => {
        if (!enabled || !context) return;
        const current = context.scope.events.project(context.document), active = String(option.activeComponentId || '');
        const patches = availableIds.filter(id => { const button = findComponentById(current, id)!; return button.option.active !== (id === active) || button.option.toggleOnClick !== false; }).map(id => ({ id, option: { active: id === active, toggleOnClick: false } }));
        if (patches.length) context.scope.events.updateOptions(patches);
    }, [context?.scope, configured, enabled]);
    useControlClock(Boolean(enabled && visible && option.autoPlay && availableIds.length > 1), Math.max(1000, Number(option.autoPlayInterval || 5000)), () => {
        if (!context) return;
        const current = context.scope.events.project(context.document), controller = findComponentById(current, component.id), index = availableIds.indexOf(String(controller?.option.activeComponentId || '')), id = availableIds[(index + 1) % availableIds.length], button = findComponentById(current, id);
        if (button) void context.scope.events.emit(id, 'click', { componentId: id, value: button.option.label, navigationControllerId: component.id });
    });
    return <div className="screen-navigation-controller"><span>导航管理{ids.length ? ` · ${ids.length}` : ''}</span><ControlMessage message={control.error || configurationError || error} /></div>;
}
