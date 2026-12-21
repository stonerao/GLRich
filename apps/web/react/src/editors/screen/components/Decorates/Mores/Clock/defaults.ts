export const option = {
    "border": 6,
    "color": "#ffffff",
    "bgColor": "#84a5e9",
    "borderColor": "#ffffff"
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
