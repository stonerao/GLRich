import type { DataRecord } from '@w3d/screen-core';
import dataJson from './data.json';
export const option: DataRecord = { dataset: dataJson };
export const attr = { x: 50, y: 50, w: 800, h: 800, offsetX: 0, offsetY: 0, zIndex: -1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: { ...attr } });
