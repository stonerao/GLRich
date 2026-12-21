export const option = {
    "filterScope": "",
    "filterLabel": "",
    "dataMode": "bound",
    "filterField": "entity",
    "filterOptionsFromPage": false,
    "fields": {
        "entity": "",
        "time": ""
    },
    "filterFields": {},
    "timeZone": "Asia/Shanghai",
    "updatedAt": "",
    "componentInteractEventKey": "data",
    "selectValue": "",
    "dataset": [
        {
            "label": "选项1",
            "value": "1"
        },
        {
            "label": "选项2",
            "value": "2"
        },
        {
            "label": "选项3",
            "value": "3"
        }
    ],
    "showAll": true,
    "allLabel": "全部",
    "filterable": false,
    "remote": false,
    "multiple": false,
    "required": false,
    "pagination": true,
    "pageSize": 20,
    "style": "default",
    "textColor": "rgba(20,115,220,0.8)",
    "fontSize": 12,
    "fontWeight": "400",
    "textAlign": "center",
    "bgColor": "rgba(0,0,0,0)",
    "bgImage": "",
    "borderColor": "#1473dc",
    "borderWidth": 1,
    "enabled": true
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 260,
    "h": 32,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
