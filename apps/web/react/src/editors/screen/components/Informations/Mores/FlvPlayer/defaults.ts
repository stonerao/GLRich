export const option = {
    "dataset": "",
    "poster": "",
    "autoplay": true,
    "muted": true,
    "loop": false,
    "controls": false,
    "fit": "contain",
    "borderRadius": 10,
    "live": true,
    "autoReconnect": true,
    "reconnectInterval": 3000,
    "reconnectMaxCount": -1,
    "editorAutoPlay": false,
    "withCredentials": false,
    "authMode": "none",
    "authToken": "",
    "username": "",
    "password": "",
    "customHeaders": []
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
