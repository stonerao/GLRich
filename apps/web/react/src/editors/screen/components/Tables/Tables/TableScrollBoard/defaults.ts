export const option = {
    "header": [
        "列1",
        "列2",
        "列3"
    ],
    "dataset": [
        [
            "行1列1",
            "行1列2",
            "行1列3"
        ],
        [
            "行2列1",
            "行2列2",
            "行2列3"
        ],
        [
            "行3列1",
            "行3列2",
            "行3列3"
        ],
        [
            "行4列1",
            "行4列2",
            "行4列3"
        ],
        [
            "行5列1",
            "行5列2",
            "行5列3"
        ],
        [
            "行6列1",
            "行6列2",
            "行6列3"
        ],
        [
            "行7列1",
            "行7列2",
            "行7列3"
        ],
        [
            "行8列1",
            "行8列2",
            "行8列3"
        ],
        [
            "行9列1",
            "行9列2",
            "行9列3"
        ],
        [
            "行10列1",
            "行10列2",
            "行10列3"
        ]
    ],
    "index": true,
    "columnWidth": [
        30,
        100,
        100
    ],
    "align": [
        "center",
        "right",
        "right",
        "right"
    ],
    "rowNum": 5,
    "waitTime": 2,
    "headerHeight": 35,
    "carousel": "single",
    "headerBGC": "#00BAFF",
    "oddRowBGC": "#003B51",
    "evenRowBGC": "#0A2732"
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
