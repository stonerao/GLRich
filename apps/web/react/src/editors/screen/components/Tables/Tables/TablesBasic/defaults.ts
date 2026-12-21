export const option = {
    "detailIdentity": "entity",
    "detailLabelField": "name",
    "intervalRows": false,
    "dataDomain": "",
    "analysisMode": "legacy",
    "heading": "原始记录明细",
    "themePreset": "industrial-dark",
    "density": "standard",
    "dataMode": "pending",
    "qualityFields": [],
    "qualityStaleSeconds": 300,
    "detailFields": [
        {
            "field": "name",
            "title": "实体",
            "unit": "",
            "visible": true
        },
        {
            "field": "category",
            "title": "类别",
            "unit": "",
            "visible": true
        },
        {
            "field": "status",
            "title": "状态",
            "unit": "",
            "visible": true
        },
        {
            "field": "value",
            "title": "当前值",
            "unit": "",
            "visible": true
        },
        {
            "field": "time",
            "title": "记录时间",
            "unit": "",
            "visible": true
        }
    ],
    "resourceFields": [],
    "rowKey": "record",
    "selectionMode": "records",
    "pageSize": 20,
    "interactionScope": "",
    "filterScope": "",
    "filterFields": {
        "entity": "entity",
        "category": "category",
        "label": "name",
        "time": "time"
    },
    "fields": {
        "entity": "entity",
        "time": "time"
    },
    "timeScope": "",
    "timeFilter": "none",
    "timeZone": "Asia/Shanghai",
    "updatedAt": "",
    "staleAfterSeconds": 0,
    "recordColumns": [
        {
            "field": "name",
            "title": "实体",
            "unit": "",
            "visible": true
        },
        {
            "field": "category",
            "title": "区域",
            "unit": "",
            "visible": true
        },
        {
            "field": "time",
            "title": "时间",
            "unit": "",
            "visible": true
        },
        {
            "field": "value",
            "title": "指标值",
            "unit": "",
            "visible": true
        }
    ],
    "dataset": {
        "dimensions": [
            {
                "title": "产品名称",
                "key": "productName"
            },
            {
                "title": "产品销量（万）",
                "key": "totalSum"
            },
            {
                "title": "销售额（万）",
                "key": "totalAmount"
            }
        ],
        "source": [
            {
                "key": 0,
                "productName": "产品A1",
                "totalSum": 10,
                "totalAmount": 10
            },
            {
                "key": 1,
                "productName": "产品B1",
                "totalSum": 10,
                "totalAmount": 10
            },
            {
                "key": 2,
                "productName": "产品C1",
                "totalSum": 10,
                "totalAmount": 10
            },
            {
                "key": 3,
                "productName": "产品D1",
                "totalSum": 10,
                "totalAmount": 10
            },
            {
                "key": 4,
                "productName": "产品A2",
                "totalSum": 10,
                "totalAmount": 10
            },
            {
                "key": 5,
                "productName": "产品D2",
                "totalSum": 10,
                "totalAmount": 10
            },
            {
                "key": 6,
                "productName": "产品A3",
                "totalSum": 10,
                "totalAmount": 10
            }
        ]
    },
    "columnPresentation": {},
    "pagination": {
        "page": 1,
        "pageSize": 5
    },
    "align": "center",
    "style": {
        "border": "on",
        "singleColumn": "off",
        "singleLine": "off",
        "bottomBordered": "on",
        "striped": "on",
        "fontSize": 16,
        "borderWidth": 0,
        "borderColor": "black",
        "borderStyle": "solid"
    },
    "inputShow": "none"
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 600,
    "h": 300,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr) });
