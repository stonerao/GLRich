export const createDefaultConfig = () => ({
    markers: [], // 点位数据数组
    globalConfig: {
        // 全局默认配置
        type: 'sprite', // 'sprite' | 'plane'
        size: 5,
        opacity: 1.0,
        color: '#ffffff',
        sizeAttenuation: true // Sprite 大小是否随距离衰减
    }
});

const idParameter = () => ({ name: 'id', type: 'string', required: true });

export function createMetadata() {
    return {
        displayName: '图片状态标记',
        description: '以 Sprite 或双面 Plane 显示图片。单项需要 id、position:{x,y,z} 和 images:{状态:URL}，省略 state 时使用首个图片状态；全局默认值在挂载时合并。纹理按 URL 缓存至组件销毁，单点移除不释放共享缓存。位置动画需更新循环；标签委托 Label3D，依赖浏览器文本渲染。运行时映射不会自动同步初始 markers 数组。',
        icon: '📍', category: 'markers', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'addMarker', params: [{ name: 'markerData', type: 'object', required: true }] },
            { name: 'updateState', params: [idParameter(), { name: 'newState', type: 'string', required: true }] },
            { name: 'updateMarker', description: '位置会叠加原 offset，更新大小、颜色和透明度', params: [idParameter(), { name: 'updates', type: 'object', required: true }] },
            { name: 'updatePosition', description: '直接设置显示位置，不再叠加 offset；可选 duration 毫秒和 easing', params: [idParameter(), { name: 'newPosition', type: 'object', required: true }, { name: 'options', type: 'object' }] },
            { name: 'removeMarker', params: [idParameter()] },
            { name: 'getMarker', description: '返回内部数据引用', params: [idParameter()] },
            { name: 'getAllMarkers', params: [] },
            { name: 'clearMarkers', params: [] },
            { name: 'updateLabel', params: [{ name: 'markerId', type: 'string', required: true }, { name: 'updates', type: 'object', required: true }] },
            { name: 'showLabel', params: [{ name: 'markerId', type: 'string', required: true }] },
            { name: 'hideLabel', params: [{ name: 'markerId', type: 'string', required: true }] },
            { name: 'removeLabelForMarker', params: [{ name: 'markerId', type: 'string', required: true }] }
        ],
        eventDefinitions: ['markerAdded', 'markerRemoved', 'markerStateChanged', 'markerClick', 'markerMouseEnter', 'markerMouseLeave', 'positionUpdated'].map((name) => ({ name }))
    };
}

