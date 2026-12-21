import dayjs from 'dayjs';
export const option = {
    "componentInteractEventKey": "data",
    "dataMode": "auto",
    "placement": "horizontal-bottom",
    "totalNodes": 5,
    "nodesPerScreen": 5,
    "step": 1,
    "aggregate": false,
    "granularity": "day",
    "dateFormat": "YYYY/MM/DD",
    "pointType": "start",
    "pointDate": "2026-11-02",
    "initialIndex": 1,
    "labelRotate": 0,
    "nodeColor": "rgba(20,115,220,0.8)",
    "fontSize": 14,
    "activeNodeColor": "#1473dc",
    "lineColor": "rgba(20,115,220,0.8)",
    "showNavButtons": true,
    "autoPlay": true,
    "showPlayButton": true,
    "playInterval": 5,
    "loop": true,
    "currentIndex": 0,
    "currentValue": "",
    "currentLabel": "",
    "timeScope": "",
    "isPlaying": false,
    "dataset": [
        {
            "label": "节点1",
            "value": "1"
        },
        {
            "label": "节点2",
            "value": "2"
        },
        {
            "label": "节点3",
            "value": "3"
        },
        {
            "label": "节点4",
            "value": "4"
        },
        {
            "label": "节点5",
            "value": "5"
        }
    ]
};
export const attr = {
    "x": 50,
    "y": 50,
    "w": 600,
    "h": 80,
    "offsetX": 0,
    "offsetY": 0,
    "zIndex": -1
};
export function createDefaults() { return { attr: structuredClone(attr), option: { ...structuredClone(option), pointDate: dayjs().format('YYYY-MM-DD') } }; }
