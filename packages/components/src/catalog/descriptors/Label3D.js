import { createLabelPresentationConfig, labelStyleDefaults, labelTemplateOptions, labelPresentationMethods, labelPresentationEvents } from '../defaults/Label3D.js';

export function createMetadata() {
    return {
        displayName: '3D 标签',
        description: '世界尺寸或 CSS 像素标签，支持业务卡片、字体重绘、屏幕避让和区域聚合',
        icon: '🏷️',
        category: 'markers',
        defaultConfig: {
            ...createLabelPresentationConfig(),
            labels: [
                {
                    id: 'label_default',
                    label: '示例标签',
                    position: { x: 0, y: 3, z: 0 },
                    config: {
                        renderMode: 'sprite',
                        autoSize: true,
                        size: 1,
                        textColor: '#ffffff'
                    }
                }
            ],
            globalConfig: {
                ...labelStyleDefaults,
                renderMode: 'sprite',
                fontSize: 32,
                fontFamily: 'Arial, sans-serif',
                textColor: '#ffffff',
                backgroundColor: 'rgba(0, 0, 0, 0.7)',
                borderColor: '#ffffff',
                borderWidth: 2,
                padding: 10,
                borderRadius: 5,
                autoSize: true,
                size: 1,
                width: 2,
                height: 1,
                billboard: true,
                scale: 1,
                depthTest: true,
                sizeAttenuation: true
            }
        },
        methods: [
            ...labelPresentationMethods,
            {
                name: 'updateLabel',
                title: '更新标签',
                description: '按标签ID更新标签配置',
                params: [
                    { name: 'id', title: '标签ID', type: 'string', required: true },
                    { name: 'updates', title: '更新对象', type: 'object', required: true }
                ]
            },
            {
                name: 'removeLabel',
                title: '删除标签',
                description: '按标签ID删除标签',
                params: [
                    { name: 'id', title: '标签ID', type: 'string', required: true }
                ]
            },
            { name: 'getAllLabels', title: '获取全部标签', description: '返回当前全部标签数据' },
            {
                name: 'showLabel',
                title: '显示标签',
                description: '显示指定标签',
                params: [
                    { name: 'id', title: '标签ID', type: 'string', required: true }
                ]
            },
            {
                name: 'hideLabel',
                title: '隐藏标签',
                description: '隐藏指定标签',
                params: [
                    { name: 'id', title: '标签ID', type: 'string', required: true }
                ]
            },
            {
                name: 'updateData',
                title: '更新标签数据',
                description: '批量更新标签数据',
                params: [
                    { name: 'data', title: '标签数组', type: 'array', required: true },
                    { name: 'options', title: '参数对象', type: 'object', required: false }
                ]
            }
        ],
        eventDefinitions: labelPresentationEvents,
        configSchema: [
            { key: 'globalConfig.sizeMode', label: '尺寸模式', type: 'select', default: 'world', options: [{ label: '世界尺寸', value: 'world' }, { label: 'CSS 像素', value: 'screen' }] },
            { key: 'globalConfig.template', label: '业务卡片模板', type: 'select', default: 'text', options: labelTemplateOptions },
            { key: 'globalConfig.pixelWidth', label: 'CSS 像素宽度（空值使用模板）', type: 'number', default: null, min: 1 },
            { key: 'globalConfig.pixelHeight', label: 'CSS 像素高度（空值使用模板）', type: 'number', default: null, min: 1 },
            { key: 'globalConfig.priority', label: '避让优先级', type: 'number', default: 0 },
            { key: 'globalConfig.redrawOnFontsReady', label: '字体就绪后重绘', type: 'boolean', default: true },
            { key: 'globalConfig.leader', label: '标签引线', type: 'boolean', default: false },
            { key: 'globalConfig.anchorOffset', label: '锚点高度偏移', type: 'number', default: 0 },
            { key: 'layout.mode', label: '屏幕布局', type: 'select', default: 'none', options: [{ label: '不避让', value: 'none' }, { label: '优先级避让', value: 'avoid' }, { label: '运行分类避让', value: 'operations' }] },
            { key: 'layout.category', label: '运行聚焦类别', type: 'string', default: 'all' },
            { key: 'layout.bounds', label: 'CSS 可用矩形', type: 'json', default: null, description: '{left,right,top,bottom}，相对于渲染画布的 CSS 像素；留空使用整个画布' },
            { key: 'layout.gap', label: '标签间距', type: 'number', default: 12, min: 0 },
            { key: 'layout.maxOffset', label: '最大避让位移', type: 'number', default: 200, min: 0 },
            { key: 'aggregation.enabled', label: '按区域聚合', type: 'boolean', default: false },
            { key: 'aggregation.key', label: '区域字段', type: 'string', default: 'area' },
            { key: 'aggregation.maxExpanded', label: '最多展开数量', type: 'number', default: 6, min: 1, max: 6 },
            { key: 'selectedId', label: '优先展示的标签', type: 'string', default: '' },
            { key: 'expandedArea', label: '展开区域', type: 'string', default: '' },
            { key: 'contextKey', label: '工序或视图标识（变化时复位）', type: 'string', default: '' },
            {
                key: 'labels',
                label: '标签列表',
                type: 'json',
                default: [],
                description: '通过弹窗统一管理标签（新增/编辑/删除），点击保存后整体更新场景标签。'
            },
            {
                key: 'globalConfig.renderMode',
                label: '默认渲染类型',
                type: 'select',
                default: 'sprite',
                options: [
                    { label: 'Sprite', value: 'sprite' },
                    { label: 'Plane', value: 'plane' }
                ]
            },
            {
                key: 'globalConfig.autoSize',
                label: '默认自适应尺寸',
                type: 'boolean',
                default: true
            },
            {
                key: 'globalConfig.size',
                label: '默认基础尺寸',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 20,
                step: 0.1
            },
            {
                key: 'globalConfig.width',
                label: '默认宽度',
                type: 'number',
                default: 2,
                min: 0.1,
                max: 50,
                step: 0.1
            },
            {
                key: 'globalConfig.height',
                label: '默认高度',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 50,
                step: 0.1
            },
            {
                key: 'globalConfig.fontSize',
                label: '字体大小',
                type: 'number',
                default: 32,
                min: 8,
                max: 128,
                step: 2
            },
            {
                key: 'globalConfig.borderColor',
                label: '边框颜色',
                type: 'color',
                default: '#ffffff'
            },
            {
                key: 'globalConfig.borderWidth',
                label: '边框宽度',
                type: 'number',
                default: 2,
                min: 0,
                max: 10,
                step: 1
            },
            {
                key: 'globalConfig.scale',
                label: '缩放',
                type: 'number',
                default: 1,
                min: 0.1,
                max: 10,
                step: 0.1
            },
            {
                key: 'globalConfig.billboard',
                label: '面向相机',
                type: 'boolean',
                default: true
            },
            {
                key: 'globalConfig.depthTest',
                label: '深度测试',
                type: 'boolean',
                default: true
            }
        ]
    };
}
