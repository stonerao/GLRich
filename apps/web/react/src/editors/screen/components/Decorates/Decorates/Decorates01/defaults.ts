export const option = {
    "colors": [
        "#3faacb",
        "#fff"
    ],
    "dur": 3,
    "lineHeight": 2,
    "endWidth": 5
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
