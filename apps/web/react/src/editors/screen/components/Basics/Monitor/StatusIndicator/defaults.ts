export const option = {
    "requireEntitySelection": false,
    "timeField": "time",
    "qualityFields": [],
    "timeZone": "Asia/Shanghai",
    "staleAfterSeconds": 0,
    "filterScope": "",
    "filterFields": {
        "entity": "entity",
        "category": "category",
        "status": "status",
        "time": "time"
    },
    "heading": "设备状态",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "sample",
    "dataset": {
        "source": [
            {
                "entity": "sample-device-1",
                "name": "一号设备",
                "status": "running",
                "updatedAt": "2026-10-22T08:00:00+08:00"
            }
        ]
    },
    "entityField": "entity",
    "labelField": "name",
    "statusField": "status",
    "updatedAtField": "updatedAt",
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
    "interactionScope": ""
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 280,
    "h": 160,
    "zIndex": 1,
    "offsetX": 0,
    "offsetY": 0
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
