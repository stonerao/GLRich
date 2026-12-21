export const POINT_ICON_STYLES = [
    { id: 'badge', name: '立体徽章', description: '默认 · 延续摄像头质感' },
    { id: 'flat', name: '简洁圆标', description: '适合密集点位' },
    { id: 'pin', name: '精准定位', description: '尖端标识实际位置' }
];

export const DEFAULT_ICON_STYLE = 'badge';
export const POINT_ICON_WORLD_SIZE = 1.6;
export const POINT_ICON_ANCHOR = { x: 0.5, y: 0 };

const glyphs = {
    speaker: '<path d="M3 9h4l6-5v16l-6-5H3V9ZM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14"/>',
    unknown: '<path d="M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4M12 18h.01"/><circle cx="12" cy="12" r="10"/>',
    camera: '<path d="m5 3 16 9-4 6L1 9Z" fill="white" stroke="none"/><path d="m18 18 3 2 2-4-3-1M7 13l-3 4H1v4M4 17h5l3-3"/>',
    hydrant: '<path d="M8 6a4 4 0 0 1 8 0M7 6h10M8 7v13h8V7M6 21h12M8 11H4v6h4m8-6h4v6h-4M3 10v8m18-8v8M10 3h4"/><circle cx="12" cy="13" r="2"/>',
    sensor: '<rect x="7" y="4" width="10" height="17" rx="3"/><circle cx="12" cy="10" r="2"/><path d="M10 17h4M4 6a8 8 0 0 0 0 8M20 6a8 8 0 0 1 0 8"/>',
    alarm: '<path d="M6 17v-6a6 6 0 0 1 12 0v6M4 18h16v3H4ZM12 1v1M3 4l2 2M21 4l-2 2M1 11h2M21 11h2M10 11v3"/>'
};

export const POINT_TYPES = [
    { id: 'camera', name: '摄像头', color: '#168FD5' },
    { id: 'hydrant', name: '消防栓', color: '#D34B50' },
    { id: 'sensor', name: '传感器', color: '#168D78' },
    { id: 'alarm', name: '报警器', color: '#B87C12' },
    { id: 'speaker', name: '广播设备', color: '#7064B9' },
    { id: 'unknown', name: '待分类', color: '#718096' }
];

const icons = new Map();
const pinPath = 'M64 120C54 106 20 82 20 56a44 44 0 1 1 88 0c0 26-34 50-44 64Z';

function createSvg(type, style, status, selected) {
    const color = status === 'offline' ? '#718096' : type.color;
    let background;
    let outline;
    if (style === 'flat') {
        background = `<circle cx="64" cy="56" r="40" fill="${color}" stroke="white" stroke-width="3"/>`;
        outline = '<circle cx="64" cy="56" r="48"/>';
    } else if (style === 'pin') {
        background = `<path d="${pinPath}" fill="${color}" stroke="white" stroke-width="3"/>`;
        outline = `<path d="${pinPath}"/>`;
    } else {
        background = `<rect x="18" y="10" width="92" height="92" rx="32" fill="${color}" fill-opacity=".28"/>
            <rect x="24" y="16" width="80" height="80" rx="26" fill="${color}"/>
            <rect x="24" y="16" width="80" height="80" rx="26" fill="url(#depth)" stroke="${color}" stroke-width="3"/>
            <rect x="25" y="17" width="78" height="78" rx="25" fill="none" stroke="white" stroke-opacity=".65" stroke-width="2"/>
            <path d="m55 109 9 11 9-11Z" fill="${color}" stroke="white" stroke-opacity=".65" stroke-width="1.5"/>`;
        outline = '<rect x="17" y="9" width="94" height="94" rx="32"/>';
    }
    const selection = selected
        ? `<g fill="none" stroke="#08243B" stroke-width="9">${outline}</g><g fill="none" stroke="#8BD7FF" stroke-width="5">${outline}</g>`
        : '';
    const statusMark = status === 'normal' ? '' : `<circle cx="106" cy="19" r="14" fill="${status === 'alarm' ? '#DF3445' : '#435269'}" stroke="white" stroke-width="2"/>
        <g stroke="white" stroke-width="3" stroke-linecap="round">${status === 'alarm' ? '<path d="M106 11v9"/><circle cx="106" cy="26" r="1.5" fill="white" stroke="none"/>' : '<path d="m101 14 10 10m-10 0 10-10"/>'}</g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 128 128">
        <defs><linearGradient id="depth" x1="0" y1="0" x2="1" y2="1"><stop stop-color="white" stop-opacity=".18"/><stop offset=".5" stop-color="#041A31" stop-opacity=".12"/><stop offset="1" stop-color="#041A31" stop-opacity=".7"/></linearGradient></defs>
        ${selection}${background}<g transform="translate(40 32) scale(2)" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyphs[type.id]}</g>${statusMark}
    </svg>`;
}

export function getPointIcon(point, selected = false) {
    const type = POINT_TYPES.find(item => item.id === point.type);
    if (!type) return null;
    const style = POINT_ICON_STYLES.some(item => item.id === point.iconStyle) ? point.iconStyle : DEFAULT_ICON_STYLE;
    const status = point.status || 'normal';
    const key = `${type.id}:${style}:${status}:${selected}`;
    if (!icons.has(key)) icons.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(createSvg(type, style, status, selected))}`);
    return icons.get(key);
}

export function resolvePointIcon(point) {
    return { url: getPointIcon(point), selectedUrl: getPointIcon(point, true), color: '#ffffff', anchor: POINT_ICON_ANCHOR };
}

POINT_TYPES.forEach(type => { type.icon = getPointIcon({ type: type.id }); });
