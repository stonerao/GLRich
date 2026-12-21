export const option = {
    "borderType": "border01",
    "dur": 3,
    "colors": [
        "#4fd2dd",
        "#235fa7"
    ],
    "backgroundColor": "#00000000",
    "reverse": false,
    "borderTitle": "边框标题",
    "borderTitleWidth": 250,
    "borderTitleHeight": 32,
    "borderTitleSize": 18,
    "borderTitleColor": "#fff"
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
