import { trajectoryDefaultConfig } from './TrajectoryMove.js';
import { entityVisibilityMethods } from '../../tracking/RealtimeEntityTracker/industrial/visibility.js';

export const DEFAULT_VIDEO_CONFIG = Object.freeze({
    enabled: true,
    url: '',
    format: 'mp4',
    title: '',
    autoplay: true,
    muted: true,
    controls: true,
    loop: true,
    openOnStart: true,
    position: 'bottom-right',
    offsetX: 24,
    offsetY: 24,
    left: 120,
    top: 120,
    width: 420,
    height: 236
});

export const DEFAULT_INSPECTION_CONFIG = Object.freeze({
    enabled: true,
    autoFromRoutePoints: true,
    dwellMs: 3000,
    autoResume: true,
    showMarkers: true,
    markerSize: 0.55
});

export const DEFAULT_MODEL_ANIMATION_CONFIG = Object.freeze({
    enabled: true,
    clipIndex: 0,
    clipName: '',
    timeScale: 1,
    pauseDuringInspection: true
});

export const DEFAULT_INDUSTRIAL_CONFIG = Object.freeze({
    enabled: false,
    types: ['drone', 'robot'],
    entityIds: [],
    category: 'all',
    modelSource: 'procedural',
    modelPreset: 'alumina',
    labels: true,
    labelBounds: null,
    dynamicLayer: 3,
    businessLayer: 2,
    factoryRef: '',
    viewRef: '',
    sensorNodes: { drone: 'drone-three-axis-gimbal', robot: 'robot-pan-tilt-sensor' },
    tracks: { history: false, future: false, all: false, range: 'recent' },
    picking: { dragThreshold: 5, occlusion: true, epsilon: 0.5, occluderLayers: [0, 1] }
});

export const defaultConfig = {
        ...trajectoryDefaultConfig,
        entityType: 'robot',
        points: [
            { x: 0, y: 0, z: 0 },
            { x: 5, y: 0, z: 0 },
            { x: 10, y: 0, z: 5 }
        ],
        speed: 1.5,
        loop: true,
        autoStart: true,
        proceduralPreset: 'alumina',
        industrial: { ...DEFAULT_INDUSTRIAL_CONFIG },
        video: { ...DEFAULT_VIDEO_CONFIG },
        inspection: { ...DEFAULT_INSPECTION_CONFIG },
        modelAnimation: { ...DEFAULT_MODEL_ANIMATION_CONFIG },
        inspectionPoints: []
    };

export const methodDefinitions = [
        ...entityVisibilityMethods,
        { name: 'getStatus', title: '读取巡视状态', description: '读取共享工业会话中的对象、轨迹和视角事实' },
        { name: 'getEntities', title: '读取巡视对象', description: '返回真实 drone/robot 实体，不改写 ID' },
        { name: 'setCategory', title: '设置运行类别', description: '综合态势使用空间标签，巡视分类聚焦对应标签', params: [{ name: 'category', type: 'string', required: true }] },
        { name: 'selectEntity', title: '选择巡视对象', params: [{ name: 'id', type: 'string', required: true }] },
        { name: 'focusEntity', title: '定位巡视对象', params: [{ name: 'id', type: 'string', required: true }] },
        { name: 'runCommand', title: '执行巡视命令', description: '经共享会话权限和版本守卫执行', params: [{ name: 'command', type: 'object', required: true }] },
        { name: 'returnHome', title: '返回驻站', params: [{ name: 'entityId', type: 'string' }] },
        { name: 'setRoute', title: '切换路线', params: [{ name: 'routeId', type: 'string', required: true }, { name: 'entityId', type: 'string' }] },
        { name: 'setOnline', title: '设置通信状态', params: [{ name: 'online', type: 'boolean', required: true }, { name: 'entityId', type: 'string' }] },
        { name: 'setTracks', title: '设置历史与计划轨迹', params: [{ name: 'options', type: 'object', required: true }] },
        { name: 'setView', title: '设置巡视主视角', params: [{ name: 'mode', type: 'string', required: true }, { name: 'entityId', type: 'string' }] },
        { name: 'exitView', title: '退出巡视视角' },
        { name: 'start', title: '开始巡检', description: '从路线起点开始巡检' },
        { name: 'play', title: '播放', description: '开始或继续巡检移动' },
        { name: 'pause', title: '暂停巡检', description: '暂停当前巡检' },
        { name: 'resume', title: '继续巡检', description: '从当前位置继续巡检' },
        { name: 'stop', title: '停止巡检', description: '独立实时模式停止并回起点；工业模式暂停当前任务，返回驻站使用 returnHome' },
        { name: 'openVideo', title: '打开实时视频', description: '打开巡检视频浮窗' },
        { name: 'closeVideo', title: '关闭实时视频', description: '关闭巡检视频浮窗' },
        {
            name: 'runInspection',
            title: '执行检测',
            description: '立即执行指定检测点',
            params: [{ name: 'pointId', title: '检测点 ID', type: 'string', required: true }]
        },
        {
            name: 'updateInspectionPoints',
            title: '更新检测点',
            description: '更新路线上的关键检测点',
            params: [{ name: 'points', title: '检测点数组', type: 'array', required: true }]
        }
    ];

export const eventDefinitions = [
        { name: 'visibilityChange', title: '临时实体显示变化', description: '实际显示结果与临时覆盖所有权，不写入工程配置' },
        { name: 'entitySelected', title: '巡视对象选择', description: '返回真实实体事实，清除时 entity 为 null' },
        { name: 'patrolState', title: '共享巡视状态', description: '共享运行时采样后的只读状态' },
        { name: 'viewChange', title: '巡视视角变化', description: '相机所有者、模式和实体变化' },
        { name: 'patrolStart', title: '巡检开始', description: '设备开始沿路线巡检' },
        { name: 'patrolPause', title: '巡检暂停', description: '设备巡检已暂停' },
        { name: 'patrolResume', title: '巡检继续', description: '设备巡检已继续' },
        { name: 'patrolStop', title: '巡检停止', description: '设备巡检已停止' },
        { name: 'inspectionStart', title: '开始检测', description: '设备到达关键点并开始检测' },
        { name: 'inspectionComplete', title: '检测完成', description: '关键点检测已完成' },
        { name: 'videoOpen', title: '视频打开', description: '请求打开巡检视频浮窗' },
        { name: 'videoClose', title: '视频关闭', description: '请求关闭巡检视频浮窗' }
    ];
