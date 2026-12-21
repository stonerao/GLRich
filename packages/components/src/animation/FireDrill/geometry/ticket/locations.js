const diagonal = -Math.PI / 2 + 0.021;
const straight = -Math.PI / 2;
// 按用户俯视图从左到右记录。坐标取门前玻璃和门后的楼板开口，单位米。
export const ticketOpenings = [
    { door: [37.88, 9.9, -205.2], span: 6.7, yaw: diagonal },
    { door: [38.63, 9.9, -169.4], span: 6.6, yaw: diagonal },
    { door: [39.14, 9.9, -142.1], span: 6.45, yaw: diagonal },
    { door: [39.63, 9.9, -119.5], span: 5.8, yaw: diagonal },
    { door: [40.37, 9.72, -85.75], span: 6.1, yaw: diagonal },
    { door: [40.81, 9.72, -63.9], span: 6.2, yaw: diagonal },
    { door: [41.12, 9.72, -39.25], span: 5.9, yaw: straight },
    { door: [41.12, 9.72, -16.6], span: 6.0, yaw: straight },
    { door: [41.12, 9.72, 19.25], span: 6.0, yaw: straight },
    { door: [41.12, 9.72, 40.45], span: 6.0, yaw: straight },
    { door: [41.12, 9.72, 59.5], span: 7.0, yaw: straight, display: ['10B', '11B'] },
    { door: [41.12, 9.72, 88.6], span: 6.45, yaw: straight },
];
export const featuredOpening = ticketOpenings[10];
const westDiagonal = Math.PI / 2 + 0.021;
const westStraight = Math.PI / 2;
// 西侧玻璃门与后方下行通道逐处对齐，门牌沿用通用标识。
export const westOpenings = [
    { door: [-35.50, 9.9, -203.45], span: 7.05, yaw: westDiagonal },
    { door: [-34.71, 9.9, -166.62], span: 6.65, yaw: westDiagonal },
    { door: [-34.16, 9.9, -140.56], span: 5.55, yaw: westDiagonal },
    { door: [-33.68, 9.9, -118.02], span: 5.04, yaw: westDiagonal },
    { door: [-32.95, 9.72, -83.48], span: 5.95, yaw: westDiagonal },
    { door: [-32.50, 9.72, -62.61], span: 6.05, yaw: westDiagonal },
    { door: [-32.20, 9.72, -38.36], span: 5.80, yaw: westStraight },
    { door: [-32.20, 9.72, -17.46], span: 5.85, yaw: westStraight },
    { door: [-32.20, 9.72, 19.58], span: 5.85, yaw: westStraight },
    { door: [-32.20, 9.72, 41.56], span: 5.85, yaw: westStraight },
    { door: [-32.20, 9.72, 59.02], span: 5.85, yaw: westStraight },
    { door: [-32.20, 9.72, 88.45], span: 5.85, yaw: westStraight },
];
