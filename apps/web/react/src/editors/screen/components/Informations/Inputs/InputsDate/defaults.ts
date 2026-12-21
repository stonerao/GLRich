export const option = {
    "rangeMode": "legacy",
    "rangePreset": "custom",
    "rangeComparison": "none",
    "timeZone": "Asia/Shanghai",
    "themePreset": "inherit",
    "comparisonRange": null,
    "comparisonDateStart": "",
    "comparisonDateEnd": "",
    "filterScope": "",
    "filterLabel": "",
    "dataMode": "bound",
    "filterField": "time",
    "enabled": true,
    "formattedDate": "",
    "formattedDateStart": "",
    "formattedDateEnd": "",
    "componentInteractEventKey": "date",
    "isPanel": 0,
    "dataset": 1793607181999,
    "defaultType": "static",
    "differUnit": [
        "d",
        "d"
    ],
    "differValue": [
        0,
        0
    ]
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 260,
    "h": 32,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option), dataset: Date.now() } }; }
