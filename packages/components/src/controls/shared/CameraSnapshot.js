const controlKeys = ['enabled', 'enableDamping', 'dampingFactor', 'autoRotate', 'autoRotateSpeed',
    'enablePan', 'enableRotate', 'enableZoom', 'screenSpacePanning', 'panSpeed', 'rotateSpeed', 'zoomSpeed',
    'minDistance', 'maxDistance', 'minPolarAngle', 'maxPolarAngle', 'minAzimuthAngle', 'maxAzimuthAngle', 'minZoom', 'maxZoom'];

export function captureCameraSnapshot(scene) {
    const camera = scene.camera?.instance, controls = scene.controls?.instance;
    if (!camera) return null;
    return {
        position: camera.position.clone(), quaternion: camera.quaternion.clone(), up: camera.up.clone(),
        fov: camera.fov, near: camera.near, far: camera.far, zoom: camera.zoom, layers: camera.layers.mask,
        exposure: scene.renderer?.instance?.toneMappingExposure, target: controls?.target?.clone(),
        controls: controls ? Object.fromEntries(controlKeys.map(key => [key, controls[key]])) : null
    };
}

export function restoreCameraSnapshot(scene, saved) {
    const camera = scene.camera?.instance, controls = scene.controls?.instance;
    if (!saved || !camera) return;
    camera.position.copy(saved.position); camera.quaternion.copy(saved.quaternion); camera.up.copy(saved.up);
    for (const key of ['fov', 'near', 'far', 'zoom']) camera[key] = saved[key];
    camera.layers.mask = saved.layers;
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    if (controls && saved.controls) Object.assign(controls, saved.controls);
    if (controls?.target && saved.target) controls.target.copy(saved.target);
    if (scene.renderer?.instance) scene.renderer.instance.toneMappingExposure = saved.exposure;
    scene.getRuntimeService?.('render')?.invalidate('camera-exit');
}
