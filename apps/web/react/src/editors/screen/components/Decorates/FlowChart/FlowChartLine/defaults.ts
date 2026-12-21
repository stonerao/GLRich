export const option = {
    "endWidth": 15,
    "lineWidth": 2,
    "lineNum": 2,
    "lineNumUp": 2,
    "backgroundCol": "#303a4c",
    "animateCol": "#3788ea"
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
