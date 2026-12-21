export const option = {
    "dateFormat": "yearMonthDayTime",
    "dateSeparator": "-",
    "customFormat": "YYYY-MM-DD HH:mm:ss",
    "showSeconds": true,
    "use24Hour": true,
    "timeSize": 24,
    "timeLineHeight": 50,
    "timeTextIndent": 2,
    "timeColor": "#E6F7FF",
    "fontWeight": "normal",
    "showShadow": true,
    "hShadow": 0,
    "vShadow": 0,
    "blurShadow": 8,
    "colorShadow": "#0075ff"
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 300,
    "h": 50,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
