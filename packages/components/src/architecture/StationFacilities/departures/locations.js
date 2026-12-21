// 米制坐标。扶梯前方两屏嵌在 F2 楼板前沿下方。
export const entranceBoards = [-19.6, 28.4].map((x, index) => ({
    id: '进站扶梯车次屏/' + (index + 1),
    position: [x, 8.23, 144.4],
    size: [19.0, 2.9],
}));
const hallScreenSize = [22.4, 4.6];
export const hallBoards = [
    { id: '候车厅西侧车次屏', position: [-28.98, 18.87, -8.6], yaw: Math.PI / 2, size: hallScreenSize },
    { id: '候车厅东侧车次屏', position: [37.74, 18.87, -8.6], yaw: -Math.PI / 2, size: hallScreenSize },
];
