import * as THREE from 'three';

/** 与源云台节点、局部镜头偏移和视线一致；帧缓存与 GPU 状态由 cameraFeeds 管理。 */
export function sensorFrame(patrol, entry) {
    if (!entry) return null;
    const { fact: item, model, root } = entry;
    const drone = item.type === 'drone';
    const sensorName = patrol.options.sensorNodes[item.type];
    const sensor = model.getObjectByName(sensorName);
    if (!sensor) return null;
    const camera = entry.sensorCamera ||= new THREE.PerspectiveCamera(62, 1.6, 0.08, patrol.scene.camera.instance.far);
    camera.layers.mask = patrol.scene.camera.instance.layers.mask;
    camera.layers.disable(patrol.options.businessLayer);
    root.updateWorldMatrix(true, true);
    camera.position.set(0, drone ? -0.17 : 0, drone ? 0.36 : 0.19);
    sensor.localToWorld(camera.position);
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(sensor.getWorldQuaternion(new THREE.Quaternion()));
    const aim = camera.position.clone().addScaledVector(forward, drone ? 80 : 20);
    if (drone) aim.y -= 35;
    if (item.status.includes('巡视') && item.speed === 0 && item.inspectionTarget.entityId) aim.fromArray(item.inspectionTarget.position);
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    return { camera, subjectId: item.id, sampleTime: item.lastSeen, revision: patrol.frameRevision,
        paused: !!item.paused || patrol.snapshot?.operations?.playing === false,
        offline: !!item.offline || !patrol.connected() || !patrol.visible() || !root.visible, hiddenObjects: [root] };
}
