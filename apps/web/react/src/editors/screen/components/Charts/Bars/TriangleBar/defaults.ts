export const option = {
    "legend": {
        "show": true,
        "type": "scroll",
        "x": "center",
        "y": "top",
        "icon": "circle",
        "orient": "horizontal",
        "textStyle": {
            "color": "#fff",
            "fontSize": 18
        },
        "itemHeight": 15,
        "itemWidth": 15,
        "pageTextStyle": {
            "color": "#B9B8CE"
        },
        "top": 10,
        "right": 20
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
            "color": "#fff",
            "rotate": 0
        },
        "position": "bottom",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "#3a5a5a",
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
            "color": "#fff",
            "rotate": 0
        },
        "position": "left",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "#3a5a5a",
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
                "color": "#3a5a5a",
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
            "product",
            "data1",
            "data2"
        ],
        "source": [
            {
                "product": "显示名称",
                "data1": 2,
                "data2": 3.8
            },
            {
                "product": "显示名称",
                "data1": 1.8,
                "data2": 4
            },
            {
                "product": "显示名称",
                "data1": 2.5,
                "data2": 3.5
            },
            {
                "product": "显示名称",
                "data1": 1.5,
                "data2": 3
            },
            {
                "product": "显示名称",
                "data1": 3,
                "data2": 5
            }
        ]
    },
    "series": [
        {
            "type": "pictorialBar",
            "barWidth": 20,
            "barGap": "30%",
            "symbol": "path://M0,10 L5,0 L10,10 z",
            "label": {
                "show": true,
                "position": "top",
                "color": "#fff",
                "fontSize": 12
            },
            "itemStyle": {
                "color": null
            }
        },
        {
            "type": "pictorialBar",
            "barWidth": 20,
            "barGap": "30%",
            "symbol": "path://M0,10 L5,0 L10,10 z",
            "label": {
                "show": true,
                "position": "top",
                "color": "#fff",
                "fontSize": 12
            },
            "itemStyle": {
                "color": null
            }
        }
    ],
    "triangleMarkLine": {
        "show": true,
        "lines": [
            {
                "value": 3.5,
                "color": "#ff4d4f",
                "type": "solid"
            },
            {
                "value": 4.2,
                "color": "#ff4d4f",
                "type": "solid"
            }
        ]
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
