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
        "max": 1500,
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
        "boxHeight": 100,
        "boxDepth": 200,
        "viewControl": {
            "alpha": 30,
            "beta": 40,
            "distance": 300,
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
                "intensity": 0.4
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
        "type": "value",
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
        "type": "value",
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
            "type": "surface",
            "name": "3D面积图",
            "wireframe": {
                "show": true,
                "lineStyle": {
                    "color": "rgba(255, 255, 255, 0.3)",
                    "width": 1
                }
            },
            "shading": "color",
            "itemStyle": {
                "opacity": 0.9
            },
            "emphasis": {
                "itemStyle": {
                    "opacity": 1
                }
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
                "value": 100
            },
            {
                "x": 0,
                "y": 1,
                "value": 200
            },
            {
                "x": 0,
                "y": 2,
                "value": 350
            },
            {
                "x": 0,
                "y": 3,
                "value": 500
            },
            {
                "x": 0,
                "y": 4,
                "value": 400
            },
            {
                "x": 1,
                "y": 0,
                "value": 150
            },
            {
                "x": 1,
                "y": 1,
                "value": 450
            },
            {
                "x": 1,
                "y": 2,
                "value": 800
            },
            {
                "x": 1,
                "y": 3,
                "value": 600
            },
            {
                "x": 1,
                "y": 4,
                "value": 350
            },
            {
                "x": 2,
                "y": 0,
                "value": 200
            },
            {
                "x": 2,
                "y": 1,
                "value": 600
            },
            {
                "x": 2,
                "y": 2,
                "value": 1200
            },
            {
                "x": 2,
                "y": 3,
                "value": 900
            },
            {
                "x": 2,
                "y": 4,
                "value": 500
            },
            {
                "x": 3,
                "y": 0,
                "value": 180
            },
            {
                "x": 3,
                "y": 1,
                "value": 500
            },
            {
                "x": 3,
                "y": 2,
                "value": 950
            },
            {
                "x": 3,
                "y": 3,
                "value": 700
            },
            {
                "x": 3,
                "y": 4,
                "value": 400
            },
            {
                "x": 4,
                "y": 0,
                "value": 120
            },
            {
                "x": 4,
                "y": 1,
                "value": 300
            },
            {
                "x": 4,
                "y": 2,
                "value": 550
            },
            {
                "x": 4,
                "y": 3,
                "value": 450
            },
            {
                "x": 4,
                "y": 4,
                "value": 280
            }
        ]
    },
    "surface3D": {
        "colors": {
            "selected": "#1890ff",
            "text": "#bcd3eb",
            "line": "#666666",
            "auxiliary": [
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
        "title": {
            "show": false,
            "text": "3D面积图",
            "position": "left",
            "color": "#bcd3eb",
            "fontSize": 24,
            "fontWeight": "normal",
            "left": 30,
            "top": 15
        },
        "surfaceStyle": {
            "wireframe": true,
            "wireframeColor": "rgba(255, 255, 255, 0.3)",
            "wireframeWidth": 1,
            "opacity": 0.9,
            "shading": "color"
        },
        "viewControl": {
            "autoRotate": false,
            "autoRotateSpeed": 10,
            "distance": 300,
            "alpha": 30,
            "beta": 40
        },
        "light": {
            "mainIntensity": 1.2,
            "ambientIntensity": 0.4,
            "shadow": true
        },
        "postEffect": {
            "enable": true,
            "bloom": false,
            "ssao": true
        },
        "interpolation": {
            "enable": true,
            "resolution": 50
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
