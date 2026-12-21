/** 监控安装坐标与工序看板的业务定位点分别取自同一不可变配置，彼此不推算。 */
export function compileCameraSources(cameraPoints) {
    return cameraPoints.filter(point => point.monitor).map(point => ({
        ...point.monitor,
        id: point.id,
        name: point.name,
        type: 'camera',
        cameraIndexCode: point.cameraIndexCode,
        area: point.area,
        position: [...point.monitorPosition],
        businessPosition: [...point.position]
    }));
}
