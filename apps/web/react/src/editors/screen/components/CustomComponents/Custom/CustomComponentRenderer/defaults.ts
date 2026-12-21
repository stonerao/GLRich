import type { DataRecord } from '@w3d/screen-core';
export const option: DataRecord = { componentId: '', componentName: '', template: '<div class="glrich-custom-root"></div>', script: '', style: '', dataset: {}, manifest: { dataSchema: [], visualChannels: [], events: [], exposedProperties: [] }, backgroundColor: 'transparent', borderWidth: 0, borderColor: '#ffffff', borderRadius: 0, paddingX: 0, paddingY: 0 };
export const attr = { x: 50, y: 50, w: 240, h: 140, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
