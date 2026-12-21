import { GEO_FIT_METHODS } from '../../traffic/TrafficRoadsideDeviceManager/constants.js';
import { createIndustrialTrackingConfig } from '../../tracking/RealtimeEntityTracker/industrial/config.js';

export const catalogDefaultConfig = {
        industrial: createIndustrialTrackingConfig(),
        source: {
            initialData: []
        },
        model: {
            url: '',
            fitSize: 1.8,
            scale: 1,
            rotation: [0, 0, 0],
            offset: [0, 0, 0],
            tintByEntity: false
        },
        animation: {
            enabled: true,
            duration: 900,
            easing: 'smoothstep'
        },
        coordinateSystem: {
            mode: 'auto',
            originLngLatAlt: [0, 0, 0],
            fitMethod: GEO_FIT_METHODS.NONE,
            controlPoints: []
        },
        orientation: {
            angleUnit: 'deg',
            forwardAxis: 'z+'
        },
        entityTypes: {
            drone: {
                color: '#38bdf8',
                scale: 1,
                forwardAxis: 'z+'
            },
            agv: {
                color: '#f59e0b',
                scale: 1,
                forwardAxis: 'z+'
            },
            vehicle: {
                color: '#22c55e',
                scale: 1,
                forwardAxis: 'z+'
            }
        },
        label: {
            enabled: true,
            template: '{name}\\n{status}',
            offset: [0, 2.1, 0],
            size: 1,
            style: {
                fontSize: 28,
                paddingX: 16,
                paddingY: 8,
                color: '#ffffff',
                backgroundColor: 'rgba(15, 23, 42, 0.78)',
                borderColor: 'rgba(148, 163, 184, 0.35)',
                borderWidth: 2
            }
        },
        info: {
            enabled: true,
            template: '{name}\\n状态：{status}\\n速度：{speed}\\n电量：{battery}%',
            offset: [0, 3.4, 0],
            size: 1,
            style: {
                fontSize: 26,
                paddingX: 18,
                paddingY: 10,
                color: '#ffffff',
                backgroundColor: 'rgba(2, 6, 23, 0.9)',
                borderColor: 'rgba(56, 189, 248, 0.65)',
                borderWidth: 2
            }
        },
        interaction: {
            clickable: true,
            hoverable: true
        },
        follow: {
            enabled: false,
            entityId: '',
            mode: 'chase',
            offset: [0, 12, 28],
            smooth: 0.14
        },
        stale: {
            timeout: 5000,
            hideOnTimeout: false
        },
        maxEntities: 500
    };
