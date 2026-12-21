export const option = {
    "legend": {
        "show": false,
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
        "left": "right",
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
            "color": "#B9B8CE",
            "fontSize": 12
        },
        "inverse": false,
        "axisLabel": {
            "show": true,
            "fontSize": 12,
            "color": "#B9B8CE",
            "rotate": 0
        },
        "position": "bottom",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "#B9B8CE",
                "width": 1
            },
            "onZero": true
        },
        "axisTick": {
            "show": true,
            "length": 5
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
    "yAxis": {
        "show": true,
        "name": "",
        "nameGap": 15,
        "nameTextStyle": {
            "color": "#B9B8CE",
            "fontSize": 12
        },
        "inverse": false,
        "axisLabel": {
            "show": true,
            "fontSize": 12,
            "color": "#B9B8CE",
            "rotate": 0
        },
        "position": "left",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "#B9B8CE",
                "width": 1
            },
            "onZero": true
        },
        "axisTick": {
            "show": true,
            "length": 5
        },
        "splitLine": {
            "show": true,
            "lineStyle": {
                "color": "#484753",
                "width": 1,
                "type": "solid"
            }
        },
        "type": "value"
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
            "show": true,
            "type": "shadow"
        }
    },
    "dataset": {
        "dimensions": [
            "category",
            "value"
        ],
        "source": [
            {
                "category": "起始值",
                "value": 100
            },
            {
                "category": "收入",
                "value": 80
            },
            {
                "category": "支出",
                "value": -30
            },
            {
                "category": "其他收入",
                "value": 50
            },
            {
                "category": "其他支出",
                "value": -20
            },
            {
                "category": "总计",
                "value": 180
            }
        ]
    },
    "series": [
        {
            "type": "bar",
            "stack": "waterfall",
            "silent": true,
            "itemStyle": {
                "borderColor": "rgba(0,0,0,0)",
                "color": "rgba(0,0,0,0)"
            },
            "emphasis": {
                "itemStyle": {
                    "borderColor": "rgba(0,0,0,0)",
                    "color": "rgba(0,0,0,0)"
                }
            }
        },
        {
            "type": "bar",
            "stack": "waterfall",
            "label": {
                "show": true,
                "position": "top",
                "color": "#fff",
                "fontSize": 12
            },
            "itemStyle": {
                "color": null,
                "borderRadius": 0
            }
        },
        {
            "type": "bar",
            "stack": "waterfall",
            "silent": true,
            "itemStyle": {
                "borderColor": "rgba(0,0,0,0)",
                "color": "rgba(0,0,0,0)"
            },
            "emphasis": {
                "itemStyle": {
                    "borderColor": "rgba(0,0,0,0)",
                    "color": "rgba(0,0,0,0)"
                }
            }
        }
    ],
    "waterfall": {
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
            ],
            "positive": "#36d399",
            "negative": "#ff6b6b",
            "total": "#1890ff"
        },
        "useCustomColors": false,
        "showConnector": false,
        "showTotal": true,
        "totalLabel": "总计",
        "totalPosition": "end"
    },
    "backgroundColor": "rgba(0,0,0,0)",
    "componentInteractEventKey": "click"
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
