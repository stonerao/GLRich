import { entities, inspectionRoute } from '../entities.js';
import { inspectors } from '../inspection/catalog.js';

export const routes = [{
    id: 'demo-loop', name: '示例环路', from: 'A', to: 'B', material: '示例物料', points: inspectionRoute
}];
export const vehicles = Array.from({ length: 3 }, (_, index) => ({
    id: 'vehicle-' + (index + 1), type: 'vehicle', name: '示例车辆 ' + (index + 1),
    routeId: routes[0].id, owner: '演示组', driver: '', capacity: 10,
    offset: index * 10, speed: 2, color: '#73b7cf'
}));

export const restrictedZone = { name: '示例区域', minX: 10, maxX: 20, minZ: 0, maxZ: 10 };
export const personnel = [{
    id: 'person-1', type: 'person', name: '演示角色', owner: '演示组', role: '模拟巡视',
    area: '示例区域', points: inspectionRoute, offset: 0, speed: 1, offline: false,
    restrictedAccess: false, color: '#6bc9c5'
}];

export const devices = entities.map((entity, index) => ({
    ...entity, id: 'device-' + entity.id, entityId: entity.id, type: 'device',
    code: 'DEMO-' + (index + 1), granularity: '示例测点', operation: '运行', offline: false, color: '#79cda8'
}));

export const operationObjects = [...vehicles, ...personnel, ...devices, ...inspectors];
export const typeLabels = { vehicle: '车辆', person: '人员', device: '设备 / 装置组', drone: '无人机', robot: '巡视机器人' };
