import { useEffect, useRef } from 'react';
import { componentText, type ScreenComponent } from '@w3d/screen-core';
import { useComponentEvent } from '../../data/provider';
import type { ScreenRendererProps } from '../../types';
import { textCommon } from './defaults';
export const textSourceReady = (data?: ScreenRendererProps['dataState']) =>
    !data?.remote || (!data.loading && !data.error);
export const textViewValue = (props: ScreenRendererProps) =>
    textSourceReady(props.dataState) ? componentText(props.component) : '';

export function textClickPayload(component: ScreenComponent) {
    return ['TextCommon', 'TextParagraph'].includes(
        component.key || component.chartConfig?.key || ''
    )
        ? { value: componentText(component) }
        : {};
}
export function useTextEvents(
    { component, editing, dataState }: ScreenRendererProps,
    emitInitial = false
) {
    const text = componentText(component),
        events = useComponentEvent(component),
        available = textSourceReady(dataState),
        previous = useRef({ id: component.id, seen: false, value: '' });
    useEffect(() => {
        if (!available) return;
        let current = true;
        // 等页面作用域完成挂载；StrictMode 清理掉的那次挂载不推进旧值或发事件。
        queueMicrotask(() => {
            if (!current) return;
            if (previous.current.id !== component.id)
                previous.current = { id: component.id, seen: false, value: '' };
            // 普通文字保留首次加载事件，段落以首个有效值初始化；加载中不推进旧值。
            const before = previous.current,
                oldValue = before.seen ? before.value : emitInitial ? textCommon.dataset : text;
            previous.current = { id: component.id, seen: true, value: text };
            if (!editing && events.enabled && oldValue !== text)
                void events.emit('dataChange', {
                    type: 'dataChange',
                    componentId: component.id,
                    source: 'textValue',
                    oldValue,
                    newValue: text,
                    value: text,
                    timestamp: Date.now()
                });
        });
        return () => { current = false; };
    }, [component.id, text, available, editing, events.enabled, events.emit, emitInitial]);
    return { text: available ? text : '', enabled: !editing && events.enabled && available };
}
