export const option = {
    "heading": "全厂摄像头",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "pending",
    "sceneRef": "",
    "wallRef": "",
    "interactionScope": "",
    "mode": "all",
    "nearbyEntityRef": "",
    "pageSize": 12,
    "tourIntervalSeconds": 15,
    "showActions": true,
    "currentCamera": null
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 420,
    "h": 680,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
