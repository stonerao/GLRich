export const option = {
    "componentInteractEventKey": "change",
    "activeComponentId": "",
    "buttonComponentIds": [],
    "buttonMappings": [],
    "autoPlay": false,
    "autoPlayInterval": 5000
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 100,
    "h": 40,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option) } }; }
