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
        "left": "right",
        "top": "top",
        "itemGap": 15,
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
            "margin": 15,
            "interval": "auto",
            "__textWrap": {
                "enabled": false,
                "perLine": 6,
                "englishMode": "char",
                "vertical": false,
                "verticalColumnSize": 6,
                "columnGap": 1
            }
        },
        "position": "bottom",
        "axisLine": {
            "show": true,
            "lineStyle": {
                "color": "rgba(255, 255, 255, 0.3)",
                "width": 1
            },
            "onZero": true
        },
        "axisTick": {
            "show": false,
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
                "width": 1
            },
            "onZero": true
        },
        "axisTick": {
            "show": false,
            "length": 5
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
        "left": "8%",
        "top": "60",
        "right": "15%",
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
            "time",
            "PM2.5",
            "PM10",
            "TSP",
            "噪音"
        ],
        "source": [
            {
                "time": "15:22",
                "PM2.5": 5,
                "PM10": 6,
                "TSP": 7,
                "噪音": 62
            },
            {
                "time": "15:23",
                "PM2.5": 6,
                "PM10": 5,
                "TSP": 8,
                "噪音": 58
            },
            {
                "time": "15:24",
                "PM2.5": 7,
                "PM10": 7,
                "TSP": 6,
                "噪音": 65
            },
            {
                "time": "15:25",
                "PM2.5": 5,
                "PM10": 6,
                "TSP": 7,
                "噪音": 63
            },
            {
                "time": "15:26",
                "PM2.5": 6,
                "PM10": 5,
                "TSP": 8,
                "噪音": 60
            },
            {
                "time": "15:27",
                "PM2.5": 5,
                "PM10": 6,
                "TSP": 7,
                "噪音": 64
            },
            {
                "time": "15:28",
                "PM2.5": 7,
                "PM10": 7,
                "TSP": 6,
                "噪音": 66
            },
            {
                "time": "15:29",
                "PM2.5": 6,
                "PM10": 5,
                "TSP": 8,
                "噪音": 62
            },
            {
                "time": "15:40",
                "PM2.5": 5,
                "PM10": 6,
                "TSP": 7,
                "噪音": 65
            },
            {
                "time": "15:41",
                "PM2.5": 6,
                "PM10": 7,
                "TSP": 8,
                "噪音": 68
            }
        ]
    },
    "series": [],
    "area25D": {
        "series": [
            {
                "color": "#4a90d9",
                "lineWidth": 2,
                "showArea": true,
                "areaOpacity": 0.6,
                "showPoint": true,
                "pointSize": 6,
                "pointColor": "#4a90d9",
                "smooth": true
            },
            {
                "color": "#52c41a",
                "lineWidth": 2,
                "showArea": true,
                "areaOpacity": 0.6,
                "showPoint": true,
                "pointSize": 6,
                "pointColor": "#52c41a",
                "smooth": true
            },
            {
                "color": "#fadb14",
                "lineWidth": 2,
                "showArea": true,
                "areaOpacity": 0.6,
                "showPoint": true,
                "pointSize": 6,
                "pointColor": "#fadb14",
                "smooth": true
            },
            {
                "color": "#ff4d4f",
                "lineWidth": 3,
                "showArea": true,
                "areaOpacity": 0.4,
                "showPoint": true,
                "pointSize": 8,
                "pointColor": "#ff4d4f",
                "smooth": true
            }
        ],
        "colors": [
            "#4a90d9",
            "#52c41a",
            "#fadb14",
            "#ff4d4f",
            "#36cfc9",
            "#b37feb",
            "#4096ff",
            "#73d13d"
        ],
        "depth": 8,
        "angle": 60,
        "lineWidth": 2,
        "smooth": true,
        "showArea": true,
        "areaOpacity": 0.5,
        "showPoint": true,
        "pointSize": 6,
        "pointStyle": "circle",
        "tooltip": {
            "show": true,
            "backgroundColor": "rgba(0, 0, 0, 0.85)",
            "borderWidth": 1,
            "borderColor": "#000000",
            "padding": 8,
            "textColor": "#ffffff",
            "fontSize": 12,
            "valueSuffix": ""
        },
        "animation": {
            "enabled": true,
            "duration": 1000,
            "easing": "easeOutCubic"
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
