import { Group, MeshBasicMaterial, PlaneGeometry } from 'three';
import { part, place } from '../../../animation/FireDrill/geometry/batches.js';
import { entranceBoards, hallBoards } from './locations.js';
import { createTimetableTextures } from './timetable.js';
import { addEntryFascia } from './entry-fascia.js';
import { addMezzanineSurround } from './mezzanine.js';
const pageHold = 5000;
const pageSlide = 1200;
export function createDepartureBoards() {
    const entry = new Group();
    const hall = new Group();
    entry.name = '进站扶梯/车次大屏';
    hall.name = 'F2/候车厅/车次大屏';
    const hallTextures = createTimetableTextures();
    const entryTextures = createTimetableTextures(true);
    const panel = new PlaneGeometry(1, 1);
    function screenMaterials(textures) {
        return {
            face: new MeshBasicMaterial({ name: '车次大屏固定表头', map: textures.face, toneMapped: false }),
            rows: new MeshBasicMaterial({ name: '车次大屏滚动行', map: textures.rows, toneMapped: false }),
            rowsTop: textures.rowsTop, rowsBottom: textures.rowsBottom,
        };
    }
    function addBoard(parent, { id, position, size: [width, height], yaw }, { face, rows, rowsTop, rowsBottom }) {
        const board = place(parent, id, position, yaw);
        part(board, face, [width, height, 1], [0, 0, 0], panel).name = '固定表头与页脚';
        part(board, rows, [width, (rowsBottom - rowsTop) * height, 1], [0, (0.5 - (rowsTop + rowsBottom) / 2) * height, 0.015], panel).name = '滚动车次列表';
        return board;
    }
    const entryMaterials = screenMaterials(entryTextures);
    for (const layout of entranceBoards) {
        const board = addBoard(entry, layout, entryMaterials);
        const [width, height] = layout.size;
        addEntryFascia(board, width, height);
    }
    const [westLayout, eastLayout] = hallBoards;
    const westBoard = addBoard(hall, westLayout, screenMaterials(hallTextures));
    addMezzanineSurround(westBoard, ...westLayout.size);
    const eastBoard = westBoard.clone();
    eastBoard.name = eastLayout.id;
    eastBoard.position.set(...eastLayout.position);
    eastBoard.rotation.y = eastLayout.yaw;
    hall.add(eastBoard);
    return {
        entry, hall,
        advance(seconds, reducedMotion) {
            const cycle = (pageHold + (reducedMotion ? 0 : pageSlide)) / 1000;
            const turn = Math.floor(seconds / cycle);
            const phase = seconds - turn * cycle;
            const progress = reducedMotion ? 0 : Math.max(0, (phase - pageHold / 1000) / (pageSlide / 1000));
            const ease = progress * progress * (3 - 2 * progress);
            const offset = 0.5 - (turn % 2 + ease) * 0.5;
            if (hallTextures.rows.offset.y === offset) return false;
            hallTextures.rows.offset.y = entryTextures.rows.offset.y = offset;
            return true;
        },
    };
}
