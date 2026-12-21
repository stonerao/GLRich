export const option = {
    "componentInteractEventKey": "data",
    "tabLabel": "选项1",
    "tabType": "segment",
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
    ]
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 460,
    "h": 32,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
