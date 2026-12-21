import { catalogMethodDefinitions } from '../defaults/CameraPointManager.js';

export function createMetadata() {
    return {
        displayName: '摄像头点位',
        description: '管理摄像头点位，支持图片、模型、标签展示与视频信息',
        icon: '📷',
        category: 'markers',
        defaultConfig: {
            industrial: { enabled: false, layer: 2, iconPixels: 34, selectedIconPixels: 46, showDirection: true },
            cad: { sourceHash: '', sheets: [], geometryUrl: '', annotations: [] },
            enableInteraction: true,
            imageSize: 1,
            modelFitSize: 1,
            labelScale: 0.012,
            types: [],
            typeStyles: {},
            eventConfig: {
                click: { enabled: true, action: 'openVideo' },
                dblclick: { enabled: false, action: 'openVideo' }
            },
            videoModalStyle: {
                preset: 'dark',
                placement: 'center',
                left: 120,
                top: 120,
                width: 920,
                height: 0
            },
            points: []
        },
        methods: catalogMethodDefinitions,
        configSchema: [
            { key: 'industrial.enabled', label: '工业点位 / CAD 模式', type: 'boolean', default: false },
            { key: 'industrial.layer', label: '业务渲染层', type: 'number', default: 2, min: 0, max: 31, step: 1 },
            { key: 'industrial.showDirection', label: '选中点位方向与范围', type: 'boolean', default: true },
            { key: 'cad', label: '已配准图纸及来源 (JSON)', type: 'json', editor: 'manager', advancedRaw: true, description: 'sourceHash、稳定资源 URL、sheets bounds；不可写入短期签名 URL' },
            {
                key: 'enableInteraction',
                label: '启用鼠标交互',
                type: 'boolean',
                default: true
            },
            {
                key: 'imageSize',
                label: '默认图片尺寸',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 100,
                step: 0.01
            },
            {
                key: 'modelFitSize',
                label: '默认模型拟合尺寸',
                type: 'number',
                default: 1,
                min: 0.01,
                max: 100,
                step: 0.01
            },
            {
                key: 'labelScale',
                label: '标签缩放系数',
                type: 'number',
                default: 0.012,
                min: 0.001,
                max: 1,
                step: 0.001
            },
            {
                key: 'types',
                label: '外部类型样式数组 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '按 type/id 配置图片、模型、标签、颜色等样式，点位编辑器只保存 type'
            },
            {
                key: 'typeStyles',
                label: '外部类型样式映射 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '以 type 为 key 的样式映射，优先用于摄像头点位渲染'
            },
            {
                key: 'eventConfig',
                label: '事件配置 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '配置 click/dblclick 是否触发视频弹窗'
            },
            {
                key: 'videoModalStyle',
                label: '视频弹窗样式 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '支持 preset、placement(center/cursor/fixed)、left/top、width/height'
            },
            {
                key: 'points',
                label: '摄像头点位数据 (JSON)',
                type: 'json',
                editor: 'manager',
                hiddenInBasicPanel: true,
                advancedRaw: true,
                description: '建议通过“摄像头点位管理”面板维护'
            }
        ]
    };
}
