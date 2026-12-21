export const option = {
    "componentInteractEventKey": "data",
    "pageValue": 1,
    "sizeValue": [
        2,
        4,
        8,
        10,
        20
    ],
    "pageSize": 4,
    "dataset": 10
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 395,
    "h": 32,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
