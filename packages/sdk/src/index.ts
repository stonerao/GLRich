import { Scene, type Component } from '@w3d/engine';

export * from '@w3d/engine';

/** 创建并初始化场景；调用方在卸载时负责 dispose。 */
export async function createW3D(...args: ConstructorParameters<typeof Scene>): Promise<Scene> {
    const scene = new Scene(...args);
    try {
        await scene.init();
        return scene;
    } catch (error) {
        try {
            scene.dispose();
        } catch (cleanupError) {
            throw new globalThis.AggregateError([error, cleanupError], 'W3D initialization and cleanup failed', { cause: error });
        }
        throw error;
    }
}

/** 显式注册调用方需要的组件，不加载默认全量组件库。 */
export function registerComponents(scene: Scene, components: Record<string, typeof Component>): Scene {
    for (const [type, implementation] of Object.entries(components)) {
        scene.registerComponent(type, implementation);
    }
    return scene;
}
