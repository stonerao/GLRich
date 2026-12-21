/** @typedef {{id:string,name:string,deviceCode:string,type:string,position:number[],source:string,heading:number,tilt:number,fov:number,range:number,baseY:number,mountHeight:number,iconStyle:string,status:string,streamUrl:string,plan?:{sheetId:string,sourceHash:string},[key:string]:any}} CameraPoint */
export const clonePoints = value => JSON.parse(JSON.stringify(value));

/** @returns {CameraPoint} */
export function cameraPoint(value) {
    const point = clonePoints(value);
    if (!Array.isArray(point.position) && point.position) point.position = [point.position.x, point.position.y, point.position.z];
    return point;
}

/** 工业点位保持安装面的 Y 与安装高度一致；通用旧点位不走此协议。 */
export function validateCameraPoints(values, sourceHash = '') {
    if (!Array.isArray(values)) throw new Error('点位必须是数组');
    const points = values.map(cameraPoint), ids = new Set(), codes = new Set();
    for (const point of points) {
        if (!point.id || ids.has(point.id)) throw new Error('点位 ID 缺失或重复');
        if (!point.name?.trim() || !point.deviceCode?.trim() || codes.has(point.deviceCode)) throw new Error('名称、设备编号不能为空，编号不能重复');
        if (!['formal', 'planned', 'cad', 'demo', 'simulation'].includes(point.source)) throw new Error('点位来源无效');
        if (!Array.isArray(point.position) || point.position.length !== 3 || !point.position.every(Number.isFinite)) throw new Error('点位坐标无效');
        for (const key of ['heading', 'tilt', 'fov', 'range', 'baseY', 'mountHeight']) if (!Number.isFinite(point[key])) throw new Error(`${point.name} 的 ${key} 无效`);
        if (point.mountHeight < 0 || point.range <= 0 || point.fov <= 0 || point.fov >= 180 || Math.abs(point.tilt) > 90) throw new Error('安装高度、距离或视角超出范围');
        if (Math.abs(point.position[1] - point.baseY - point.mountHeight) > 0.0011) throw new Error('点位高度必须等于安装面高度与安装高度之和');
        if (!['badge', 'flat', 'pin'].includes(point.iconStyle) || !['normal', 'alarm', 'offline', 'unknown'].includes(point.status)) throw new Error('图标或状态无效');
        if (point.streamUrl && !/^https?:\/\//i.test(point.streamUrl)) throw new Error('视频地址需为 HTTP(S)');
        if (sourceHash && !['demo', 'simulation'].includes(point.source) && point.plan?.sourceHash !== sourceHash) throw new Error('图纸来源模型版本不同，需要重新核对配准');
        ids.add(point.id); codes.add(point.deviceCode);
    }
    return points;
}

/** @param {number[]} position @param {Record<string,any>} options @returns {CameraPoint} */
export function createCameraPoint(position, options = {}) {
    const baseY = Number(position[1]), mountHeight = Number(options.mountHeight ?? 4);
    return cameraPoint({ id: options.id || globalThis.crypto.randomUUID(), name: options.name || '新摄像头', deviceCode: options.deviceCode,
        type: 'camera', source: 'planned', planned: true, iconStyle: 'badge', status: 'unknown', heading: 0, tilt: 20, fov: 60, range: 35,
        streamUrl: '', installation: '待核对安装面', ...options, baseY, mountHeight, position: [position[0], baseY + mountHeight, position[2]] });
}

export class CameraPointDraft {
    constructor(points, sourceHash = '') {
        this.sourceHash = sourceHash;
        this.saved = validateCameraPoints(points, sourceHash);
        this.points = clonePoints(this.saved);
        this.history = [];
        this.future = [];
        this.revision = 0;
    }
    get dirty() { return JSON.stringify(this.saved) !== JSON.stringify(this.points); }
    /** @param {{type:string,ids?:string[],id?:string,point?:any,patch?:Record<string,any>,position?:number[],name?:string,points?:any[]}} command */
    apply(command) {
        let next = clonePoints(this.points);
        const ids = new Set(command.ids || (command.id ? [command.id] : []));
        if (['patch', 'move', 'surface', 'remove', 'copy'].includes(command.type)) {
            if (!ids.size || [...ids].some(id => !next.some(point => point.id === id))) throw new Error('选择的点位不存在');
            if (next.some(point => ids.has(point.id) && ['demo', 'simulation'].includes(point.source))) throw new Error('模拟点位只读，不能作为正式点位修改');
        }
        if (command.type === 'add') next.push(cameraPoint(command.point));
        else if (command.type === 'replace') next = clonePoints(command.points);
        else if (command.type === 'remove') next = next.filter(point => !ids.has(point.id));
        else if (command.type === 'copy') {
            if (ids.size !== 1) throw new Error('复制需选择一个点位');
            const source = next.find(point => ids.has(point.id));
            next.push({ ...source, ...command.point, id: command.point?.id || globalThis.crypto.randomUUID(), position: [source.position[0] + 5, source.position[1], source.position[2]] });
        } else if (['patch', 'move', 'surface'].includes(command.type)) {
            for (const point of next.filter(value => ids.has(value.id))) {
                if (command.type === 'patch') {
                    const patch = command.patch || {};
                    if (['id', 'source', 'plan'].some(key => key in patch)) throw new Error('稳定身份和来源不可通过属性编辑修改');
                    Object.assign(point, patch);
                    if ('baseY' in patch || 'mountHeight' in patch) point.position[1] = point.baseY + point.mountHeight;
                } else {
                    if (!command.position?.every(Number.isFinite) || command.position.length !== 3) throw new Error('坐标无效');
                    if (command.type === 'surface') { point.baseY = command.position[1]; point.installation = command.name || '模型表面'; }
                    point.position = [command.position[0], point.baseY + point.mountHeight, command.position[2]];
                }
            }
        } else throw new Error('不支持的点位命令');
        next = validateCameraPoints(next, this.sourceHash);
        if (JSON.stringify(next) === JSON.stringify(this.points)) return;
        this.history.push(this.points); if (this.history.length > 50) this.history.shift();
        this.points = next; this.future = []; this.revision++;
    }
    undo() { if (this.history.length) { this.future.push(this.points); this.points = this.history.pop(); this.revision++; } }
    redo() { if (this.future.length) { this.history.push(this.points); this.points = this.future.pop(); this.revision++; } }
    discard() { this.points = clonePoints(this.saved); this.history = []; this.future = []; this.revision++; }
    accept() { this.saved = clonePoints(this.points); this.history = []; this.future = []; this.revision++; }
}
