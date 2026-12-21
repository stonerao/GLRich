export const option = {
    "color_type": 1,
    "o_color": "#0a7ae2",
    "i_color": "#119bfa",
    "line_class": "svg_ani_flow"
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 500,
    "h": 15,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
