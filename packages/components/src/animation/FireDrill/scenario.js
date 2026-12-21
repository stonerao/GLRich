import { fireCabinetPosition } from './geometry/wayfinding-pylon.js';
import { cordonSections } from './cordon.js';
const floorY = 9.72;
export const point = (x, z, height = 0) => [x, floorY + height, z];
export const incident = point(30.85, 108.43, 0.49);
export const cabinetSlots = [-0.22, 0.28].map(x => [x, 0.66, 0.64]);
export const pickupTimes = [7.84, 8.19];
export const collectedAt = 8.25;
export const pickupDepartsAt = 8.65;
const [cabinetX, , cabinetZ] = fireCabinetPosition;
export const pickupCamera = { label: '导视柱取灭火器', position: point(cabinetX + 1.05, cabinetZ + 3.45, 3.28),
    target: point(cabinetX, cabinetZ + 0.52, 1.04), fov: 43 };
export const cordonCamera = { label: '警戒线布设', position: point(24.7, 122.7, 11.2),
    target: point(28.2, 107.9, 0.32), fov: 50 };
export const reviewCamera = { label: '热成像复核（模拟）', position: point(36.4, 113, 3.2),
    target: point(incident[0], incident[2], 0.49), fov: 47 };
export const fireDrillView = {
    id: 'fire-drill', label: 'F2 东侧火灾演练点', floor: 'all',
    position: point(11.4, 126, 8.6), target: point(27.85, 102.8, 1.35),
};
export const cameraViews = [
    { label: '座椅端头', position: point(36.4, 113, 3.2), target: point(29.4, 107.4, 0.9), fov: 51 },
    { label: '北侧通道', position: point(35.1, 94.3, 4.2), target: point(28.3, 105.8, 1.4), fov: 52 },
    { label: '南侧通道', position: point(25.2, 119, 5), target: point(27.2, 105.9, 1.55), fov: 55 },
    { label: '对侧全景', position: point(11.7, 102.4, 6.3), target: point(26.9, 104.1, 1.1), fov: 64 },
];
export const eventCategories = {
    control: '演练控制',
    alarm: '火情告警',
    monitor: '监控识别',
    dispatch: '调度联动',
    evacuation: '疏散警戒',
    suppression: '灭火处置',
    recovery: '复核恢复',
};
const signal = (time, category, device, action, result, actor = '消防联动') => [time, category, actor, action, undefined, { device, result }];
export const staff = [
    { id: '巡逻员 01', role: '初期处置', color: '#e2a731', origin: [15.15, 96] },
    { id: '巡逻员 02', role: '协同警戒', color: '#e2a731', origin: [15.35, 103] },
    { id: '站务员 01', role: '引导疏散', color: '#428bce', origin: [14.35, 109] },
    { id: '站务员 02', role: '引导与清点', color: '#428bce', origin: [12.8, 98] },
];
export const guardStaff = [
    { id: '警戒员 01', role: '北侧与检票墙侧', color: '#eb693f' },
    { id: '警戒员 02', role: '南侧与口门留守', color: '#eb693f' },
];
export const reviewStaff = [
    { id: '复核员 01', role: '值班负责人', color: '#72cbb5' },
    { id: '复核员 02', role: '消防设施值守', color: '#72cbb5' },
];
export const smokeAlarm = [1, 'alarm', '中控室', '收到感烟预警，立即通知值班席位核查。', '疑似火情',
    { device: 'beam', result: '烟雾报警（模拟）' }];
const commonEvents = [
    [0, 'alarm', '场景', '东侧候车座椅端头出现黑色浓烟，尚未出现明火。', '烟雾预警'],
    smokeAlarm,
    signal(1.6, 'monitor', 'image', '识别座椅端头黑色烟羽，与感烟报警归并。', '烟羽已识别（模拟）', '图像探测'),
    [2, 'monitor', '视频识别', '四路周边监控已弹出，供中控确认烟羽和疏散通道。', undefined, { device: 'video', result: '四路实时模拟' }],
    [3, 'dispatch', '中控室', '并行调度两名灭火巡逻员、两名疏散站务员、两名警戒员。两名复核员待命。', '调度响应'],
    [4, 'dispatch', '现场人员', '灭火、疏散、警戒三组共六人回执。警戒员携带警戒带和立柱出发。'],
    signal(4.2, 'dispatch', 'phone', '中控通知后接收现场调度回执。', '通话已确认（模拟）'),
    signal(4.5, 'dispatch', 'network', '核查消防监测的通信状态。', '在线（模拟）', '设施值守'),
    signal(4.7, 'dispatch', 'pressure', '读取末端压力状态，供中控评估供水条件。', '正常（模拟）', '设施值守'),
    [7, 'suppression', '巡逻员', '打开 4–21 导视柱消防柜，取用柜内灭火器。'],
    [collectedAt, 'suppression', '巡逻员', '从导视柱内取出两具灭火器，赶往起烟点。', undefined, { device: 'extinguisher', result: '两具已领取' }],
    [11, 'alarm', '视频识别', '座椅端头出现明火，中控室确认火情。', '火情确认'],
];
export function getScenario(mode) {
    const blocked = mode === 'blocked';
    const sprayStart = blocked ? 31 : 21;
    const fireOut = blocked ? 42 : 31;
    const reviewDispatch = fireOut + 7;
    const reviewArrival = fireOut + 15;
    const retrySpray = blocked ? { start: fireOut + 22, end: fireOut + 25.5 } : undefined;
    const checked = fireOut + (retrySpray ? 35 : 24);
    const finish = checked + 14;
    const events = [
        ...commonEvents,
        signal(6, 'evacuation', 'broadcast', blocked ? '启动改道广播，引导旅客走北侧、中央与西向通道。' : '启动疏散广播，引导旅客从四条通道离开。', '播报中（模拟）'),
        ...['north', 'center', 'west', 'exit'].map(device => signal(6.1, 'evacuation', device, '启用可用疏散方向的指示灯。', '已点亮（模拟）')),
        signal(6.2, 'evacuation', 'south', blocked ? '切换南侧路线状态，取消该方向导流。' : '启用南侧路线导流。', blocked ? '已取消指引（模拟）' : '已点亮（模拟）'),
        [13.7, 'evacuation', '警戒组', '警戒员到达布设位置，竖立放带端立柱，靠主通道口门保留。'],
        [14.1, 'evacuation', '警戒组', '开始分段拉设警戒带。安排人员由敞开的口门继续疏散。', '警戒布设与疏散'],
        ...cordonSections.map(({ label, end }) => [end, 'evacuation', '警戒组', `${label}固定完成。`]),
        [23.6, 'evacuation', '警戒组', '三段警戒线已完成，两人分别留守口门和检票墙侧。'],
        ...blocked ? [
            [5, 'evacuation', '站务员', '南侧通道受阻，中控指示旅客改走北侧、中央与西向通道。'],
            [17, 'alarm', '中控室', '烟势加重。中止巡逻员近距离处置，通知撤回并模拟请求增援。', '升级处置'],
            signal(17.1, 'evacuation', 'access', '核对受阻通道相关点位，保留隔离并从既定路线绕行。', '待现场核实（模拟）'),
            [26, 'suppression', '增援组', '抵达警戒点，接管初期处置和警戒。'],
        ] : [
            [19, 'suppression', '巡逻员', '两人到场，确认进出路线可用。警戒组继续完成外侧布设。'],
        ],
        [sprayStart, 'suppression', blocked ? '增援组' : '巡逻员', '开展模拟灭火，警戒与疏散同步进行。', '灭火与疏散', { device: 'extinguisher', result: '处置中（模拟）' }],
        [fireOut, 'recovery', '视频识别', '明火熄灭，残余烟雾正在消散，警戒线保留。', '灭火后观察', { device: 'video', result: '明火已熄灭（模拟）' }],
        signal(fireOut + 3, 'recovery', 'thermal', '切换第 4 路至模拟热成像，观察座椅端头余热。', '余热观察（模拟）', '中控室'),
        [reviewDispatch, 'recovery', '中控室／复核组', '烟势回落。通知值班负责人及消防设施值守员进场，两人回执。', '现场复核'],
        [reviewArrival, 'recovery', '复核组', '两人经受控口门到场，检查座椅端头、地面及周边通道。'],
        ...(retrySpray ? [
            [retrySpray.start - 4, 'alarm', '复核组', '热成像模拟发现局部余热点，暂缓解除警戒。复核人员退回口门。', '余热点再处置', { device: 'thermal', result: '发现余热点（模拟）' }],
            signal(retrySpray.start, 'suppression', 'extinguisher', '增援组重新进行模拟处置。', '补充处置中（模拟）', '增援组'),
            signal(retrySpray.end, 'recovery', 'thermal', '补充处置完成，复核组分批重新进场。', '复测中（模拟）', '复核组'),
            [fireOut + 30.5, 'recovery', '复核组', '第二次现场检查座椅和地面。', '现场复核'],
        ] : []),
        signal(checked - 3, 'recovery', 'thermal', '现场与视频交叉检查，余热回落且未发现复燃迹象。', '复核通过（模拟）', '复核组'),
        signal(checked - 1, 'recovery', 'pressure', '设施值守员完成末端压力状态复核。', '复核正常（模拟）', '设施值守'),
        [checked, 'recovery', '中控室／站务员', '现场复核和旅客清点完成，下令解除警戒并收带撤离。', '解除警戒'],
        [checked + 9.8, 'recovery', '警戒组', '三段警戒带及立柱已收回，两名警戒员撤离。'],
        ...['north', 'center', 'west', 'south', 'exit'].map(device => signal(finish - 0.3, 'recovery', device, '结束演练，恢复日常指示状态。', '恢复日常（模拟）')),
        signal(finish - 0.2, 'recovery', 'broadcast', '结束模拟应急广播。', '已结束（模拟）'),
        [finish, 'recovery', '中控室', '旅客与处置人员均已撤离，本次演练结束。', '演练完成'],
    ];
    events.sort((a, b) => a[0] - b[0]);
    return { blocked, sprayStart, fireOut, reviewDispatch, reviewArrival, retrySpray, checked, finish, events };
}
