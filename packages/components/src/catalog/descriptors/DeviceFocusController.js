export const createDefaultConfig = () => ({
    animationDuration: 1500,
    cameraDistance: 5,
    highlightColor: 0xff0000,
    colorTransitionDuration: 800,
    autoHideOtherFloors: true,
    floorMap: {}
});

export function createMetadata() {
    return {
        displayName: '设备聚焦控制器',
        description: '需要真实 Three.Object3D、相机和带 target/update 的控制器。修改相机和楼层可见性，高亮使用自有材质副本；恢复不覆盖外部后来替换的材质。默认 easing 是 Quadratic.Out 函数，不写入纯 JSON 默认值；动画 Promise 需持续更新循环，生命周期取消时以 AbortError 拒绝。销毁会还原仍归本组件管理的材质，但不等同相机和楼层 resetView。',
        icon: '🎯', category: 'controls', defaultConfig: createDefaultConfig(),
        methods: [
            { name: 'focusDevice', description: 'options 主要覆盖相机距离/时长/缓动和楼层隐藏；高亮颜色读取组件配置', params: [{ name: 'deviceObject', type: 'object', required: true }, { name: 'options', type: 'object' }] },
            { name: 'resetView', params: [] },
            { name: 'saveInitialCameraState', description: '以当前相机和控制器目标作为后续恢复位置', params: [] },
            { name: 'initializeFloors', params: [] },
            { name: 'getDeviceFloor', description: 'userData.floor 应为数字，与 floorMap 数值索引匹配', params: [{ name: 'deviceObject', type: 'object', required: true }] },
            { name: 'getDeviceCenter', params: [{ name: 'deviceObject', type: 'object', required: true }] },
            { name: 'restoreFloorVisibility', params: [] }
        ],
        eventDefinitions: [{ name: 'focusComplete' }, { name: 'resetComplete' }]
    };
}
