export const option = {
    "tooltip": {
        "show": true,
        "trigger": "item",
        "backgroundColor": "rgba(0, 0, 0, 0.85)",
        "borderColor": "#333",
        "borderWidth": 1,
        "textStyle": {
            "color": "#fff",
            "fontSize": 12
        }
    },
    "visualMap": {
        "show": true,
        "min": 0,
        "max": 50,
        "inRange": {
            "color": [
                "#313695",
                "#4575b4",
                "#74add1",
                "#abd9e9",
                "#e0f3f8",
                "#ffffbf",
                "#fee090",
                "#fdae61",
                "#f46d43",
                "#d73027",
                "#a50026"
            ]
        },
        "orient": "vertical",
        "right": 10,
        "top": "center",
        "textStyle": {
            "color": "#fff"
        }
    },
    "grid3D": {
        "boxWidth": 200,
        "boxHeight": 80,
        "boxDepth": 200,
        "viewControl": {
            "alpha": 25,
            "beta": 40,
            "distance": 280,
            "autoRotate": false,
            "autoRotateSpeed": 10,
            "rotateSensitivity": 1,
            "zoomSensitivity": 1,
            "panSensitivity": 1
        },
        "light": {
            "main": {
                "intensity": 1.2,
                "shadow": true,
                "shadowQuality": "medium",
                "alpha": 30,
                "beta": 40
            },
            "ambient": {
                "intensity": 0.3
            }
        },
        "environment": "auto",
        "postEffect": {
            "enable": true,
            "bloom": {
                "enable": false,
                "bloomIntensity": 0.1
            },
            "SSAO": {
                "enable": true,
                "quality": "medium",
                "radius": 2
            }
        }
    },
    "xAxis3D": {
        "type": "category",
        "name": "X",
        "nameTextStyle": {
            "color": "#bcd3eb",
            "fontSize": 12
        },
        "axisLabel": {
            "show": true,
            "color": "#bcd3eb",
            "fontSize": 11
        },
        "axisLine": {
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.3)"
            }
        },
        "splitLine": {
            "show": true,
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.1)"
            }
        }
    },
    "yAxis3D": {
        "type": "category",
        "name": "Y",
        "nameTextStyle": {
            "color": "#bcd3eb",
            "fontSize": 12
        },
        "axisLabel": {
            "show": true,
            "color": "#bcd3eb",
            "fontSize": 11
        },
        "axisLine": {
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.3)"
            }
        },
        "splitLine": {
            "show": true,
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.1)"
            }
        }
    },
    "zAxis3D": {
        "type": "value",
        "name": "Z",
        "nameTextStyle": {
            "color": "#bcd3eb",
            "fontSize": 12
        },
        "axisLabel": {
            "show": true,
            "color": "#bcd3eb",
            "fontSize": 11
        },
        "axisLine": {
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.3)"
            }
        },
        "splitLine": {
            "show": true,
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.1)"
            }
        }
    },
    "series": [
        {
            "type": "bar3D",
            "name": "3D柱状图",
            "shading": "lambert",
            "barSize": 15,
            "bevelSize": 0.5,
            "bevelSmoothness": 2,
            "itemStyle": {
                "opacity": 0.9
            },
            "emphasis": {
                "itemStyle": {
                    "opacity": 1
                },
                "label": {
                    "show": true,
                    "color": "#fff",
                    "fontSize": 14,
                    "fontWeight": "bold"
                }
            },
            "label": {
                "show": false,
                "color": "#fff",
                "fontSize": 12,
                "formatter": "{c}"
            }
        }
    ],
    "dataset": {
        "dimensions": [
            "x",
            "y",
            "value"
        ],
        "source": [
            {
                "x": 0,
                "y": 0,
                "value": 15
            },
            {
                "x": 0,
                "y": 1,
                "value": 25
            },
            {
                "x": 0,
                "y": 2,
                "value": 35
            },
            {
                "x": 0,
                "y": 3,
                "value": 20
            },
            {
                "x": 1,
                "y": 0,
                "value": 30
            },
            {
                "x": 1,
                "y": 1,
                "value": 45
            },
            {
                "x": 1,
                "y": 2,
                "value": 28
            },
            {
                "x": 1,
                "y": 3,
                "value": 38
            },
            {
                "x": 2,
                "y": 0,
                "value": 22
            },
            {
                "x": 2,
                "y": 1,
                "value": 32
            },
            {
                "x": 2,
                "y": 2,
                "value": 42
            },
            {
                "x": 2,
                "y": 3,
                "value": 18
            },
            {
                "x": 3,
                "y": 0,
                "value": 40
            },
            {
                "x": 3,
                "y": 1,
                "value": 28
            },
            {
                "x": 3,
                "y": 2,
                "value": 35
            },
            {
                "x": 3,
                "y": 3,
                "value": 50
            },
            {
                "x": 4,
                "y": 0,
                "value": 25
            },
            {
                "x": 4,
                "y": 1,
                "value": 38
            },
            {
                "x": 4,
                "y": 2,
                "value": 30
            },
            {
                "x": 4,
                "y": 3,
                "value": 45
            }
        ]
    },
    "bar3D": {
        "colors": {
            "selected": "#1890ff",
            "text": "#bcd3eb",
            "line": "#666666",
            "auxiliary": [
                "#5470c6",
                "#91cc75",
                "#fac858",
                "#ee6666",
                "#73c0de",
                "#3ba272",
                "#fc8452",
                "#9a60b4"
            ]
        },
        "title": {
            "show": false,
            "text": "3D柱状图",
            "position": "left",
            "color": "#bcd3eb",
            "fontSize": 24,
            "fontWeight": "normal",
            "left": 30,
            "top": 15
        },
        "barStyle": {
            "barSize": 15,
            "bevelSize": 0.5,
            "opacity": 0.9,
            "shading": "lambert"
        },
        "viewControl": {
            "autoRotate": false,
            "autoRotateSpeed": 10,
            "distance": 280,
            "alpha": 25,
            "beta": 40
        },
        "light": {
            "mainIntensity": 1.2,
            "ambientIntensity": 0.3,
            "shadow": true
        },
        "postEffect": {
            "enable": true,
            "bloom": false,
            "ssao": true
        }
    },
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
