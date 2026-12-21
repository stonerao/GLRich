import { CanvasTexture, Group, MeshBasicMaterial, PlaneGeometry } from 'three';
import { batch, part, place } from '../batches.js';
import { pitch, seatOffset, seatsPerRow, waitingSeatBays } from './layout.js';
import { createSeatPrototypes } from './prototype.js';
function createContactShadow(rowLength) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    const span = canvas.width;
    const across = ctx.createLinearGradient(0, 0, 0, span);
    across.addColorStop(0, 'rgba(0, 0, 0, 0)');
    across.addColorStop(0.24, 'rgba(0, 0, 0, 0.21)');
    across.addColorStop(0.48, 'rgba(0, 0, 0, 0.40)');
    across.addColorStop(0.68, 'rgba(0, 0, 0, 0.27)');
    across.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = across;
    ctx.fillRect(0, 0, span, span);
    ctx.globalCompositeOperation = 'destination-in';
    const ends = ctx.createLinearGradient(0, 0, span, 0);
    ends.addColorStop(0, 'rgba(0, 0, 0, 0)');
    ends.addColorStop(0.045, '#000');
    ends.addColorStop(0.955, '#000');
    ends.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = ends;
    ctx.fillRect(0, 0, span, span);
    const geometry = new PlaneGeometry(rowLength + 0.55, 0.97);
    geometry.rotateX(-Math.PI / 2);
    const material = new MeshBasicMaterial({
        name: '候车椅局部接触阴影', map: new CanvasTexture(canvas),
        transparent: true, depthWrite: false, opacity: 0.82,
    });
    const prototype = new Group();
    part(prototype, material, [1, 1, 1], [0, 0.007, -0.056], geometry);
    return prototype;
}
export function createSeatRows(count) {
    const rowLength = count * pitch;
    const prototypes = createSeatPrototypes(rowLength);
    const shadow = createContactShadow(rowLength);
    const feetCount = Math.max(2, Math.ceil(count / 3.4));
    const footSpan = rowLength / 2 - .46;
    return (area, rows) => {
        const seats = [];
        const accents = [];
        const arms = [];
        const supports = [];
        const beams = [];
        for (const { id, position: [x, y, z], reverse, accent } of rows) {
            const direction = reverse ? -1 : 1;
            const yaw = reverse ? Math.PI : 0;
            const inRow = (name, offset) => ({
                id: id + '/' + name, position: [x + direction * offset, y, z], yaw,
            });
            for (let i = 0; i < count; i++) {
                const chair = inRow('座椅-' + (i + 1), seatOffset(i, count));
                (accent && i < 4 ? accents : seats).push(chair);
            }
            for (let i = 0; i <= count; i++)
                arms.push(inRow('扶手-' + (i + 1), i * pitch - rowLength / 2));
            for (let i = 0; i < feetCount; i++) {
                const offset = footSpan * (2 * i / (feetCount - 1) - 1);
                supports.push(inRow('斜撑-' + (i + 1), Math.round(offset * 100) / 100));
            }
            beams.push(inRow('横梁', 0));
        }
        batch(area, '座背', prototypes.seat, seats);
        if (accents.length)
            batch(area, '橙棕座背', prototypes.endSeat, accents);
        batch(area, '环形扶手', prototypes.arm, arms);
        batch(area, '斜撑和脚垫', prototypes.support, supports);
        batch(area, '横梁', prototypes.beam, beams);
        batch(area, '椅下接触阴影', shadow, beams);
    };
}
export function seating(parent) {
    const root = place(parent, 'F2/候车座椅', [0, 0, 0]);
    const addRows = createSeatRows(seatsPerRow);
    for (const { id, position, rows } of waitingSeatBays) {
        addRows(place(root, id, position), rows);
    }
}
