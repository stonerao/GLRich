export const option = {
    "dataset": [] as string[],
    "autoplay": true,
    "interval": 5000,
    "slidesPerview": 1,
    "direction": "horizontal",
    "draggable": true,
    "centeredSlides": false,
    "effect": "slide",
    "showDots": true,
    "dotType": "dot",
    "dotPlacement": "bottom",
    "showArrow": false,
    "fit": "contain"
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
