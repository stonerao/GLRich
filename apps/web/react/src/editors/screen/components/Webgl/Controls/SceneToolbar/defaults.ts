export const option = {
    "heading": "场景操作栏",
    "themePreset": "industrial-dark",
    "density": "standard",
    "presentation": "standard",
    "panelSide": "left",
    "cockpitPages": [],
    "footerText": "",
    "sceneRef": "",
    "controlMode": "overview",
    "featureRef": "",
    "runtimeMode": "generic",
    "variant": "controls",
    "workspaceBindings": [],
    "defaultWorkspace": "operations",
    "dashboardDays": 30,
    "process": "",
    "feature": "",
    "productionRef": "",
    "syncRoute": true,
    "cameraPresetRefs": {
        "overview": "",
        "detail": ""
    },
    "patrolRef": "",
    "trackerRef": "",
    "currentSeconds": null,
    "currentDomain": null,
    "currentEntity": null,
    "isPlaying": false,
    "interactionScope": "",
    "filterScope": "",
    "dataMode": "bound",
    "followSelection": false,
    "selectionFields": {
        "entity": "entity",
        "feature": "sceneFeature",
        "sceneEntity": "sceneEntity"
    }
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 320,
    "h": 320,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export function createDefaults() { return { option: structuredClone(option), attr: structuredClone(attr) }; }
