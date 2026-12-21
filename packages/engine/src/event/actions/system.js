const MODEL_TARGET_META_KEY = '__w3dModelTargetMeta';
const MODEL_LOADER_INTERACTION_EVENTS = new Set(['onClick', 'onDoubleClick', 'onHover', 'onHoverOut']);

/**
 * 框架无关的组件事件与蓝图执行器。宿主提供组件、变量、公共数据和能力目录。
 * @param {object} dependencies
 * @param {any} dependencies.componentStore
 * @param {any} dependencies.variableStore
 * @param {any} dependencies.dataSourceStore
 * @param {Function} dependencies.getEventMetadata
 * @param {Function} dependencies.getComponentEventDefinition
 * @param {Function} dependencies.executeRuntimeDataSource
 * @param {Function} dependencies.getModelHitIdentity
 * @param {Function} [dependencies.isCurrent]
 * @param {Function} [dependencies.onError]
 */
export function createComponentEventSystem({ componentStore, variableStore, dataSourceStore, getEventMetadata, getComponentEventDefinition, executeRuntimeDataSource, getModelHitIdentity, isCurrent = () => true, onError }) {
    const dispatches = [];
    const executeConfiguredHandler = async (componentId, event, handler, args) => {
        if (!isCurrent(componentId, event)) return { eventId: event.id, success: false, cancelled: true, message: '事件已失效' };
        try {
            await handler(...args);
            if (!isCurrent(componentId, event)) return { eventId: event.id, success: false, cancelled: true, message: '事件已失效' };
            return { eventId: event.id, success: true };
        } catch (error) {
            if (!isCurrent(componentId, event)) return { eventId: event.id, success: false, cancelled: true, message: '事件已失效' };
            const message = error instanceof Error ? error.message : String(error);
            console.error(`Error executing event handler: ${event.type}`, error);
            onError?.({ componentId, eventId: event.id, eventType: event.type, message });
            return { eventId: event.id, success: false, message };
        }
    };
    const isEventConfigBlocked = (component) => {
        void component;
        return false;
    };

    const normalizeTargetFilter = (filter = null) => {
        if (!filter || typeof filter !== 'object') return null;
        const mode = filter.mode === 'all' ? 'all' : 'target';
        return {
            enabled: filter.enabled !== false,
            mode,
            meshNames: Array.isArray(filter.meshNames)
                ? [...new Set(filter.meshNames.map((item) => String(item || '').trim()).filter(Boolean))]
                : [],
            nodePaths: Array.isArray(filter.nodePaths)
                ? [...new Set(filter.nodePaths.map((item) => String(item || '').trim()).filter(Boolean))]
                : [],
            includeChildren: filter.includeChildren !== false
        };
    };

    const getEventsForComponent = (componentId, fallbackEvents = null) => {
        if (Array.isArray(fallbackEvents)) return fallbackEvents;
        const component = componentStore.getComponentById(componentId);
        return Array.isArray(component?.events) ? component.events : [];
    };

    const deriveModelLoaderEventInteractiveMeshes = (component, events = []) => {
        if (!component || component.type !== 'ModelLoader') return false;

        const instance = component.instance;
        const names = new Set();
        let needsAllMeshes = false;
        let needsExistingDerivedMeshes = false;

        events.forEach((event) => {
            if (!event || event.enabled === false || !MODEL_LOADER_INTERACTION_EVENTS.has(event.type)) return;
            const filter = normalizeTargetFilter(event.targetFilter);
            if (!filter || filter.enabled === false) return;

            if (filter.mode === 'all') {
                const meshNames = typeof instance?.getMeshNames === 'function' ? instance.getMeshNames() : [];
                if (Array.isArray(meshNames) && meshNames.length > 0) {
                    meshNames.forEach((name) => {
                        const text = String(name || '').trim();
                        if (text) names.add(text);
                    });
                } else {
                    const existing = component.config?.eventInteractiveMeshes;
                    if (Array.isArray(existing) && existing.length > 0) {
                        existing.forEach((name) => {
                            const text = String(name || '').trim();
                            if (text) names.add(text);
                        });
                    } else {
                        needsAllMeshes = true;
                    }
                }
                return;
            }

            if (filter.nodePaths.length > 0) {
                const modelReady = !!(instance?.getModel?.() || instance?.model);
                if (!modelReady) {
                    needsExistingDerivedMeshes = true;
                } else {
                    const meshNames = typeof instance?.getMeshNamesForNodePaths === 'function'
                        ? instance.getMeshNamesForNodePaths(filter.nodePaths, filter.includeChildren)
                        : [];
                    meshNames.forEach((name) => {
                        const text = String(name || '').trim();
                        if (text) names.add(text);
                    });
                }
            }

            filter.meshNames.forEach((name) => {
                const text = String(name || '').trim();
                if (text) names.add(text);
            });
        });

        if (names.size === 0 && needsExistingDerivedMeshes) {
            const existing = component.config?.eventInteractiveMeshes;
            if (existing === '*') return '*';
            if (Array.isArray(existing) && existing.length > 0) return [...existing];
        }
        if (needsAllMeshes && names.size === 0) return '*';
        return names.size > 0 ? [...names] : false;
    };

    const syncModelLoaderEventInteractiveMeshes = (componentId, events = null) => {
        const component = componentStore.getComponentById(componentId);
        if (!component || component.type !== 'ModelLoader') return;

        const sourceEvents = getEventsForComponent(componentId, events);
        const eventInteractiveMeshes = deriveModelLoaderEventInteractiveMeshes(component, sourceEvents);
        componentStore.updateComponent(componentId, {
            config: {
                ...(component.config || {}),
                eventInteractiveMeshes
            }
        });

        if (typeof component.instance?.setEventInteractiveMeshes === 'function') {
            component.instance.setEventInteractiveMeshes(eventInteractiveMeshes);
        } else if (component.instance) {
            component.instance.config = {
                ...(component.instance.config || {}),
                eventInteractiveMeshes
            };
            component.instance.setupInteractiveObjects?.();
        }
    };

    const createEventCurrentTarget = (target = null, object = null) => {
        const meshName = target?.meshName || object?.name || '';
        return {
            name: meshName,
            meshName,
            nodePath: target?.nodePath || '',
            rawName: target?.rawName || object?.name || '',
            objectType: target?.objectType || object?.type || '',
            objectUuid: target?.objectUuid || object?.uuid || '',
            componentId: target?.componentId || ''
        };
    };

    const ensureEventCurrentTarget = (eventData, target = null) => {
        if (!eventData || typeof eventData !== 'object') return null;
        if (!eventData.current) {
            eventData.current = createEventCurrentTarget(target || eventData.modelTarget, eventData.object);
        }
        return eventData.current;
    };

    const getEventModelTarget = (eventData, componentId = '') => {
        if (!eventData || typeof eventData !== 'object') return null;
        if (eventData.modelTarget) {
            ensureEventCurrentTarget(eventData, eventData.modelTarget);
            return eventData.modelTarget;
        }

        const object = eventData.object;
        if (!object) return null;

        const meta = object.userData?.[MODEL_TARGET_META_KEY] || null;
        const identity = meta || getModelHitIdentity(object);
        const target = {
            meshName: identity.meshName || '',
            nodePath: identity.nodePath || '',
            rawName: identity.rawName || '',
            objectType: identity.objectType || object.type || '',
            objectUuid: identity.objectUuid || object.uuid || '',
            componentId: identity.componentId || componentId || ''
        };

        eventData.modelTarget = target;
        ensureEventCurrentTarget(eventData, target);
        return target;
    };

    const createTargetFilterMatcher = (filter = null, componentId = '') => {
        const normalized = normalizeTargetFilter(filter);
        if (!normalized || normalized.enabled === false || normalized.mode === 'all') {
            return () => true;
        }

        const meshNameSet = new Set(normalized.meshNames);
        const nodePathSet = new Set(normalized.nodePaths);
        const nodePathPrefixes = normalized.nodePaths.filter(Boolean);
        return (eventData) => {
            const target = getEventModelTarget(eventData, componentId);
            if (target?.meshName && meshNameSet.has(target.meshName)) return true;

            if (nodePathSet.size === 0) return false;
            const nodePath = String(target?.nodePath || '');
            if (!nodePath) return false;
            if (nodePathSet.has(nodePath)) return true;

            return nodePathPrefixes.some((prefix) => {
                if (!nodePath.startsWith(`${prefix}/`)) return false;
                if (normalized.includeChildren) return true;
                const rest = nodePath.slice(prefix.length + 1);
                return !!rest && !rest.includes('/');
            });
        };
    };

    const resolveEventMetadata = (component, eventType) => (
        getEventMetadata(eventType) || getComponentEventDefinition(component?.type, eventType)
    );

    const normalizeEventType = (eventType, eventConfig = {}) => String(
        eventConfig.eventType || eventConfig.type || eventType || ''
    ).trim();

    /**
     * 为组件绑定事件
     * @param {string} componentId - 组件 ID
     * @param {string} eventType - 事件类型
     * @param {Object} eventConfig - 事件配置
     * @returns {Object} 事件对象
     */
    const bindEvent = (componentId, eventType, eventConfig = {}) => {
        const component = componentStore.getComponentById(componentId);
        if (!component) {
            throw new Error(`Component not found: ${componentId}`);
        }

        if (isEventConfigBlocked(component)) {
            throw new Error('性能优化模式已启用，ModelLoader 不支持事件配置');
        }

        const normalizedEventType = normalizeEventType(eventType, eventConfig);
        const metadata = resolveEventMetadata(component, normalizedEventType);
        if (!metadata) {
            throw new Error(`组件 ${component.name} 不支持事件: ${normalizedEventType}`);
        }

        // 创建事件对象
        const event = {
            id: eventConfig.id || `event_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            type: normalizedEventType,
            enabled: eventConfig.enabled !== undefined ? eventConfig.enabled : true,
            // 处理方式：'code' 代码处理器 | 'method' 组件方法调用 | 'blueprint' 蓝图事件流
            handlerType: eventConfig.handlerType || 'code',
            // 代码处理器
            handler: eventConfig.handler || metadata.example || '',
            // 组件方法调用配置
            methodCallConfig: eventConfig.methodCallConfig || null,
            blueprint: eventConfig.blueprint || null,
            blueprintTriggerNodeId: eventConfig.blueprintTriggerNodeId || '',
            targetFilter: normalizeTargetFilter(eventConfig.targetFilter),
            description: eventConfig.description || '',
            createdAt: eventConfig.createdAt || Date.now()
        };

        // 添加到组件的事件列表
        componentStore.addEvent(componentId, event);
        syncModelLoaderEventInteractiveMeshes(componentId);

        // 如果事件已启用，立即绑定到组件实例
        if (event.enabled && component.instance) {
            attachEventToInstance(component.instance, event);
        }

        console.log(`Event bound: ${normalizedEventType} to ${component.name}`, event);

        return event;
    };

    /**
     * 解绑事件
     * @param {string} componentId - 组件 ID
     * @param {string} eventId - 事件 ID
     */
    const unbindEvent = (componentId, eventId) => {
        const component = componentStore.getComponentById(componentId);
        if (!component) {
            throw new Error(`Component not found: ${componentId}`);
        }

        const event = component.events?.find((e) => e.id === eventId);
        if (!event) {
            throw new Error(`Event not found: ${eventId}`);
        }

        // 从组件实例移除事件监听
        if (component.instance) {
            detachEventFromInstance(component.instance, event);
        }

        // 从 store 中移除
        componentStore.removeEvent(componentId, eventId);
        syncModelLoaderEventInteractiveMeshes(componentId);

        console.log(`Event unbound: ${event.type} from ${component.name}`);
        return event;
    };

    /**
     * 更新事件配置
     * @param {string} componentId - 组件 ID
     * @param {string} eventId - 事件 ID
     * @param {Object} updates - 更新内容
     */
    const updateEvent = (componentId, eventId, updates) => {
        const component = componentStore.getComponentById(componentId);
        if (!component) {
            throw new Error(`Component not found: ${componentId}`);
        }

        const event = component.events?.find((e) => e.id === eventId);
        if (!event) {
            throw new Error(`Event not found: ${eventId}`);
        }

        const previousEvent = { ...event };
        const normalizedUpdates = { ...(updates || {}) };
        const nextEventType = normalizeEventType(previousEvent.type, normalizedUpdates);
        if (nextEventType !== previousEvent.type) {
            const metadata = resolveEventMetadata(component, nextEventType);
            if (!metadata) {
                throw new Error(`组件 ${component.name} 不支持事件: ${nextEventType}`);
            }
            normalizedUpdates.type = nextEventType;
        }

        // 如果启用状态改变，需要重新绑定/解绑
        const enabledChanged = normalizedUpdates.enabled !== undefined && normalizedUpdates.enabled !== previousEvent.enabled;

        // 更新事件
        const updatedEvent = componentStore.updateEvent(componentId, eventId, normalizedUpdates);
        syncModelLoaderEventInteractiveMeshes(componentId);

        // 重新绑定到实例
        if (component.instance) {
            if (enabledChanged) {
                if (normalizedUpdates.enabled) {
                    attachEventToInstance(component.instance, updatedEvent);
                } else {
                    detachEventFromInstance(component.instance, previousEvent);
                }
            } else if (previousEvent.enabled) {
                // 如果事件已启用且处理器改变，重新绑定
                detachEventFromInstance(component.instance, previousEvent);
                attachEventToInstance(component.instance, updatedEvent);
            }
        }

        console.log(`Event updated: ${previousEvent.type}`, normalizedUpdates);
        return updatedEvent;
    };

    /**
     * 切换事件启用状态
     * @param {string} componentId - 组件 ID
     * @param {string} eventId - 事件 ID
     */
    const toggleEvent = (componentId, eventId) => {
        const component = componentStore.getComponentById(componentId);
        if (!component) return;

        const event = component.events?.find((e) => e.id === eventId);
        if (!event) return;

        updateEvent(componentId, eventId, { enabled: !event.enabled });
    };

    const normalizeRuntimeEvent = (event = {}) => ({
        id: event.id || `event_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        type: event.type,
        enabled: event.enabled !== undefined ? event.enabled : true,
        handlerType: event.handlerType || 'code',
        handler: event.handler || '',
        methodCallConfig: event.methodCallConfig || null,
        blueprint: event.blueprint || null,
        blueprintTriggerNodeId: event.blueprintTriggerNodeId || '',
        targetFilter: normalizeTargetFilter(event.targetFilter),
        description: event.description || '',
        createdAt: event.createdAt || Date.now()
    });

    const replaceComponentEvents = (componentId, nextEvents = []) => {
        const component = componentStore.getComponentById(componentId);
        if (!component) {
            throw new Error(`Component not found: ${componentId}`);
        }
        if (isEventConfigBlocked(component)) {
            throw new Error('性能优化模式已启用，ModelLoader 不支持事件配置');
        }

        const currentEvents = Array.isArray(component.events) ? [...component.events] : [];
        if (component.instance) {
            currentEvents.forEach((event) => detachEventFromInstance(component.instance, event));
        }

        const normalizedEvents = Array.isArray(nextEvents)
            ? nextEvents.map((event) => normalizeRuntimeEvent(event)).filter((event) => event.type)
            : [];

        componentStore.updateComponent(componentId, { events: normalizedEvents });
        syncModelLoaderEventInteractiveMeshes(componentId, normalizedEvents);

        if (component.instance) {
            normalizedEvents.forEach((event) => {
                if (event.enabled) attachEventToInstance(component.instance, event);
            });
        }

        return normalizedEvents;
    };

    /**
     * 触发事件
     * @param {string} componentId - 组件 ID
     * @param {string} eventType - 事件类型
     * @param {Array} args - 事件参数
     */
    const triggerEvent = async (componentId, eventType, ...args) => {
        const component = componentStore.getComponentById(componentId);
        if (!component || !component.events) {
            return { success: false, message: '组件不存在或未配置事件', data: [] };
        }

        const events = component.events.filter((e) => e.type === eventType && e.enabled);
        const results = [];

        for (const event of events) {
            const handler = async (...eventArgs) => {
                if (event.handlerType === 'blueprint') {
                    await createBlueprintHandler(event, componentId, component.instance)(...eventArgs);
                } else if (event.handlerType === 'method') {
                    await createComponentMethodCallHandler(event.methodCallConfig)(...eventArgs);
                } else {
                    await executeEventHandler(event.handler, eventArgs);
                }
            };
            results.push(await executeConfiguredHandler(componentId, event, handler, args));
        }

        return {
            success: results.every((result) => result.success),
            message: `已触发 ${eventType}，执行 ${results.length} 个处理器`,
            data: results
        };
    };

    const triggerComponentEvent = async (componentId, eventType, options = {}) => {
        const component = componentStore.getComponentById(componentId);
        if (!component) {
            return { success: false, message: `组件不存在: ${componentId}` };
        }

        const normalizedEventType = normalizeEventType(eventType, options);
        const metadata = resolveEventMetadata(component, normalizedEventType);
        if (!metadata) {
            return {
                success: false,
                message: `组件 ${component.name} 不支持事件: ${normalizedEventType}`
            };
        }

        const args = Array.isArray(options.args)
            ? options.args
            : (options.payload === undefined ? [] : [options.payload]);

        if (getEventMetadata(normalizedEventType)) {
            const result = await triggerEvent(componentId, normalizedEventType, ...args);
            return {
                ...result,
                data: {
                    eventType: normalizedEventType,
                    mode: 'synthetic',
                    handlers: result.data || []
                }
            };
        }

        if (!component.instance || typeof component.instance.emit !== 'function') {
            return {
                success: false,
                message: `组件 ${component.name} 不支持运行时事件触发`
            };
        }

        const configuredHandlers = (component.events || []).filter((event) => (
            event?.type === normalizedEventType && event.enabled !== false
        ));
        const nativeListenerCount = typeof component.instance.eventEmitter?.listenerCount === 'function'
            ? component.instance.eventEmitter.listenerCount(normalizedEventType)
            : null;
        const dispatch = { componentId, eventType: normalizedEventType, pending: [] };
        dispatches.push(dispatch);
        try {
            component.instance.emit(normalizedEventType, ...args);
        } finally {
            dispatches.pop();
        }
        const handlers = await Promise.all(dispatch.pending);
        return {
            success: handlers.every(result => result.success),
            message: `已触发 ${component.name}.${normalizedEventType}`,
            data: {
                eventType: normalizedEventType,
                mode: 'synthetic',
                args,
                configuredHandlerIds: configuredHandlers.map((event) => event.id),
                nativeListenerCount,
                handlers
            }
        };
    };

    const lifecycleHookMap = {
        onLoaded: 'onLoaded',
        onMounted: 'onMounted',
        onUnmount: 'onDispose',
        onUpdate: 'onUpdate'
    };

    /**
     * 编辑器事件类型 → 核心 EventSystem 事件名映射
     */
    const interactiveEventMap = {
        onClick: 'click',
        onDoubleClick: 'dblclick',
        onHover: 'mouseenter',
        onHoverOut: 'mouseleave'
    };

    const ensureLifecycleBucket = (instance, eventType) => {
        const methodName = lifecycleHookMap[eventType];
        if (!methodName) return null;

        if (!instance._eventLifecycleBuckets) {
            instance._eventLifecycleBuckets = {};
        }

        if (!instance._eventLifecycleBuckets[eventType]) {
            const original = typeof instance[methodName] === 'function' ? instance[methodName] : null;
            instance._eventLifecycleBuckets[eventType] = {
                methodName,
                original,
                handlers: new Map()
            };
        }

        return instance._eventLifecycleBuckets[eventType];
    };

    const rebuildLifecycleWrapper = (instance, eventType) => {
        const bucket = instance?._eventLifecycleBuckets?.[eventType];
        if (!bucket) return;

        const { methodName, original, handlers } = bucket;
        if (!handlers || handlers.size === 0) {
            if (original) {
                instance[methodName] = original;
            } else {
                delete instance[methodName];
            }
            delete instance._eventLifecycleBuckets[eventType];
            return;
        }

        instance[methodName] = function (...args) {
            if (typeof original === 'function') {
                original.apply(this, args);
            }
            handlers.forEach((fn) => {
                try {
                    fn.call(this, ...args);
                } catch (error) {
                    console.error(`Error executing ${eventType} handler`, error);
                }
            });
        };
    };

    /**
     * 将事件绑定到组件实例
     * @param {Object} instance - 组件实例
     * @param {Object} event - 事件对象
     * @param {string} [sourceComponentId] - 宿主文档中的组件标识
     */
    const attachEventToInstance = (instance, event, sourceComponentId = instance?.config?.id) => {
        if (!instance || !event.enabled) return;

        const componentId = sourceComponentId;
        const component = componentId
            ? componentStore.getComponentById(componentId)
            : null;
        if (isEventConfigBlocked(component)) {
            return;
        }

        try {
            // 根据处理方式创建处理函数
            let handlerFn;
            if (event.handlerType === 'method') {
                // 组件方法调用
                handlerFn = createComponentMethodCallHandler(event.methodCallConfig);
            } else if (event.handlerType === 'blueprint') {
                handlerFn = createBlueprintHandler(event, componentId, instance);
            } else {
                // 代码处理器
                handlerFn = createHandlerFunction(event.handler);
            }
            const execute = handlerFn;
            handlerFn = (...args) => {
                const pending = executeConfiguredHandler(componentId, event, execute, args);
                const dispatch = dispatches.findLast(item => item.componentId === componentId && item.eventType === event.type);
                dispatch?.pending.push(pending);
                return pending;
            };

            // 根据事件类型绑定到实例
            switch (event.type) {
            case 'onLoaded':
            case 'onMounted':
            case 'onUnmount':
            case 'onUpdate': {
                const bucket = ensureLifecycleBucket(instance, event.type);
                if (bucket) {
                    bucket.handlers.set(event.id, handlerFn);
                    rebuildLifecycleWrapper(instance, event.type);
                }
                break;
            }

                // 交互事件：通过组件 eventEmitter 监听核心 EventSystem 分发的事件
            case 'onClick':
            case 'onDoubleClick':
            case 'onHover':
            case 'onHoverOut': {
                const coreEventName = interactiveEventMap[event.type];
                if (!coreEventName) break;

                const targetMatcher = createTargetFilterMatcher(event.targetFilter, componentId);

                // 包装处理函数，传入 (eventData, componentInstance)
                const wrappedHandler = (eventData) => {
                    try {
                        getEventModelTarget(eventData, componentId);
                        if (!targetMatcher(eventData)) return;
                        handlerFn(eventData, instance);
                    } catch (err) {
                        console.error(`Error executing ${event.type} handler:`, err);
                    }
                };

                // 保存到 instance 上，以便 detach 时精确移除
                if (!instance._interactiveHandlers) {
                    instance._interactiveHandlers = {};
                }
                instance._interactiveHandlers[event.id] = {
                    coreEventName,
                    handler: wrappedHandler
                };

                // 绑定到组件实例的 eventEmitter
                // 核心 EventSystem 在射线命中可交互 Mesh 时会调用
                // mesh.userData.eventEmitter.emit(eventType, eventData)
                // 而 setupInteractiveObjects 已将 mesh.userData.eventEmitter 设为 instance.eventEmitter
                // 因此此处只需 instance.on 即可完成闭环
                if (typeof instance.on === 'function') {
                    instance.on(coreEventName, wrappedHandler);
                }

                console.log(`Interactive event bound: ${event.type} (${coreEventName}) to ${instance.name}`);
                break;
            }

            default: {
                const eventDefinition = getComponentEventDefinition(component?.type, event.type);
                if (!eventDefinition || typeof instance.on !== 'function') {
                    console.warn(`Unknown event type: ${event.type}`);
                    break;
                }

                const wrappedHandler = (...args) => {
                    Promise.resolve(handlerFn(...args, instance)).catch((error) => {
                        console.error(`Error executing ${event.type} handler:`, error);
                    });
                };

                if (!instance._runtimeEventHandlers) {
                    instance._runtimeEventHandlers = {};
                }
                instance._runtimeEventHandlers[event.id] = {
                    eventName: event.type,
                    handler: wrappedHandler
                };
                instance.on(event.type, wrappedHandler);
                break;
            }
            }

            // 保存事件处理器引用
            if (!instance._eventHandlers) {
                instance._eventHandlers = {};
            }
            instance._eventHandlers[event.id] = handlerFn;
        } catch (error) {
            console.error(`Failed to attach event: ${event.type}`, error);
        }
    };

    /**
     * 从组件实例移除事件
     * @param {Object} instance - 组件实例
     * @param {Object} event - 事件对象
     */
    const detachEventFromInstance = (instance, event) => {
        if (!instance || !instance._eventHandlers) return;

        try {
            // 移除事件处理器引用
            delete instance._eventHandlers[event.id];

            // 恢复原始方法
            switch (event.type) {
            case 'onLoaded':
            case 'onMounted':
            case 'onUnmount':
            case 'onUpdate': {
                const bucket = instance?._eventLifecycleBuckets?.[event.type];
                if (bucket) {
                    bucket.handlers.delete(event.id);
                    rebuildLifecycleWrapper(instance, event.type);
                }
                break;
            }

            case 'onClick':
            case 'onDoubleClick':
            case 'onHover':
            case 'onHoverOut': {
                const record = instance._interactiveHandlers?.[event.id];
                if (record) {
                    // 从组件 eventEmitter 移除
                    if (typeof instance.off === 'function') {
                        instance.off(record.coreEventName, record.handler);
                    }
                    delete instance._interactiveHandlers[event.id];
                }
                break;
            }

            default: {
                const record = instance._runtimeEventHandlers?.[event.id];
                if (record) {
                    if (typeof instance.off === 'function') {
                        instance.off(record.eventName, record.handler);
                    }
                    delete instance._runtimeEventHandlers[event.id];
                }
                break;
            }
            }
        } catch (error) {
            console.error(`Failed to detach event: ${event.type}`, error);
        }
    };

    /**
     * 创建组件方法调用处理器
     * @param {Object} methodCallConfig - 方法调用配置
     * @returns {Function} 处理函数
     */
    const createComponentMethodCallHandler = (methodCallConfig) => {
        if (!methodCallConfig) {
            return () => {};
        }

        const canInvokeMethod = (instance, methodName) => {
            if (!instance || !methodName) return false;
            if (typeof instance[methodName] === 'function') return true;
            if (methodName === 'setVisible') {
                return typeof instance.setVisible === 'function'
                    || typeof instance.show === 'function'
                    || typeof instance.hide === 'function'
                    || 'visible' in instance;
            }
            if (methodName === 'toggle') {
                return typeof instance.toggle === 'function' || (typeof instance.show === 'function' && typeof instance.hide === 'function');
            }
            return false;
        };

        const invokeMethod = async (instance, methodName, args = []) => {
            if (typeof instance[methodName] === 'function') {
                await instance[methodName](...args);
                return true;
            }

            if (methodName === 'setVisible') {
                const nextVisible = args[0] !== false;
                if (typeof instance.setVisible === 'function') {
                    await instance.setVisible(nextVisible, ...args.slice(1));
                    return true;
                }
                if (nextVisible) {
                    if (typeof instance.show === 'function') {
                        await instance.show();
                        return true;
                    }
                } else if (typeof instance.hide === 'function') {
                    await instance.hide();
                    return true;
                }
                if ('visible' in instance) {
                    instance.visible = nextVisible;
                    return true;
                }
            }

            if (methodName === 'toggle') {
                if (typeof instance.toggle === 'function') {
                    await instance.toggle(...args);
                    return true;
                }
                if (typeof instance.show === 'function' && typeof instance.hide === 'function') {
                    if (instance.visible === false) {
                        await instance.show();
                    } else {
                        await instance.hide();
                    }
                    return true;
                }
            }

            return false;
        };

        return async (...eventArgs) => {
            const { targetComponentId, methodName, parameters } = methodCallConfig;

            // 查找目标组件
            const targetComponent = componentStore.getComponentById(targetComponentId);
            if (!targetComponent || !targetComponent.instance) {
                throw new Error(`Target component not found or not initialized: ${targetComponentId}`);
            }

            // 检查方法是否存在
            if (!canInvokeMethod(targetComponent.instance, methodName)) {
                throw new Error(`Method ${methodName} not found on component ${targetComponent.name}`);
            }

            // 解析参数
            const resolvedParams = resolveMethodParameters(parameters, eventArgs);

            // 调用方法
            await invokeMethod(targetComponent.instance, methodName, Array.isArray(resolvedParams) ? resolvedParams : [resolvedParams]);
            console.log(`Called ${methodName} on ${targetComponent.name} with params:`, resolvedParams);
        };
    };

    /**
     * 解析方法参数
     * @param {Array} parameters - 参数配置数组
     * @param {Array} eventArgs - 事件参数
     * @returns {Array} 解析后的参数值
     */
    const resolveMethodParameters = (parameters = [], eventArgs = []) => {
        const hasLegacyShape = parameters.some((p) => {
            if (!p || typeof p !== 'object') return false;
            return (
                'source' in p ||
                'type' in p ||
                'defaultValue' in p ||
                'index' in p
            );
        });

        // 兼容旧版：返回参数数组并按原逻辑展开调用
        if (hasLegacyShape) {
            return parameters.map((param) => {
                switch (param.source) {
                case 'static':
                    // 静态值
                    return parseValue(param.value, param.type);

                case 'url':
                    // URL 参数
                    return getUrlParameter(param.key);

                case 'localStorage':
                    // localStorage
                    return getLocalStorageValue(param.key);

                case 'sessionStorage':
                    // sessionStorage
                    return getSessionStorageValue(param.key);

                case 'event':
                    // 事件参数
                    return eventArgs[param.index] === undefined ? param.defaultValue : eventArgs[param.index];

                default:
                    return param.defaultValue;
                }
            });
        }

        // 新版：参数为 { key, value }，value 支持 JS 表达式
        const paramsObject = {};
        parameters.forEach((param) => {
            const key = (param?.key ?? '').trim();
            if (!key) return;
            paramsObject[key] = evaluateJsExpression(param?.value, eventArgs);
        });
        return paramsObject;
    };

    /**
     * 解析 value：支持 JS 表达式；失败则回退为原字符串
     * @param {any} input - 用户输入
     * @param {Array} eventArgs - 事件参数
     * @returns {any}
     */
    const evaluateJsExpression = (input, eventArgs = []) => {
        const raw = String(input ?? '').trim();
        if (!raw) return undefined;

        // JSON（对象/数组）优先尝试
        if (
            (raw.startsWith('{') && raw.endsWith('}')) ||
            (raw.startsWith('[') && raw.endsWith(']'))
        ) {
            try {
                return JSON.parse(raw);
            } catch {
                // 继续走表达式
            }
        }

        const eventData = eventArgs[0] && typeof eventArgs[0] === 'object' ? eventArgs[0] : {};
        const modelTarget = getEventModelTarget(eventData) || eventData.modelTarget || null;
        const current = ensureEventCurrentTarget(eventData, modelTarget) || {};
        const variables = toVariableValueMap();
        const fn = new Function(
            'Date',
            'Math',
            'location',
            'window',
            'localStorage',
            'sessionStorage',
            'eventArgs',
            'eventData',
            'modelTarget',
            'current',
            'meshName',
            'nodePath',
            'point',
            'object',
            'variables',
            'getVariableValue',
            `return (${raw});`
        );

        try {
            const win = typeof window !== 'undefined' ? window : undefined;
            const loc = win?.location;
            const ls = typeof localStorage !== 'undefined' ? localStorage : undefined;
            const ss = typeof sessionStorage !== 'undefined' ? sessionStorage : undefined;
            return fn(
                Date,
                Math,
                loc,
                win,
                ls,
                ss,
                eventArgs,
                eventData,
                modelTarget,
                current,
                current.meshName || '',
                current.nodePath || '',
                eventData.point,
                eventData.object,
                variables,
                (name) => variableStore.getValue(name)
            );
        } catch {
            return raw;
        }
    };

    /**
     * 解析值类型
     * @param {*} value - 原始值
     * @param {string} type - 目标类型
     * @returns {*} 解析后的值
     */
    const parseValue = (value, type) => {
        switch (type) {
        case 'number':
            return Number(value);
        case 'boolean':
            return Boolean(value);
        case 'object':
            try {
                return typeof value === 'string' ? JSON.parse(value) : value;
            } catch {
                return value;
            }
        default:
            return value;
        }
    };

    /**
     * 获取 URL 参数
     * @param {string} key - 参数名
     * @returns {string|null} 参数值
     */
    const getUrlParameter = (key) => {
        const params = new URLSearchParams(window.location.search);
        return params.get(key);
    };

    /**
     * 获取 localStorage 值
     * @param {string} key - 键名
     * @returns {string|null} 值
     */
    const getLocalStorageValue = (key) => {
        try {
            return localStorage.getItem(key);
        } catch {
            return null;
        }
    };

    /**
     * 获取 sessionStorage 值
     * @param {string} key - 键名
     * @returns {string|null} 值
     */
    const getSessionStorageValue = (key) => {
        try {
            return sessionStorage.getItem(key);
        } catch {
            return null;
        }
    };

    /**
     * 创建事件处理函数
     * @param {string} handlerCode - 处理器代码
     * @returns {Function} 处理函数
     */
    const createHandlerFunction = (handlerCode) => {
        try {
            // 使用 Function 构造器创建函数
            return new Function('return ' + handlerCode)();
        } catch (error) {
            return () => { throw error; };
        }
    };

    const toVariableValueMap = () => Object.fromEntries(
        (variableStore.variables || []).map((item) => [item.name, item.value])
    );

    const normalizePath = (path = '') => {
        return String(path || '')
            .trim()
            .replace(/\[(\d+)\]/g, '.$1')
            .split('.')
            .map((item) => item.trim())
            .filter(Boolean);
    };

    const getPathValue = (source, path = '') => {
        const segments = normalizePath(path);
        if (!segments.length) return source;

        let value = source;
        for (const segment of segments) {
            if (value === null || value === undefined) return undefined;
            value = value[segment];
        }
        return value;
    };

    const parseMaybeJsonValue = (value) => {
        if (typeof value !== 'string') return value;
        const raw = value.trim();
        if (!raw) return value;
        if (
            (raw.startsWith('{') && raw.endsWith('}')) ||
            (raw.startsWith('[') && raw.endsWith(']'))
        ) {
            try {
                return JSON.parse(raw);
            } catch {
                return value;
            }
        }
        return value;
    };

    const parseStaticConditionValue = (value) => {
        const raw = String(value ?? '').trim();
        if (!raw) return '';
        if (raw === 'true') return true;
        if (raw === 'false') return false;
        if (raw === 'null') return null;
        if (raw === 'undefined') return undefined;
        if (!Number.isNaN(Number(raw)) && /^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
        return parseMaybeJsonValue(raw);
    };

    const getStorageValue = (storageType, key, path = '') => {
        const storageKey = String(key || '').trim();
        if (!storageKey) return undefined;
        try {
            const storage = storageType === 'sessionStorage' ? sessionStorage : localStorage;
            const raw = storage.getItem(storageKey);
            return getPathValue(parseMaybeJsonValue(raw), path);
        } catch {
            return undefined;
        }
    };

    const createBlueprintContext = (eventArgs, sourceComponentId, sourceInstance, currentRun = () => true) => {
        const sourceComponent = componentStore.getComponentById(sourceComponentId);
        const eventData = eventArgs[0] && typeof eventArgs[0] === 'object' ? eventArgs[0] : {};
        const modelTarget = getEventModelTarget(eventData, sourceComponentId) || eventData.modelTarget || null;
        const current = ensureEventCurrentTarget(eventData, modelTarget) || {};
        const component = eventArgs[eventArgs.length - 1] || sourceInstance || sourceComponent?.instance || null;
        const variables = toVariableValueMap();

        return {
            eventArgs,
            eventData,
            modelTarget,
            current,
            meshName: current.meshName || '',
            nodePath: current.nodePath || '',
            point: eventData?.point,
            component,
            sourceComponent,
            sourceComponentId,
            isCurrent: currentRun,
            components: componentStore.components,
            variables,
            inputs: {},
            getComponent: (componentId) => componentStore.getComponentById(componentId),
            getVariable: (name) => variableStore.getVariableByName(name),
            getVariableValue: (name) => variableStore.getValue(name),
            setVariableValue: (name, value) => currentRun() && variableStore.setVariableValueByName(name, value),
            getLocalStorage: (key, path = '') => getStorageValue('localStorage', key, path),
            getSessionStorage: (key, path = '') => getStorageValue('sessionStorage', key, path),
            getPathValue,
            callComponentMethod: (targetComponentId, methodName, parameters = []) => {
                if (!currentRun()) return;
                return createComponentMethodCallHandler({
                    targetComponentId,
                    methodName,
                    parameters: Array.isArray(parameters)
                        ? parameters
                        : Object.entries(parameters || {}).map(([key, value]) => ({ key, value }))
                })(...eventArgs);
            }
        };
    };

    const getBlueprintTriggerNodeId = (event, blueprint) => {
        if (event.blueprintTriggerNodeId) return event.blueprintTriggerNodeId;
        const nodes = Array.isArray(blueprint?.nodes) ? blueprint.nodes : [];
        const matched = nodes.find((node) => (
            node?.type === 'trigger'
            && (node?.data?.eventId === event.id || node?.data?.eventType === event.type)
        ));
        return matched?.id || '';
    };

    const evaluateBlueprintExpression = async (expression, context, inputs = {}, literalFallback = false) => {
        const raw = String(expression ?? '').trim();
        if (!raw) return undefined;
        try {
            const fn = new Function(
                'context',
                'inputs',
                'variables',
                'eventArgs',
                'eventData',
                'component',
                'sourceComponent',
                'getComponent',
                `with (context) { with (inputs) { return (${raw}); } }`
            );
            return fn(
                context,
                inputs,
                context.variables,
                context.eventArgs,
                context.eventData,
                context.component,
                context.sourceComponent,
                context.getComponent
            );
        } catch (error) {
            // 比较框历史上允许直接填文本；异步拒绝和实际运算异常仍交给事件失败回执。
            if (literalFallback && (error instanceof SyntaxError || error instanceof ReferenceError)) return parseStaticConditionValue(raw);
            throw error;
        }
    };

    const runBlueprintCodeValue = async (code, context, inputs = {}) => {
        const raw = String(code || '').trim();
        if (!raw) return undefined;
        const handler = createHandlerFunction(raw);
        const payload = { ...context, context, inputs };
        return handler.length >= 2 ? handler(context, inputs) : handler(payload);
    };

    const executePublicConditionSource = async (input, context) => {
        const sourceId = String(input?.publicSourceId || '').trim();
        if (!sourceId) throw new Error('条件引用尚未选择公共数据源');
        const publicSource = dataSourceStore.getPublicDataSourceById(sourceId);
        if (!publicSource) throw new Error(`条件引用的公共数据源不存在：${sourceId}`);

        const result = await executeRuntimeDataSource({
            source: { ...publicSource },
            componentId: context.sourceComponentId,
            globalConfig: {
                ...dataSourceStore.globalConfig,
                headersObject: dataSourceStore.headersObject,
                variableValues: context.variables
            }
        });
        const base = result?.data !== undefined ? result.data : result;
        return getPathValue(base, input?.path || '');
    };

    const resolveConditionInputValue = async (input, context, inputs = {}) => {
        const source = input?.source || 'variable';
        const path = input?.path || '';

        if (source === 'variable') {
            return getPathValue(variableStore.getValue(input?.variableName), path);
        }
        if (source === 'localStorage' || source === 'sessionStorage') {
            return getStorageValue(source, input?.key, path);
        }
        if (source === 'eventData') {
            return getPathValue(context.eventData, path);
        }
        if (source === 'eventArg') {
            const argIndex = Number(input?.argIndex || 0);
            return getPathValue(context.eventArgs[argIndex], path);
        }
        if (source === 'componentConfig') {
            const component = input?.componentId
                ? componentStore.getComponentById(input.componentId)
                : context.sourceComponent;
            return getPathValue(component, path || 'config');
        }
        if (source === 'componentInstance') {
            const component = input?.componentId
                ? componentStore.getComponentById(input.componentId)
                : context.sourceComponent;
            return getPathValue(component?.instance, path);
        }
        if (source === 'publicSource') {
            return executePublicConditionSource(input, context);
        }
        if (source === 'static') {
            return parseStaticConditionValue(input?.value);
        }
        if (source === 'code') {
            return runBlueprintCodeValue(input?.code, context, inputs);
        }

        return undefined;
    };

    const resolveBlueprintConditionInputs = async (conditionInputs = [], context) => {
        const inputs = {};
        const rows = Array.isArray(conditionInputs) ? conditionInputs : [];

        for (const input of rows) {
            if (!context.isCurrent()) return inputs;
            const alias = String(input?.alias || '').trim();
            if (!alias || !/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(alias)) continue;
            inputs[alias] = await resolveConditionInputValue(input, context, inputs);
        }

        context.inputs = inputs;
        return inputs;
    };

    const isEmptyValue = (value) => {
        if (value === null || value === undefined || value === '') return true;
        if (Array.isArray(value)) return value.length === 0;
        if (typeof value === 'object') return Object.keys(value).length === 0;
        return false;
    };

    const compareBlueprintValues = (left, operator, right) => {
        switch (operator) {
        case 'truthy':
            return !!left;
        case 'falsy':
            return !left;
        case 'neq':
            return left !== right;
        case 'gt':
            return Number(left) > Number(right);
        case 'gte':
            return Number(left) >= Number(right);
        case 'lt':
            return Number(left) < Number(right);
        case 'lte':
            return Number(left) <= Number(right);
        case 'contains':
            if (Array.isArray(left)) return left.includes(right);
            return String(left ?? '').includes(String(right ?? ''));
        case 'notContains':
            if (Array.isArray(left)) return !left.includes(right);
            return !String(left ?? '').includes(String(right ?? ''));
        case 'empty':
            return isEmptyValue(left);
        case 'notEmpty':
            return !isEmptyValue(left);
        case 'regex':
            try {
                return new RegExp(String(right ?? '')).test(String(left ?? ''));
            } catch {
                return false;
            }
        case 'eq':
        default:
            return left === right;
        }
    };

    const evaluateComparisonOperand = async (expression, context, inputs) => {
        const raw = String(expression ?? '').trim();
        const value = await evaluateBlueprintExpression(raw || 'undefined', context, inputs, true);
        if (value === undefined && raw && raw !== 'undefined') {
            return parseStaticConditionValue(raw);
        }
        return value;
    };

    const evaluateBlueprintCondition = async (node, context) => {
        const data = node?.data || {};
        const mode = data.conditionMode || 'expression';
        const inputs = await resolveBlueprintConditionInputs(data.conditionInputs, context);
        if (!context.isCurrent()) return false;

        if (mode === 'code') {
            return !!(await runBlueprintCodeValue(data.conditionCode, context, inputs));
        }

        if (mode === 'compare') {
            const left = await evaluateComparisonOperand(data.leftExpression, context, inputs);
            const right = await evaluateComparisonOperand(data.rightExpression, context, inputs);
            return compareBlueprintValues(left, data.operator || 'eq', right);
        }

        const expression = String(data.expression ?? '').trim() || 'true';
        return !!(await evaluateBlueprintExpression(expression, context, inputs));
    };

    const createBlueprintHandler = (event, sourceComponentId, sourceInstance) => {
        const blueprint = event?.blueprint;
        const nodes = Array.isArray(blueprint?.nodes) ? blueprint.nodes : [];
        const edges = Array.isArray(blueprint?.edges) ? blueprint.edges : [];
        const triggerNodeId = getBlueprintTriggerNodeId(event, blueprint);

        if (!nodes.length || !triggerNodeId) {
            return () => {};
        }

        const nodeMap = new Map(nodes.map((node) => [node.id, node]));
        const outgoingMap = new Map();
        edges.forEach((edge) => {
            if (!edge?.source || !edge?.target) return;
            if (!outgoingMap.has(edge.source)) outgoingMap.set(edge.source, []);
            outgoingMap.get(edge.source).push(edge);
        });

        const runNode = async (nodeId, context, stack = new Set()) => {
            if (!isCurrent(sourceComponentId, event) || !nodeId || stack.has(nodeId)) return;
            const node = nodeMap.get(nodeId);
            if (!node) return;

            const nextStack = new Set(stack);
            nextStack.add(nodeId);

            if (node.type === 'condition') {
                const passed = await evaluateBlueprintCondition(node, context);
                if (!passed) return;
            } else if (node.type === 'method') {
                await createComponentMethodCallHandler({
                    targetComponentId: node.data?.targetComponentId || '',
                    methodName: node.data?.methodName || '',
                    parameters: Array.isArray(node.data?.parameters) ? node.data.parameters : []
                })(...context.eventArgs);
            } else if (node.type === 'variable') {
                const variableName = String(node.data?.variableName || '').trim();
                if (variableName) {
                    const value = await evaluateBlueprintExpression(node.data?.valueExpression ?? 'undefined', context, context.inputs);
                    if (!isCurrent(sourceComponentId, event)) return;
                    variableStore.setVariableValueByName(variableName, value);
                    context.variables = toVariableValueMap();
                }
            } else if (node.type === 'code') {
                const codeHandler = createHandlerFunction(node.data?.code || '');
                await Promise.resolve(
                    codeHandler.length >= 2
                        ? codeHandler(...context.eventArgs)
                        : codeHandler(context)
                );
            }

            const outgoing = outgoingMap.get(nodeId) || [];
            for (const edge of outgoing) {
                await runNode(edge.target, context, nextStack);
            }
        };

        return async (...eventArgs) => {
            if (!isCurrent(sourceComponentId, event)) return;
            const context = createBlueprintContext(eventArgs, sourceComponentId, sourceInstance, () => isCurrent(sourceComponentId, event));
            const outgoing = outgoingMap.get(triggerNodeId) || [];
            for (const edge of outgoing) {
                await runNode(edge.target, context);
            }
        };
    };

    /**
     * 执行事件处理器
     * @param {string} handlerCode - 处理器代码
     * @param {Array} args - 参数
     */
    const executeEventHandler = (handlerCode, args) => {
        const handlerFn = createHandlerFunction(handlerCode);
        return handlerFn(...args);
    };

    /**
     * 将“已存在于 store 的事件列表”重新挂到组件实例上
     * 用于反序列化/实例重建后恢复事件（不会改变 eventId）。
     * @param {string} componentId - 组件 ID
     */
    const attachExistingEventsToInstance = (componentId) => {
        const component = componentStore.getComponentById(componentId);
        if (!component || !component.instance || !Array.isArray(component.events)) return;
        if (isEventConfigBlocked(component)) return;

        syncModelLoaderEventInteractiveMeshes(componentId, component.events);
        component.events.forEach((event) => {
            if (event?.enabled) {
                attachEventToInstance(component.instance, event);
            }
        });
    };

    /**
     * 重新挂载所有组件的已存在事件
     */
    const attachAllExistingEvents = () => {
        componentStore.components.forEach((c) => attachExistingEventsToInstance(c.id));
    };

    return {
        attachEventToInstance,
        detachEventFromInstance,
        deriveModelLoaderEventInteractiveMeshes,
        bindEvent,
        unbindEvent,
        updateEvent,
        toggleEvent,
        replaceComponentEvents,
        triggerEvent,
        triggerComponentEvent,
        attachExistingEventsToInstance,
        attachAllExistingEvents
    };
}
