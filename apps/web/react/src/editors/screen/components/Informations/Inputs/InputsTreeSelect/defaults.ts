export const option = {
    "componentInteractEventKey": "data",
    "selectValue": null,
    "dataset": [
        {
            "id": "1",
            "label": "一级节点1",
            "children": [
                {
                    "id": "1-1",
                    "label": "二级节点1-1"
                },
                {
                    "id": "1-2",
                    "label": "二级节点1-2"
                }
            ]
        },
        {
            "id": "2",
            "label": "一级节点2",
            "children": [
                {
                    "id": "2-1",
                    "label": "二级节点2-1"
                },
                {
                    "id": "2-2",
                    "label": "二级节点2-2"
                }
            ]
        }
    ],
    "fieldMapping": {
        "id": "id",
        "label": "label",
        "parentId": "parentId"
    },
    "showAll": true,
    "allLabel": "全部",
    "filterable": true,
    "multiple": false,
    "clearable": true,
    "cascade": false,
    "leafOnly": false,
    "showPath": false,
    "pathSeparator": " / ",
    "defaultExpandAll": false,
    "defaultExpandedLevel": 1,
    "enabled": true,
    "textColor": "rgba(255,255,255,0.85)",
    "fontSize": 14,
    "fontWeight": "400",
    "bgColor": "rgba(0,0,0,0)",
    "borderColor": "rgba(255,255,255,0.24)",
    "borderWidth": 1,
    "borderRadius": 4
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 260,
    "h": 34,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
