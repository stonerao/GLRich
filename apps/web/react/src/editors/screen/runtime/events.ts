import {
    findComponentById,
    inputValueKey,
    readInputValue,
    record,
    walkComponents,
    type DataRecord,
    type ScreenDocument
} from '@w3d/screen-core';
import type { VariableRuntime } from '@w3d/variables';
import { setRuntimeVariable } from '../variables/runtime';
import { compileBaseEvent } from './scripts/base';
import { compileAdvancedEvent, type AdvancedEvent } from './scripts/advanced';
import { protectLegacyGeneratedNavigation } from './scripts/legacy-navigation';
import { cloneRuntime, shareRuntime } from './scripts/clone';
import { createScriptResources } from './scripts/resources';
import { createScriptBindings } from './scripts/bindings';
import type { FeedbackService, ToastOptions } from '@w3d/ui';
import { createEventFeedback } from './feedback';
import { readPageParameter } from '../canvas/query';
import type { RouteParameters } from '../subroutes/model';

export type ComponentRuntimeMethods = Record<string, (...args: unknown[]) => unknown>;
export interface ComponentEventOptions {
    payloadComponentId?: string;
    preservePayload?: boolean;
    notifyObservers?: boolean;
}
export interface ComponentRuntimeInstance {
    element: () => HTMLElement | undefined;
    chart: (echarts: EventCharts) => import('echarts/core').ECharts | undefined;
    scopeId: string;
}

type EventCharts = typeof import('echarts/core');
let eventCharts: EventCharts | undefined;
async function loadEventCharts() {
    return eventCharts ??= await import('echarts/core');
}

const legacyClickAliases = new Set(['Funnel', 'Radar', 'BarCrossrange', 'LineGradientSingle', 'CapsuleChart']);

export function createPageEvents(
    initial: ScreenDocument,
    variables: VariableRuntime,
    projectRuntime: (document: ScreenDocument) => ScreenDocument = (document) => document
) {
    const methods = new Map<string, { owner: object; value: ComponentRuntimeMethods }>();
    const instances = new Map<
        string,
        { owner: object; value: ComponentRuntimeInstance; resources: ReturnType<typeof createScriptResources> }
    >();
    const fallbackResources = new Map<string, ReturnType<typeof createScriptResources>>();
    const privateState = { __GLRICH_HIDE_ANIM_TIMERS: {}, __GLRICH_DISPLAY_ACTIONS: {} as Record<string, { cleanup?: () => void }>, __GLRICH_INPUT_VALUE_SNAPSHOT__: {} };
    let feedback: ReturnType<typeof createEventFeedback> | undefined;
    const releaseDisplay = (id: string) => {
        privateState.__GLRICH_DISPLAY_ACTIONS[id]?.cleanup?.();
        delete privateState.__GLRICH_DISPLAY_ACTIONS[id];
    };
    let navigate: ((pageUid: string, params?: Record<string, string>) => void | Promise<void>) | undefined, remoteControl: unknown;
    let navigationHref: ((pageUid: string, params?: RouteParameters) => string) | undefined;
    let switchSubroute: ((pageUid: string, params?: RouteParameters) => void | Promise<void>) | undefined;
    let pageParameters: DataRecord = {}, scopedSearch: string | undefined;
    let source = initial,
        document = initial,
        active = true,
        disposed = false,
        generation = 0,
        mutable = false;
    const observers = new Set<(event: { componentId: string; trigger: string; data: DataRecord }) => void>();
    const listeners = new Set<() => void>();
    const activationListeners = new Set<(enabled: boolean) => void>();
    const protectedScripts = new Map<string, string>();
    const eventScript = (code: string) => {
        let result = protectedScripts.get(code);
        if (result === undefined) { result = protectLegacyGeneratedNavigation(code); protectedScripts.set(code, result); }
        return result;
    };
    let snapshot = { version: 0, error: '', trigger: '', componentId: '' },
        rendered = initial;
    const publish = (patch: Partial<typeof snapshot> = {}) => {
        rendered = mutable ? shareRuntime(rendered, cloneRuntime(document)) : document;
        snapshot = { ...snapshot, ...patch, version: snapshot.version + 1 };
        listeners.forEach((listener) => listener());
    };
    const updateOptions = (patches: { id: string; option: DataRecord }[]) => {
        if (disposed) throw new Error('页面运行时已释放');
        for (const patch of patches)
            if (!findComponentById(document, patch.id)) throw new Error('组件已不存在：' + patch.id);
        if (!patches.length) return;
        const values = cloneRuntime(patches);
        if (!mutable) {
            document = cloneRuntime(source);
            mutable = true;
        }
        for (const patch of values) {
            const target = findComponentById(document, patch.id)!;
            target.option = { ...target.option, ...patch.option };
        }
        publish();
    };
    const setVisibility = (id: string, visible?: boolean) => {
        if (!active || disposed) return false;
        let component = findComponentById(document, id);
        if (!component) return false;
        if (!mutable) {
            document = cloneRuntime(source);
            mutable = true;
            component = findComponentById(document, id)!;
        }
        const status = record(component.status);
        component.status = { ...status, hide: visible === undefined ? !status.hide : !visible };
        publish();
        return true;
    };
    const componentApi = (id: string, assertActive: () => void) => {
        const config = (read = false) => {
            assertActive();
            const target = findComponentById(document, id);
            if (!target) throw new Error('事件目标组件不存在：' + id);
            if (!read) return target;
            const projected = findComponentById(projectRuntime({ ...document }), id)!;
            if (projected === target) return target;
            // 只读运行输出叠加到读取视图；旧事件脚本的其它字段赋值仍写回运行文档。
            return new Proxy(target, {
                get(target, key, receiver) {
                    if ((key === 'option' || key === 'status') && projected[key] !== target[key])
                        return new Proxy(record(projected[key]), {
                            set(view, field, value) {
                                target[key] ||= {};
                                Reflect.set(target[key]!, field, value);
                                return Reflect.set(view, field, value);
                            },
                            deleteProperty(view, field) {
                                if (target[key]) Reflect.deleteProperty(target[key]!, field);
                                return Reflect.deleteProperty(view, field);
                            }
                        });
                    return Reflect.get(target, key, receiver);
                }
            });
        };
        const api = {
            get config() {
                return config(true);
            },
            get ctx(): DataRecord {
                assertActive();
                return api;
            },
            get props() {
                return { chartConfig: config() };
            },
            get refs() {
                return {
                    vChartRef: {
                        get chart() {
                            assertActive();
                            return eventCharts && instances.get(id)?.value.chart(eventCharts);
                        }
                    }
                };
            },
            get subTree() {
                assertActive();
                return { scopeId: instances.get(id)?.value.scopeId };
            },
            get setupState() {
                return {
                    vEchartsSetOption() {
                        assertActive();
                        publish();
                    }
                };
            },
            getCurrentValue: () => {
                const component = config(true);
                if (inputValueKey(component)) return readInputValue(component);
                const option = component.option,
                    key = ['selectValue', 'currentValue', 'dataset', 'label', 'value'].find((key) =>
                        Object.hasOwn(option, key)
                    );
                return key === undefined ? undefined : option[key];
            },
            setCurrentValue(value: unknown) {
                const component = config(),
                    key =
                        inputValueKey(component) ||
                        ['selectValue', 'currentValue', 'dataset', 'label', 'value'].find((key) =>
                            Object.hasOwn(component.option, key)
                        );
                if (!key) return false;
                component.option[key] = cloneRuntime(value);
                publish();
                return true;
            },
            getVisibility: () => !record(config(true).status).hide,
            setVisibility(visible?: boolean) {
                assertActive();
                if (!setVisibility(id, visible)) throw new Error('事件目标组件不存在：' + id);
                return true;
            }
        };
        return new Proxy(api, {
            get(target, key, receiver) {
                if (Reflect.has(target, key) || typeof key !== 'string') return Reflect.get(target, key, receiver);
                const method = methods.get(id)?.value[key];
                return method
                    ? (...args: unknown[]) => {
                          assertActive();
                          return method(...args);
                      }
                    : undefined;
            }
        });
    };
    const scriptContext = (assertActive: () => void, componentId: string, echarts: EventCharts) => {
        const owner = instances.get(componentId)?.owner;
        const api = {
            isActive: () => {
                try {
                    assertActive();
                    return !owner || instances.get(componentId)?.owner === owner;
                } catch {
                    return false;
                }
            },
            showMessage: (options: ToastOptions) => {
                assertActive();
                if (owner && instances.get(componentId)?.owner !== owner) return;
                feedback?.show(componentId, options);
            },
            getComponentConfig: (target: string) => componentApi(target, assertActive).config,
            getComponentApi: (target: string) => componentApi(target, assertActive),
            getComponentInstance: (target: string) => componentApi(target, assertActive),
            setCurrentValue: (target: string, value: unknown) =>
                componentApi(target, assertActive).setCurrentValue(value),
            getVisibility: (target: string) => componentApi(target, assertActive).getVisibility(),
            setVisibility: (target: string, value?: boolean) => componentApi(target, assertActive).setVisibility(value),
            setDisplayEffect: (target: string, effect: string, opacity?: number) => {
                const component = componentApi(target, assertActive).config;
                component.styles = { ...record(component.styles), displayEffect: effect, ...(opacity === undefined ? {} : { opacity: Number(opacity) }) };
                publish();
            },
            getDisplayLayer: () => {
                assertActive();
                return Number(document.editCanvasConfig.displayLayer || 0);
            },
            setDisplayLayer: (value = 0) => {
                assertActive();
                const numeric = Number(value);
                document.editCanvasConfig.displayLayer = Number.isFinite(numeric)
                    ? Math.max(0, Math.floor(numeric))
                    : 0;
                publish();
                return true;
            },
            setSubroute: (pageUid: string, params?: RouteParameters) => {
                assertActive();
                if (!switchSubroute) throw Error('当前画布无法切换子路由');
                return switchSubroute(pageUid, params);
            },
            pageHref: (pageUid: string, params?: RouteParameters) => {
                assertActive();
                return navigationHref?.(pageUid, params);
            },
            getPageParameters: () => {
                assertActive();
                return { ...pageParameters };
            },
            getPageParameter: (name: string) => {
                assertActive();
                return readPageParameter(name, { pageParams: pageParameters });
            },
            getVariable: (name: string) => {
                assertActive();
                return variables.getValue({ scope: 'page', name });
            },
            setVariable: (name: string, value: unknown) => {
                assertActive();
                setRuntimeVariable(variables, name, value, 'page-event');
                return true;
            },
            setTypedVariable: (name: string, value: unknown) => {
                assertActive();
                setRuntimeVariable(variables, name, value, 'page-event', true);
                return true;
            }
        };
        const components = Object.fromEntries(
            [...walkComponents(document.componentList)].map((component) => [
                component.id,
                componentApi(component.id, assertActive)
            ])
        );
        const store = {
            get componentList() {
                assertActive();
                return document.componentList;
            },
            get getComponentList() {
                assertActive();
                return document.componentList;
            },
            get editCanvasConfig() {
                assertActive();
                return document.editCanvasConfig;
            },
            get getEditCanvasConfig() {
                assertActive();
                return document.editCanvasConfig;
            },
            findComponentById(id: string) {
                assertActive();
                return findComponentById(document, id)
                    ? { component: componentApi(id, assertActive).config }
                    : undefined;
            },
            setEditCanvasConfig(key: string, value: unknown) {
                assertActive();
                document.editCanvasConfig[key] = cloneRuntime(value);
                publish();
            },
            __glrichRuntime: api
        };
        const guardedVariables = new Proxy(variables, {
            get(target, key) {
                const value = Reflect.get(target, key, target);
                return typeof value === 'function'
                    ? (...args: unknown[]) => {
                          assertActive();
                          return value.apply(target, args);
                      }
                    : value;
            }
        });
        const globals = {
            ...privateState,
            echarts,
            node_modules: { echarts },
            __GLRICH_RUNTIME__: api,
            __GLRICH_CHART_EDIT_STORE__: store,
            __GLRICH_VARIABLE_RUNTIME__: guardedVariables,
            __navigateToPage: navigate
                ? (pageUid: string, params?: Record<string, string>) => {
                      assertActive();
                      return navigate!(pageUid, params);
                  }
                : undefined,
            __remoteControlService__: remoteControl ?? Reflect.get(window, '__remoteControlService__')
        };
        return { components, store, globals };
    };
    return {
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        getSnapshot: () => snapshot,
        isActive: () => active && !disposed,
        onActivationChange(listener: (enabled: boolean) => void) {
            activationListeners.add(listener);
            return () => { activationListeners.delete(listener); };
        },
        activate(enabled = true) {
            disposed = false;
            if (active !== enabled) {
                active = enabled;
                generation++;
                if (!enabled) feedback?.clear();
                activationListeners.forEach(listener => listener(enabled));
            }
        },
        onEvent(listener: (event: { componentId: string; trigger: string; data: DataRecord }) => void) {
            observers.add(listener);
            return () => {
                observers.delete(listener);
            };
        },
        configureNavigation(next?: typeof navigate, href?: typeof navigationHref) {
            navigate = next;
            navigationHref = href;
        },
        configureSubroute(next?: typeof switchSubroute) {
            switchSubroute = next;
        },
        configurePageParameters(params: DataRecord, search?: string) {
            pageParameters = params;
            scopedSearch = search;
        },
        acquireFeedback(service: FeedbackService) {
            feedback?.dispose();
            const next = createEventFeedback(service);
            feedback = next;
            return () => {
                next.dispose();
                if (feedback === next) feedback = undefined;
            };
        },
        acquireRemote(bridge: unknown) {
            remoteControl = bridge;
            return () => {
                if (remoteControl === bridge) remoteControl = undefined;
            };
        },
        updateOptions,
        setVisibility,
        acquireMethods(id: string, value: ComponentRuntimeMethods) {
            const owner = {};
            methods.set(id, { owner, value });
            return () => {
                if (methods.get(id)?.owner === owner) methods.delete(id);
            };
        },
        acquireInstance(id: string, value: ComponentRuntimeInstance, signal: AbortSignal) {
            const owner = {};
            const owns = () =>
                active &&
                !disposed &&
                !signal.aborted &&
                instances.get(id)?.owner === owner &&
                Boolean(findComponentById(source, id));
            const assertActive = () => {
                if (!owns()) throw Error('生命周期所属组件已释放');
            };
            const report = (reason: unknown, trigger = 'vnodeMounted') => {
                if (owns())
                    publish({
                        error: reason instanceof Error ? reason.message : '生命周期执行失败',
                        trigger,
                        componentId: id
                    });
            };
            const resources = createScriptResources(assertActive, report, () => {
                if (owns()) publish();
            });
            const previous = instances.get(id);
            if (previous) { previous.resources.dispose(); releaseDisplay(id); feedback?.clear(id); }
            instances.set(id, { owner, value, resources });
            return {
                async run(trigger: AdvancedEvent, started?: () => void) {
                    try {
                        if (!owns()) return;
                        const code = record(record(findComponentById(source, id)?.events).advancedEvents)[trigger];
                        if (typeof code !== 'string' || !code.trim()) return;
                        const echarts = eventCharts || await loadEventCharts();
                        if (!owns()) return;
                        if (!mutable) {
                            document = cloneRuntime(source);
                            mutable = true;
                        }
                        const { components, globals } = scriptContext(assertActive, id, echarts);
                        const event = {
                            type: trigger,
                            componentId: id,
                            component: components[id],
                            el: resources.element(value.element())
                        };
                        const execute = compileAdvancedEvent(
                            eventScript(code),
                            createScriptBindings(globals, resources.bindings, assertActive, scopedSearch)
                        );
                        const pending = execute.call(components[id], event, components, { echarts });
                        publish({ error: '', trigger, componentId: id });
                        return Promise.resolve(pending).then(
                            () => {
                                if (owns()) publish({ error: '', trigger, componentId: id });
                            },
                            (reason) => report(reason, trigger)
                        );
                    } catch (reason) {
                        report(reason, trigger);
                    } finally {
                        if (owns()) started?.();
                    }
                },
                dispose() {
                    resources.dispose();
                    fallbackResources.get(id)?.dispose();
                    fallbackResources.delete(id);
                    if (instances.get(id)?.owner === owner) { releaseDisplay(id); feedback?.clear(id); instances.delete(id); }
                }
            };
        },
        updateOption(id: string, patch: DataRecord) {
            updateOptions([{ id, option: patch }]);
        },
        source(next: ScreenDocument) {
            if (source === next) return;
            feedback?.clear();
            const previous = source;
            source = next;
            generation++;
            protectedScripts.clear();
            fallbackResources.forEach((resources) => resources.dispose());
            fallbackResources.clear();
            if (!mutable) {
                document = next;
                rendered = next;
                return;
            }
            const runtime = document;
            document = cloneRuntime(next);
            for (const current of walkComponents(document.componentList)) {
                const before = findComponentById(previous, current.id),
                    overlay = findComponentById(runtime, current.id);
                if (before && overlay && JSON.stringify(before) === JSON.stringify(current))
                    Object.assign(current, cloneRuntime(overlay));
            }
            if (JSON.stringify(previous.editCanvasConfig) === JSON.stringify(next.editCanvasConfig))
                document.editCanvasConfig = cloneRuntime(runtime.editCanvasConfig);
            publish({ error: '' });
        },
        project(input: ScreenDocument) {
            return source === input ? projectRuntime(rendered) : input;
        },
        // 可写输入不读回只读输出，避免组件把自己发布的值当成外部覆盖。
        projectInput(input: ScreenDocument) {
            return source === input ? rendered : input;
        },
        async emit(id: string, trigger: string, data: DataRecord, signal?: AbortSignal, options?: ComponentEventOptions) {
            const component = findComponentById(source, id),
                baseEvents = record(record(component?.events).baseEvent),
                componentKey = component?.key || component?.chartConfig?.key,
                code = baseEvents[trigger] || (trigger === 'click' && componentKey && legacyClickAliases.has(componentKey) ? baseEvents[componentKey + ':click'] : undefined);
            if (!active || signal?.aborted || !component) return;
            if (options?.notifyObservers !== false) {
                for (const listener of observers) {
                    try {
                        listener({ componentId: id, trigger, data });
                    } catch (reason) {
                        publish({
                            error: reason instanceof Error ? reason.message : '事件订阅失败',
                            trigger,
                            componentId: id
                        });
                    }
                }
            }
            if (typeof code !== 'string' || !code.trim()) return;
            const epoch = generation,
                assertActive = () => {
                    if (!active || signal?.aborted || epoch !== generation) throw new Error('事件所属页面已变化');
                };
            try {
                const echarts = eventCharts || await loadEventCharts();
                assertActive();
                if (!mutable) {
                    document = cloneRuntime(source);
                    mutable = true;
                }
                const { components, store, globals } = scriptContext(assertActive, id, echarts);
                let resources = instances.get(id)?.resources || fallbackResources.get(id);
                if (!resources) {
                    resources = createScriptResources(
                        () => {
                            if (!active || disposed || epoch !== generation || !findComponentById(source, id))
                                throw Error('事件所属组件已释放');
                        },
                        (reason) => {
                            if (active && epoch === generation)
                                publish({
                                    error: reason instanceof Error ? reason.message : '事件回调失败',
                                    trigger,
                                    componentId: id
                                });
                        },
                        () => {
                            if (active && epoch === generation) publish();
                        }
                    );
                    fallbackResources.set(id, resources);
                }
                const execute = compileBaseEvent(eventScript(code), createScriptBindings(globals, resources.bindings, assertActive, scopedSearch));
                const event = options?.preservePayload ? data : { ...data, componentId: options?.payloadComponentId ?? id, component: components[id] };
                await execute(event, components, store, id);
                if (active && !signal?.aborted && epoch === generation)
                    publish({ error: '', trigger, componentId: id });
            } catch (reason) {
                if (active && !signal?.aborted && epoch === generation)
                    publish({
                        error: reason instanceof Error ? reason.message : '事件执行失败',
                        trigger,
                        componentId: id
                    });
            }
        },
        dispose() {
            active = false;
            disposed = true;
            generation++;
            activationListeners.forEach(listener => listener(false));
            activationListeners.clear();
            feedback?.dispose();
            feedback = undefined;
            Object.keys(privateState.__GLRICH_DISPLAY_ACTIONS).forEach(releaseDisplay);
            instances.forEach((instance) => instance.resources.dispose());
            instances.clear();
            fallbackResources.forEach((resources) => resources.dispose());
            fallbackResources.clear();
            listeners.clear();
            observers.clear();
            methods.clear();
            protectedScripts.clear();
            remoteControl = undefined;
            document = source;
            rendered = source;
            mutable = false;
        }
    };
}
