import type { SceneTimeOption } from './model';

export const option = {
    heading: '场景时间控制', themePreset: 'industrial-dark', density: 'standard', sceneRef: '', trackerRef: '', timeScope: '', timeZone: 'Asia/Shanghai',
    runtimeMode: 'generic', presentation: 'standard', timeOrigin: '', productionRef: '', currentSeconds: null, currentDomain: null,
    dataMode: 'pending', dataset: null, updatedAt: '', staleAfterSeconds: 0, currentValue: null, isPlaying: false
} satisfies SceneTimeOption;
export const attr = { x: 50, y: 50, w: 480, h: 340, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
