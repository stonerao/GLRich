export const LOCATION_SIMULATOR_TEST_WS_URL = 'ws://localhost:3000/api/ws/location-simulator?sessionId=loc_abc';
export const LOCATION_SIMULATOR_START_MESSAGE = JSON.stringify({ type: 'start' });

export const createLocationSimulatorTransformFn = () => `// 定位模拟 WebSocket 数据转换
// data: ws://localhost:3000/api/ws/location-simulator?sessionId=loc_abc 推送的点位数组
// 返回值: [{ id, name, x, y, z }]
function transform(data) {
    return Array.isArray(data) ? data : [];
}`;

export function createLocationSimulatorSourcePatch(source) {
    return { mode: 'websocket', name: source.name || '定位模拟测试数据', useGlobalUrl: false,
        url: LOCATION_SIMULATOR_TEST_WS_URL, socketMessage: LOCATION_SIMULATOR_START_MESSAGE, autoReconnect: true,
        dataPath: '', socketProtocol: '', timeout: 30, reconnectPeriod: 3000, runOnLoad: true,
        transformFn: createLocationSimulatorTransformFn() };
}
