export const option = {
    "heading": "任务工作台",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "pending",
    "sceneRef": "",
    "interactionScope": "",
    "origin": "operations",
    "followSelection": true,
    "allowedActionRefs": [
        "task.create",
        "task.advance",
        "task.return"
    ],
    "currentTask": null,
    "currentEntity": null
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 900,
    "h": 640,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
