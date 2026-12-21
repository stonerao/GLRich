/**
 * ComponentManager 组件管理器
 *
 * @class ComponentManager
 * @description 管理场景中的所有组件
 */
export class ComponentManager {
    /**
     * 创建组件管理器实例
     *
     * @param {import('../core/Scene.js').Scene} scene - 场景实例
     */
    constructor(scene) {
        this.scene = scene;

        // 组件注册表
        this.registry = new Map();

        // 组件实例
        this.components = new Map();
        this.pendingComponents = new Map();
    }

    /**
     * 注册组件类
     *
     * @param {string} name - 组件名称
     * @param {typeof import('./Component.js').Component} ComponentClass - 组件类
     */
    register(name, ComponentClass) {
        if (this.registry.has(name)) {
            console.warn(`Component "${name}" already registered`);
            return;
        }

        this.registry.set(name, ComponentClass);
    }

    /**
     * 添加组件
     *
     * @param {string} componentName - 组件名称
     * @param {Object} config - 组件配置
     * @returns {Promise<import('./Component.js').Component>} 组件实例
     */
    async add(componentName, config = {}) {
        // 获取组件类
        const ComponentClass = this.registry.get(componentName);

        if (!ComponentClass) {
            throw new Error(`Component "${componentName}" not registered`);
        }

        // 创建组件实例
        const component = new ComponentClass(this.scene, config);
        const name = config.name || component.name;
        this.cancelPending(name);
        this.pendingComponents.set(name, component);
        const readiness = this.scene.getRuntimeService?.('readiness');
        readiness?.track(name, componentName, component);
        const assertMountActive = () => {
            if (this.pendingComponents.get(name) !== component || component.isDisposed || component.mountSignal?.aborted) {
                throw new Error(`Component "${name}" mounting was cancelled`);
            }
        };

        try {
            assertMountActive();
            // 调用创建钩子
            component.onCreate();
            assertMountActive();

            // 调用挂载前钩子
            component.onBeforeMount();
            assertMountActive();

            // 添加到场景
            this.scene.scene.add(component);
            assertMountActive();

            // 标记为已挂载
            component.isMounted = true;

            // 调用挂载完成钩子（等待异步完成）
            await component.onMounted();
            assertMountActive();

            // 保存组件实例
            this.components.set(name, component);
            readiness?.mounted(name, component);

            // 通知事件系统缓存失效
            this.scene.eventSystem?.invalidateInteractiveCache?.();
            this.scene.getRuntimeService?.('render')?.invalidate('component-add');

            return component;
        } catch (error) {
            readiness?.fail(name, component, error);
            component.dispose();
            throw error;
        } finally {
            if (this.pendingComponents.get(name) === component) this.pendingComponents.delete(name);
        }
    }

    /** 加载未结束时先移出场景，待挂载结束后再完整释放资源。 */
    cancelPending(name) {
        const component = this.pendingComponents.get(name);
        if (!component) return;
        this.pendingComponents.delete(name);
        this.scene.getRuntimeService?.('readiness')?.remove(name, component);
        this.scene.scene.remove(component);
        if (component.componentScene) this.scene.scene.remove(component.componentScene);
        component.abortMount?.();
        this.scene.eventSystem?.invalidateInteractiveCache?.();
        this.scene.getRuntimeService?.('render')?.invalidate('component-cancel');
    }

    /**
     * 获取组件
     *
     * @param {string} name - 组件名称
     * @returns {import('./Component.js').Component|null} 组件实例
     */
    get(name) {
        return this.components.get(name) || null;
    }

    /**
     * 移除组件
     *
     * @param {string} name - 组件名称
     */
    remove(name) {
        this.cancelPending(name);
        const component = this.components.get(name);
        this.scene.getRuntimeService?.('readiness')?.remove(name);

        if (component) {
            component.dispose();
            this.components.delete(name);
            // 通知事件系统缓存失效
            this.scene.eventSystem?.invalidateInteractiveCache?.();
            this.scene.getRuntimeService?.('render')?.invalidate('component-remove');
        }
    }

    /**
     * 更新所有组件（跳过不可见 / 已销毁的组件以减少每帧开销）
     */
    update() {
        this.components.forEach((component) => {
            if (component.isDisposed) return;
            if (component.visible === false) {
                component.updateHidden?.();
                return;
            }
            component.update();
        });
    }

    /**
     * 获取所有组件
     *
     * @returns {Array<import('./Component.js').Component>} 组件数组
     */
    getAll() {
        return Array.from(this.components.values());
    }

    /**
     * 销毁所有组件
     */
    dispose() {
        for (const name of this.pendingComponents.keys()) this.cancelPending(name);
        this.components.forEach((component) => {
            component.dispose();
        });

        this.components.clear();
        this.registry.clear();
    }
}
