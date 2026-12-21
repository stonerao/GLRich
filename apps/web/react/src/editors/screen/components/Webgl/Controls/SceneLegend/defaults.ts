export const option = { heading: '场景图例', themePreset: 'industrial-dark', density: 'standard', targetKind: 'scene', sceneRef: '' };
export const attr = { x: 50, y: 50, w: 360, h: 360, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
