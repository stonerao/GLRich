import type { SceneControlOption } from '../../../../w3d/controls/ui/model';

export const option = { heading: '场景图层控制', themePreset: 'industrial-dark', density: 'standard', sceneRef: '' } satisfies SceneControlOption;
export const attr = { x: 50, y: 50, w: 320, h: 420, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
