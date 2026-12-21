import type { DataRecord } from '@w3d/screen-core';
import dataJson from './data.json';
export const option: DataRecord = { dataset: dataJson, maxRows: 20, dataBindings: [] };
export const attr = { x: 50, y: 50, w: 500, h: 300, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
