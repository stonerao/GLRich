export const option = {
    "dataset": "",
    "borderRadius": 10
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 1200,
    "h": 800,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
