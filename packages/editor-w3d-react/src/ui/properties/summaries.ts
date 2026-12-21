import { asRecord, type W3DComponent } from '../../core/index.js';
import { propertyNumberValue } from './schema.js';

export type PropertySummaryAction = 'panel:camerapoints' | 'panel:pointtypemarker' | 'panel:trajectorymove';
export interface PropertySummary {
    key: string;
    title: string;
    description: string;
    action: PropertySummaryAction;
    actionText: string;
    metrics: { label: string; value: string }[];
}
const length = (value: unknown) => Array.isArray(value) ? value.length : 0;
const size = (value: unknown) => Object.keys(asRecord(value)).length;
function positionSummary(value: unknown): string {
    const raw = asRecord(value);
    return ['x', 'y', 'z'].map((key, index) => Math.round(propertyNumberValue(Array.isArray(value) ? value[index] : raw[key]) * 10000) / 10000).join(', ');
}
export function propertySummaries(component: W3DComponent): PropertySummary[] {
    const { type, config } = component;
    if (type === 'CameraPointManager') return [{
        key: 'camera-point-manager', title: '摄像头点位配置', description: '点位、样式、事件和视频弹窗通过专用面板维护。', action: 'panel:camerapoints', actionText: '点位管理',
        metrics: [
            { label: '点位数', value: `${length(config.points)} 个` },
            { label: '样式数', value: `${size(config.typeStyles) || length(config.types)} 个` },
            { label: '启用事件', value: `${Object.values(config.eventConfig && typeof config.eventConfig === 'object' ? config.eventConfig : {}).filter(value => asRecord(value).enabled === true).length} 个` },
            { label: '弹窗预设', value: String(asRecord(config.videoModalStyle).preset || '默认') }
        ]
    }];
    if (type === 'PointTypeMarkerManager') return [{
        key: 'point-type-marker-manager', title: '多类型点位配置', description: '类型、点位、映射和状态样式通过点位类型管理维护。', action: 'panel:pointtypemarker', actionText: '类型管理',
        metrics: [
            { label: '类型数', value: `${length(config.types)} 个` },
            { label: '点位数', value: `${length(config.points)} 个` },
            { label: '数据映射', value: asRecord(config.dataMapping).enabled === true ? '已启用' : '未启用' },
            { label: '状态样式', value: `${size(config.typeStateStyles)} 个类型` }
        ]
    }];
    if (['TrajectoryMove', 'InspectionPatrol'].includes(type)) {
        const points = Array.isArray(config.points) ? config.points : [];
        return [{
            key: 'trajectory-move', title: '轨迹路线配置', description: '路线点位通过轨迹编辑面板维护。', action: 'panel:trajectorymove', actionText: '编辑路线',
            metrics: [{ label: '点位数', value: `${points.length} 个` }, { label: '起点', value: points[0] ? positionSummary(points[0]) : '未配置' }, { label: '终点', value: points.length > 1 ? positionSummary(points[points.length - 1]) : '未配置' }]
        }];
    }
    return [];
}
