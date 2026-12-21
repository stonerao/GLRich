import { createComponentMetadata } from '@w3d/components/catalog';
import { validateComponentMethodArguments } from '@w3d/contracts';
import type { W3DComponent, W3DSession } from '../core/index.js';
import type { W3DRuntime } from '../runtime/scene.js';

export interface ComponentMethodRequest { componentId: string; methodName?: string; method?: string; args?: unknown; parameters?: unknown }
export function componentMethodRequest(component: Pick<W3DComponent, 'type'> & Partial<W3DComponent>, input: Omit<ComponentMethodRequest, 'componentId'>) {
    const methodName = String(input.methodName || input.method || '').trim();
    const definition = createComponentMetadata(component.type)?.methods?.find(method => method.name === methodName);
    if (!definition) throw new Error('组件方法目录中不存在：' + methodName);
    const args = input.args !== undefined ? input.args : input.parameters !== undefined ? input.parameters : [];
    const check = validateComponentMethodArguments(definition, args);
    if (!check.success) throw new Error(check.message);
    return { methodName, args: structuredClone(args as unknown[]) };
}
export function serializeComponentMethodResult(value: unknown) {
    if (value === undefined) return {};
    try {
        const text = JSON.stringify(value);
        if (!text || new TextEncoder().encode(text).length > 64 * 1024) return { resultOmitted: '组件返回值过大或无法表示为 JSON' };
        return { data: JSON.parse(text) as unknown };
    } catch { return { resultOmitted: '组件返回值包含不可序列化对象' }; }
}
export async function callComponentMethod(session: W3DSession, runtime: () => W3DRuntime | null, request: ComponentMethodRequest, signal: AbortSignal) {
    signal.throwIfAborted();
    const component = session.getSnapshot().document.components.find(item => item.id === request.componentId);
    if (!component) throw new Error('目标三维组件已不存在');
    const prepared = componentMethodRequest(component, request), owner = runtime();
    const instance = owner?.getScene()?.componentManager.getAll().find(item => item.config.id === component.id);
    const method = (instance as unknown as Record<string, unknown> | undefined)?.[prepared.methodName];
    if (!instance || instance.isMounted === false || typeof method !== 'function') throw new Error('组件实例尚未就绪或不支持方法：' + prepared.methodName);
    signal.throwIfAborted();
    // SDK 未提供统一取消协议；调用发出后等待真实结果，停止不能把已执行动作伪报成未执行。
    const result: unknown = await Reflect.apply(method, instance, prepared.args);
    return { componentId: component.id, name: component.name, type: component.type, methodName: prepared.methodName, completed: true,
        targetCurrent: runtime() === owner && session.getSnapshot().document.components.find(item => item.id === component.id) === component,
        ...serializeComponentMethodResult(result) };
}
