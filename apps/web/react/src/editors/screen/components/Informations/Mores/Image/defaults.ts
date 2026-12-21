export const option = {
    "dataset": "",
    "fit": "contain",
    "borderRadius": 10,
    "eventPenetrate": false,
    "animation": {
        "type": "none",
        "blink": {
            "speed": 1000
        },
        "bounce": {
            "direction": "vertical",
            "startPosition": 0,
            "endPosition": 50,
            "duration": 1,
            "loop": true
        },
        "rotate": {
            "tiltAngle": 0,
            "direction": "clockwise",
            "duration": 1,
            "loop": true
        }
    }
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
