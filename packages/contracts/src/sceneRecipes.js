/** 场景数值与资源只来自已验证的蓝图；Agent 仅选择语义功能和具名预设。 */
export const SCENE_RECIPE_VERSION = 'w3d.scene-recipe/v1';
export const sceneFeatureDefinitions = Object.freeze([
    { key: 'labels', name: '区域标签', componentType: 'Label3D' },
    { key: 'camera-tour', name: '视角巡游', componentType: 'CameraTour' },
    { key: 'camera-points', name: '摄像头点位', componentType: 'CameraPointManager' },
    { key: 'alarm-points', name: '告警点位', componentType: 'PointTypeMarkerManager' },
    { key: 'vehicle-tracking', name: '车辆定位', componentType: 'RealtimeEntityTracker' },
    { key: 'electrolysis', name: '电解槽交互', componentType: 'InstancedModel' },
    { key: 'first-person', name: '车间漫游', componentType: 'FirstPersonControls' }
]);

const clone = value => JSON.parse(JSON.stringify(value));
const vector = value => Array.isArray(value) ? [...value] : [value.x, value.y, value.z];
const assetUrl = value => {
    const text = String(value || '');
    const prefix = '/template-assets/';
    const index = text.lastIndexOf(prefix);
    return index >= 0 ? text.slice(index) : text;
};
export function sceneRecipeId(namespace, key) {
    const text = `${namespace}:${key}`;
    let hash = 2166136261;
    for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    return `scene-${(hash >>> 0).toString(16)}-${key}`;
}

export function availableSceneFeatures(blueprint) {
    return sceneFeatureDefinitions.filter(feature => {
        if (feature.key === 'camera-tour') return blueprint.options.cameraData?.length > 1;
        if (feature.key === 'camera-points' || feature.key === 'alarm-points') return !blueprint.key.startsWith('workshop');
        if (feature.key === 'vehicle-tracking' || feature.key === 'electrolysis') return blueprint.key === 'electrolysis';
        if (feature.key === 'first-person') return blueprint.key.startsWith('workshop');
        return true;
    });
}

export function resolveSceneControl(input) {
    const text = String(input || '');
    if (/(?:生成|创建|新建|搭建|添加|补充|配置|替换|迁移)/.test(text)) return null;
    if (/巡游|巡航/.test(text)) {
        if (/暂停/.test(text)) return { command: 'tour.pause', feature: 'camera-tour', method: 'pause', label: '暂停巡游' };
        if (/继续|恢复/.test(text)) return { command: 'tour.resume', feature: 'camera-tour', method: 'resume', label: '继续巡游' };
        if (/停止|结束|关闭/.test(text)) return { command: 'tour.stop', feature: 'camera-tour', method: 'stop', label: '停止巡游' };
        if (/开始|开启|启动/.test(text)) return { command: 'tour.start', feature: 'camera-tour', method: 'start', label: '开始巡游' };
    }
    if (/漫游|第一人称/.test(text)) {
        if (/退出|停止|结束|关闭/.test(text)) return { command: 'walk.stop', feature: 'first-person', method: 'deactivate', label: '退出漫游' };
        if (/开始|开启|进入|启动/.test(text)) return { command: 'walk.start', feature: 'first-person', method: 'activate', label: '开启漫游' };
    }
    return null;
}

export function sceneControlByCommand(command) {
    return ['开始巡游', '暂停巡游', '继续巡游', '停止巡游', '开启漫游', '退出漫游'].map(resolveSceneControl).find(control => control?.command === command);
}

/** @param {any} blueprint @param {Record<string, any>} options */
export function compileSceneRecipe(blueprint, options = {}) {
    const namespace = options.namespace || blueprint.key;
    const supported = availableSceneFeatures(blueprint).map(feature => feature.key);
    const features = options.features || supported;
    const unsupported = features.filter(feature => !supported.includes(feature));
    if (unsupported.length) throw new Error(`蓝图未提供功能的数据或资源：${unsupported.join('、')}`);
    const preset = options.preset || 'overview';
    const workshop = blueprint.key.startsWith('workshop');
    const dataMode = options.dataMode || 'pending';
    const render = blueprint.render;
    const modelLoader = blueprint.components.find(component => component.compType === 'LoaderModel').config;
    const originalModel = modelLoader.model[0];
    const components = [];
    const add = (key, type, name, config, extra = {}) => {
        const component = {
            id: sceneRecipeId(namespace, key), name, type, config, visible: true, previewVisible: true,
            locked: false, events: [], variableBindings: {}, dataBinding: null,
            recipeOwner: { version: SCENE_RECIPE_VERSION, blueprint: blueprint.key, feature: key, namespace }, ...extra
        };
        component.recipeOwner.baseConfig = clone(config);
        components.push(component);
        return component;
    };
    const textureMapping = Object.fromEntries((originalModel.bake || []).map(bake => [bake.name, assetUrl(blueprint.textures.find(texture => texture.id === bake.name)?.url)]).filter(([, url]) => url));
    const material = Object.fromEntries((originalModel.material || []).filter(item => typeof item.name === 'string').map(item => [item.name, { ...item, alphaTest: /栏杆/.test(item.name) ? 0.5 : 0 }]));
    add('model', 'ModelLoader', '厂区模型', {
        url: assetUrl(originalModel.url), format: originalModel.url.split('.').pop(), scale: 1, sizeMode: 'scale',
        position: [0, 0, 0], rotation: [0, 0, 0], dracoDecoderPath: assetUrl(modelLoader.draco.path),
        interactiveMeshes: true, performanceMode: false, material, mesh: {}, replaceMaterial: originalModel.replaceMaterial,
        surfaceEffects: (originalModel.effect || []).map(effect => ({ ...clone(effect), config: { ...effect.config, texture: assetUrl(blueprint.textures.find(texture => texture.id === effect.config.texture && texture.available !== false)?.url) || '' } })),
        castShadow: Boolean(originalModel.shadow), receiveShadow: Boolean(originalModel.shadow),
        bakedLighting: { enabled: Object.keys(textureMapping).length > 0, textureMapping, mode: 'bake', intensity: 1, exponent: blueprint.options.bakeScale, colorSpace: 'none', channel: 1, flipY: Boolean(blueprint.options.modelName.includes('.fbx')), IndependentMaterial: true, autoApply: true }
    });
    const namedViews = Array.isArray(blueprint.cameraViews) ? blueprint.cameraViews : [];
    const views = [...namedViews.map(item => ({ name: item.name, ...item.config })), ...(blueprint.options.cameraData || []).map((item, index) => ({ name: `巡游视角 ${index + 1}`, position: item.camera, target: item.target }))].map((item, index) => ({
        ...item, id: sceneRecipeId(namespace, `view-${index}`), cameraType: 'perspective', fov: item.fov || render.camera.fov,
        near: render.camera.near, far: render.camera.far, position: vector(item.position), target: vector(item.target)
    }));
    if (features.includes('camera-tour')) add('camera-tour', 'CameraTour', '厂区巡游', {
        enabled: false, autoStart: false, views: preset === 'inspection' ? [...views].reverse() : views,
        viewSource: 'config', duration: preset === 'inspection' ? 5000 : 3000, loop: 0, useViewType: true
    });
    if (features.includes('labels')) {
        const recordedLabels = (blueprint.pointGroups || []).filter(group => /标签/.test(group.name)).flatMap(group => group.data);
        const labels = recordedLabels.length ? recordedLabels : (blueprint.fixedLabels || []);
        add('labels', 'Label3D', '区域标签', {
            labels: labels.map((item, index) => ({ id: sceneRecipeId(namespace, `label-${index}`), label: item.name, position: item.position, config: { size: 50 } })),
            globalConfig: { renderMode: 'sprite', fontSize: workshop && preset === 'inspection' ? 32 : 24, fontFamily: 'Microsoft YaHei', textColor: '#ffffff', backgroundColor: 'rgba(2,6,23,0.7)', borderWidth: 0, padding: 10, autoSize: true, size: 50, depthTest: false, sizeAttenuation: true }
        });
    }
    if (features.includes('camera-points')) {
        const points = blueprint.pointGroups.filter(group => /摄像|camera/i.test(group.name)).flatMap(group => group.data);
        add('camera-points', 'CameraPointManager', '摄像头点位', {
            enableInteraction: true, imageSize: 24, labelScale: 0.4,
            types: [{ id: 'camera', name: '摄像头', resourceType: 'image', resourceUrl: '', size: 24 }],
            points: options.routeName && !/监控|摄像/.test(options.routeName) ? [] : points.map((item, index) => ({ ...item, id: sceneRecipeId(namespace, `camera-${index}`), type: 'camera', videoUrl: '', videoFormat: 'auto' })),
            eventConfig: { click: { enabled: true, action: 'openVideo' }, dblclick: { enabled: false } },
            videoModalStyle: { preset: 'dark', placement: 'center', width: 920 }
        });
    }
    if (features.includes('alarm-points')) add('alarm-points', 'PointTypeMarkerManager', '告警点位', {
        enableInteraction: true, types: [{ id: 'alarm', name: '告警', resourceType: 'image', resourceUrl: '', size: 24, color: '#ff4d4f' }],
        points: blueprint.pointGroups.filter(group => /告警|alarm/i.test(group.name)).flatMap(group => group.data).map((item, index) => ({ ...item, id: sceneRecipeId(namespace, `alarm-${index}`), typeId: 'alarm' }))
    });
    if (features.includes('vehicle-tracking')) {
        const original = blueprint.components.find(component => component.compType === 'RealLocaltionPro').config;
        add('vehicle-tracking', 'RealtimeEntityTracker', '车辆定位', {
            source: { initialData: [] }, model: { url: assetUrl(original.models[0].url), fitSize: 0, scale: 1, rotation: [0, 1.3, 0] },
            coordinateSystem: { mode: 'geo-fit', fitMethod: 'affine', controlPoints: original.WTArr.map((point, index) => ({ geo: [point[0], point[1], 0], model: [original.XYArr[index][0], 18, original.XYArr[index][1]] })) },
            animation: { enabled: true, duration: 900, easing: 'smoothstep' }, orientation: { angleUnit: 'deg', forwardAxis: 'z+' },
            label: { enabled: true, template: '{name}\n{status}', size: 24, offset: [0, 20, 0] },
            info: { enabled: true, template: '{name}\n速度：{speed}', size: 24, offset: [0, 30, 0] },
            interaction: { clickable: true, hoverable: true }, follow: { enabled: false }, stale: { timeout: 5000, hideOnTimeout: false }
        });
    }
    if (features.includes('electrolysis')) {
        const equipment = blueprint.equipment || [];
        add('electrolysis', 'InstancedModel', '电解槽', {
            modelUrl: `${blueprint.options.path}models/electrolysis.glb`, instanceCount: equipment.length, layout: 'custom',
            instancesData: equipment.map(item => ({ ...item, position: item.position, rotation: item.rotation || { x: 0, y: 0, z: 0 }, scale: item.scale || { x: 1, y: 1, z: 1 } })),
            normalColor: 0xffffff, hoverColor: 0xffff00, clickedColor: 0xff0000, enableInteraction: true
        });
    }
    if (features.includes('first-person')) {
        const collider = blueprint.components.find(component => component.compType === 'MeshBvh');
        if (collider) add('collider', 'ModelLoader', '车间碰撞模型', {
            url: assetUrl(collider.config.modelUrl), scale: 1, sizeMode: 'scale', position: [0, 0, 0], rotation: [0, 0, 0],
            material: {}, mesh: {}, colliderOnly: true, interactive: false
        });
        add('first-person', 'FirstPersonControls', '车间漫游', {
            enabled: preset !== 'overview', moveSpeed: preset === 'inspection' ? 5 : 15, lookSpeed: 0.002, autoPointerLock: false, autoAdjustHeight: false,
            collision: { enabled: true, useBVH: true, targets: collider ? [sceneRecipeId(namespace, 'collider')] : [sceneRecipeId(namespace, 'model')], groundDistance: 6, rayDistance: 0.2 },
            gravity: { enabled: true, strength: 30, maxFallSpeed: 30 }, playerBody: { height: 6, eyeHeight: 6 }, jump: { enabled: true, height: 2, cooldown: 500 }
        });
    }
    const routeView = namedViews.find(item => item.name === options.routeName)?.config;
    const selectedView = routeView || (preset === 'focus' ? views[0] : preset === 'inspection' ? views.at(-1) : null);
    const directional = render.light?.directional;
    const scene = {
        renderer: { antialias: true, alpha: true, outputColorSpace: render.renderParams.outputEncoding === 'LinearEncoding' ? 'srgb-linear' : 'srgb', maxPixelRatio: render.renderParams.devicePixelRatio, shadowEnabled: Boolean(render.renderParams.shadow), toneMapping: render.renderParams.toneMapping, toneMappingExposure: render.renderParams.toneMappingExposure },
        camera: { type: 'perspective', fov: selectedView?.fov || render.camera.fov, near: render.camera.near, far: render.camera.far, position: vector(selectedView?.position || render.camera.position), lookAt: vector(selectedView?.target || render.controls.target) },
        controls: clone(render.controls.params), lighting: { ambient: { enabled: true, color: render.light.Ambient.color, intensity: render.light.Ambient.strength }, directional: { enabled: Boolean(render.light.isDirectional), color: directional.color, intensity: directional.strength, position: vector(directional.position), castShadow: Boolean(directional.shadow) } },
        background: { type: 'transparent', color: '#030518' }, helpers: { grid: { enabled: false }, axes: { enabled: false } },
        performance: { maxFPS: 60, pauseWhenHidden: true, enableStats: false }, loading: { enabled: true, effect: 'spinner' }, indexedDB: { enabled: false }
    };
    return {
        schemaVersion: 1, version: '1.0.0', name: blueprint.name, scene, components, variables: {}, alarmRules: [], trendState: {},
        ui: { cameraViews: views, currentCameraViewId: null, buildingPoints: [], buildingPointCoordinateSystem: { mode: 'scene-local' } },
        sceneRecipe: { version: SCENE_RECIPE_VERSION, blueprint: blueprint.key, sourceHash: blueprint.source.contentHash, namespace, features, preset, dataMode, componentIds: Object.fromEntries(components.map(component => [component.recipeOwner.feature, component.id])) }
    };
}

/** 仅替换同一配方拥有的组件，保留人工组件和其它配方；重复应用不增加组件。 */
/** @param {any} current @param {any} generated @param {Record<string, any>} options */
export function mergeSceneRecipe(current, generated, options = {}) {
    if (!current || options.mode === 'replace') return clone(generated);
    const result = clone(current);
    const namespace = generated.sceneRecipe.namespace;
    const ids = new Map(generated.components.map(component => [component.id,
        current.components?.find(item => item.recipeOwner?.namespace === namespace && item.recipeOwner.feature === component.recipeOwner.feature)?.id || component.id
    ]));
    const remap = value => typeof value === 'string' ? (ids.get(value) || value)
        : Array.isArray(value) ? value.map(remap)
            : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remap(item)])) : value;
    generated = remap(generated);
    const incoming = new Map(generated.components.map(component => [component.id, component]));
    result.components = (result.components || []).map(component => {
        if (component.recipeOwner?.namespace !== namespace || !incoming.has(component.id)) return component;
        const replacement = incoming.get(component.id);
        incoming.delete(component.id);
        const preserveEdited = (value, original, next) => {
            if (JSON.stringify(value) === JSON.stringify(original)) return next === undefined ? undefined : clone(next);
            if (value && original && next && !Array.isArray(value) && typeof value === 'object') {
                return Object.fromEntries([...new Set([...Object.keys(value), ...Object.keys(next)])].map(key => [key,
                    Object.hasOwn(next, key) ? preserveEdited(value[key], original[key], next[key]) : value[key]
                ]));
            }
            return value;
        };
        const config = component.recipeOwner.baseConfig
            ? preserveEdited(component.config, component.recipeOwner.baseConfig, replacement.config)
            : component.config;
        return { ...replacement, ...component, config, recipeOwner: replacement.recipeOwner, events: component.events || [], dataBinding: component.dataBinding || replacement.dataBinding, variableBindings: component.variableBindings || {} };
    });
    result.components.push(...incoming.values());
    result.ui = { ...result.ui, cameraViews: [...(result.ui?.cameraViews || []).filter(view => !generated.ui.cameraViews.some(next => next.id === view.id)), ...generated.ui.cameraViews] };
    result.sceneRecipe = clone(generated.sceneRecipe);
    result.scene.camera = clone(generated.scene.camera);
    return result;
}
