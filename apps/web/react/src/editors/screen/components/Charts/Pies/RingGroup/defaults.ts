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
        "bottom": "5%",
        "left": "center"
    },
    "tooltip": {
        "show": true,
        "trigger": "item",
        "formatter": "{b}: {c}%"
    },
    "dataset": {
        "dimensions": [
            "name",
            "value"
        ],
        "source": [
            {
                "name": "Type1",
                "value": 54
            },
            {
                "name": "Type2",
                "value": 67
            }
        ]
    },
    "series": [],
    "mixed25D": {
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
        }
    },
    "ringGroup": {
        "colors": [
            "#5470c6",
            "#91cc75",
            "#fac858",
            "#ee6666",
            "#73c0de",
            "#3ba272",
            "#fc8452",
            "#9a60b4"
        ],
        "backgroundColor": "rgba(200,200,200,0.3)",
        "showBackground": true,
        "innerRadius": 60,
        "outerRadius": 80,
        "startAngle": 90,
        "clockwise": true,
        "centerX": 50,
        "centerY": 45,
        "showLabel": true,
        "showName": true,
        "showValue": true,
        "showPercent": true,
        "labelFontSize": 14,
        "valueFontSize": 18,
        "labelColor": "#ffffff",
        "valueColor": "#ffffff",
        "percentColor": "",
        "percentDecimals": 1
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
