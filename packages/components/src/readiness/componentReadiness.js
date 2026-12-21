const complete = { resources: true, bindings: true };
const pending = message => ({ resources: true, bindings: false, message });
const failure = error => ({ resources: false, bindings: false, error: error?.message || String(error) });
const promises = new WeakMap();

function settled(component, promise) {
    if (!promise?.then) return complete;
    let entry = promises.get(component);
    if (entry?.promise !== promise) {
        entry = { promise, done: false, error: null };
        promises.set(component, entry);
        promise.then(() => { entry.done = true; }, error => { entry.error = error; });
    }
    return entry.error ? failure(entry.error) : entry.done ? complete : pending('等待材质资源处理完成');
}

/** SDK 组件的唯一就绪适配表；宿主不再各自判断 ModelLoader。 */
export function componentReadiness(type, component) {
    const config = component.config || {};
    if (component.loadError) return failure(component.loadError);
    if (component.isLoading) return { resources: false, bindings: false, message: '正在加载资源' };
    if (type === 'ModelLoader') {
        if (!config.url) return complete;
        if (!component.model) return { resources: false, bindings: false, message: '等待模型' };
        const material = component.getMaterialStatus();
        for (const state of [material.surface, material.baked]) {
            if (state.error || state.state === 'error') return failure(state.error || '模型材质处理失败');
        }
        const binding = component.getMaterialBindingState();
        if (!binding.ready) return { ...pending('等待模型材质绑定'), revision: binding.revision };
        return { ...settled(component, component.bakedLightingReady), revision: binding.revision };
    }
    if (type === 'InstancedModel') return !config.modelUrl || component.isLoaded ? complete : { resources: false, bindings: false, message: '等待实例模型' };
    if (type === 'GaussianSplatLoader') return !config.url || component._viewerReady ? complete : { resources: false, bindings: false, message: '等待高斯模型缓冲' };
    if (type === 'HDRLoader') return !config.url || component.texture ? complete : { resources: false, bindings: false, message: '等待环境贴图' };
    if (type === 'Label3D') {
        const status = component.getLayoutState();
        if (status.error || status.fonts === 'error') return failure(status.error || '标签字体加载失败');
        if (status.fonts === 'loading') return { resources: false, bindings: false, message: '等待标签字体' };
        return status.ready ? complete : pending('等待标签布局与引用');
    }
    if ((type === 'RealtimeEntityTracker' || type === 'InspectionPatrol') && config.industrial?.enabled === true) {
        const status = component.getStatus();
        if (status.error || status.state === 'error') return failure(status.error || '工业场景功能加载失败');
        if (!status.ready) return { resources: !status.loading && status.state !== 'loading', bindings: false, message: status.waitingReason || '等待工业资源、字体与运行引用' };
        return complete;
    }
    if (type === 'InstancedVegetation' || type === 'ProductionFlow') {
        if (config.enabled === false) return complete;
        const status = component.getStatus();
        if (status.error) return failure(status.error);
        if (!status.ready) return { resources: !status.loading, bindings: false, message: status.waitingReason || '等待组件资源和引用' };
        if (type === 'ProductionFlow' && status.active && globalThis.document?.fonts?.status === 'loading') return pending('等待生产演示字体');
        return { ...complete, revision: type === 'ProductionFlow' ? Boolean(status.active) : null };
    }
    if (type === 'WeatherLighting') {
        if (config.visualPreset === 'weather' || component.visible === false) return complete;
        const status = component.getVisualState();
        if (status.error || status.state === 'error') return failure(status.error || '视觉绑定失败');
        return status.state === 'ready' ? complete : pending(status.waiting?.join('；') || '等待环境与材质绑定');
    }
    if (type === 'WaterEffect') {
        if (config.geometryType === 'model') {
            if (!component.boundModel) return pending('等待水面模型引用');
            if (component.scene.get(config.modelRef)?.model !== component.boundModel) return pending('等待替换后的水面模型引用');
        }
        if (!component.surfaces?.length) return failure('水面引用未找到可用水面材质和几何');
        const target = component.scene.getRuntimeService('render')?.getSceneTarget();
        if (target && component.refractionSource !== target) return pending('等待水面折射管线');
        return complete;
    }
    if (typeof component.getReadiness === 'function') return component.getReadiness();
    return complete;
}

export function installComponentReadiness(scene) {
    const readiness = scene.getRuntimeService('readiness');
    if (!readiness) throw new Error('当前引擎不支持分阶段就绪契约');
    readiness.setProbe(componentReadiness);
    return readiness;
}
