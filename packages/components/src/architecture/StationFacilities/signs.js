import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { part } from '../../animation/FireDrill/geometry/batches.js';
import { palette } from '../../animation/FireDrill/geometry/palette.js';
const atlasSize = 2048;
const regions = {
    departures: [8, 8, 1472, 456],
    welcome: [8, 480, 1472, 136],
    passage: [8, 680, 608, 144],
    waiting: [640, 680, 808, 248],
    platform: [8, 1048, 1192, 220],
    service: [8, 1284, 1192, 304],
    gatePylon: [8, 1604, 450, 432],
    help: [480, 1604, 680, 432],
    poster: [1500, 8, 540, 1080],
    reader: [1500, 1104, 540, 888],
};
function type(ctx, text, x, y, size, color = '#f7f9ff', align = 'left') {
    ctx.font = '650 ' + size + 'px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
}
function timetable(ctx, x, y, w, h, size) {
    const titles = ['车次', '方向', '开点', '站台', '状态'];
    const rows = [
        ['G —', '杭州东', '—:—', '—', '候车'],
        ['D —', '温州北', '—:—', '—', '候车'],
        ['G —', '上海虹桥', '—:—', '—', '候车'],
        ['C —', '横店', '—:—', '—', '检票'],
    ];
    const line = h / (rows.length + 1);
    ctx.fillStyle = '#1253c0';
    ctx.fillRect(x, y, w, line);
    const columns = [0.025, 0.22, 0.48, 0.66, 0.82];
    titles.forEach((text, i) => type(ctx, text, x + w * columns[i], y + line / 2, size));
    rows.forEach((row, r) => {
        ctx.fillStyle = r % 2 ? '#0e214b' : '#0a1734';
        ctx.fillRect(x, y + line * (r + 1), w, line - 1);
        row.forEach((cell, c) => type(ctx, cell, x + w * columns[c], y + line * (r + 1.5), size, c === 4 ? (r === rows.length - 1 ? '#92efca' : '#b1c5f6') : '#f0f5ff'));
    });
}
const drawings = {
    departures(ctx, w, h) {
        type(ctx, '列 车 信 息', 30, 37, 42, '#f9e0a0');
        type(ctx, 'DEPARTURES  /  示意', w - 30, 37, 27, '#a9cbff', 'right');
        timetable(ctx, 28, 68, w - 56, h - 86, 36);
    },
    welcome(ctx, w, h) {
        type(ctx, '进 站 安 检', 28, h / 2, 35, '#e9effd');
        type(ctx, '义 乌 站 欢 迎 您', w / 2, h / 2, 71, '#ffd35c', 'center');
        type(ctx, 'ENTRANCE', w - 28, h / 2, 31, '#e9effd', 'right');
    },
    passage(ctx, w, h) {
        ctx.fillStyle = '#124129';
        ctx.fillRect(0, 0, w, h);
        type(ctx, '↓   安检通道', w / 2, h / 2, 84, '#9cf2b1', 'center');
    },
    waiting(ctx, w, h) {
        ctx.fillStyle = '#1248bd';
        ctx.fillRect(0, 0, w, h);
        type(ctx, '候  车  区', w / 2, h * .38, 98, '#ffffff', 'center');
        type(ctx, 'WAITING AREA', w / 2, h * .76, 43, '#eef4ff', 'center');
    },
    platform(ctx, w, h) {
        type(ctx, '←  17', 36, h * 0.41, 95, '#ffcf55');
        type(ctx, '16  →', w - 36, h * 0.41, 95, '#ffcf55', 'right');
        type(ctx, '站 台  /  PLATFORM', w / 2, h * 0.34, 48, '#ffe4a4', 'center');
        type(ctx, '车站  /  STATION', w / 2, h * 0.72, 32, '#b6dcf2', 'center');
    },
    service(ctx, w, h) {
        type(ctx, 'ⓘ    旅 客 服 务 中 心', w / 2, h * 0.4, 84, '#fff3d2', 'center');
        type(ctx, 'INFORMATION  ·  STATION', w / 2, h * 0.76, 38, '#ced8e9', 'center');
    },
    gatePylon(ctx, w, h) {
        type(ctx, '候 车', w / 2, h * 0.25, 65, '#ffd05f', 'center');
        type(ctx, 'WAITING HALL', w / 2, h * 0.47, 34, '#f5e5b9', 'center');
        type(ctx, '列 车 信 息', w / 2, h * 0.74, 37, '#abcfff', 'center');
    },
    help(ctx, w, h) {
        ctx.fillStyle = '#2f393d';
        ctx.fillRect(0, 0, w, h);
        type(ctx, '?', w / 2, h * 0.41, 213, '#fff0cc', 'center');
        type(ctx, '问 询 · INFORMATION', w / 2, h * 0.8, 42, '#fff0cc', 'center');
    },
    poster(ctx, w, h) {
        const wash = ctx.createLinearGradient(0, 0, w, h);
        wash.addColorStop(0, '#144fa0');
        wash.addColorStop(0.54, '#1886b4');
        wash.addColorStop(1, '#ed8354');
        ctx.fillStyle = wash;
        ctx.fillRect(0, 0, w, h);
        for (const [i, color] of ['#263e80', '#35a8be', '#c9795f', '#ffbb78'].entries()) {
            ctx.beginPath();
            ctx.moveTo(0, h * (0.57 + i * 0.068));
            ctx.bezierCurveTo(w * 0.28, h * 0.39, w * 0.69, h * 0.83, w, h * (0.38 + i * 0.13));
            ctx.lineTo(w, h);
            ctx.lineTo(0, h);
            ctx.fillStyle = color;
            ctx.fill();
        }
        type(ctx, '义 乌', w / 2, 220, 120, '#fff2d5', 'center');
        type(ctx, 'YI WU  ·  CHINA', w / 2, 348, 36, '#f1f8ff', 'center');
    },
    reader(ctx, w, h) {
        const glow = ctx.createLinearGradient(0, 0, 0, h);
        glow.addColorStop(0, '#153768');
        glow.addColorStop(1, '#060b15');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#73bee8';
        ctx.lineWidth = 9;
        ctx.strokeRect(w * 0.25, h * 0.19, w * 0.5, h * 0.31);
        type(ctx, '请刷证件', w / 2, h * 0.64, 65, '#f4f8ff', 'center');
        type(ctx, 'SCAN ID', w / 2, h * 0.78, 44, '#a9c7ef', 'center');
    },
};
export function createSigns() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = atlasSize;
    const ctx = canvas.getContext('2d');
    for (const [sign, draw] of Object.entries(drawings)) {
        const [x, y, w, h] = regions[sign];
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = '#0a1220';
        ctx.fillRect(-4, -4, w + 8, h + 8);
        draw(ctx, w, h);
        ctx.restore();
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new MeshBasicMaterial({ name: '导视与显示屏图集', map: texture, toneMapped: false });
    return (parent, sign, width, height, position, yaw = 0, frame = true) => {
        const [x, y, w, h] = regions[sign];
        const geometry = new PlaneGeometry(width, height);
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, (x + 3 + uv.getX(i) * (w - 6)) / atlasSize, 1 - (y + h - 3 - uv.getY(i) * (h - 6)) / atlasSize);
        }
        if (frame) {
            part(parent, palette.graphite, [width + 0.12, height + 0.12, 0.14], [position[0] - Math.sin(yaw) * 0.071, position[1], position[2] - Math.cos(yaw) * 0.071]).rotation.y = yaw;
        }
        const screen = new Mesh(geometry, material);
        screen.name = sign;
        screen.position.set(...position);
        screen.rotation.y = yaw;
        parent.add(screen);
    };
}
