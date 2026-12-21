import { cameraPoint, validateCameraPoints } from './points.js';

const pair = (code, value) => `${code}\n${value}\n`;
const rounded = value => Math.round(value * 1000) / 1000;

/** 仅解析源平面 LINE 和本系统 YHL_CAMERA；不推断任意 CAD 图元为摄像头。 */
export function parseCadEntities(text) {
    const rows = text.replace(/\r/g, '').trimEnd().split('\n');
    const entities = [];
    let section = '', current = null;
    for (let index = 0; index + 1 < rows.length; index += 2) {
        const code = Number(rows[index].trim()), value = rows[index + 1].trim();
        if (code === 0) {
            if (value === 'ENDSEC') section = '';
            current = { kind: value, fields: new Map(), data: '' };
            if (section === 'ENTITIES') entities.push(current);
        } else if (current) {
            if (current.kind === 'SECTION' && code === 2) section = value;
            if (code === 1000 && current.fields.get(1001) === 'YHL_CAMERA') current.data += value;
            else current.fields.set(code, value);
        }
    }
    return entities;
}

export function importCameraDxf(text, sourceHash) {
    const cameras = parseCadEntities(text).filter(item => item.kind === 'INSERT' && item.fields.get(2) === 'YHL_CAMERA');
    if (!cameras.length) throw new Error('未找到 YHL_CAMERA 摄像头块；普通底图请手工布点');
    return validateCameraPoints(cameras.map(item => {
        if (!item.data) throw new Error('摄像头块缺少稳定编号与图纸来源');
        const source = JSON.parse(decodeURIComponent(item.data));
        if (source.sourceHash !== sourceHash) throw new Error('图纸来源模型版本不同，需要重新核对配准');
        const point = cameraPoint(source), position = [Number(item.fields.get(10)), Number(item.fields.get(30) || 0), -Number(item.fields.get(20))];
        return { ...point, position, heading: -Number(item.fields.get(50) || 0), baseY: position[1] - point.mountHeight };
    }), sourceHash);
}

export function importCameraJson(text, sourceHash) {
    const value = JSON.parse(text);
    if (value.version !== 1 || value.sourceHash !== sourceHash) throw new Error('点位文件版本或图纸来源不匹配');
    return validateCameraPoints(value.points, sourceHash);
}

export function cameraImportReview(current, incoming, sourceHash) {
    const points = validateCameraPoints(incoming, sourceHash), existing = new Map(current.map(point => [point.id, cameraPoint(point)]));
    return points.map(point => {
        const previous = existing.get(point.id);
        const conflict = current.some(value => value.id !== point.id && value.deviceCode === point.deviceCode);
        const fields = previous ? Object.keys(point).filter(key => JSON.stringify(point[key]) !== JSON.stringify(previous[key])) : [];
        return { point, previous: previous || null, fields, conflict, kind: conflict ? 'conflict' : previous ? fields.length ? 'changed' : 'unchanged' : 'added', checked: !previous && !conflict };
    });
}

/** 未出现在文件中的点位保留；删除必须显式选择，导入不隐式删除。 */
export function applyCameraImport(current, review, sourceHash) {
    const next = new Map(current.map(point => [point.id, cameraPoint(point)]));
    for (const row of review) {
        if (!row.checked) continue;
        if (row.conflict) throw new Error('重复设备编号需要先处理');
        if (['demo', 'simulation'].includes(row.point.source)) throw new Error('不能导入模拟点位作为正式配置');
        next.set(row.point.id, row.point);
    }
    return validateCameraPoints([...next.values()], sourceHash);
}

export function exportCameraJson(points, sourceHash) {
    return JSON.stringify({ version: 1, sourceHash, points: validateCameraPoints(points, sourceHash) }, null, 2);
}

/** @param {Array<{layer:string,a:number[],b:number[]}>} lines */
export function exportCameraDxf(lines, points, sourceHash, annotations = []) {
    points = validateCameraPoints(points, sourceHash);
    let output = pair(0, 'SECTION') + pair(2, 'HEADER') + pair(9, '$ACADVER') + pair(1, 'AC1015') + pair(9, '$INSUNITS') + pair(70, 0) + pair(0, 'ENDSEC');
    const layers = [...new Set(['0', 'CAMERAS', 'NOTES', ...lines.map(line => line.layer)])];
    output += pair(0, 'SECTION') + pair(2, 'TABLES') + pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, layers.length);
    for (const layer of layers) output += pair(0, 'LAYER') + pair(2, layer) + pair(70, 0) + pair(62, 7) + pair(6, 'CONTINUOUS');
    output += pair(0, 'ENDTAB') + pair(0, 'TABLE') + pair(2, 'APPID') + pair(70, 1) + pair(0, 'APPID') + pair(2, 'YHL_CAMERA') + pair(70, 0) + pair(0, 'ENDTAB') + pair(0, 'ENDSEC');
    output += pair(0, 'SECTION') + pair(2, 'BLOCKS') + pair(0, 'BLOCK') + pair(8, 'CAMERAS') + pair(2, 'YHL_CAMERA') + pair(70, 0) + pair(10, 0) + pair(20, 0) + pair(30, 0) + pair(3, 'YHL_CAMERA') + pair(1, '');
    output += pair(0, 'CIRCLE') + pair(8, '0') + pair(10, 0) + pair(20, 0) + pair(30, 0) + pair(40, 2);
    output += pair(0, 'LINE') + pair(8, '0') + pair(10, 0) + pair(20, 0) + pair(30, 0) + pair(11, 0) + pair(21, 6) + pair(31, 0) + pair(0, 'ENDBLK') + pair(8, '0') + pair(0, 'ENDSEC');
    output += pair(0, 'SECTION') + pair(2, 'ENTITIES') + pair(999, `YHL_PLAN:${sourceHash}`);
    for (const line of lines) output += pair(0, 'LINE') + pair(8, line.layer) + pair(10, rounded(line.a[0])) + pair(20, rounded(-line.a[1])) + pair(30, 0) + pair(11, rounded(line.b[0])) + pair(21, rounded(-line.b[1])) + pair(31, 0);
    for (const annotation of annotations) {
        const text = annotation.text.replace(/[^\x20-\x7e]/g, char => `\\U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);
        output += pair(0, 'TEXT') + pair(8, 'NOTES') + pair(10, annotation.x) + pair(20, -annotation.z) + pair(30, 0) + pair(40, annotation.size || 5) + pair(1, text);
    }
    for (const point of points) {
        const [x, y, z] = point.position;
        const metadata = encodeURIComponent(JSON.stringify({ ...point, position: { x, y, z }, sourceHash }));
        output += pair(0, 'INSERT') + pair(8, 'CAMERAS') + pair(2, 'YHL_CAMERA') + pair(10, rounded(x)) + pair(20, rounded(-z)) + pair(30, rounded(y)) + pair(50, -point.heading) + pair(1001, 'YHL_CAMERA');
        for (let i = 0; i < metadata.length; i += 200) output += pair(1000, metadata.slice(i, i + 200));
        output += pair(0, 'TEXT') + pair(8, 'CAMERAS') + pair(10, rounded(x + 3)) + pair(20, rounded(-z)) + pair(30, 0) + pair(40, 2) + pair(1, point.deviceCode.replace(/[\r\n]/g, ' '));
    }
    let handle = 0;
    return (output + pair(0, 'ENDSEC') + pair(0, 'EOF')).replace(/^0\n(TABLE|LAYER|APPID|BLOCK|ENDBLK|LINE|CIRCLE|INSERT|TEXT)\n/gm, match => match + pair(5, (++handle).toString(16).toUpperCase()));
}

export function cadLinesFromDxf(text) {
    return parseCadEntities(text).filter(item => item.kind === 'LINE').map(item => ({ layer: item.fields.get(8) || '0', a: [Number(item.fields.get(10)), -Number(item.fields.get(20))], b: [Number(item.fields.get(11)), -Number(item.fields.get(21))] })).filter(line => [...line.a, ...line.b].every(Number.isFinite));
}
