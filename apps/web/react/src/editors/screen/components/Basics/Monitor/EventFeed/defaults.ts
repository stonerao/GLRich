export const option = {
    "selectionMode": "entities",
    "qualityFields": [],
    "heading": "实时事件",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "sample",
    "dataset": {
        "source": [
            {
                "entity": "sample-device-1",
                "parent": "sample-line-1",
                "name": "一线设备 01",
                "status": "alarm",
                "time": "2026-10-22T00:30:00.000Z",
                "eventId": "sample-event-1",
                "message": "温度阈值告警，等待查看"
            },
            {
                "entity": "sample-device-2",
                "parent": "sample-line-1",
                "name": "一线设备 02",
                "status": "running",
                "time": "2026-10-22T00:29:00.000Z",
                "eventId": "sample-event-2",
                "message": "设备状态更新"
            },
            {
                "entity": "sample-device-3",
                "parent": "sample-line-1",
                "name": "一线设备 03",
                "status": "running",
                "time": "2026-10-22T00:28:00.000Z",
                "eventId": "sample-event-3",
                "message": "设备状态更新"
            },
            {
                "entity": "sample-device-4",
                "parent": "sample-line-1",
                "name": "一线设备 04",
                "status": "maintenance",
                "time": "2026-10-22T00:27:00.000Z",
                "eventId": "sample-event-4",
                "message": "检修任务开始"
            },
            {
                "entity": "sample-device-5",
                "parent": "sample-line-1",
                "name": "一线设备 05",
                "status": "alarm",
                "time": "2026-10-22T00:26:00.000Z",
                "eventId": "sample-event-5",
                "message": "温度阈值告警，等待查看"
            },
            {
                "entity": "sample-device-6",
                "parent": "sample-line-1",
                "name": "一线设备 06",
                "status": "running",
                "time": "2026-10-22T00:25:00.000Z",
                "eventId": "sample-event-6",
                "message": "设备状态更新"
            },
            {
                "entity": "sample-device-7",
                "parent": "sample-line-1",
                "name": "一线设备 07",
                "status": "maintenance",
                "time": "2026-10-22T00:24:00.000Z",
                "eventId": "sample-event-7",
                "message": "检修任务开始"
            },
            {
                "entity": "sample-device-8",
                "parent": "sample-line-1",
                "name": "一线设备 08",
                "status": "running",
                "time": "2026-10-22T00:23:00.000Z",
                "eventId": "sample-event-8",
                "message": "设备状态更新"
            },
            {
                "entity": "sample-device-9",
                "parent": "sample-line-2",
                "name": "二线设备 01",
                "status": "alarm",
                "time": "2026-10-22T00:22:00.000Z",
                "eventId": "sample-event-9",
                "message": "温度阈值告警，等待查看"
            },
            {
                "entity": "sample-device-10",
                "parent": "sample-line-2",
                "name": "二线设备 02",
                "status": "maintenance",
                "time": "2026-10-22T00:21:00.000Z",
                "eventId": "sample-event-10",
                "message": "检修任务开始"
            },
            {
                "entity": "sample-device-11",
                "parent": "sample-line-2",
                "name": "二线设备 03",
                "status": "running",
                "time": "2026-10-22T00:20:00.000Z",
                "eventId": "sample-event-11",
                "message": "设备状态更新"
            },
            {
                "entity": "sample-device-12",
                "parent": "sample-line-2",
                "name": "二线设备 04",
                "status": "running",
                "time": "2026-10-22T00:19:00.000Z",
                "eventId": "sample-event-12",
                "message": "设备状态更新"
            }
        ]
    },
    "fields": {
        "entity": "entity",
        "parent": "parent",
        "name": "name",
        "status": "status",
        "time": "time",
        "eventId": "eventId",
        "message": "message"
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
    "interactionScope": "",
    "updatedAt": "",
    "staleAfterSeconds": 300,
    "timeZone": "Asia/Shanghai",
    "maxRecords": 1000,
    "filterScope": "",
    "filterFields": {
        "entity": "entity",
        "category": "category",
        "label": "name",
        "time": "time",
        "record": "eventId"
    },
    "timeScope": "",
    "timeFilter": "none"
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 480,
    "h": 480,
    "zIndex": 1,
    "offsetX": 0,
    "offsetY": 0
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
