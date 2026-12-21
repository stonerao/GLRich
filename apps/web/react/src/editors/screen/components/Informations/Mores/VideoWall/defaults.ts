export const option = {
    "linkScene": false,
    "sceneRef": "",
    "sourceMode": "dataset",
    "heading": "视频监控",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "pending",
    "dataset": null,
    "fields": {
        "entity": "entity",
        "parent": "parent",
        "name": "name",
        "status": "status",
        "time": "time",
        "eventId": "eventId",
        "message": "message",
        "channel": "channel",
        "url": "url",
        "protocol": "protocol",
        "poster": "poster",
        "auth": "auth",
        "resource": "resourceId",
        "sceneFeature": "sceneFeature",
        "sceneEntity": "sceneEntity"
    },
    "statusRules": [
        {
            "value": "running",
            "label": "运行",
            "tone": "normal"
        },
        {
            "value": "idle",
            "label": "空闲",
            "tone": "normal"
        },
        {
            "value": "maintenance",
            "label": "检修",
            "tone": "warning"
        },
        {
            "value": "alarm",
            "label": "告警",
            "tone": "danger"
        },
        {
            "value": "offline",
            "label": "离线",
            "tone": "offline"
        }
    ],
    "layout": "quad",
    "maxConcurrent": 4,
    "editorAutoPlay": false,
    "followSelection": true,
    "slots": [],
    "currentChannel": null,
    "playback": {
        "url": "",
        "protocol": "file",
        "live": false,
        "autoplay": true,
        "muted": true,
        "loop": false,
        "controls": false,
        "fit": "contain",
        "poster": "",
        "authMode": "none",
        "authToken": "",
        "username": "",
        "password": "",
        "customHeaders": [],
        "withCredentials": false,
        "autoReconnect": true,
        "reconnectInterval": 3000,
        "reconnectMaxCount": 3,
        "connectTimeout": 15000
    },
    "interactionScope": "",
    "updatedAt": "",
    "staleAfterSeconds": 0,
    "timeZone": "Asia/Shanghai"
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 800,
    "h": 520,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
