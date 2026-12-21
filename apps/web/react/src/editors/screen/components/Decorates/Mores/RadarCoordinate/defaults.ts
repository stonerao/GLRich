export const option = {
    "dataset": {
        "dimensions": [
            "xValue",
            "yValue"
        ],
        "source": [
            {
                "xValue": 60,
                "yValue": 40
            }
        ]
    },
    "xAxisLabel": "PH值",
    "xAxisColor": "rgba(255, 255, 255, 0.6)",
    "xAxisFontSize": 14,
    "xMax": 100,
    "yAxisLabel": "总镉（mg/kg）",
    "yAxisColor": "rgba(255, 255, 255, 0.6)",
    "yAxisFontSize": 14,
    "yMax": 100,
    "axisColor": "rgba(100, 180, 150, 0.5)",
    "axisWidth": 1,
    "showArrow": true,
    "ringShow": true,
    "ringRadius": 120,
    "ringWidth": 16,
    "ringColorStart": "#2dd4a0",
    "ringColorEnd": "#0a8f6a",
    "ringBgColor": "rgba(45, 212, 160, 0.1)",
    "ringProgress": 75,
    "ringDotShow": true,
    "ringDotSize": 10,
    "ringDotColor": "#2dd4a0",
    "circleShow": true,
    "circleCount": 3,
    "circleColor": "rgba(45, 212, 160, 0.15)",
    "circleWidth": 1,
    "dotSize": 16,
    "dotColor": "#ff4d4f",
    "dotGlow": true,
    "dotGlowColor": "rgba(255, 77, 79, 0.6)",
    "dotGlowSize": 10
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
