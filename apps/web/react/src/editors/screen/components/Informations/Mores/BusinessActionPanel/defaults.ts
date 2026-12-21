export const option = {
    "heading": "异常与巡视",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "pending",
    "sceneRef": "",
    "interactionScope": "",
    "origin": "operations",
    "followSelection": true,
    "allowedActionRefs": [
        "alarm.acknowledge",
        "alarm.process",
        "alarm.recover",
        "alarm.complete",
        "observation.create"
    ],
    "currentTask": null,
    "currentEntity": null
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 600,
    "h": 640,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
