export const option = {
    "heading": "标签页容器",
    "themePreset": "industrial-dark",
    "density": "standard",
    "tabs": [
        {
            "key": "tab-1",
            "label": "运行总览"
        },
        {
            "key": "tab-2",
            "label": "设备明细"
        }
    ],
    "activeTab": "tab-1"
};
export const attr = {
    "w": 640,
    "h": 420,
    "x": 0,
    "y": 0,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": 1
};
export const containerConfig = {
    "padding": 12,
    "contentOffsetTop": 44,
    "contentOffsetLeft": 0,
    "contentOffsetRight": 0,
    "contentOffsetBottom": 0,
    "overflow": "hidden",
    "layout": "free",
    "background": "transparent",
    "border": {
        "width": 1,
        "color": "rgba(255, 255, 255, 0.2)",
        "style": "solid",
        "radius": 4
    },
    "flexConfig": {
        "direction": "row",
        "justifyContent": "flex-start",
        "alignItems": "flex-start",
        "gap": 10
    },
    "flexItemAutoWidth": false,
    "gridConfig": {
        "columns": 2,
        "rows": 2,
        "gap": 10
    }
};
export const createDefaults = () => ({ option: structuredClone(option), attr: structuredClone(attr), containerConfig: structuredClone(containerConfig), preview: { overFlowHidden: false } });
