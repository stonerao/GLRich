/** @param {Record<string, any>} point @param {number} index */
export const cameraPointIdentity = (point, index = 0) => String(point.id ?? point.pointId ?? point.cameraId ?? point.deviceId ?? point.code ?? '').trim() || `camera_point_${index + 1}`;

/** @param {Record<string, any>[]} points */
export function validateCameraPointNames(points) {
    const names = new Set(), ids = new Set();
    points.forEach((point, index) => {
        const name = String(point.name || `摄像头点位${index + 1}`).trim().toLowerCase(), id = cameraPointIdentity(point, index);
        if (names.has(name)) throw new Error('点位名称重复：' + String(point.name));
        if (ids.has(id)) throw new Error('点位 ID 重复：' + id);
        names.add(name); ids.add(id);
    });
}
