import { normalizeEventForStore } from '@w3d/model';
import { asRecord, type Config, type W3DCommand, type W3DComponent } from '../core/index.js';
import { compileEventGraph, readEventGraph } from '../ui/events/graph.js';
import { eventChoices } from '../ui/events/eventChoices.js';

export function componentEventCommand(component: W3DComponent, input: Config, update: boolean, meshCount = 0): { command: W3DCommand; eventId: string } {
    const events = (Array.isArray(component.events) ? component.events : []).map(asRecord);
    const eventId = update ? String(input.eventId || input.idOfEvent || '').trim() : crypto.randomUUID();
    const previous = update ? events.find(event => event.id === eventId) : undefined;
    if (update && !previous) throw new Error('目标事件已不存在，请先读取组件事件');
    const patch = asRecord(update ? input.updates || input.event : input.event || { type: input.eventType, enabled: input.enabled, handlerType: input.handlerType, handler: input.handler, methodCallConfig: input.methodCallConfig, blueprint: input.blueprint, targetFilter: input.targetFilter, description: input.description });
    const type = String(patch.type || patch.eventType || previous?.type || '').trim();
    if (!eventChoices(component.type).some(event => event.value === type)) throw new Error('组件不支持事件：' + type);
    const raw = { ...previous, ...patch, id: eventId, type, createdAt: previous?.createdAt ?? Date.now() };
    const event = { ...raw, ...normalizeEventForStore(raw) } as Config;
    if (!['code', 'method', 'blueprint'].includes(String(event.handlerType))) throw new Error('事件处理方式无效');
    if (event.handlerType === 'code' && !String(event.handler || '').trim()) throw new Error('请填写事件处理函数');
    if (event.handlerType === 'method' && (!asRecord(event.methodCallConfig).targetComponentId || !asRecord(event.methodCallConfig).methodName)) throw new Error('请配置目标组件和方法');
    if (event.handlerType === 'blueprint' && !Array.isArray(asRecord(event.blueprint).nodes)) throw new Error('事件蓝图缺少节点');
    const validation = { ...component, events: [event] };
    const compiled = compileEventGraph(validation, readEventGraph(validation), meshCount);
    event.targetFilter = compiled.find(item => item.id === event.id)?.targetFilter ?? null;
    return { command: { type: 'update_component_events', id: component.id, expectedEvents: component.events, events: update ? events.map(row => row.id === eventId ? event : row) : [...events, event] }, eventId };
}
