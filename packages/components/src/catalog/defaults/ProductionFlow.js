export const defaultConfig = {
    enabled: true,
    autoEnter: false,
    factoryModelRef: '',
    vehicleModelRef: '',
    renderLayer: 0,
    viewMode: 'overview',
    loopOverview: true,
    respectReducedMotion: true,
    fontFamily: 'Microsoft YaHei',
    nodeBindings: [],
    branches: { mother: true, seed: true, redmud: true, utility: false },
    display: { cargo: true, arrows: true, names: true },
    camera: {
        fov: 45, near: 2, exposureFactor: 0.82,
        opening: { position: [-100, 150, -100], target: [50, 5, 50] },
        closing: { position: [200, 150, 200], target: [50, 5, 50] },
        productShots: {
            input: { position: [120, 50, 100], target: [65, 5, 65] },
            process: { position: [100, 50, 100], target: [65, 5, 65] },
            output: { position: [100, 50, 120], target: [65, 5, 65] }
        }
    },
    dispatch: {
        vehicleNode: 'vehicle', roadRef: 'demo-ground', loadingZ: 0, groundY: 0,
        waypointIndices: [1, 2], radius: 6, period: 30, phaseOffset: 19, loadSeconds: 6, travelSeconds: 20
    }
};

export const methodDefinitions = [
    { name: 'enter', title: '进入生产演示', description: '激活当前组件并保存相机，暂停运行时钟' },
    { name: 'exit', title: '退出生产演示', description: '恢复运行时钟及进入前相机' },
    { name: 'play', title: '播放生产演示' },
    { name: 'pause', title: '暂停生产演示' },
    { name: 'seek', title: '跳转时间', params: [{ name: 'seconds', type: 'number', required: true }] },
    { name: 'selectStage', title: '选择章节', params: [{ name: 'index', type: 'number', required: true }] },
    { name: 'stepStage', title: '上一章或下一章', params: [{ name: 'direction', type: 'number', required: true }] },
    { name: 'setMode', title: '切换总览与讲解', params: [{ name: 'mode', type: 'string', required: true }] },
    { name: 'setBranch', title: '显示生产支路', params: [{ name: 'id', type: 'string', required: true }, { name: 'enabled', type: 'boolean', required: true }] },
    { name: 'setDisplay', title: '设置显示内容', params: [{ name: 'key', type: 'string', required: true }, { name: 'enabled', type: 'boolean', required: true }] },
    { name: 'selectCargo', title: '选择线路或物料', params: [{ name: 'linkId', type: 'string', required: true }, { name: 'slot', type: 'number' }] },
    { name: 'followCargo', title: '跟随当前物料' },
    { name: 'exitFollow', title: '退出物料跟随' },
    { name: 'clearSelection', title: '取消选择' },
    { name: 'setDetailsExpanded', title: '设置说明面板展开状态', params: [{ name: 'expanded', type: 'boolean', required: true }] },
    { name: 'getStatus', title: '读取演示状态' },
    { name: 'getCatalog', title: '读取工艺图、章节与物料' },
    { name: 'reload', title: '重新绑定模型与业务配置' }
];

export const eventDefinitions = [
    { name: 'ready', title: '模型及业务配置就绪' },
    { name: 'stateChanged', title: '演示状态更新' },
    { name: 'stageChange', title: '章节变化' },
    { name: 'branchChange', title: '支路变化' },
    { name: 'cargoSelected', title: '物料或线路选中' },
    { name: 'playbackChange', title: '播放状态变化' },
    { name: 'finished', title: '讲解结束' },
    { name: 'error', title: '资源、配置或命令失败' }
];

export function createDefaultConfig() { return JSON.parse(JSON.stringify(defaultConfig)); }
