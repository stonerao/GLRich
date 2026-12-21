import * as THREE from 'three';
import { Renderer } from './Renderer.js';
import { Camera } from './Camera.js';
import { Controls } from './Controls.js';
import { Light } from './Light.js';
import { ComponentManager } from '../component/ComponentManager.js';
import { EventSystem } from '../event/EventSystem.js';
import { ResourceManager } from '../resource/ResourceManager.js';
import { AnimationManager } from '../animation/AnimationManager.js';
import { IndexedDBCache } from '../resource/IndexedDBCache.js';
import { LoaderManager } from '../resource/LoaderManager.js';
import { SceneRenderServices } from '../render/SceneRenderServices.js';
import { SceneCameraFeedService } from '../render/SceneCameraFeedService.js';
import { SceneReadiness } from '../render/SceneReadiness.js';
import { EditorFrames } from '../render/EditorFrames.js';

/**
 * Scene 场景类
 *
 * @class Scene
 * @description 场景的创建、初始化和管理，是整个 SDK 的入口类
 *
 * @example
 * const scene = new Scene('#app')
 *     .camera({ position: [0, 100, 200] })
 *     .light('ambient', { color: '#fff', intensity: 0.8 })
 *     .init();
 */
export class Scene {
    /**
     * 创建场景实例
     *
     * @param {string|HTMLElement} container - 容器选择器或 DOM 元素
     * @param {Object} options - 配置选项
     */
    constructor(container, options = {}) {
        // 容器元素
        this.container =
            typeof container === 'string' ? document.querySelector(container) : container;

        if (!this.container) {
            throw new Error('Container not found');
        }
        // 配置选项
        this.options = Object.assign(
            {
                isRendering: true,
                isResize: true
            },
            options
        );
        if (this.options.assetUrlResolver?.fork) {
            this.options.assetUrlResolver = this.options.assetUrlResolver.fork();
        }

        // Three.js 场景
        this.scene = new THREE.Scene();

        // 核心模块
        this.renderer = null;
        this.camera = null;
        this.controls = null;
        this.light = null;

        // 管理器
        this.componentManager = new ComponentManager(this);
        this.eventSystem = new EventSystem(this);
        this.resourceManager = new ResourceManager(this);
        this.animationManager = new AnimationManager(this);
        this.runtimeServices = new Map();
        this.setRuntimeService('readiness', new SceneReadiness(this));

        // IndexedDB 缓存管理器
        this.indexedDBCache = null;
        if (this.options.indexedDB) {
            this.indexedDBCache = new IndexedDBCache(this.options.indexedDB);
        }

        // 全局加载器管理器（单例模式，所有组件共享）
        this.loaderManager = new LoaderManager(this.indexedDBCache, {
            dracoDecoderPath: this.options.dracoDecoderPath || '/draco/',
            modelCache: this.options.performance?.modelCache,
            getRenderer: () => this.renderer?.instance,
            assetUrlResolver: this.options.assetUrlResolver,
            getAssetUrlResolver: () => this.options.assetUrlResolver
        });

        // 状态
        this.isInitialized = false;
        this.isRunning = false;

        // 动画帧 ID
        this.animationFrameId = null;
        this.frameTimerId = null;
        this.maxFPS = this.resolveMaxFPS(this.options.performance?.maxFPS);
        this.minFrameInterval = 0;
        this.frameInterval = 1000 / this.maxFPS;
        this.lastFrameTime = 0;
        this.pauseWhenHidden = this.options.performance?.pauseWhenHidden !== false;
        this.backgroundFPS = this.resolveMaxFPS(this.options.performance?.backgroundFPS ?? 1);
        this.handleVisibilityChange = () => {
            if (typeof document === 'undefined') return;
            if (!document.hidden) {
                this.editorFrames?.wake();
                this.lastFrameTime = 0;
                this.animationManager?.resetClock?.();
                if (this.isRunning) {
                    this.clearScheduledFrame();
                    this.scheduleNextFrame(0);
                }
            }
        };
    }

    /**
     * 初始化场景
     *
     * @returns {Promise<Scene>} 初始化完成后的场景
     */
    async init() {
        if (this.isInitialized) {
            console.warn('Scene already initialized');
            return this;
        }

        // 初始化 IndexedDB 缓存（如果启用）
        if (this.indexedDBCache) {
            await this.indexedDBCache.init();
        }

        // 初始化渲染器
        if (!this.renderer) {
            this.renderer = new Renderer(this, this.options.renderer);
        }

        // 初始化相机
        if (!this.camera) {
            this.camera = new Camera(this, this.options.camera);
        }
        if (!this.getRuntimeService('cameraFeeds')) this.setRuntimeService('cameraFeeds', new SceneCameraFeedService(this));
        if (!this.getRuntimeService('render')) this.setRuntimeService('render', new SceneRenderServices(this));

        // 初始化控制器
        if (!this.controls) {
            this.controls = new Controls(this, this.options.controls);
        }

        // 初始化灯光
        if (!this.light) {
            this.light = new Light(this, this.options.lights);
        }

        // 初始化事件系统（在 renderer 创建后）
        this.eventSystem.init();
        if (this.options.editMode === true) this.editorFrames = new EditorFrames(this);

        // ✅ 根据配置启用或禁用窗口大小自动调整
        if (this.options.isResize) {
            this.enableResize();
        }

        // 标记为已初始化
        this.isInitialized = true;

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this.handleVisibilityChange);
        }

        // 开始渲染循环
        this.start();
        return this;
    }

    /**
     * 启用窗口大小自动调整
     */
    enableResize() {
        if (this.renderer) {
            this.renderer.enableResize();
        }
    }

    /**
     * 禁用窗口大小自动调整
     */
    disableResize() {
        if (this.renderer) {
            this.renderer.disableResize();
        }
    }

    /**
     * 开始渲染循环
     */
    start() {
        if (this.isRunning) return;

        this.editorFrames?.wake();
        this.isRunning = true;
        this.lastFrameTime = 0;
        this.animationManager?.resetClock?.();
        this.scheduleNextFrame(0);
    }

    /**
     * 渲染一帧（不改变渲染循环状态）
     * 常用于截图/缩略图等需要“立即刷新一帧”的场景
     */
    renderOnce() {
        if (!this.renderer || !this.camera) return;
        if (this.editorFrames) this.renderer.setInteractionQuality(false);
        this.renderer.render(this.scene, this.camera.instance);
    }

    /**
     * 停止渲染循环（不销毁资源）
     * 与 dispose() 不同，stop() 只停止渲染循环，保留所有场景资源
     */
    stop() {
        if (!this.isRunning) return;

        this.isRunning = false;
        this.clearScheduledFrame();
    }

    clearScheduledFrame() {
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.frameTimerId) {
            clearTimeout(this.frameTimerId);
            this.frameTimerId = null;
        }
    }

    scheduleNextFrame(delay = 0) {
        if (!this.isRunning) return;
        const nextDelay = Math.max(0, Number(delay) || 0);
        if (nextDelay > 4) {
            this.frameTimerId = setTimeout(() => {
                this.frameTimerId = null;
                if (!this.isRunning) return;
                this.animationFrameId = requestAnimationFrame((nextTimestamp) => this.animate(nextTimestamp));
            }, nextDelay);
            return;
        }
        this.animationFrameId = requestAnimationFrame((nextTimestamp) => this.animate(nextTimestamp));
    }

    /**
     * 暂停渲染循环
     * 与 stop() 功能相同，提供语义化的别名
     * @returns {boolean} 是否成功暂停
     */
    pause() {
        if (!this.isRunning) {
            return false;
        }
        this.stop();
        return true;
    }

    /**
     * 恢复渲染循环
     * 与 start() 功能相同，提供语义化的别名
     * @returns {boolean} 是否成功恢复
     */
    resume() {
        if (this.isRunning) {
            return false;
        }
        if (!this.isInitialized) {
            console.warn('[Scene] Cannot resume: scene not initialized');
            return false;
        }
        this.start();
        return true;
    }

    /**
     * 更新场景配置（增量更新）
     *
     * @param {Object} config - 项目配置对象
     * @param {Object} config.scene - 场景配置（包含 renderer, camera, controls, lighting, background 等）
     * @param {Array} config.components - 组件列表
     * @param {boolean} forceUpdate - 是否强制更新所有配置（默认 false，只更新变化的部分）
     * @returns {Object} 更新结果，包含更新了哪些配置项
     * @memberof Scene
     */
    update(config, forceUpdate = false) {
        if (!this.isInitialized) {
            console.warn('[Scene] Scene not initialized, cannot update');
            return { success: false, reason: 'not_initialized' };
        }

        const { scene: sceneConfig = {}, components: componentsConfig = [] } = config || {};
        const updatedItems = [];

        if (sceneConfig.loading) {
            this.options.loading = { ...(this.options.loading || {}), ...sceneConfig.loading };
            updatedItems.push('loading');
        }

        // 保存当前配置用于对比
        const currentConfig = this._currentConfig || {};

        // 更新渲染器配置
        if (this.renderer && sceneConfig.renderer) {
            const shouldUpdateRenderer = forceUpdate ||
                !this._deepEqual(currentConfig.renderer, sceneConfig.renderer);

            if (shouldUpdateRenderer) {
                this.renderer.updateConfig(sceneConfig.renderer);
                updatedItems.push('renderer');
            }
        }

        // 更新背景配置
        if (sceneConfig.background) {
            const shouldUpdateBackground = forceUpdate ||
                !this._deepEqual(currentConfig.background, sceneConfig.background);

            if (shouldUpdateBackground) {
                this._updateBackground(sceneConfig.background);
                updatedItems.push('background');
            }
        }

        // 更新相机配置
        if (this.camera && sceneConfig.camera) {
            const shouldUpdateCamera = forceUpdate ||
                !this._deepEqual(currentConfig.camera, sceneConfig.camera);

            if (shouldUpdateCamera) {
                this.camera.updateConfig(sceneConfig.camera);
                updatedItems.push('camera');
            }
        }

        // 更新控制器配置
        if (this.controls && sceneConfig.controls) {
            const shouldUpdateControls = forceUpdate ||
                !this._deepEqual(currentConfig.controls, sceneConfig.controls);

            if (shouldUpdateControls) {
                this.controls.updateConfig(sceneConfig.controls);
                updatedItems.push('controls');
            }
        }

        // 兼容旧项目：没有显式 controls.target 时，用 camera.lookAt 同步 OrbitControls 目标点
        const cameraLookAt = sceneConfig.camera?.lookAt;
        const shouldSyncControlsTargetFromCamera =
            this.controls &&
            cameraLookAt !== undefined &&
            sceneConfig.controls?.target === undefined;

        if (shouldSyncControlsTargetFromCamera) {
            const lookAt = Array.isArray(cameraLookAt)
                ? cameraLookAt
                : [cameraLookAt?.x, cameraLookAt?.y, cameraLookAt?.z];
            const [x, y, z] = lookAt;
            if (x !== undefined && y !== undefined && z !== undefined) {
                this.controls.updateConfig({
                    target: { x, y, z }
                });
                this.controls.instance?.update?.();
                if (!updatedItems.includes('controls')) {
                    updatedItems.push('controls-target');
                }
            }
        }

        // 更新灯光配置
        if (this.light && sceneConfig.lighting) {
            const shouldUpdateLighting = forceUpdate ||
                !this._deepEqual(currentConfig.lighting, sceneConfig.lighting);

            if (shouldUpdateLighting) {
                this.light.updateConfig(sceneConfig.lighting);
                updatedItems.push('lighting');
            }
        }

        if (sceneConfig.performance) {
            const shouldUpdatePerformance = forceUpdate ||
                !this._deepEqual(currentConfig.performance, sceneConfig.performance);

            if (shouldUpdatePerformance) {
                this.updatePerformanceConfig(sceneConfig.performance);
                updatedItems.push('performance');
            }
        }

        // 更新组件（按 name 匹配实例，调用组件的 updateConfig）
        if (Array.isArray(componentsConfig)) {
            const shouldUpdateComponents = forceUpdate ||
                !this._deepEqual(currentConfig.components, componentsConfig);

            if (shouldUpdateComponents) {
                const componentUpdateResult = this._updateComponents(componentsConfig);
                if (
                    componentUpdateResult.updatedCount > 0 ||
                    componentUpdateResult.missingCount > 0
                ) {
                    updatedItems.push('components');
                }
            }
        }

        // 保存当前配置用于下次对比
        this._currentConfig = {
            renderer: sceneConfig.renderer ? { ...sceneConfig.renderer } : currentConfig.renderer,
            background: sceneConfig.background ? { ...sceneConfig.background } : currentConfig.background,
            camera: sceneConfig.camera ? { ...sceneConfig.camera } : currentConfig.camera,
            controls: sceneConfig.controls ? { ...sceneConfig.controls } : currentConfig.controls,
            lighting: sceneConfig.lighting ? { ...sceneConfig.lighting } : currentConfig.lighting,
            performance: sceneConfig.performance ? { ...sceneConfig.performance } : currentConfig.performance,
            components: Array.isArray(componentsConfig) ? componentsConfig.map((c) => ({ ...c })) : currentConfig.components
        };

        if (updatedItems.length > 0) {
            if (updatedItems.some(item => item !== 'loading')) {
                this.getRuntimeService('render')?.invalidate('scene-config');
                this.getRuntimeService('readiness')?.invalidate();
            }
            this.debugLog('[Scene] 更新完成:', updatedItems);
        } else {
            this.debugLog('[Scene] 配置未变化，跳过更新');
        }

        return {
            success: true,
            updatedItems,
            forceUpdate
        };
    }

    /**
     * 增量更新组件（仅更新已存在的组件实例）
     * - config.components 是一个数组，元素通常形如：{ id, name, type, config, visible, ... }
     * - 通过 name 在 ComponentManager 中查找对应实例，执行 instance.updateConfig(component.config)
     * @private
     * @param {Array} componentsConfig - 组件配置数组
     * @returns {{updatedCount:number, missingCount:number}}
     */
    _updateComponents(componentsConfig) {
        let updatedCount = 0;
        let missingCount = 0;
        for (const componentData of componentsConfig) {
            if (!componentData || typeof componentData !== 'object') continue;

            const name = componentData.name || componentData?.config?.name;
            if (!name) {
                missingCount++;
                continue;
            }
            // 查找实例
            const instance = this.componentManager.get(name);
            if (!instance) {
                missingCount++;
                continue;
            }

            // visible 作为运行时状态，直接同步到实例
            if (typeof componentData.visible === 'boolean') {
                if (typeof instance.setVisible === 'function') {
                    instance.setVisible(componentData.visible, { emit: false });
                } else {
                    instance.visible = componentData.visible;
                }
            }

            const nextConfig = {
                ...(componentData.config || {}),
                name
            };

            try {
                const maybePromise = instance.updateConfig?.(nextConfig);
                if (maybePromise && typeof maybePromise.then === 'function') {
                    maybePromise.catch((error) => {
                        console.error(`[Scene] Component updateConfig failed: ${name}`, error);
                    });
                }
                updatedCount++;
            } catch (error) {
                console.error(`[Scene] Component updateConfig threw: ${name}`, error);
            }
        }

        return { updatedCount, missingCount };
    }

    /**
     * 更新背景配置
     * @private
     * @param {Object} backgroundConfig - 背景配置
     */
    _updateBackground(backgroundConfig) {
        if (!backgroundConfig) return;

        const backgroundType = String(backgroundConfig.type || '').toLowerCase();
        if (backgroundType === 'transparent' || backgroundType === 'none' || backgroundConfig.transparent === true) {
            this.scene.background = null;
            this.scene.environment = null;
            this.renderer?.instance?.setClearAlpha?.(0);
            this.renderer?.instance?.setClearColor?.(0x000000, 0);
            return;
        }

        // 更新背景色
        if (backgroundConfig.color !== undefined) {
            this.renderer?.instance?.setClearAlpha?.(1);
            this.scene.background = new THREE.Color(backgroundConfig.color);
        }

        // 如果有 HDR 环境贴图配置，可以在这里处理
        // if (backgroundConfig.environment) { ... }
    }

    /**
     * 深度比较两个对象是否相等
     * @private
     * @param {any} a - 对象 A
     * @param {any} b - 对象 B
     * @returns {boolean} 是否相等
     */
    _deepEqual(a, b) {
        if (a === b) return true;
        if (a == null || b == null) return a === b;
        if (typeof a !== typeof b) return false;
        if (typeof a !== 'object') return a === b;

        return this._buildComparableSignature(a) === this._buildComparableSignature(b);
    }

    _buildComparableSignature(value, depth = 0, seen = new WeakSet()) {
        if (value === null || value === undefined) return '';
        if (typeof value !== 'object') return String(value);
        if (seen.has(value)) return '[Circular]';
        if (depth >= 4) return `[${Array.isArray(value) ? 'Array' : 'Object'}]`;

        seen.add(value);

        if (Array.isArray(value)) {
            const maxItems = 8;
            const shouldSample = depth > 1 && value.length > maxItems;
            const sample = !shouldSample
                ? value
                : [
                    ...value.slice(0, 4),
                    `...${value.length - maxItems} more`,
                    ...value.slice(-4)
                ];
            const signature = `array(${value.length})[${sample
                .map((item) => this._buildComparableSignature(item, depth + 1, seen))
                .join('|')}]`;
            seen.delete(value);
            return signature;
        }

        const ignoredKeys = new Set(['instance', 'runtimeState', 'methodDefinitions']);
        const keys = Object.keys(value)
            .filter((key) => !ignoredKeys.has(key))
            .sort();
        const maxKeys = depth <= 2 ? keys.length : 32;
        const sampledKeys = keys.slice(0, maxKeys);
        const suffix = keys.length > maxKeys ? `|...${keys.length - maxKeys} more` : '';
        const signature = `object(${keys.length}){${sampledKeys
            .map((key) => `${key}:${this._buildComparableSignature(value[key], depth + 1, seen)}`)
            .join('|')}${suffix}}`;
        seen.delete(value);
        return signature;
    }

    /**
     * 获取当前场景配置
     * @returns {Object} 当前场景配置
     */
    getConfig() {
        return {
            renderer: this.renderer?.getConfig?.() || {},
            camera: this.camera?.getConfig?.() || {},
            controls: this.controls?.getConfig?.() || {},
            lighting: this.light?.getConfig?.() || {},
            performance: this.getPerformanceConfig()
        };
    }

    resolveMaxFPS(value) {
        const fps = Number(value ?? 60);
        if (!Number.isFinite(fps) || fps <= 0) return 60;
        return Math.min(Math.max(fps, 1), 240);
    }

    /** 宿主临时限制刷新间隔，传 0 恢复工程帧率，不写入工程配置。 */
    setMinFrameInterval(intervalMs = 0) {
        this.minFrameInterval = intervalMs;
        this.refreshFrameInterval();
    }

    refreshFrameInterval() {
        const interval = Math.max(this.minFrameInterval, 1000 / this.maxFPS);
        if (interval === this.frameInterval) return;
        this.frameInterval = interval;
        if (this.frameTimerId !== null) {
            this.clearScheduledFrame();
            this.scheduleNextFrame(0);
        }
    }

    updatePerformanceConfig(config = {}) {
        if (!config || typeof config !== 'object') return;
        this.options.performance = {
            ...(this.options.performance || {}),
            ...config
        };
        if (Object.prototype.hasOwnProperty.call(config, 'maxFPS')) {
            const nextMaxFPS = this.resolveMaxFPS(config.maxFPS);
            if (nextMaxFPS !== this.maxFPS) {
                this.maxFPS = nextMaxFPS;
                this.refreshFrameInterval();
                this.lastFrameTime = 0;
                this.animationManager?.resetClock?.();
            }
        }
        if (Object.prototype.hasOwnProperty.call(config, 'pauseWhenHidden')) {
            this.pauseWhenHidden = config.pauseWhenHidden !== false;
        }
        if (Object.prototype.hasOwnProperty.call(config, 'backgroundFPS')) {
            this.backgroundFPS = this.resolveMaxFPS(config.backgroundFPS);
        }
        this.options.performance.maxFPS = this.maxFPS;
        this.options.performance.pauseWhenHidden = this.pauseWhenHidden;
        this.options.performance.backgroundFPS = this.backgroundFPS;
    }

    getPerformanceConfig() {
        return {
            ...(this.options.performance || {}),
            maxFPS: this.maxFPS,
            pauseWhenHidden: this.pauseWhenHidden,
            backgroundFPS: this.backgroundFPS
        };
    }

    getFrameTime() {
        return globalThis.performance?.now?.() ?? Date.now();
    }

    debugLog(...args) {
        if (this.options.debug !== true) return;
        console.log(...args);
    }

    shouldRunFrame(timestamp) {
        if (this.pauseWhenHidden && typeof document !== 'undefined' && document.hidden) {
            return false;
        }
        if (!this.lastFrameTime) {
            this.lastFrameTime = timestamp;
            return true;
        }

        const elapsed = timestamp - this.lastFrameTime;
        if (elapsed + 0.5 < this.frameInterval) {
            return false;
        }

        this.lastFrameTime = elapsed >= this.frameInterval
            ? timestamp - (elapsed % this.frameInterval)
            : timestamp;
        return true;
    }

    getNextFrameDelay(timestamp) {
        if (this.pauseWhenHidden && typeof document !== 'undefined' && document.hidden) {
            return 1000 / this.backgroundFPS;
        }
        if (!this.lastFrameTime) return 0;
        const elapsed = timestamp - this.lastFrameTime;
        return Math.max(0, this.frameInterval - elapsed);
    }

    /**
     * 动画循环
     */
    animate(timestamp = this.getFrameTime()) {
        if (!this.isRunning) return;

        this.animationFrameId = null;
        const nextDelay = this.getNextFrameDelay(timestamp);
        if (nextDelay > 1 || !this.shouldRunFrame(timestamp)) {
            this.scheduleNextFrame(nextDelay);
            return;
        }

        if (this.editorFrames && this.options.isRendering) {
            const delay = this.editorFrames.delay(timestamp);
            if (delay !== null) {
                this.scheduleNextFrame(delay);
                return;
            }
        }

        // 更新动画管理器
        this.animationManager.update();

        // RAF 时间属于本帧调度起点，异步挂载可能已用更晚的 performance.now 校时。
        const runtimeNow = this.getFrameTime();
        this.runtimeServices.forEach((service, name) => {
            // 主画面会在组件更新后由 Renderer.render 调用就绪探测。
            if (name === 'readiness' && this.options.isRendering && this.renderer && this.camera) return;
            service.update?.(runtimeNow);
        });

        // 更新组件
        this.componentManager.update();

        // 更新控制器
        if (this.controls) {
            this.controls.update();
        }

        // 渲染场景
        if (this.renderer && this.camera && this.options.isRendering) {
            this.renderer.render(this.scene, this.camera.instance);
        }

        this.scheduleNextFrame(0);
    }

    /**
     * 添加组件
     *
     * @param {string} componentName - 组件名称
     * @param {Object} config - 组件配置
     * @returns {Promise<import('../component/Component.js').Component>} 组件实例
     */
    async add(componentName, config = {}) {
        this.debugLog('[Scene] 添加组件:', componentName, config);
        return this.componentManager.add(componentName, config);
    }

    /**
     * 获取组件
     *
     * @param {string} name - 组件名称
     * @returns {import('../component/Component.js').Component|null} 组件实例
     */
    get(name) {
        return this.componentManager.get(name);
    }

    /**
     * 移除组件
     *
     * @param {string} name - 组件名称
     */
    remove(name) {
        this.componentManager.remove(name);
    }

    /**
     * 注册组件
     *
     * @param {string} name - 组件名称
     * @param {typeof import('../component/Component.js').Component} ComponentClass - 组件类
     */
    registerComponent(name, ComponentClass) {
        this.componentManager.register(name, ComponentClass);
    }

    setRuntimeService(name, service) {
        const previous = this.runtimeServices.get(name);
        if (previous === service) return service;
        this.runtimeServices.delete(name);
        previous?.dispose?.();
        if (service) this.runtimeServices.set(name, service);
        this.editorFrames?.wake();
        return service;
    }

    getRuntimeService(name) {
        return this.runtimeServices.get(name) || null;
    }

    setAssetUrlResolver(resolver) {
        const next = resolver?.fork ? resolver.fork() : resolver;
        const previous = this.options.assetUrlResolver;
        this.options.assetUrlResolver = next;
        this.loaderManager.setAssetUrlResolver(next);
        this.resourceManager.clear();
        previous?.dispose?.();
        return next;
    }

    removeRuntimeService(name, owner) {
        if (owner && this.runtimeServices.get(name) !== owner) return false;
        this.setRuntimeService(name, null);
        return true;
    }

    /**
     * 销毁场景
     */
    dispose() {
        // 停止渲染
        this.stop();
        this.editorFrames?.dispose();
        this.editorFrames = null;

        if (typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', this.handleVisibilityChange);
        }

        // 禁用窗口大小自动调整
        this.disableResize();

        this.runtimeServices.forEach((service) => service.dispose?.());
        this.runtimeServices.clear();

        // 销毁组件
        this.componentManager.dispose();

        // 销毁事件系统
        this.eventSystem.dispose();

        if (this.controls) {
            this.controls.dispose();
            this.controls = null;
        }
        if (this.light) {
            this.light.dispose();
            this.light = null;
        }

        // 销毁资源管理器
        this.resourceManager.dispose();

        // 销毁动画管理器
        this.animationManager.dispose();

        // 销毁加载器管理器
        if (this.loaderManager) {
            this.loaderManager.dispose();
        }
        this.options.assetUrlResolver?.dispose?.();

        // 关闭 IndexedDB 连接
        if (this.indexedDBCache) {
            this.indexedDBCache.close();
        }

        // 销毁渲染器
        if (this.renderer) {
            this.renderer.dispose();
        }

        // 清空场景
        this.scene.clear();

        // 标记为未初始化
        this.isInitialized = false;
    }
}
