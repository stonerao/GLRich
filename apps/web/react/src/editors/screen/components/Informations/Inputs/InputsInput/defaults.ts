export const option = {
    "componentInteractEventKey": "data",
    "inputValue": "0",
    "dataset": ""
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 260,
    "h": 32,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
