export const option = {
    "dataset": "",
    "videoType": "file",
    "loop": true,
    "muted": true,
    "autoplay": true,
    "controls": false,
    "fit": "contain",
    "borderRadius": 10
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 500,
    "h": 300,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
