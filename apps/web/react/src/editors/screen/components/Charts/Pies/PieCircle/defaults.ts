export const option = {
    "tooltip": {
        "show": true,
        "trigger": "item"
    },
    "legend": {
        "show": false
    },
    "dataset": 25,
    "precision": 2,
    "circleShape": {
        "startAngle": 90,
        "angleRange": 360,
        "style": "solid",
        "segmentCount": 40,
        "segmentGap": 2
    },
    "title": {
        "show": false,
        "text": "圆形进度条",
        "left": "50%",
        "top": "middle",
        "textAlign": "center",
        "textVerticalAlign": "middle",
        "textStyle": {
            "color": "#56B9F8",
            "fontSize": 30
        }
    },
    "centerLabel": {
        "show": true,
        "left": "center",
        "top": "middle",
        "textStyle": {
            "color": "#56B9F8",
            "fontSize": 30
        }
    },
    "series": [
        {
            "type": "pie",
            "radius": [
                "75%",
                "80%"
            ],
            "center": [
                "50%",
                "50%"
            ],
            "startAngle": 90,
            "hoverAnimation": true,
            "color": [
                "#00bcd44a",
                "transparent"
            ],
            "label": {
                "show": false
            },
            "data": [
                {
                    "value": [
                        25
                    ],
                    "itemStyle": {
                        "color": "#03a9f4",
                        "shadowBlur": 10,
                        "shadowColor": "#97e2f5"
                    }
                },
                {
                    "value": [
                        75
                    ],
                    "itemStyle": {
                        "color": "#00bcd44a",
                        "shadowBlur": 0,
                        "shadowColor": "#00bcd44a"
                    }
                }
            ]
        }
    ],
    "backgroundColor": "rgba(0,0,0,0)"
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
