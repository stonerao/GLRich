export const plantCameraPoints = Array.from({ length: 4 }, (_, index) => ({
    name: '示例监控 ' + (index + 1), cameraIndexCode: 'demo-camera-' + (index + 1),
    area: '示例区域', position: { x: index % 2 * 20, z: Math.floor(index / 2) * 20 }
}));
