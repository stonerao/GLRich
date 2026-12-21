export const facilityTransform = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
export const departureBoardDefaults = { ...facilityTransform, rotateTimetable: true };

/** @returns {import('../types.js').ComponentMetadata} */
function facility(displayName, description, defaultConfig) {
    return { displayName, description, category: 'geometry', icon: 'icon-model', defaultConfig, configSchema: [] };
}

export function createTicketGatesMetadata() {
    return facility('站内检票口', '车站 F2 东西两侧检票闸机、排队栏杆和发光导视。', facilityTransform);
}

export function createDepartureBoardsMetadata() {
    const metadata = facility('站内车次大屏', '候车厅东西侧和进站扶梯上方的车次信息屏。', departureBoardDefaults);
    metadata.configSchema = [{ key: 'rotateTimetable', label: '轮播车次示例', type: 'boolean' }];
    return metadata;
}

export function createServiceDesksMetadata() {
    return facility('站内问询台', '车站 F2 南北两座旅客服务岛，含柜台和问询导视灯箱。', facilityTransform);
}
