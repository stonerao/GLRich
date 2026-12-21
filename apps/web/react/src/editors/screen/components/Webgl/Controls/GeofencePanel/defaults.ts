import type { DataRecord } from '@w3d/screen-core';
import { defaultStatusRules } from '../../../../monitor/status';
import { fenceFields } from '../../../../geofence/model';
export const option: DataRecord = {
    heading: '电子围栏', themePreset: 'industrial-dark', density: 'standard', dataMode: 'pending', dataset: null,
    fields: structuredClone(fenceFields), statusRules: structuredClone(defaultStatusRules), eventSource: 'positions', sceneRef: '', timeScope: '', interactionScope: '', currentFence: null, currentEvent: '', pageSize: 30,
    updatedAt: '', staleAfterSeconds: 0, timeZone: 'Asia/Shanghai'
};
export const attr = { x: 50, y: 50, w: 800, h: 520, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
