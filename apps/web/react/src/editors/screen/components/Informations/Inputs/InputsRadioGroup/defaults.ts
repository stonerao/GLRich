export const option = {
    "componentInteractEventKey": "data",
    "selectMode": "radio",
    "defaultValue": "1",
    "selectedValue": "",
    "selectedLabel": "",
    "direction": "vertical",
    "mandatory": false,
    "shapeType": "circle",
    "themeColor": "#2e8ae5",
    "fontSize": 14,
    "fontWeight": "normal",
    "textAlign": "left",
    "backgroundColor": "rgba(0, 0, 0, 0)",
    "backgroundImage": "",
    "borderColor": "#5e6975",
    "borderWidth": 0,
    "activeColor": "#2e8ae5",
    "optionBgColor": "rgba(46, 138, 229, 0.1)",
    "buttonBorderColor": "#2e8ae5",
    "optionTextColor": "#2e8ae5",
    "iconSize": 24,
    "dataset": [
        {
            "label": "content-1",
            "value": "1"
        },
        {
            "label": "content-2",
            "value": "2"
        },
        {
            "label": "content-3",
            "value": "3"
        }
    ]
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 140,
    "h": 160,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
