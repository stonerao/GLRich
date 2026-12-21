import type { ProductionOption } from '../../../../industrial/production/model';

export const option = { heading: '生产演示控制', themePreset: 'industrial-dark', density: 'standard', dataMode: 'pending', sceneRef: '', featureRef: '', showBranches: true, showCargo: true, showDetails: true, currentTime: null, currentStage: null, isPlaying: false } satisfies ProductionOption;
export const attr = { x: 50, y: 50, w: 580, h: 640, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
