import { BoxGeometry, Group, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batch, cylinder, part, place } from '../../../animation/FireDrill/geometry/batches.js';
import { palette as p } from '../../../animation/FireDrill/geometry/palette.js';
import { addDividers, addLaneMarkings, addQueue, addTurnstiles, createPost, createTurnstile } from './equipment.js';
import { ticketOpenings, westOpenings } from '../../../animation/FireDrill/geometry/ticket/locations.js';
import { batchGateDetails } from './batches.js';
import { createLitNumbers, createTicketSigns } from './signage.js';
const dark = new MeshStandardMaterial({ name: '检票口炭灰铝板', color: '#383d43', roughness: 0.48, metalness: 0.22 });
const lightEdge = new MeshBasicMaterial({ name: '灯箱白色竖向灯带', color: '#f5f3e8', toneMapped: false });
const trim = new MeshStandardMaterial({ name: '门楣浅灰板', color: '#b8b9b6', roughness: 0.49, metalness: 0.13 });
const towerCabinet = new RoundedBoxGeometry(0.8, 2.02, 0.52, 1, 0.034);
const towerCap = new RoundedBoxGeometry(0.83, 0.91, 0.54, 1, 0.043);
const grille = new BoxGeometry(0.108, 0.11, 1.29);
function addDoorHeader(parent, width, signs, example, repeat) {
    part(parent, trim, [width + 0.35, 0.44, 0.19], [0, 4.07, 0.038]);
    part(parent, dark, [width + 0.1, 0.79, 0.19], [0, 3.54, 0.115]);
    part(parent, p.stainless, [width + 0.13, 0.035, 0.15], [0, 3.142, 0.157]);
    signs(parent, 'header', width - 1.89, 0.656, [0, 3.54, 0.215]);
    for (const side of [-1, 1]) {
        const edge = side * (width / 2 - 0.466);
        signs(parent, example ? 'example' : 'neutral', 0.855, 0.625, [edge, 3.54, 0.215]);
        part(parent, dark, [0.15, 3.14, 0.18], [side * (width / 2 + 0.007), 1.57, 0.12]);
    }
    part(parent, p.graphite, [width + 0.43, 0.11, 1.32], [0, 4.372, 0.68]);
    const slats = new Group();
    part(slats, p.aluminium, [1, 1, 1], [0, 0, 0], grille);
    const lath = [];
    for (let x = -width / 2; x < width / 2; x += 0.178) {
        lath.push({ id: '门口格栅-' + (lath.length + 1), position: [x, 4.279, 0.68] });
    }
    repeat(parent, '门口铝格栅', slats, lath);
    part(parent, trim, [width + 0.47, 0.15, 0.12], [0, 4.37, 1.38]);
    for (const x of [-width * 0.32, 0, width * 0.32]) {
        cylinder(parent, lightEdge, 0.102, 0.028, [x, 4.209, 1.03]);
    }
}
function addPylon(parent, width, signs, numbers, display) {
    const tower = place(parent, '落地双面导视柱', [width / 2 + 0.51, 0, 1.72], -0.09);
    part(tower, dark, [0.865, 0.085, 0.59], [0, 0.043, 0]);
    part(tower, dark, [1, 1, 1], [0, 1.095, 0], towerCabinet);
    part(tower, p.graphite, [0.775, 0.04, 0.494], [0, 2.105, 0]);
    part(tower, dark, [1, 1, 1], [0, 2.58, 0], towerCap);
    for (const face of [0, Math.PI]) {
        const panel = place(tower, '信息屏面', [0, 0, 0], face);
        signs(panel, 'portrait', 0.688, 1.452, [0, 1.217, 0.262]);
        for (const side of [-1, 1]) {
            part(panel, lightEdge, [0.012, 2.03, 0.008], [side * 0.384, 1.094, 0.265]);
            part(panel, lightEdge, [0.012, 0.907, 0.008], [side * 0.397, 2.58, 0.275]);
        }
        if (display) {
            numbers(panel, display[0], 2.793, 0.271);
            numbers(panel, display[1], 2.386, 0.271);
            part(panel, lightEdge, [0.034, 0.037, 0.023], [0, 2.585, 0.279]);
        }
        else
            signs(panel, 'neutral', 0.752, 0.137, [0, 2.65, 0.272]);
    }
}
export function addTicketGates(hall, addSign, repeat = batch) {
    const signs = createTicketSigns();
    const numbers = createLitNumbers();
    const machine = createTurnstile();
    const post = createPost();
    for (const [side, openings] of [['东', ticketOpenings], ['西', westOpenings]]) {
        const row = place(hall, `F2/候车大厅${side}侧检票口`, [0, 0, 0]);
        for (const [index, { door, span, yaw, display }] of openings.entries()) {
            const label = side === '东' ? '检票口-' : '西侧检票口-';
            const id = label + String(index + 1).padStart(2, '0');
            const gate = place(row, id, door, yaw);
            addDoorHeader(gate, span, signs, !!display, repeat);
            addPylon(gate, span, signs, numbers, display);
            addDividers(gate, span, signs);
            addQueue(gate, post, span, id, repeat);
            addLaneMarkings(gate, span, signs);
            const positions = [-0.34, -0.16, 0.02, 0.236].map((relative, lane) => ({
                id: id + '/闸机-' + (lane + 1), position: [span * relative, 0, 1.06],
            }));
            addTurnstiles(gate, machine, positions, addSign, repeat);
            if (repeat === batch) batchGateDetails(gate);
        }
    }
}
