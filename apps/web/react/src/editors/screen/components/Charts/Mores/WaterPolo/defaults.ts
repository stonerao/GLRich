export const option = {
    "dataset": 0.5,
    "maxValue": 100,
    "displayType": "percent",
    "innerGradient": {
        "enabled": false,
        "startColor": "#446bf5",
        "endColor": "#2ca3e2",
        "angle": 180
    },
    "waveGradient": {
        "enabled": true,
        "startColor": "#446bf5",
        "endColor": "#2ca3e2",
        "angle": 180
    },
    "shakeAnimation": true,
    "valueAnimation": true,
    "overlapColor": "rgba(20,115,220,0.5)",
    "series": [
        {
            "type": "liquidFill",
            "shape": "circle",
            "radius": "90%",
            "data": [
                0.5
            ],
            "center": [
                "50%",
                "50%"
            ],
            "amplitude": 5,
            "waveLength": "50%",
            "waveCount": 1,
            "waveAnimation": true,
            "animationDuration": 1000,
            "animationEasing": "linear",
            "animationDurationUpdate": 1000,
            "direction": "right",
            "period": 2000,
            "color": [
                {
                    "type": "linear",
                    "x": 0,
                    "y": 0,
                    "x2": 0,
                    "y2": 1,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#446bf5"
                        },
                        {
                            "offset": 1,
                            "color": "#2ca3e2"
                        }
                    ],
                    "globalCoord": false
                }
            ],
            "backgroundStyle": {
                "borderWidth": 1,
                "color": "rgba(51, 66, 127, 0.7)",
                "borderColor": "transparent"
            },
            "label": {
                "show": true,
                "position": "inside",
                "fontSize": 24,
                "fontWeight": "normal",
                "color": "#bcd3eb",
                "insideColor": "#fff"
            },
            "outline": {
                "show": true,
                "borderDistance": 5,
                "itemStyle": {
                    "borderWidth": 5,
                    "borderColor": "#1473dc"
                }
            },
            "emphasis": {
                "itemStyle": {
                    "opacity": 0.8
                }
            },
            "itemStyle": {
                "opacity": 0.95,
                "shadowBlur": 50,
                "shadowColor": "rgba(20, 115, 220, 0.5)"
            }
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
