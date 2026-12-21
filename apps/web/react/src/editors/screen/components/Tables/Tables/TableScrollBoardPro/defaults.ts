export const option = {
    "selectionMode": "entities",
    "filterScope": "",
    "timeScope": "",
    "timeFilter": "none",
    "readingControls": false,
    "rowKeyField": "",
    "entityField": "",
    "statusField": "",
    "statusRules": [
        {
            "value": "running",
            "label": "运行",
            "tone": "normal"
        },
        {
            "value": "idle",
            "label": "空闲",
            "tone": "normal"
        },
        {
            "value": "maintenance",
            "label": "检修",
            "tone": "warning"
        },
        {
            "value": "alarm",
            "label": "告警",
            "tone": "danger"
        },
        {
            "value": "offline",
            "label": "离线",
            "tone": "offline"
        }
    ],
    "interactionScope": "",
    "dataMode": "sample",
    "dataset": [
        [
            "80吨",
            "42.10吨",
            "52%",
            "3月5日"
        ],
        [
            "50吨",
            "40吨",
            "80%",
            "3月6日"
        ],
        [
            "20吨",
            "20吨",
            "100%",
            "3月7日"
        ],
        [
            "10吨",
            "10吨",
            "100%",
            "3月8日"
        ],
        [
            "800吨",
            "666吨",
            "83%",
            "3月9日"
        ],
        [
            "500吨",
            "333吨",
            "66%",
            "3月10日"
        ],
        [
            "200吨",
            "100吨",
            "50%",
            "3月11日"
        ],
        [
            "100吨",
            "100吨",
            "100%",
            "3月12日"
        ],
        [
            "150吨",
            "120吨",
            "80%",
            "3月13日"
        ],
        [
            "300吨",
            "250吨",
            "83%",
            "3月14日"
        ]
    ],
    "columns": [
        {
            "key": "col1",
            "title": "预计配送",
            "width": 100,
            "align": "center",
            "textColor": "#ffffff",
            "fontSize": 14,
            "ellipsis": true
        },
        {
            "key": "col2",
            "title": "已配送",
            "width": 100,
            "align": "center",
            "textColor": "#ffffff",
            "fontSize": 14,
            "ellipsis": true
        },
        {
            "key": "col3",
            "title": "配送率",
            "width": 100,
            "align": "center",
            "textColor": "#ffffff",
            "fontSize": 14,
            "ellipsis": true
        },
        {
            "key": "col4",
            "title": "日期",
            "width": 100,
            "align": "center",
            "textColor": "#ffffff",
            "fontSize": 14,
            "ellipsis": true
        }
    ],
    "headerShow": true,
    "headerHeight": 40,
    "headerBgColor": "#1a3a5c",
    "headerBgImage": "",
    "headerTextColor": "#00d4ff",
    "headerFontSize": 16,
    "headerFontWeight": "bold",
    "headerGap": 0,
    "headerWrap": false,
    "rowHeight": 40,
    "rowGap": 0,
    "rowBgColor": "#0a2035",
    "rowBgColorAlt": "#0d2a45",
    "rowBgImage": "",
    "rowBgImageAlt": "",
    "rowTextColor": "#ffffff",
    "rowFontSize": 14,
    "rowHoverColor": "rgba(0, 212, 255, 0.1)",
    "showIndex": true,
    "indexHeader": "#",
    "indexWidth": 50,
    "indexBgColor": "#00d4ff",
    "indexTextColor": "#000000",
    "borderShow": true,
    "borderColor": "#1a5a8a",
    "borderWidth": 1,
    "autoScroll": true,
    "scrollDirection": "up",
    "scrollSpeed": 2,
    "visibleRows": 5,
    "carousel": "single",
    "pauseOnHover": true,
    "conditionalRules": [],
    "rowClick": {
        "enabled": false,
        "highlightColor": "rgba(0, 212, 255, 0.2)"
    }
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
