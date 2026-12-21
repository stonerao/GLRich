import { findComponentById, locateComponents, record, walkComponents, type ScreenSession } from '@w3d/screen-core';
import { compileBlueprintToEvents, normalizeBlueprintForComponent, validateBlueprint, type ComponentEventBlueprint } from '@w3d/screen-core/blueprint';
import { validateBaseEvents } from '../scripts/base';
import { validateAdvancedEvents } from '../scripts/advanced';

function preserveMetadata(before: unknown, generated: Record<string, string | undefined>, advanced = false) {
    const next: Record<string, unknown> = { ...generated };
    for (const [key, value] of Object.entries(record(before))) {
        if (
            generated[key] === undefined &&
            (typeof value !== 'string' || (advanced && !['vnodeBeforeMount', 'vnodeMounted'].includes(key)))
        )
            next[key] = value;
    }
    return next;
}

export function commitBlueprint({ componentId, session, base, graph, disabled, label = '修改事件蓝图' }: {
    componentId: string;
    session: ScreenSession;
    base: Record<string, unknown>;
    graph: ComponentEventBlueprint;
    disabled?: boolean;
    label?: string;
}) {
    const current = session.getSnapshot(),
        target = findComponentById(current.document, componentId);
    const location = locateComponents(current.document).find((item) => item.component.id === componentId);
    if (!target || !location) throw Error('组件已被移除，请关闭后重新打开');
    if (disabled) throw Error('当前工作区不可编辑，请稍后重试');
    if (current.committing || current.agentExecuting || current.saveState === 'saving')
        throw Error('页面正在保存或由 Agent 编辑，请稍后应用');
    const events = record(target.events);
    if (['blueprint', 'baseEvent', 'advancedEvents'].some((key) => events[key] !== base[key]))
        throw Error('事件在编辑期间已改变，请关闭后重新打开');
    const draft = normalizeBlueprintForComponent(graph, target);
    const result = validateBlueprint(draft, {
        availableComponentIds: new Set([...walkComponents(current.document.componentList)].map((item) => item.id))
    });
    if (!result.valid) throw Error(result.errors.join('\n'));
    draft.updatedAt = Date.now();
    const generated = compileBlueprintToEvents(draft, record(events.baseEvent), record(events.advancedEvents));
    const invalid = validateBaseEvents(generated.baseEvent) || validateAdvancedEvents(generated.advancedEvents);
    if (invalid) throw Error(invalid.trigger + '：' + invalid.message);
    session.updateComponent(componentId, (value) => {
        value.events = {
            ...record(value.events),
            blueprint: draft,
            baseEvent: preserveMetadata(events.baseEvent, generated.baseEvent),
            advancedEvents: preserveMetadata(events.advancedEvents, generated.advancedEvents, true)
        };
    }, { label });
}
