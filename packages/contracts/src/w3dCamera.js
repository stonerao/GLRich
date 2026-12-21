export const w3dCameraDefaults = {
    type: 'perspective',
    fov: 45,
    near: 0.1,
    far: 10000,
    position: [10, 8, 15],
    lookAt: [0, 0, 0],
};

/** @param {number[]} position @param {number[]} lookAt @param {number} fov */
export function w3dOrthographicFrameSize(position, lookAt, fov) {
    const distance = Math.hypot(...position.map((value, axis) => value - lookAt[axis]));
    return 2 * distance * Math.tan(fov * Math.PI / 360);
}
