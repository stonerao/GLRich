export const option = {
    "colors": [
        "#1DC1F533",
        "#1DC1F5FF"
    ],
    "dataset": "我是标题",
    "textColor": "#fff",
    "textSize": 32
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 500,
    "h": 70,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
