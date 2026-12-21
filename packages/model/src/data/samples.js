/** @type {Readonly<Record<string, {property?: string, method?: string, label: string, data: Array<any>}>>} */
export const COMPONENT_LIST_DATA_SAMPLES = Object.freeze({
    Heatmap: {
        property: 'data',
        label: '热力点位列表',
        data: [
            { id: 'heat_001', name: '东门', x: -6, y: 0, z: -3, value: 10, size: 1.2, height: 3 },
            { id: 'heat_002', name: '主广场', x: -2, y: 0, z: 1, value: 35, size: 1.8, height: 8 },
            { id: 'heat_003', name: '停车区', x: 4, y: 0, z: 3, value: 80, size: 3.2, height: 18 }
        ]
    },
    AreaBlock: {
        property: 'areas',
        label: '区域块列表',
        data: [
            {
                id: 'area_001',
                name: '能源分区',
                category: 'energy',
                points: [
                    { x: -12, y: 0, z: -8 },
                    { x: -2, y: 0, z: -8 },
                    { x: -1, y: 0, z: 3 },
                    { x: -13, y: 0, z: 2 }
                ]
            },
            {
                id: 'area_002',
                name: '交通分区',
                category: 'traffic',
                points: [
                    { x: 4, y: 0, z: -6 },
                    { x: 12, y: 0, z: -4 },
                    { x: 10, y: 0, z: 6 },
                    { x: 3, y: 0, z: 4 }
                ]
            }
        ]
    },
    MultiPathAnimation: {
        property: 'paths',
        label: '路径列表',
        data: [
            {
                id: 'path_001',
                name: '巡检路线 A',
                speed: 5,
                data: [
                    { x: -10, y: 0, z: -5 },
                    { x: -2, y: 0, z: 0 },
                    { x: 8, y: 0, z: 4 }
                ]
            },
            {
                id: 'path_002',
                name: '巡检路线 B',
                speed: 6.5,
                data: [
                    { x: -8, y: 0, z: 8 },
                    { x: 0, y: 0, z: 6 },
                    { x: 10, y: 0, z: 9 }
                ]
            }
        ]
    },
    Label3D: {
        property: 'labels',
        label: '标签列表',
        data: [
            {
                id: 'label_001',
                label: '1号楼',
                type: 'building',
                position: { x: -6, y: 4, z: 3 },
                config: { renderMode: 'sprite', size: 1.2, textColor: '#ffffff' }
            },
            {
                id: 'label_002',
                label: '监控点',
                type: 'camera',
                position: { x: 8, y: 3, z: -2 },
                config: { renderMode: 'plane', size: 1, textColor: '#22d3ee' }
            }
        ]
    },
    PointTypeMarkerManager: {
        property: 'points',
        label: '点位列表',
        data: [
            {
                id: 'point_001',
                name: '配电柜 A',
                typeId: 'power',
                position: { x: -4, y: 0, z: 6 },
                scale: 1,
                visible: true,
                data: { status: 'online', level: 'warning' }
            },
            {
                id: 'point_002',
                name: '摄像头 B',
                typeId: 'camera',
                position: { x: 6, y: 0, z: -3 },
                scale: 1.1,
                visible: true,
                data: { status: 'online', level: 'normal' }
            }
        ]
    },
    CameraPointManager: {
        property: 'points',
        label: '摄像头点位',
        data: [
            {
                id: 'camera_001',
                name: '东门摄像头-001',
                position: { x: -80, y: 4.2, z: -12 },
                type: 'camera',
                vendor: 'hikvision',
                status: 'online',
                videoUrl: '',
                videoFormat: 'mp4',
                video: {
                    url: '',
                    format: 'mp4',
                    title: '东门摄像头-001',
                    autoplay: true,
                    muted: false,
                    controls: true
                },
                visible: true
            }
        ]
    },
    TrafficRoadsideDeviceManager: {
        method: 'updateData',
        label: '路侧设备位置更新',
        data: [
            {
                id: 'device_001',
                name: '信号灯 A',
                x: -12,
                y: 0,
                z: 4
            },
            {
                id: 'device_002',
                name: '相机 B',
                x: 14,
                y: 0,
                z: -6
            }
        ]
    },
    MigrationLine: {
        property: 'lines',
        label: '迁移线列表',
        data: [
            {
                lineId: 'line_001',
                name: '迁移线 001',
                category: 'logistics',
                color: '#22c55e',
                speed: 1.15,
                points: [
                    { x: 18, y: 0, z: 0 },
                    { x: 23.4, y: 7, z: 6.8 },
                    { x: 24.25, y: 0, z: 14 }
                ]
            },
            {
                lineId: 'line_002',
                name: '迁移线 002',
                category: 'energy',
                color: '#3b82f6',
                speed: 1.5,
                points: [
                    { x: 17.12, y: 0, z: 5.56 },
                    { x: 19.8, y: 8, z: 13.4 },
                    { x: 18.74, y: 0, z: 20.81 }
                ]
            },
            {
                lineId: 'line_003',
                name: '迁移线 003',
                category: 'traffic',
                color: '#f97316',
                speed: 1.85,
                points: [
                    { x: 14.56, y: 0, z: 10.58 },
                    { x: 14.2, y: 6, z: 18.4 },
                    { x: 11.39, y: 0, z: 25.58 }
                ]
            }
        ]
    }
});
