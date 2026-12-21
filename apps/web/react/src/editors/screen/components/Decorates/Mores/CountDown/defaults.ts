export const option = {
    "dataset": 600,
    "useEndDate": false,
    "endDate": Date.now(),
    "style": "时分秒",
    "showDay": false,
    "flipperBgColor": "#16293E",
    "flipperTextColor": "#4A9EF8FF",
    "flipperWidth": 30,
    "flipperHeight": 50,
    "flipperRadius": 5,
    "flipperGap": 10,
    "flipperType": "down",
    "flipperSpeed": 450
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 500,
    "h": 100,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: { ...structuredClone(option), endDate: Date.now() }, attr: structuredClone(attr) });
