export const option = {
    "dataset": {
        "dimensions": [
            "name",
            "value"
        ],
        "source": [
            {
                "name": "厦门",
                "value": 20
            },
            {
                "name": "南阳",
                "value": 40
            },
            {
                "name": "北京",
                "value": 60
            },
            {
                "name": "上海",
                "value": 80
            },
            {
                "name": "新疆",
                "value": 100
            }
        ]
    },
    "colors": [
        "#c4ebad",
        "#6be6c1",
        "#a0a7e6",
        "#96dee8",
        "#3fb1e3"
    ],
    "unit": "",
    "itemHeight": 10,
    "valueFontSize": 16,
    "paddingRight": 50,
    "paddingLeft": 50,
    "showValue": true
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 500,
    "h": 300,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
