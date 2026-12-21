export const option = {
    heading: '三维实时画面', themePreset: 'industrial-dark', density: 'standard', dataMode: 'pending',
    sceneRef: '', viewRef: '', showSourcePicker: true, showStatus: true, currentSubject: null, hasFrame: false
};
export const attr = { x: 50, y: 50, w: 480, h: 360, offsetX: 0, offsetY: 0, zIndex: 1 };
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
