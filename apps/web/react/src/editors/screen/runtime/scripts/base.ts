import { type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { baseEventDefinitions } from '@w3d/screen-core/blueprint';
export { baseEventDefinitions } from '@w3d/screen-core/blueprint';

export const baseEventLabels: Record<string, string> = {
    click: '单击',
    dblclick: '双击',
    mouseenter: '鼠标进入',
    mouseleave: '鼠标移出',
    mounted: '组件初始化'
};

export function baseEventTriggers(component: ScreenComponent) {
    return baseEventDefinitions(component).map((item) => item.key);
}

export function compileBaseEvent(code: string, bindings: Record<string, unknown> = {}) {
    return new Function(
        ...Object.keys(bindings),
        'return function(mouseEvent, components, chartEditStore, sourceComponentId) { return (async () => {' +
            code +
            '\n})() }'
    )(...Object.values(bindings));
}

export function validateBaseEvents(events: DataRecord) {
    return validateEventScripts(events, compileBaseEvent);
}

export function validateEventScripts(events: DataRecord, compile: (code: string) => unknown) {
    for (const [trigger, code] of Object.entries(events)) {
        if (typeof code !== 'string' || !code.trim()) continue;
        try {
            compile(code);
        } catch (reason) {
            return {
                trigger,
                name: reason instanceof Error ? reason.name : 'SyntaxError',
                message: reason instanceof Error ? reason.message : '事件代码无效'
            };
        }
    }
    return null;
}
