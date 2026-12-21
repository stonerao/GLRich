export { robotModel } from './robot.js';
export { droneModel } from './drone.js';

export function updateInspectorModel(root, item, seconds) {
    root.rotation.y = item.heading;
    root.traverse((object) => {
        if (object.userData.rotor) object.rotation.y = (object.userData.rotorPhase || 0)
            + (item.height > 0.5 ? (item.offline ? item.lastSeen : seconds) * 42 * (object.userData.rotorDirection || 1) : 0);
        if (object.userData.rotorBlur) object.visible = item.height > 0.5;
        if (object.userData.sensor && item.status.includes('巡视') && item.speed === 0) object.rotation.y = Math.sin(seconds * 0.35) * 0.6;
    });
}
