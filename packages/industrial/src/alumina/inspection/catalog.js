import { entities, inspectionRoute } from '../entities.js';

const target = entities[1];
const observations = { 1: { entityId: target.id, name: target.name, position: target.position, processId: target.processId } };

export const inspectionRoutes = [
    { id: 'demo-air', name: '示例空中环路', type: 'drone', points: inspectionRoute.map(([x, , z]) => [x, 10, z]), observations },
    { id: 'demo-ground', name: '示例地面环路', type: 'robot', points: inspectionRoute, observations }
];

export const inspectors = inspectionRoutes.map(route => ({
    id: route.type + '-1', type: route.type, name: '示例巡视器 ' + route.type, owner: '演示组',
    routeId: route.id, home: route.points[0], speed: 2, verticalSpeed: 1, color: '#a9c9ff', code: route.id
}));

export const isInspector = (item) => item?.type === 'drone' || item?.type === 'robot';
