export const option = {
    "animationType": "sphere",
    "animationSpeed": 500,
    "colors": [
        "#5470c6",
        "#91cc75",
        "#fac858",
        "#ee6666",
        "#73c0de",
        "#3ba272",
        "#fc8452",
        "#9a60b4",
        "#ea7ccc"
    ],
    "minFontSize": 12,
    "maxFontSize": 40,
    "displayCount": 20,
    "showTooltip": true,
    "fontWeight": "normal",
    "fontFamily": "Microsoft YaHei",
    "dataset": [
        {
            "name": "数据可视化",
            "value": 100
        },
        {
            "name": "大屏展示",
            "value": 90
        },
        {
            "name": "图表组件",
            "value": 85
        },
        {
            "name": "数据分析",
            "value": 80
        },
        {
            "name": "实时监控",
            "value": 75
        },
        {
            "name": "智能报表",
            "value": 70
        },
        {
            "name": "数据驱动",
            "value": 65
        },
        {
            "name": "业务洞察",
            "value": 60
        },
        {
            "name": "可视化设计",
            "value": 55
        },
        {
            "name": "交互体验",
            "value": 50
        },
        {
            "name": "数据集成",
            "value": 48
        },
        {
            "name": "指标管理",
            "value": 45
        },
        {
            "name": "仪表盘",
            "value": 42
        },
        {
            "name": "数据治理",
            "value": 40
        },
        {
            "name": "智能决策",
            "value": 38
        },
        {
            "name": "数据资产",
            "value": 35
        },
        {
            "name": "数据服务",
            "value": 32
        },
        {
            "name": "数据安全",
            "value": 30
        },
        {
            "name": "数据质量",
            "value": 28
        },
        {
            "name": "数据标准",
            "value": 25
        }
    ]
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
