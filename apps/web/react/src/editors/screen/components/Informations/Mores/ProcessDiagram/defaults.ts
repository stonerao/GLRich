import type { DataRecord } from '@w3d/screen-core';
import { monitorFields } from '../../../../monitor/samples';
import { defaultStatusRules } from '../../../../monitor/status';
import { emptyProcessGraph } from '../../../../process/model';

export const option: DataRecord = {
    heading: '工艺流程', themePreset: 'industrial-dark', density: 'standard',
    dataMode: 'pending', dataset: null, fields: structuredClone(monitorFields), statusRules: structuredClone(defaultStatusRules),
    graph: emptyProcessGraph(), sceneRef: '', currentNode: null, currentEdge: null, showPortLabels: true,
    interactionScope: '', updatedAt: '', staleAfterSeconds: 120, timeZone: 'Asia/Shanghai'
};
export const attr = { x: 50, y: 50, w: 900, h: 560, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
