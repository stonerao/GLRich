export const option = {
    "dataset": "uim:apple",
    "color": "#03A9F4",
    "size": 64,
    "rotate": 0
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 64,
    "h": 64,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
