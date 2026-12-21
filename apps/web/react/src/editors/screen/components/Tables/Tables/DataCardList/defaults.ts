export const option = {
    "dataset": [
        {
            "name": "企业名称示例",
            "label1": "容量（MW）",
            "value1": 4582,
            "label2": "日平均耗煤",
            "value2": 5548,
            "label3": "平均可用天数",
            "value3": 5548
        },
        {
            "name": "企业名称示例2",
            "label1": "容量（MW）",
            "value1": 3210,
            "label2": "日平均耗煤",
            "value2": 4320,
            "label3": "平均可用天数",
            "value3": 4120
        },
        {
            "name": "企业名称示例3",
            "label1": "容量（MW）",
            "value1": 5678,
            "label2": "日平均耗煤",
            "value2": 6789,
            "label3": "平均可用天数",
            "value3": 6543
        },
        {
            "name": "企业名称示例4",
            "label1": "容量（MW）",
            "value1": 2345,
            "label2": "日平均耗煤",
            "value2": 3456,
            "label3": "平均可用天数",
            "value3": 3210
        },
        {
            "name": "企业名称示例5",
            "label1": "容量（MW）",
            "value1": 7890,
            "label2": "日平均耗煤",
            "value2": 8901,
            "label3": "平均可用天数",
            "value3": 8765
        }
    ],
    "direction": "vertical",
    "pageSize": 3,
    "cardGap": 10,
    "cardHeight": 120,
    "cardWidth": "auto",
    "cardMarginTop": 0,
    "cardMarginBottom": 0,
    "cardMarginLeft": 0,
    "cardMarginRight": 0,
    "autoScroll": true,
    "scrollInterval": 3,
    "scrollType": "single",
    "animationDuration": 800,
    "pauseOnHover": true,
    "loop": true,
    "paginationButton": {
        "show": true,
        "position": "both",
        "type": "arrow",
        "prevIcon": "chevron-up",
        "nextIcon": "chevron-down",
        "prevImage": "",
        "nextImage": "",
        "size": 24,
        "color": "#00d4ff",
        "gap": 10,
        "disabledStyle": "gray"
    },
    "paginationIndicator": {
        "show": false,
        "position": "bottom",
        "type": "dot",
        "size": 8,
        "color": "rgba(255,255,255,0.3)",
        "activeColor": "#00d4ff",
        "gap": 6,
        "clickable": true
    },
    "cardStyle": {
        "backgroundColor": "rgba(0, 50, 80, 0.6)",
        "backgroundColorEnd": "",
        "backgroundAngle": 180,
        "backgroundImage": "",
        "borderWidth": 1,
        "borderColor": "#00d4ff",
        "borderStyle": "solid",
        "borderRadius": 4,
        "padding": 15
    },
    "activeConfig": {
        "enabled": true,
        "position": 2,
        "effect": "scale3d",
        "scale": 1.1,
        "borderColor": "#ffcc00",
        "borderWidth": 2,
        "glowColor": "#00d4ff",
        "glowSize": 10,
        "shadowColor": "rgba(0, 212, 255, 0.5)",
        "shadowSize": 15,
        "perspective": 1000,
        "rotateY": 30,
        "translateZ": 50,
        "sideScale": 0.85,
        "sideOpacity": 0.7
    },
    "slots": [
        {
            "id": "title",
            "type": "text",
            "x": 10,
            "y": 10,
            "w": 280,
            "h": 30,
            "field": "name",
            "textConfig": {
                "fontSize": 16,
                "color": "#ffcc00",
                "colorEnd": "",
                "fontWeight": "bold",
                "textAlign": "left",
                "prefix": "",
                "suffix": "",
                "overflow": "none"
            }
        },
        {
            "id": "label1",
            "type": "text",
            "x": 10,
            "y": 50,
            "w": 100,
            "h": 20,
            "field": "label1",
            "textConfig": {
                "fontSize": 12,
                "color": "#00d4ff",
                "colorEnd": "",
                "fontWeight": "normal",
                "textAlign": "center",
                "prefix": "",
                "suffix": "",
                "overflow": "none"
            }
        },
        {
            "id": "value1",
            "type": "number",
            "x": 10,
            "y": 75,
            "w": 100,
            "h": 35,
            "field": "value1",
            "numberConfig": {
                "fontSize": 24,
                "color": "#ffffff",
                "colorEnd": "",
                "fontWeight": "bold",
                "precision": 0,
                "showSeparator": true,
                "prefix": "",
                "suffix": "",
                "animation": true
            }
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
