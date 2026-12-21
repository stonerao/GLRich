export const option = {
    "border": 6,
    "bgColor": "#84a5e9",
    "borderColor": "#84a5e9"
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 150,
    "h": 150,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
