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
        "top": "top",
        "itemGap": 25,
        "selectedMode": true,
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
            "color": "#ffffff",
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
                "color": "rgba(255, 255, 255, 0.3)",
                "width": 2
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
                "color": "rgba(255, 255, 255, 0.1)",
                "width": 1,
                "type": "dashed"
            }
        },
        "type": "category"
    },
    "yAxis": {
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
            "fontSize": 11,
            "color": "rgba(255, 255, 255, 0.6)",
            "rotate": 0,
            "fontFamily": "Arial",
            "margin": 8
        },
        "position": "left",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.3)",
                "width": 2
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
            "show": true,
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.1)",
                "width": 1,
                "type": "dashed"
            }
        },
        "type": "value",
        "min": "auto",
        "max": "auto",
        "splitNumber": 5
    },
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
            "product",
            "data1"
        ],
        "source": [
            {
                "product": "产品A",
                "data1": 320
            },
            {
                "product": "产品B",
                "data1": 280
            },
            {
                "product": "产品C",
                "data1": 450
            },
            {
                "product": "产品D",
                "data1": 380
            },
            {
                "product": "产品E",
                "data1": 290
            },
            {
                "product": "产品F",
                "data1": 410
            }
        ]
    },
    "series": [],
    "bar25D": {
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
        "useMultipleColors": true,
        "colorsArray": [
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
            }
        ],
        "title": {
            "show": false,
            "text": "2.5D柱状图",
            "position": "left",
            "color": "#bcd3eb",
            "fontSize": 24,
            "fontWeight": "normal",
            "left": 30,
            "top": 15
        },
        "direction": "vertical",
        "barStyle": "cube",
        "topN": "none",
        "barWidthType": "auto",
        "barWidth": 20,
        "categoryGap": 30,
        "barGap": "",
        "animation": "linear",
        "animationDuration": 10,
        "depth": 15,
        "angle": 45,
        "markLines": [],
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
        "particle": {
            "enabled": false,
            "count": 30,
            "size": 2,
            "speed": 1,
            "color": "rgba(255, 255, 255, 0.8)"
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
            "valueFontSize": 12,
            "valueFontFamily": "Arial",
            "valueFontWeight": "normal",
            "valueColor": "auto",
            "valueOffsetX": 0,
            "valueOffsetY": 0,
            "valueFormatter": "{value}",
            "labelPosition": "top",
            "borderType": "solid",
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
