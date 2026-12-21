import type { Component, Scene } from '@w3d/engine';
import type { W3DActionHandlers } from '@w3d/agent';
import { validateComponentMethodArguments } from '@w3d/contracts';
import { createComponentMetadata, type ComponentMetadata } from '@w3d/components/catalog';
import { createRuntimeConfigHandlers, type RuntimeConfigOptions, type RuntimeConfigRequest } from './runtime-config-actions.js';
import { queryRuntimeCapabilities } from './runtime-capabilities.js';
import { createRuntimeCameraHandlers, type RuntimeCameraRequest } from './runtime-camera-actions.js';
import { createRuntimeSceneHandlers, type RuntimeSceneRequest } from './runtime-scene-actions.js';

export interface RuntimeMethodRequest {
    id: string;
    componentType: string;
    methodName: string;
    args: unknown[];
}

export type RuntimeMutationRequest =
    | RuntimeCameraRequest
    | RuntimeConfigRequest
    | RuntimeSceneRequest
    | { type: 'remove_component'; id: string; componentType: string }
    | { type: 'toggle_visibility'; id: string; componentType: string; visible: boolean };

export interface RuntimeActionOptions extends RuntimeConfigOptions {
    /** 宿主负责权限与必要确认；模型输出不构成授权。 */
    authorizeMethod: (request: RuntimeMethodRequest) => boolean | Promise<boolean>;
    /** 未提供时拒绝组件变更；危险变更确认由宿主承担。 */
    authorizeMutation?: (request: RuntimeMutationRequest) => boolean | Promise<boolean>;
    getMetadata?: (type: string) => ComponentMetadata | null;
}

/** 无编辑器 Store 的运行时适配器；仅公开此处实现的动作。 */
export function createRuntimeActionHandlers(scene: Scene, options: RuntimeActionOptions): W3DActionHandlers {
    const metadataFor = options.getMetadata ?? createComponentMetadata;
    const typeOf = (component: Component): string | undefined =>
        [...scene.componentManager.registry].find(([, implementation]) => component.constructor === implementation)?.[0];
    const find = (id: unknown) => scene.componentManager.getAll().find((component) => component.uuid === id);

    const mutate = async (type: 'remove_component' | 'toggle_visibility', id: unknown, visible?: unknown) => {
        const component = find(id);
        if (!component || component.isDisposed) return { success: false, message: '目标组件不存在或已销毁' };
        const componentType = typeOf(component);
        if (!componentType) return { success: false, message: '目标组件类型未注册' };
        if (type === 'toggle_visibility' && visible !== undefined && typeof visible !== 'boolean') {
            return { success: false, message: 'visible 必须为 boolean' };
        }
        const previousVisible = component.visible;
        const request: RuntimeMutationRequest = type === 'remove_component'
            ? { type, id: component.uuid, componentType }
            : { type, id: component.uuid, componentType, visible: visible === undefined ? !previousVisible : visible as boolean };
        const authorized = await options.authorizeMutation?.({ ...request });
        if (authorized !== true) return { success: false, message: '宿主未授权组件变更' };
        if (component.isDisposed || find(id) !== component || typeOf(component) !== componentType) {
            return { success: false, message: '目标组件已变化，请重新发起操作' };
        }
        if (request.type === 'toggle_visibility') {
            if (component.visible !== previousVisible) return { success: false, message: '可见状态已变化，请重新发起操作' };
            component.setVisible(request.visible);
            return { success: true, data: { id: component.uuid, visible: component.visible } };
        }
        // 管理器按注册时的名称索引，Object3D.name 后续可能已被调用方修改。
        const entry = [...scene.componentManager.components].find(([, instance]) => instance === component);
        if (!entry) return { success: false, message: '目标组件已移除' };
        if (scene.componentManager.pendingComponents.has(entry[0])) {
            return { success: false, message: '同名组件正在加载，请等待完成后重新确认删除目标' };
        }
        scene.componentManager.remove(entry[0]);
        return { success: true, data: { id: component.uuid, removed: true } };
    };

    return {
        ...createRuntimeConfigHandlers(scene, options),
        ...createRuntimeCameraHandlers(scene, options),
        ...createRuntimeSceneHandlers(scene, options),
        remove_component: ({ id }) => mutate('remove_component', id),
        toggle_visibility: ({ id, visible }) => mutate('toggle_visibility', id, visible),
        list_components: () => ({
            success: true,
            data: scene.componentManager.getAll().map((component) => ({
                id: component.uuid,
                name: component.name,
                type: typeOf(component),
                visible: component.visible
            }))
        }),
        get_component_capability: (params) => queryRuntimeCapabilities(scene, options, params),
        call_component_method: async ({ id, methodName, args = [] }) => {
            const component = find(id);
            if (!component || component.isDisposed) return { success: false, message: '目标组件不存在或已销毁' };
            const componentType = typeOf(component);
            const method = componentType && metadataFor(componentType)?.methods?.find((item) => item.name === methodName);
            if (!componentType || !method || typeof methodName !== 'string') {
                return { success: false, message: '组件方法未在能力描述中声明' };
            }
            const validation = validateComponentMethodArguments(method, args);
            if (!validation.success) return validation;
            // 固定请求参数，授权等待期间调用方修改原数组不能改变实际操作。
            const methodArgs = structuredClone(args as unknown[]);
            const authorized = await options.authorizeMethod({
                id: component.uuid, componentType, methodName, args: structuredClone(methodArgs)
            });
            if (authorized !== true) return { success: false, message: '宿主未授权组件方法调用' };
            if (component.isDisposed || find(id) !== component || typeOf(component) !== componentType) {
                return { success: false, message: '目标组件已变化，请重新发起操作' };
            }
            const callable: unknown = Reflect.get(component, methodName);
            if (typeof callable !== 'function') return { success: false, message: '组件未实现所声明的方法' };
            const data: unknown = await Reflect.apply(callable, component, methodArgs);
            return { success: true, data };
        }
    };
}
