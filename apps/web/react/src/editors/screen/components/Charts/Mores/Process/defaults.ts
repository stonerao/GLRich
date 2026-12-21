export const option = {
    "dataset": 36,
    "type": "dashboard",
    "processing": true,
    "color": "#4992FFFF",
    "railColor": "#3e3e3f",
    "unit": "%",
    "indicatorTextSize": 34,
    "indicatorPlacement": "outside",
    "indicatorTextColor": "#FFFFFFFF",
    "offsetDegree": 0
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 500,
    "h": 500,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
