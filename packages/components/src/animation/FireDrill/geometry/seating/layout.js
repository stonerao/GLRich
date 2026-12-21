import { ticketOpenings, westOpenings } from '../ticket/locations.js';
export const seatsPerRow = 20;
export const pitch = 0.602;
const benchOffsets = [-2.7, 2.7, -6.1, 6.1, -9.5, 9.5, -12.9, 12.9];
const benchHalfDepth = 0.75;
const gateAisleHalfWidth = 3.6;
const lastBayEnd = 115.2;
export function seatOffset(index, count) {
    return (index - (count - 1) / 2) * pitch;
}
export const waitingSeatBays = [-1, 1].flatMap(side => {
    const openings = side === 1 ? ticketOpenings : westOpenings;
    return openings.map(({ door: [, y, start] }, index) => {
        const next = openings[index + 1]?.door;
        const end = next?.[2] ?? lastBayEnd;
        const z = (start + end) / 2;
        const id = (side === 1 ? '东' : '西') + '-' + String(index + 1).padStart(2, '0');
        const position = [4 + side * 21.35, y, z];
        const rows = [];
        const halfSpan = (end - start) / 2 - gateAisleHalfWidth - benchHalfDepth;
        // 横跨两种楼面标高的组停在接缝北侧。
        const maxOffset = next && y !== next[1] ? Math.min(halfSpan, -90 - z - benchHalfDepth) : halfSpan;
        // 俯视一条背靠背长排计一排。东侧第八组按参考图布置四条，其他组给检票通道留出横向空位。
        const benchCount = side === 1 && index === 7 ? 4
            : maxOffset >= 12.9 ? 8 : maxOffset >= 9.5 ? 6 : 4;
        const spacing = Math.min(1, maxOffset / 6.1);
        for (const [pairIndex, benchOffset] of benchOffsets.slice(0, benchCount).entries()) {
            for (const direction of [-1, 1]) {
                const rowZ = benchOffset * spacing + direction * 0.435;
                const line = id + '/第' + (pairIndex * 2 + (direction === -1 ? 1 : 2)) + '排';
                rows.push({
                    id: line, position: [0, 0, rowZ], reverse: direction === -1,
                    accent: side === 1 && (index === 4 || index === 9) && pairIndex === 1 && direction === -1,
                });
            }
        }
        return { id, position, rows };
    });
});
