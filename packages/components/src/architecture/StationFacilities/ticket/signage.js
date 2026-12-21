import { CanvasTexture, ExtrudeGeometry, Mesh, MeshBasicMaterial, Path, PlaneGeometry, Shape, SRGBColorSpace, } from 'three';
const size = 2048;
const rects = {
    header: [12, 12, 1410, 224],
    portrait: [12, 260, 680, 1460],
    divider: [720, 260, 1250, 232],
    wait: [720, 520, 840, 132],
    accessible: [1610, 520, 350, 282],
    neutral: [720, 684, 780, 130],
    example: [720, 850, 690, 282],
};
function text(ctx, value, x, y, size, color, align = 'left') {
    ctx.font = '600 ' + size + 'px "Microsoft YaHei", sans-serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
}
const rows = [
    ['示例 A', '上海虹桥', '14:35', '10', '停止检票'],
    ['示例 B', '阜阳西', '14:42', '11', '正在检票'],
    ['示例 C', '上海南', '14:49', '10', '正在候车'],
    ['示例 D', '宁海', '15:10', '11', '正在候车'],
    ['示例 E', '南京南', '15:48', '10', '正在候车'],
    ['示例 F', '合肥', '16:29', '11', '正在候车'],
    ['示例 G', '芜湖', '16:52', '10', '正在候车'],
    ['示例 H', '杭州东', '16:58', '11', '正在候车'],
];
function schedule(ctx, width, lineHeight, font, count, includePlatforms) {
    const headings = ['车次', '终到站', '开点', '站台', '状态'];
    const columns = [0.022, 0.192, 0.435, 0.595, 0.732];
    ctx.fillStyle = '#1552cf';
    ctx.fillRect(0, 0, width, lineHeight);
    headings.forEach((label, i) => text(ctx, label, columns[i] * width, lineHeight / 2, font, '#ffffff'));
    rows.slice(0, count).forEach((row, index) => {
        ctx.fillStyle = index % 2 ? '#172c79' : '#111825';
        ctx.fillRect(0, lineHeight * (index + 1), width, lineHeight);
        row.forEach((label, i) => {
            const color = index === 0 ? '#ff6860' : index === 1 ? '#59ed86' : '#eaf3ff';
            text(ctx, !includePlatforms && i === 3 ? '—' : label, columns[i] * width, lineHeight * (index + 1.5), font, color);
        });
    });
}
function signAtlas() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    function paint(key, background, draw) {
        const [x, y, width, height] = rects[key];
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = background;
        ctx.fillRect(-5, -5, width + 10, height + 10);
        draw(width, height);
        ctx.restore();
    }
    paint('header', '#07112c', (w, h) => {
        schedule(ctx, w, 54, 39, 2, false);
        ctx.fillStyle = '#1444a7';
        ctx.fillRect(0, 162, w, h - 162);
        text(ctx, '展示画面   请在一米线外排队等候', w / 2, 193, 32, '#f4f8ff', 'center');
    });
    paint('portrait', '#0c247e', (w, h) => {
        schedule(ctx, w, 70, 34, 8, true);
        text(ctx, '旅客乘车提示', w / 2, 738, 58, '#ffffff', 'center');
        text(ctx, '按车站公告确认检票时间', 38, 866, 38, '#e6efff');
        text(ctx, '请在一米线外依次排队', 38, 948, 38, '#e6efff');
        text(ctx, '提前备好乘车证件', 38, 1030, 38, '#e6efff');
        text(ctx, '示例车次  ·  DISPLAY ONLY', w / 2, h - 74, 28, '#c1ddff', 'center');
    });
    paint('divider', '#c13d33', (w, h) => {
        const gradient = ctx.createLinearGradient(0, 0, w, h);
        gradient.addColorStop(0, '#a5292e');
        gradient.addColorStop(1, '#d65123');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);
        text(ctx, '车站    STATION', w / 2, h / 2, 94, '#fff3de', 'center');
    });
    paint('wait', '#292726', (w, h) => text(ctx, '一 米 线  /  WAIT HERE', w / 2, h / 2, 55, '#f6d487', 'center'));
    paint('accessible', '#dfbd35', (w) => {
        text(ctx, '♿︎', w / 2, 107, 146, '#28271e', 'center');
        text(ctx, '重点旅客通道', w / 2, 211, 41, '#28271e', 'center');
    });
    paint('neutral', '#22282f', (w, h) => text(ctx, '检 票 口  /  GATE', w / 2, h / 2, 66, '#ffce64', 'center'));
    paint('example', '#22282f', (w, h) => {
        text(ctx, '11B', w / 2, h * 0.43, 175, '#ffca46', 'center');
        text(ctx, '检 票 口', w / 2, h * 0.83, 44, '#ffdb85', 'center');
    });
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    return new MeshBasicMaterial({ name: '检票口屏幕图集', map, toneMapped: false });
}
export function createTicketSigns() {
    const material = signAtlas();
    return (parent, key, width, height, position) => {
        const [x, y, w, h] = rects[key];
        const geometry = new PlaneGeometry(width, height);
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) {
            uv.setXY(i, (x + 3 + uv.getX(i) * (w - 6)) / size, 1 - (y + h - 3 - uv.getY(i) * (h - 6)) / size);
        }
        const mesh = new Mesh(geometry, material);
        mesh.name = key;
        mesh.position.set(...position);
        parent.add(mesh);
        return mesh;
    };
}
function fontShapes() {
    const one = new Shape();
    one.moveTo(0.04, 0.62);
    one.lineTo(0.04, 0.79);
    one.lineTo(0.33, 1);
    one.lineTo(0.49, 1);
    one.lineTo(0.49, 0);
    one.lineTo(0.31, 0);
    one.lineTo(0.31, 0.81);
    one.lineTo(0.04, 0.62);
    const zero = new Shape();
    zero.absellipse(0.35, 0.5, 0.34, 0.51, 0, 2 * Math.PI, false);
    const counter = new Path();
    counter.absellipse(0.35, 0.5, 0.17, 0.345, 0, 2 * Math.PI, true);
    zero.holes.push(counter);
    const letter = new Shape();
    letter.moveTo(0.045, 0);
    letter.lineTo(0.045, 1);
    letter.lineTo(0.39, 1);
    letter.bezierCurveTo(0.77, 1, 0.78, 0.63, 0.59, 0.523);
    letter.bezierCurveTo(0.87, 0.41, 0.79, 0, 0.42, 0);
    letter.lineTo(0.045, 0);
    const upper = new Path();
    upper.moveTo(0.228, 0.59);
    upper.lineTo(0.379, 0.59);
    upper.bezierCurveTo(0.569, 0.59, 0.563, 0.841, 0.379, 0.841);
    upper.lineTo(0.228, 0.841);
    upper.lineTo(0.228, 0.59);
    const lower = new Path();
    lower.moveTo(0.228, 0.157);
    lower.lineTo(0.42, 0.157);
    lower.bezierCurveTo(0.637, 0.157, 0.635, 0.441, 0.42, 0.441);
    lower.lineTo(0.228, 0.441);
    lower.lineTo(0.228, 0.157);
    letter.holes.push(upper, lower);
    const c = new Shape();
    const opening = Math.PI / 4.4;
    c.absarc(.5, .5, .5, opening, 2 * Math.PI - opening, false);
    c.absarc(.5, .5, .326, 2 * Math.PI - opening, opening, true);
    c.closePath();
    return { '0': zero, '1': one, B: letter, C: c };
}
export function createLitNumbers() {
    const face = new MeshBasicMaterial({ name: '编号发光正面', color: '#fff074', toneMapped: false });
    const edge = new MeshBasicMaterial({ name: '编号琥珀侧面', color: '#c38719', toneMapped: false });
    const glyphs = Object.fromEntries(Object.entries(fontShapes()).map(([key, shape]) => [
        key, new ExtrudeGeometry(shape, { curveSegments: 14, steps: 1, depth: 0.085, bevelEnabled: false }),
    ]));
    return (parent, label, centerY, z, scale = 0.3) => {
        const spacing = 0.69 * scale;
        [...label].forEach((character, index) => {
            const mesh = new Mesh(glyphs[character], [face, edge]);
            mesh.name = character;
            mesh.scale.setScalar(scale);
            mesh.position.set((index - (label.length - 1) / 2) * spacing - 0.32 * scale, centerY - scale / 2, z);
            parent.add(mesh);
        });
    };
}
