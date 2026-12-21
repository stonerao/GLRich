export const option = {
    "outCircle": 15,
    "inCircle": 5,
    "outCircleColor": "#3f5261",
    "inCircleColor": "#fff",
    "outCircleWidth": 2
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 97,
    "h": 97,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
