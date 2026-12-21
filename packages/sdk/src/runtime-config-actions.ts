import type { Component, Scene } from '@w3d/engine';
import type { W3DActionHandlers } from '@w3d/agent';
import { evaluateComponentAddition } from '@w3d/contracts';
import type { RuntimeActionOptions } from './runtime-actions.js';
import { snapshotConfig } from './config-snapshot.js';
import { getRuntimeAdditionState } from './runtime-capabilities.js';

export type RuntimeConfigRequest =
    | { type: 'add_component'; componentType: string; config: Record<string, unknown> }
    | { type: 'update_component'; id: string; componentType: string; config: Record<string, unknown> };

export interface RuntimeConfigOptions {
    /** 特殊配置由宿主提供同步修订号，每次配置修改都必须递增或更换。 */
    getConfigRevision?: (component: Component) => string | number;
    /** 校验创建配置或更新 patch；默认不信任不完整的目录 Schema。 */
    validateConfig?: (request: RuntimeConfigRequest) => boolean;
    getAdditionState?: (type: string) => Omit<Parameters<typeof evaluateComponentAddition>[0], 'registered'>;
}

/** 配置执行与目录查询分开，宿主必须同时提供校验和授权。 */
export function createRuntimeConfigHandlers(scene: Scene, options: RuntimeActionOptions): W3DActionHandlers {
    const manager = scene.componentManager;
    const configRevision = options.getConfigRevision ?? ((component: Component) => snapshotConfig(component.config));
    const copyConfig = (config: unknown): Record<string, unknown> => {
        if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('config 必须为对象');
        return structuredClone(config) as Record<string, unknown>;
    };
    const authorize = async (request: RuntimeConfigRequest) => {
        if (options.validateConfig?.(structuredClone(request)) !== true) return false;
        return await options.authorizeMutation?.(structuredClone(request)) === true;
    };
    const canAdd = (type: string, implementation: unknown) => manager.registry.get(type) === implementation
        && getRuntimeAdditionState(scene, options, type).canAdd;
    return {
        add_component: async ({ type, name, config = {}, select, openProperties }) => {
            if (typeof type !== 'string' || !manager.registry.has(type)) return { success: false, message: '组件类型未注册' };
            if (select === true || openProperties === true) return { success: false, message: '运行时不支持编辑器选中或属性面板动作' };
            if (name !== undefined && name !== '' && (typeof name !== 'string' || !name.trim())) return { success: false, message: 'name 必须为非空字符串' };
            const implementation = manager.registry.get(type);
            if (!canAdd(type, implementation)) return { success: false, message: '产品策略或唯一性约束不允许添加组件' };
            const nextConfig = copyConfig(config);
            if (name !== undefined && name !== '') nextConfig.name = name;
            if (nextConfig.name !== undefined && (typeof nextConfig.name !== 'string' || !nextConfig.name.trim())) {
                return { success: false, message: 'config.name 必须为非空字符串' };
            }
            if (!await authorize({ type: 'add_component', componentType: type, config: nextConfig })) {
                return { success: false, message: '配置未通过宿主校验或授权' };
            }
            if (!canAdd(type, implementation)) return { success: false, message: '组件注册或添加策略已变化' };
            const componentName = nextConfig.name as string | undefined;
            if (componentName && (manager.components.has(componentName) || manager.pendingComponents.has(componentName))) {
                return { success: false, message: '同名组件已存在或正在加载' };
            }
            const component = await manager.add(type, nextConfig);
            return { success: true, data: { id: component.uuid, name: component.name, type } };
        },
        update_component: async ({ id, config }) => {
            const component = manager.getAll().find((item) => item.uuid === id);
            if (!component || component.isDisposed) return { success: false, message: '目标组件不存在或已销毁' };
            const entry = [...manager.registry].find(([, implementation]) => component.constructor === implementation);
            if (!entry) return { success: false, message: '目标组件类型未注册' };
            const [componentType, implementation] = entry;
            const previousConfig = component.config;
            const previousRevision = configRevision(component);
            const patch = copyConfig(config);
            if (!await authorize({ type: 'update_component', id: component.uuid, componentType, config: patch })) {
                return { success: false, message: '配置未通过宿主校验或授权' };
            }
            if (component.isDisposed || !manager.getAll().includes(component)
                || manager.registry.get(componentType) !== implementation || component.config !== previousConfig
                || configRevision(component) !== previousRevision) {
                return { success: false, message: '目标组件或配置已变化，请重新发起操作' };
            }
            await component.updateConfig(patch);
            return { success: true, data: { id: component.uuid, updated: true } };
        }
    };
}
