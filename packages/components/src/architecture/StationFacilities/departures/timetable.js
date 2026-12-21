import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
const services = [
    ['G1348', '长沙南', '上海虹桥', '14:35', '10B', '停止检票'],
    ['G7193', '上海南', '丽水', '14:41', '6A / 6B', '正在检票'],
    ['G7478', '丽水', '阜阳西', '14:42', '11B', '正在检票'],
    ['G7326', '瑞安', '上海南', '14:49', '10A / 10B', '正在候车'],
    ['G7644', '本站', '徐州东', '14:56', '16A / 16B', '正在候车'],
    ['G7495', '黄山北', '苍南', '15:02', '7A', '列车晚点'],
    ['G1968', '温州北', '郑州东', '15:08', '19B', '正在候车'],
    ['D3236', '福州南', '南京南', '15:16', '8B', '正在候车'],
    ['G1636', '福州', '上海虹桥', '15:48', '10A', '正在候车'],
    ['C3511', '杭州东', '横店', '15:56', '3B', '正在候车'],
    ['G7760', '温州南', '合肥南', '16:29', '11A / 11B', '正在候车'],
    ['G2334', '贵阳北', '宁海', '16:52', '10B', '正在候车'],
    ['G230', '温州南', '南京南', '16:58', '11B', '正在候车'],
    ['G1380', '昆明南', '南京南', '17:47', '11B', '正在候车'],
    ['G1334', '重庆西', '上海虹桥', '19:15', '11A', '正在候车'],
    ['D378', '深圳北', '上海南', '19:22', '18B', '正在候车'],
    ['G7112', '温州北', '南京', '19:30', '19B', '正在候车'],
    ['G1392', '昆明南', '芜湖', '19:31', '10B', '列车晚点'],
    ['G7366', '江山', '上海虹桥', '19:38', '11A / 11B', '正在候车'],
    ['G7338', '平阳', '上海虹桥', '19:44', '10A / 10B', '正在候车'],
    ['G1328', '六盘水', '上海虹桥', '19:50', '11B', '正在候车'],
    ['G1606', '平潭', '南京南', '19:54', '10B', '正在候车'],
    ['G3131', '太原南', '温州北', '20:52', '17B', '正在候车'],
    ['C3613', '上海虹桥', '横店', '22:01', '16B', '正在候车'],
];
const statusColors = {
    正在检票: '#64fc9f',
    停止检票: '#ff777c',
    正在候车: '#eff6ff',
    列车晚点: '#ffd060',
};
const columns = [
    ['车次', 'Train', 23],
    ['始发站', 'From', 151],
    ['终到站', 'To', 337],
    ['开点', 'Time', 529],
    ['检票口', 'Gate', 640],
    ['状态', 'Status', 826],
];
const width = 2048;
const faceHeight = 1024;
const stripHeight = 2048;
const servicesPerTable = services.length / 2;
const rowsBottom = 930 / faceHeight;
function surface(height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return { ctx, map };
}
function text(ctx, value, x, y, size, color, align = 'left') {
    ctx.save();
    ctx.translate(x, y);
    // 箱体比贴图宽，压缩字形横向比例，避免映射后字体变扁。
    ctx.scale(0.52, 1);
    ctx.font = `600 ${size}px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(value, 0, 0);
    ctx.restore();
}
export function createTimetableTextures(entrance = false) {
    const face = surface(faceHeight);
    const rows = surface(stripHeight);
    const half = width / 2;
    const tableWidth = half;
    const rightTable = width - tableWidth;
    const tableScale = tableWidth / half;
    const headerY = entrance ? 0 : 130;
    const rowsTop = (entrance ? 188 : 229) / faceHeight;
    const rowCount = entrance ? 16 : servicesPerTable;
    const rowHeight = stripHeight / rowCount;
    face.ctx.fillStyle = '#080f24';
    face.ctx.fillRect(0, 0, width, faceHeight);
    face.ctx.fillStyle = entrance ? '#1648db' : '#103ba8';
    face.ctx.fillRect(0, headerY, width, rowsTop * faceHeight - headerY);
    face.ctx.fillStyle = '#1252c6';
    face.ctx.fillRect(0, rowsBottom * faceHeight, width, entrance ? faceHeight * (1 - rowsBottom) : 8);
    if (entrance) {
        text(face.ctx, '中国铁路客户服务中心 12306', tableWidth / 2, 978, 46, '#dceaff', 'center');
        text(face.ctx, '开车前3分钟停止检票 · 演示时刻', (rightTable + width) / 2, 978, 46, '#dceaff', 'center');
    }
    else {
        text(face.ctx, '车站', 24, 67, 70, '#f8ce6c');
        text(face.ctx, '列车出发信息', half, 66, 86, '#ffffff', 'center');
        text(face.ctx, 'DEPARTURES', width - 25, 67, 55, '#c4dbff', 'right');
        text(face.ctx, '请留意检票状态，提前到达检票口', 24, 978, 49, '#dceaff');
        text(face.ctx, '演示时刻', width - 25, 978, 49, '#c4dbff', 'right');
    }
    for (const left of [0, rightTable]) {
        face.ctx.save();
        face.ctx.translate(left, 0);
        face.ctx.scale(tableScale, 1);
        for (const [chinese, english, x] of columns) {
            text(face.ctx, chinese, x, entrance ? 60 : 162, entrance ? 71 : 53, '#ffffff');
            text(face.ctx, english, x, entrance ? 144 : 205, entrance ? 42 : 32, '#bcdaff');
        }
        face.ctx.restore();
    }
    if (!entrance) {
        face.ctx.fillStyle = '#6792f1';
        face.ctx.fillRect(half - 2, 130, 4, rowsTop * faceHeight - 130);
    }
    for (let index = 0; index < rowCount; index++) {
        const top = index * rowHeight;
        rows.ctx.fillStyle = index % 2 ? (entrance ? '#1648cd' : '#164398') : '#0c1935';
        rows.ctx.fillRect(0, Math.floor(top), width, Math.ceil(rowHeight) + 1);
        const serviceIndex = index % servicesPerTable;
        for (const [table, service] of [services[serviceIndex], services[servicesPerTable + serviceIndex]].entries()) {
            rows.ctx.save();
            rows.ctx.translate(table * rightTable, 0);
            rows.ctx.scale(tableScale, 1);
            service.forEach((cell, column) => {
                const color = column === 5 ? statusColors[service[5]] : '#f2f7ff';
                text(rows.ctx, cell, columns[column][2], top + rowHeight / 2, (column === 4 ? 59 : 68) * (entrance ? 0.93 : 1), color);
            });
            rows.ctx.restore();
        }
    }
    if (!entrance) {
        rows.ctx.fillStyle = '#6792f1';
        rows.ctx.fillRect(half - 2, 0, 4, stripHeight);
    }
    rows.map.wrapT = RepeatWrapping;
    rows.map.repeat.y = rows.map.offset.y = 0.5;
    return { face: face.map, rows: rows.map, rowsTop, rowsBottom };
}
