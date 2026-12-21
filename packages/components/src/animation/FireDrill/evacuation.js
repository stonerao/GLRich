import { seatOffset, seatsPerRow, waitingSeatBays } from './geometry/seating/layout.js';
export const passageNames = { north: '北侧通道', center: '中央通道', west: '西向通道', south: '南侧通道' };
const groups = [
    { bay: '东-12', row: 5, seats: [17, 12, 8, 3], aisleZ: 94.1, passage: 'north', depart: 7.1 },
    { bay: '东-12', row: 6, seats: [1, 6, 10, 15], aisleZ: 97.5, passage: 'center', depart: 8.45 },
    { bay: '东-12', row: 2, seats: [1, 5, 10, 15], aisleZ: 101.9, passage: 'west', depart: 10.2 },
    { bay: '东-12', row: 4, seats: [2, 6, 9, 14], aisleZ: 106.2, passage: 'west', depart: 14.6 },
    { bay: '东-12', row: 8, seats: [3, 7, 10, 13], aisleZ: 110.3, passage: 'south', depart: 9.15 },
    { bay: '东-11', row: 8, seats: [2, 7, 11, 16], aisleZ: 81.85, passage: 'north', depart: 12.1 },
    { bay: '东-11', row: 4, seats: [1, 6, 12, 15], aisleZ: 78.4, passage: 'center', depart: 15.2 },
    { bay: '东-12', row: 8, seats: [0, 2, 5, 9], aisleZ: 113.8, passage: 'south', depart: 8.4 },
];
export const passengerCount = groups.reduce((count, { seats }) => count + seats.length, 0);
function pathPoints(x, z, passage, lane) {
    // 先沿座椅之间的过道走到端头，再进入主通道，避免穿过座椅和 4–21 导视柱。
    const innerX = Math.min(x, 15.85 - lane * 0.44);
    if (passage === 'north')
        return [[innerX, z], [15.65 - lane * 0.63, z - 4.4], [14.25 - lane * 0.51, 66 + lane * 0.52]];
    if (passage === 'center')
        return [[innerX, z], [Math.min(x, 9.1 - lane * 0.5), z - 5.9], [5.2 + lane * 0.8, 68 + lane * 0.72]];
    if (passage === 'west')
        return [[innerX, z], [5.1 + lane * 0.42, z - 0.9], [-8.5 + lane * 0.61, z - 4.2 + lane * 0.39]];
    return [[innerX, z], [10 - lane * 0.5, Math.max(z + 2, 114.9)], [5.2 + lane * 0.78, 120.6 - lane * 0.35]];
}
export function createEvacuationPaths(southBlocked) {
    return groups.flatMap(({ bay, row, seats, aisleZ, passage, depart }, groupIndex) => {
        const { position: [bayX, bayY, bayZ], rows } = waitingSeatBays.find(({ id }) => id === bay);
        const { position: [rowX, rowY, rowZ], reverse } = rows[row - 1];
        const forward = reverse ? -1 : 1;
        const route = southBlocked && passage === 'south' ? (groupIndex === 4 ? 'north' : 'center') : passage;
        return seats.map((seatIndex, index) => {
            const x = bayX + rowX + forward * seatOffset(seatIndex, seatsPerRow);
            const z = bayZ + rowZ;
            const seat = [x, bayY + rowY, z];
            const standZ = z + forward * 0.68;
            const departAt = depart + index * 0.85;
            const lane = (index + groupIndex) % 4;
            const speed = 2.58 + ((index * 3 + groupIndex) % 7) * 0.09;
            let time = departAt;
            let previous = [x, standZ];
            const path = [[departAt, x, standZ]];
            for (const [nextX, nextZ] of [[x, aisleZ], ...pathPoints(x, aisleZ, route, lane)]) {
                const distance = Math.hypot(nextX - previous[0], nextZ - previous[1]);
                if (distance < 0.01)
                    continue;
                time += distance / speed;
                path.push([time, nextX, nextZ]);
                previous = [nextX, nextZ];
            }
            return { seat, standZ, yaw: reverse ? Math.PI : 0, departAt, path, arrival: time, passage: route };
        });
    });
}
