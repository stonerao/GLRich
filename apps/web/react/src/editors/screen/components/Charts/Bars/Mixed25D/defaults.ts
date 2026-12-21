export const option = {
    "legend": {
        "show": true,
        "type": "scroll",
        "x": "center",
        "y": "top",
        "icon": "rect",
        "orient": "horizontal",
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
        "left": "center",
        "top": 20,
        "itemGap": 25,
        "data": []
    },
    "xAxis": {
        "show": true,
        "name": "",
        "nameGap": 15,
        "nameTextStyle": {
            "color": "#bcd3eb",
            "fontSize": 12
        },
        "inverse": false,
        "axisLabel": {
            "show": true,
            "fontSize": 12,
            "color": "#bcd3eb",
            "rotate": 0,
            "fontFamily": "Arial",
            "margin": 25,
            "interval": "auto",
            "formatter": ""
        },
        "position": "bottom",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "#5e6975",
                "width": 1
            },
            "onZero": true
        },
        "axisTick": {
            "show": true,
            "length": 0,
            "lineStyle": {
                "color": "#333333",
                "width": 0
            }
        },
        "splitLine": {
            "show": false,
            "lineStyle": {
                "color": "#484753",
                "width": 1,
                "type": "solid"
            }
        },
        "type": "category"
    },
    "yAxis": [
        {
            "show": true,
            "type": "value",
            "name": "",
            "nameTextStyle": {
                "color": "#bcd3eb",
                "fontSize": 12
            },
            "min": "auto",
            "max": "auto",
            "splitNumber": 5,
            "axisLabel": {
                "show": true,
                "color": "#bcd3eb",
                "fontSize": 12,
                "fontFamily": "Arial",
                "margin": 10,
                "rotate": 0
            },
            "axisLine": {
                "show": true,
                "lineStyle": {
                    "color": "#5e6975",
                    "width": 1
                }
            },
            "axisTick": {
                "show": true,
                "length": 0,
                "lineStyle": {
                    "color": "#333333",
                    "width": 0
                }
            },
            "splitLine": {
                "show": true,
                "lineStyle": {
                    "color": "rgba(255, 255, 255, 0.1)",
                    "width": 1,
                    "type": "dashed"
                }
            }
        },
        {
            "show": true,
            "type": "value",
            "name": "",
            "nameTextStyle": {
                "color": "#bcd3eb",
                "fontSize": 12
            },
            "min": "auto",
            "max": "auto",
            "splitNumber": 5,
            "axisLabel": {
                "show": true,
                "color": "#bcd3eb",
                "fontSize": 12,
                "fontFamily": "Arial",
                "margin": 10,
                "rotate": 0
            },
            "axisLine": {
                "show": true,
                "lineStyle": {
                    "color": "#5e6975",
                    "width": 1
                }
            },
            "axisTick": {
                "show": true,
                "length": 0,
                "lineStyle": {
                    "color": "#333333",
                    "width": 0
                }
            },
            "splitLine": {
                "show": false,
                "lineStyle": {
                    "color": "rgba(255, 255, 255, 0.1)",
                    "width": 1,
                    "type": "dashed"
                }
            }
        }
    ],
    "grid": {
        "show": false,
        "left": "10%",
        "top": "60",
        "right": "10%",
        "bottom": "60"
    },
    "tooltip": {
        "show": true,
        "trigger": "axis",
        "axisPointer": {
            "type": "shadow"
        }
    },
    "dataset": {
        "dimensions": [
            "category",
            "bar1",
            "bar2",
            "line1"
        ],
        "source": [
            {
                "category": "一月",
                "bar1": 320,
                "bar2": 280,
                "line1": 85
            },
            {
                "category": "二月",
                "bar1": 280,
                "bar2": 240,
                "line1": 78
            },
            {
                "category": "三月",
                "bar1": 450,
                "bar2": 380,
                "line1": 92
            },
            {
                "category": "四月",
                "bar1": 380,
                "bar2": 320,
                "line1": 88
            },
            {
                "category": "五月",
                "bar1": 290,
                "bar2": 250,
                "line1": 75
            },
            {
                "category": "六月",
                "bar1": 410,
                "bar2": 350,
                "line1": 95
            }
        ]
    },
    "series": [
        {
            "type": "bar",
            "name": "柱状1",
            "yAxisIndex": 0,
            "seriesStyle": {
                "barWidth": 20,
                "barDepth": 15,
                "borderType": "solid",
                "borderWidth": 0,
                "borderColor": "#333333",
                "showLabel": false,
                "labelColor": "#ffffff",
                "labelFontSize": 12,
                "labelFontWeight": "normal",
                "labelPosition": "top",
                "showThreshold": false,
                "thresholdValue": 0,
                "thresholdColor": "#ff4d4f",
                "showParticle": false,
                "particleStyle": "circle",
                "particleColor": "#ffff00",
                "particleSize": 3,
                "particleMinSpeed": 0.5,
                "particleMaxSpeed": 2,
                "valueSuffix": ""
            }
        },
        {
            "type": "bar",
            "name": "柱状2",
            "yAxisIndex": 0,
            "seriesStyle": {
                "barWidth": 20,
                "barDepth": 15,
                "borderType": "solid",
                "borderWidth": 0,
                "borderColor": "#333333",
                "showLabel": false,
                "labelColor": "#ffffff",
                "labelFontSize": 12,
                "labelFontWeight": "normal",
                "labelPosition": "top",
                "showThreshold": false,
                "thresholdValue": 0,
                "thresholdColor": "#ff4d4f",
                "showParticle": false,
                "particleStyle": "circle",
                "particleColor": "#ffff00",
                "particleSize": 3,
                "particleMinSpeed": 0.5,
                "particleMaxSpeed": 2,
                "valueSuffix": ""
            }
        },
        {
            "type": "line",
            "name": "折线1",
            "yAxisIndex": 0,
            "seriesStyle": {
                "lineWidth": 2,
                "symbol": "circle",
                "symbolSize": 6,
                "showArea": false,
                "borderType": "solid",
                "showLabel": false,
                "labelColor": "#ffffff",
                "labelFontSize": 12,
                "labelFontWeight": "normal",
                "labelPosition": "top",
                "showThreshold": false,
                "thresholdValue": 0,
                "thresholdColor": "#ff4d4f",
                "showParticle": false,
                "particleStyle": "circle",
                "particleColor": "#ffff00",
                "particleSize": 3,
                "particleMinSpeed": 0.5,
                "particleMaxSpeed": 2,
                "valueSuffix": ""
            }
        }
    ],
    "mixed25D": {
        "colors": {
            "selected": "#1890ff",
            "text": "#bcd3eb",
            "line": "#666666",
            "auxiliary": [
                "#1890ff",
                "#36d399",
                "#ffef6d",
                "#ff6b6b",
                "#36cfc9",
                "#b37feb",
                "#4096ff",
                "#73d13d"
            ]
        },
        "title": {
            "show": false,
            "text": "2.5D混合图",
            "position": "left",
            "color": "#bcd3eb",
            "fontSize": 24,
            "fontWeight": "normal",
            "left": 30,
            "top": 15
        },
        "barStyle": "cube",
        "topN": "none",
        "barWidthType": "auto",
        "barWidth": 20,
        "categoryGap": 30,
        "barGap": "30%",
        "animation": "linear",
        "animationDuration": 10,
        "direction": "vertical",
        "depth": 15,
        "angle": 45,
        "tooltip": {
            "show": true,
            "type": "all",
            "trigger": "hover",
            "backgroundColor": "rgba(0, 0, 0, 0.85)",
            "borderWidth": 1,
            "borderColor": "#000000",
            "padding": 5,
            "textColor": "#ffffff",
            "fontSize": 12,
            "valueSuffix": ""
        },
        "bar": {
            "enabled": true,
            "colors": [
                {
                    "type": "linear",
                    "x": 0,
                    "y": 0,
                    "x2": 0,
                    "y2": 1,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#00d4ff"
                        },
                        {
                            "offset": 1,
                            "color": "#0078ff"
                        }
                    ]
                },
                {
                    "type": "linear",
                    "x": 0,
                    "y": 0,
                    "x2": 0,
                    "y2": 1,
                    "colorStops": [
                        {
                            "offset": 0,
                            "color": "#36d399"
                        },
                        {
                            "offset": 1,
                            "color": "#1eb182"
                        }
                    ]
                }
            ]
        },
        "line": {
            "enabled": true,
            "lineWidth": 3,
            "smooth": true,
            "showSymbol": true,
            "symbolSize": 8,
            "colors": [
                "#ffef6d",
                "#ff9f43"
            ]
        },
        "particle": {
            "enabled": false,
            "count": 30,
            "size": 3,
            "speed": 1,
            "color": "rgba(255, 255, 0, 0.9)"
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
            "backgroundColor": "",
            "dataZoom": false
        },
        "label": {
            "showValue": true,
            "showPercent": false,
            "valueFontSize": 14,
            "valueFontFamily": "Arial",
            "valueFontWeight": "bold",
            "valueColor": "#00d4ff",
            "valueOffsetX": 0,
            "valueOffsetY": 0,
            "valueFormatter": "{value}",
            "percentFontSize": 12,
            "percentFontFamily": "Arial",
            "percentFontWeight": "normal",
            "percentColor": "#ffef6d",
            "percentOffsetX": 0,
            "percentOffsetY": 0,
            "percentDigits": 1,
            "percentBase": "total",
            "percentFormatter": "{value}%"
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
