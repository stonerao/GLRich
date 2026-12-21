import { Group, MeshStandardMaterial } from 'three';
import { batch, part } from '../batches.js';
const opaqueGlazing = new MeshStandardMaterial({
    name: '入口上部浅灰透光幕墙板', color: '#d2d8d8', roughness: 0.59,
    emissive: '#c0cacf', emissiveIntensity: 0.37,
});
const windowGlazing = new MeshStandardMaterial({
    name: '入口中部灰蓝幕墙玻璃', color: '#9eb2bd', roughness: 0.22, metalness: 0.08,
    emissive: '#8da9bb', emissiveIntensity: 0.24, transparent: true, opacity: 0.66, depthWrite: false,
});
export const entranceGlazing = { upper: opaqueGlazing, windows: windowGlazing };
const mullions = new MeshStandardMaterial({ name: '入口深灰幕墙竖框', color: '#32383c', roughness: 0.47, metalness: 0.34 });
const rails = new MeshStandardMaterial({ name: '入口幕墙细横框', color: '#747d7c', roughness: 0.43, metalness: 0.43 });
export function addEntranceFacade(roof, center, halfWidth, ceilingHeight) {
    const wall = new Group();
    const count = 48;
    const pitch = halfWidth * 2 / count;
    const opaqueStart = 21.38;
    for (let index = 0; index < count; index++) {
        const x = center - halfWidth + pitch * (index + 0.5);
        const top = ceilingHeight(x) + 0.15;
        part(wall, opaqueGlazing, [pitch - 0.018, top - opaqueStart, 0.17], [x, (top + opaqueStart) / 2, 0.03]);
        part(wall, windowGlazing, [pitch - 0.018, opaqueStart - 16.19, 0.17], [x, (opaqueStart + 16.19) / 2, 0.03]);
        const columnX = x - pitch / 2;
        const base = columnX > -12.2 && columnX < 20.9 ? 6.95 : 0.08;
        const columnTop = ceilingHeight(columnX) + 0.12;
        const width = index % 2 ? 0.1 : 0.245;
        part(wall, mullions, [width, columnTop - base, 0.13], [columnX, (columnTop + base) / 2, -0.101]);
        for (let y = 17.23; y < top - 0.23; y += 1.44) {
            part(wall, rails, [pitch, 0.053, 0.075], [x, y, -0.091]);
        }
    }
    for (const y of [3.25, 6.53, 9.82, 13.08, 16.24, opaqueStart]) {
        const spans = y >= 9.82
            ? [[center, halfWidth * 2]]
            : [[(center - halfWidth - 12.2) / 2, halfWidth - center - 12.2],
                [(20.9 + center + halfWidth) / 2, center + halfWidth - 20.9]];
        for (const [x, width] of spans)
            part(wall, rails, [width, y === opaqueStart ? 0.14 : 0.083, 0.105], [x, y, -0.085]);
    }
    const edge = center + halfWidth;
    part(wall, mullions, [0.175, ceilingHeight(edge), 0.13], [edge, ceilingHeight(edge) / 2, -0.101]);
    batch(roof, '入口端幕墙', wall, [{ id: '进站门厅幕墙', position: [0, 0, 211.54] }]);
}
