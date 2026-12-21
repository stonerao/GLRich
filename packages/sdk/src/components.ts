import { Component, type Scene } from '@w3d/engine';
import * as builtIns from '@w3d/components';
import { registerComponents } from './index.js';

export * from '@w3d/components';

function isComponentConstructor(value: unknown): value is typeof Component {
    return typeof value === 'function' && value.prototype instanceof Component;
}

/** 可选全量注册，仅在显式消费 components 入口时加载内置组件。 */
export function registerDefaultComponents(scene: Scene): Scene {
    const components: Record<string, typeof Component> = {};
    for (const [name, implementation] of Object.entries(builtIns)) {
        if (isComponentConstructor(implementation)) components[name] = implementation;
    }
    return registerComponents(scene, components);
}
