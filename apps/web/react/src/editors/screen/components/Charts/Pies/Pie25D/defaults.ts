export const option = {
    "legend": {
        "show": true,
        "type": "scroll",
        "x": "center",
        "y": "top",
        "icon": "rect",
        "orient": "vertical",
        "textStyle": {
            "color": "#ffffff",
            "fontSize": 12,
            "fontFamily": "Arial"
        },
        "itemHeight": 12,
        "itemWidth": 12,
        "pageTextStyle": {
            "color": "#B9B8CE"
        },
        "left": "right",
        "top": "center",
        "itemGap": 25
    },
    "tooltip": {
        "show": true,
        "trigger": "item",
        "formatter": "{b}: {c} ({d}%)"
    },
    "dataset": {
        "dimensions": [
            "name",
            "value"
        ],
        "source": [
            {
                "name": "产品A",
                "value": 335
            },
            {
                "name": "产品B",
                "value": 310
            },
            {
                "name": "产品C",
                "value": 234
            },
            {
                "name": "产品D",
                "value": 135
            },
            {
                "name": "产品E",
                "value": 148
            }
        ]
    },
    "pie25D": {
        "colors": {
            "selected": "#1890ff",
            "text": "#bcd3eb",
            "line": "#666666",
            "auxiliary": [
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#5470c6"
                        },
                        {
                            "offset": 1,
                            "color": "#3a4d8f"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#91cc75"
                        },
                        {
                            "offset": 1,
                            "color": "#6b9a54"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#fac858"
                        },
                        {
                            "offset": 1,
                            "color": "#c29a3e"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#ee6666"
                        },
                        {
                            "offset": 1,
                            "color": "#b84d4d"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#73c0de"
                        },
                        {
                            "offset": 1,
                            "color": "#5694a8"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#3ba272"
                        },
                        {
                            "offset": 1,
                            "color": "#2c7a56"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#fc8452"
                        },
                        {
                            "offset": 1,
                            "color": "#c4653e"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "angle": 90,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#9a60b4"
                        },
                        {
                            "offset": 1,
                            "color": "#744887"
                        }
                    ]
                }
            ]
        },
        "title": {
            "show": false,
            "text": "2.5D饼图",
            "position": "left",
            "color": "#bcd3eb",
            "fontSize": 24,
            "fontWeight": "normal",
            "left": 30,
            "top": 15
        },
        "radius": 120,
        "innerRadius": 40,
        "depth": 25,
        "angle": 45,
        "startAngle": -90,
        "centerX": "40%",
        "centerY": "50%",
        "roseType": false,
        "pieStyle": "pie",
        "sectorGap": 0,
        "maxSectors": 30,
        "variableDepth": false,
        "border": {
            "show": false,
            "color": "rgba(255, 255, 255, 0.3)",
            "width": 1
        },
        "animation": "linear",
        "animationDuration": 10,
        "tooltip": {
            "show": true,
            "trigger": "hover",
            "backgroundColor": "rgba(0, 0, 0, 0.85)",
            "borderWidth": 1,
            "borderColor": "#000000",
            "padding": 5,
            "textColor": "#ffffff",
            "fontSize": 12
        },
        "particle": {
            "enabled": false,
            "count": 50,
            "size": 2,
            "speed": 0.5,
            "color": "rgba(255, 255, 255, 0.8)"
        },
        "label": {
            "show": true,
            "showLine": true,
            "lineLength": 20,
            "layout": "vertical",
            "dimension": {
                "show": true,
                "fontSize": 12,
                "color": "auto",
                "fontWeight": "normal"
            },
            "value": {
                "show": false,
                "fontSize": 12,
                "color": "auto",
                "fontWeight": "normal"
            },
            "percent": {
                "show": true,
                "fontSize": 12,
                "color": "auto",
                "fontWeight": "normal"
            }
        },
        "labelLine": {
            "show": true,
            "length": 25,
            "length2": 40,
            "lineWidth": 1,
            "color": "auto"
        },
        "carousel": {
            "enabled": false,
            "interval": 2,
            "highlightColor": "auto",
            "labelColor": "#36383c",
            "labelFontSize": 12
        },
        "tools": {
            "exportImage": false,
            "zoomPreview": false,
            "backgroundColor": ""
        },
        "legendLayout": "vertical",
        "legendItemsPerRow": 4,
        "legendRowGap": 10,
        "legendColGap": 10,
        "legendMaxChars": 10,
        "legendShowValue": false,
        "legendShowPercent": true,
        "legendPercentChars": 10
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
