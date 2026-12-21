export const option = {
    "legend": {
        "show": true,
        "type": "scroll",
        "x": "center",
        "y": "top",
        "icon": "circle",
        "orient": "horizontal",
        "textStyle": {
            "color": "#B9B8CE",
            "fontSize": 18
        },
        "itemHeight": 15,
        "itemWidth": 15,
        "pageTextStyle": {
            "color": "#B9B8CE"
        },
        "top": 0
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
    "grid": [
        {
            "left": "15%",
            "right": "10%",
            "top": 60,
            "bottom": 80
        }
    ],
    "tooltip": {
        "show": true,
        "trigger": "axis",
        "axisPointer": {
            "show": true,
            "type": "shadow"
        }
    },
    "direction": "vertical",
    "dataset": {
        "dimensions": [
            "time",
            "series1",
            "series2"
        ],
        "source": [
            {
                "time": "2016-01",
                "series1": 1200,
                "series2": 800
            },
            {
                "time": "2016-02",
                "series1": 1800,
                "series2": 1200
            },
            {
                "time": "2016-03",
                "series1": 1500,
                "series2": 1000
            },
            {
                "time": "2016-04",
                "series1": 2100,
                "series2": 1400
            },
            {
                "time": "2016-05",
                "series1": 1600,
                "series2": 1100
            },
            {
                "time": "2016-06",
                "series1": 1900,
                "series2": 1300
            },
            {
                "time": "2016-07",
                "series1": 2200,
                "series2": 1500
            },
            {
                "time": "2016-08",
                "series1": 1700,
                "series2": 1200
            },
            {
                "time": "2016-09",
                "series1": 2000,
                "series2": 1400
            },
            {
                "time": "2016-10",
                "series1": 2300,
                "series2": 1600
            },
            {
                "time": "2016-11",
                "series1": 1800,
                "series2": 1300
            },
            {
                "time": "2016-12",
                "series1": 2100,
                "series2": 1500
            },
            {
                "time": "2017-01",
                "series1": 2400,
                "series2": 1700
            },
            {
                "time": "2017-02",
                "series1": 1900,
                "series2": 1400
            },
            {
                "time": "2017-03",
                "series1": 2200,
                "series2": 1600
            },
            {
                "time": "2017-04",
                "series1": 2500,
                "series2": 1800
            },
            {
                "time": "2017-05",
                "series1": 2000,
                "series2": 1500
            },
            {
                "time": "2017-06",
                "series1": 2300,
                "series2": 1700
            },
            {
                "time": "2017-07",
                "series1": 2600,
                "series2": 1900
            },
            {
                "time": "2017-08",
                "series1": 2100,
                "series2": 1600
            },
            {
                "time": "2017-09",
                "series1": 2400,
                "series2": 1800
            },
            {
                "time": "2017-10",
                "series1": 2700,
                "series2": 2000
            },
            {
                "time": "2017-11",
                "series1": 2200,
                "series2": 1700
            },
            {
                "time": "2017-12",
                "series1": 2500,
                "series2": 1900
            }
        ]
    },
    "series": [
        {
            "type": "bar",
            "name": "图例一",
            "barWidth": 15,
            "label": {
                "show": true,
                "position": "top",
                "color": "#fff",
                "fontSize": 12
            },
            "itemStyle": {
                "color": "#5470c6",
                "borderRadius": 2
            },
            "encode": {
                "x": "time",
                "y": "series1"
            }
        },
        {
            "type": "bar",
            "name": "图例二",
            "barWidth": 15,
            "label": {
                "show": true,
                "position": "bottom",
                "color": "#fff",
                "fontSize": 12
            },
            "itemStyle": {
                "color": "#ee6666",
                "borderRadius": 2
            },
            "encode": {
                "x": "time",
                "y": "series2"
            }
        }
    ],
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
