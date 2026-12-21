import { normalizeComponentMethodDefinitions, extractComponentMethodDefinitions } from './componentMethods.js';

const STOP_PROTOTYPE_CLASS_NAMES = new Set([
    'Object3D',
    'Group',
    'EventDispatcher',
    'Object'
]);

const BUSINESS_METHOD_WHITELIST = new Set([
    'updateconfig',
    'updatedata',
    'setdata',
    'start',
    'stop',
    'pause',
    'resume',
    'reset',
    'play',
    'playall',
    'startall',
    'stopall',
    'reload',
    'enable',
    'disable',
    'open',
    'close',
    'focus',
    'blur',
    'flyto',
    'jumpto',
    'setweatherpreset',
    'settimepreset'
]);

const BUSINESS_METHOD_META_MAP = Object.freeze({
    updateconfig: Object.freeze({
        title: '更新配置',
        description: '更新组件配置参数',
        params: Object.freeze([
            Object.freeze({ name: 'newConfig', title: '配置对象', type: 'object', required: true })
        ])
    }),
    updatedata: Object.freeze({
        title: '更新数据',
        description: '更新组件业务数据',
        params: Object.freeze([
            Object.freeze({ name: 'data', title: '数据对象', type: 'object', required: true })
        ])
    }),
    setdata: Object.freeze({
        title: '设置数据',
        description: '设置组件业务数据',
        params: Object.freeze([
            Object.freeze({ name: 'data', title: '数据对象', type: 'object', required: true })
        ])
    }),
    start: Object.freeze({ title: '开始', description: '启动组件逻辑' }),
    stop: Object.freeze({ title: '停止', description: '停止组件逻辑' }),
    pause: Object.freeze({ title: '暂停', description: '暂停组件逻辑' }),
    resume: Object.freeze({ title: '恢复', description: '恢复组件逻辑' }),
    reset: Object.freeze({ title: '重置', description: '重置组件状态' }),
    play: Object.freeze({ title: '播放', description: '开始播放' }),
    playall: Object.freeze({ title: '全部播放', description: '播放全部内容' }),
    startall: Object.freeze({ title: '全部开始', description: '开始全部任务' }),
    stopall: Object.freeze({ title: '全部停止', description: '停止全部任务' }),
    reload: Object.freeze({ title: '重新加载', description: '重新加载资源或状态' }),
    enable: Object.freeze({ title: '启用', description: '启用组件能力' }),
    disable: Object.freeze({ title: '禁用', description: '禁用组件能力' }),
    open: Object.freeze({ title: '打开', description: '打开组件状态' }),
    close: Object.freeze({ title: '关闭', description: '关闭组件状态' }),
    focus: Object.freeze({ title: '聚焦', description: '聚焦到目标对象或状态' }),
    blur: Object.freeze({ title: '失焦', description: '取消当前聚焦状态' }),
    flyto: Object.freeze({ title: '飞行到目标', description: '相机飞行到目标位置' }),
    jumpto: Object.freeze({ title: '跳转到目标', description: '相机直接跳转到目标位置' }),
    setweatherpreset: Object.freeze({ title: '设置天气预设', description: '设置天气效果预设' }),
    settimepreset: Object.freeze({ title: '设置时间预设', description: '设置昼夜时间预设' })
});

const VISIBILITY_METHOD_DEFINITIONS = Object.freeze([
    Object.freeze({
        name: 'show',
        title: '显示',
        description: '显示组件',
        params: Object.freeze([])
    }),
    Object.freeze({
        name: 'hide',
        title: '隐藏',
        description: '隐藏组件',
        params: Object.freeze([])
    }),
    Object.freeze({
        name: 'toggle',
        title: '显示/隐藏',
        description: '切换组件显示状态',
        params: Object.freeze([])
    }),
    Object.freeze({
        name: 'setVisible',
        title: '设置显示',
        description: '按布尔值设置组件显示状态',
        params: Object.freeze([
            Object.freeze({ name: 'visible', title: '是否显示', type: 'boolean', required: true })
        ])
    })
]);

function extractWhitelistedBusinessMethods(ComponentClass) {
    if (!ComponentClass || !ComponentClass.prototype) return [];

    const methods = [];
    const seen = new Set();
    let proto = ComponentClass.prototype;

    while (proto && proto !== Object.prototype) {
        const className = proto.constructor?.name || '';
        if (STOP_PROTOTYPE_CLASS_NAMES.has(className)) break;

        Object.getOwnPropertyNames(proto).forEach((key) => {
            if (!key || key === 'constructor' || key.startsWith('_')) return;
            const normalizedKey = key.toLowerCase();
            if (!BUSINESS_METHOD_WHITELIST.has(normalizedKey) || seen.has(normalizedKey)) return;
            const descriptor = Object.getOwnPropertyDescriptor(proto, key);
            if (!descriptor || typeof descriptor.value !== 'function') return;

            seen.add(normalizedKey);
            const meta = BUSINESS_METHOD_META_MAP[normalizedKey] || null;
            methods.push({
                name: key,
                title: meta?.title || key,
                description: meta?.description || '',
                params: Array.isArray(meta?.params) ? meta.params : []
            });
        });

        proto = Object.getPrototypeOf(proto);
    }

    return methods;
}

/**
 * 新旧编辑器共用的方法目录，保留静态声明、通用显隐和原有业务方法提取顺序。
 * @param {Function | undefined} ComponentClass
 * @param {Record<string, any>} [metadata]
 * @returns {Array<{name: string, title: string, description: string, params: Array<any>}>}
 */
export function getEditorComponentMethods(ComponentClass, metadata = {}) {
    const explicitMethodDefinitions = [
        ...(Array.isArray(metadata.methods) ? metadata.methods : (metadata.methods ? [metadata.methods] : [])),
        ...(Array.isArray(ComponentClass?.methodDefinitions)
            ? ComponentClass.methodDefinitions
            : (ComponentClass?.methodDefinitions ? [ComponentClass.methodDefinitions] : [])),
        ...(Array.isArray(metadata.events) ? metadata.events : (metadata.events ? [metadata.events] : []))
    ];

    const shouldExtractMethods = metadata.autoExtractMethods === true;
    const whitelistedBusinessMethods = extractWhitelistedBusinessMethods(ComponentClass);
    const rawMethodDefinitions = [
        ...VISIBILITY_METHOD_DEFINITIONS,
        ...explicitMethodDefinitions,
        ...whitelistedBusinessMethods,
        ...(shouldExtractMethods ? extractComponentMethodDefinitions(ComponentClass) : [])
    ];

    return normalizeComponentMethodDefinitions(
        rawMethodDefinitions,
        {
            includeDefaults: metadata.includeDefaultMethods !== false
        }
    );
}
