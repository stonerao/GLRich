import type { DataRecord } from '@w3d/screen-core';
import { planFields } from '../../../../plan/model';
import { defaultStatusRules } from '../../../../monitor/status';
export const option: DataRecord = {
    mode: 'view', heading: '楼层平面', themePreset: 'industrial-dark', density: 'standard',
    dataMode: 'pending', dataset: null, fields: structuredClone(planFields), statusRules: structuredClone(defaultStatusRules),
    floors: [], activeFloor: '', sceneRef: '', featureRef: '', coordinateMode: 'plan', linkScene: true,
    showLabels: true, autoFocus: false, currentEntity: null, interactionScope: '', updatedAt: '', staleAfterSeconds: 0, timeZone: 'Asia/Shanghai'
};
export const attr = { x: 50, y: 50, w: 640, h: 480, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
