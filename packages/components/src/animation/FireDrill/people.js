import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { fireCabinetPosition } from './geometry/wayfinding-pylon.js';
import { guardPaths } from './cordon.js';
import { createEvacuationPaths, passengerCount, passageNames } from './evacuation.js';
import { cabinetSlots, guardStaff, incident, pickupDepartsAt, pickupTimes, point, reviewStaff, staff } from './scenario.js';
import { createXbotFactory } from './actors.js';
const sphere = new SphereGeometry(1, 10, 8);
const box = new BoxGeometry(1, 1, 1);
const cylinder = new CylinderGeometry(1, 1, 1, 12);
const dark = new MeshStandardMaterial({ color: '#29333f', roughness: 0.85 });
const red = new MeshStandardMaterial({ color: '#be2d29', roughness: 0.5 });
const reflective = new MeshStandardMaterial({ color: '#d5e5e6', roughness: 0.5 });
const gripHeight = 0.372;
const openAt = 6.45;
const closeAt = 9.65;
const smooth = (value) => {
    const t = Math.max(0, Math.min(value, 1));
    return t * t * (3 - 2 * t);
};
function shape(parent, geometry, material, scale, at) {
    const mesh = new Mesh(geometry, material);
    mesh.scale.set(...scale);
    mesh.position.set(...at);
    parent.add(mesh);
    return mesh;
}
function extinguisher() {
    const group = new Group();
    shape(group, cylinder, red, [0.086, 0.31, 0.086], [0, 0.15, 0]);
    shape(group, sphere, red, [0.086, 0.055, 0.086], [0, 0.30, 0]);
    shape(group, box, dark, [0.13, 0.045, 0.05], [0, 0.37, 0]);
    shape(group, box, dark, [0.037, 0.034, 0.09], [0, 0.35, 0.056]);
    shape(group, box, reflective, [0.096, 0.1, 0.007], [0, 0.16, 0.083]);
    return group;
}
function move(actor, now, delta, focus, pickup, carrying = false, spraying = false) {
    const { path, body } = actor;
    body.visible = now >= path[0][0] && now < path[path.length - 1][0];
    if (!body.visible)
        return;
    const next = path.findIndex(([when]) => when > now);
    const [start, x, z] = path[next - 1];
    const [end, toX, toZ] = path[next];
    const t = (now - start) / (end - start);
    body.position.set(...point(x + (toX - x) * t, z + (toZ - z) * t));
    const speed = Math.hypot(toX - x, toZ - z) / (end - start);
    if (pickup)
        body.rotation.y = Math.PI;
    else if (focus)
        body.rotation.y = Math.atan2(focus.x - body.position.x, focus.z - body.position.z);
    else if (speed > 0)
        body.rotation.y = Math.atan2(toX - x, toZ - z);
    const carryPose = carrying ? {
        position: body.localToWorld(new Vector3(-0.23, spraying ? 1.02 : 0.88, spraying ? 0.42 : 0.17)),
        weight: 1,
    } : undefined;
    actor.animate(delta, speed, pickup ?? carryPose);
}
const palette = ['#655a72', '#587480', '#964f3d', '#a5a174', '#476777', '#7f7881', '#5e7d78', '#c7a387'];
export function createPeople(root, cabinet, asset) {
    const makeXbot = createXbotFactory(asset);
    const person = (color) => ({ ...makeXbot(color), path: [] });
    function namedPerson({ id, color }) {
        const actor = person(color);
        actor.body.name = id;
        return actor;
    }
    const responders = staff.map(namedPerson);
    const guards = guardStaff.map(namedPerson);
    const reviewers = reviewStaff.map(namedPerson);
    const backup = person('#db663e');
    backup.body.name = '演练增援组';
    const passengers = Array.from({ length: passengerCount }, (_, index) => {
        const actor = person(palette[(index + Math.floor(index / 4) * 3) % palette.length]);
        actor.body.name = `演练旅客 ${String(index + 1).padStart(2, '0')}`;
        return actor;
    });
    const actors = [...responders, ...guards, ...reviewers, backup, ...passengers];
    root.add(...actors.map(({ body }) => body));
    const supplies = cabinetSlots.map((slot, index) => {
        const stored = extinguisher();
        stored.name = `消防柜内灭火器 ${index + 1}`;
        stored.position.set(...slot);
        cabinet.root.add(stored);
        const held = extinguisher();
        held.name = `巡逻员手持灭火器 ${index + 1}`;
        responders[index].body.add(held);
        return { stored, held };
    });
    const backupGear = extinguisher();
    backup.body.add(backupGear);
    const inspectionTools = reviewers.map((actor, index) => {
        const meter = new Group();
        shape(meter, box, dark, [0.095, 0.13, 0.075], [0, -0.018, 0.025]);
        shape(meter, box, reflective, [0.067, 0.049, 0.007], [0, 0.016, 0.066]);
        meter.name = index === 0 ? '复核记录终端' : '便携测温仪';
        actor.body.add(meter);
        return meter;
    });
    const guardKits = guards.map(actor => {
        const kit = new Group();
        kit.name = '手持便携警戒立柱';
        shape(kit, cylinder, reflective, [0.036, 0.73, 0.036], [0, -0.12, 0]);
        shape(kit, cylinder, red, [0.062, 0.09, 0.062], [0, 0.22, 0]);
        shape(kit, cylinder, dark, [0.105, 0.032, 0.105], [0, -0.47, 0]);
        kit.rotation.x = 0.35;
        actor.body.add(kit);
        return kit;
    });
    const source = new Vector3(...incident);
    const grip = new Vector3();
    const gripOffset = new Vector3();
    const nozzle = new Vector3();
    const reachAt = new Vector3();
    const carryAt = new Vector3();
    const [cabinetX, , cabinetZ] = fireCabinetPosition;
    let evacuation = [];
    let arrivals = [];
    function hold(actor, gear, spraying) {
        gear.rotation.x = spraying ? 0.19 : 0;
        gripOffset.set(0, gripHeight, 0).applyQuaternion(gear.quaternion);
        gear.position.copy(actor.body.worldToLocal(actor.updateGrip(grip))).sub(gripOffset);
    }
    function resetCabinet() {
        cabinet.setOpening(0);
        supplies.forEach(({ stored, held }) => { stored.visible = true; held.visible = false; });
    }
    return {
        passengerCount,
        resetCabinet,
        setup({ blocked, reviewDispatch, reviewArrival, retrySpray, checked, finish }) {
            resetCabinet();
            actors.forEach((actor, index) => { actor.body.rotation.y = 0; actor.reset(index * 0.251); });
            for (const [index, actor] of responders.entries()) {
                const [x, z] = staff[index].origin;
                const route = [[0, x, z], [4, x, z]];
                if (index < 2) {
                    const pickupX = cabinetX + cabinetSlots[index][0] - 0.14;
                    const pickupZ = cabinetZ + 1.08 + index * 0.04;
                    route.push([5.9, cabinetX - 2.22, cabinetZ + 2.37 + index * 0.3], [6.72, pickupX, cabinetZ + 2.42 + index * 0.13], [7.26 + index * 0.16, pickupX, pickupZ], [pickupDepartsAt, pickupX, pickupZ], [9.8, pickupX, cabinetZ + 2.55 + index * 0.38], [11, cabinetX - 2.2 - index * 0.48, cabinetZ + 2.83], [14, 15.1 - index * 0.4, 110.75 + index * 0.73]);
                    if (blocked)
                        route.push([17, 21, 110.75 + index * 0.73], [23, 13.1 - index, 112.5 + index]);
                    else
                        route.push([19, 29.25 + index * 3.05, 110.75 + index * 0.73]);
                }
                else {
                    const guideZ = blocked || index === 3 ? 93.4 - (index - 2) : 113.1;
                    route.push([9, 14.6 - (index - 2), guideZ]);
                }
                const [, holdX, holdZ] = route[route.length - 1];
                route.push([checked, holdX, holdZ]);
                if (holdX > 17)
                    route.push([finish - 3, 15.1 - index * 0.4, holdZ]);
                route.push([finish - 0.01, 8.4 - index * 0.72, holdZ]);
                actor.path = route;
            }
            backup.path = [[26, 22.1, 116.5], [28.1, 22.1, 111.65], [31, 30.8, 111.65], [checked, 30.8, 111.65],
                [finish - 2.5, 14.2, 111.7], [finish - 0.01, 8.1, 113.7]];
            guardPaths(checked, finish).forEach((path, index) => { guards[index].path = path; });
            reviewers.forEach((actor, index) => {
                const z = 109.95 + index * 0.62;
                const x = 29.85 + index * 1.65;
                const entranceX = 22.6 - index * 0.75;
                actor.path = [[reviewDispatch, 11.5 - index, 114.8 + index], [reviewDispatch + 4.3, entranceX, z],
                    [reviewArrival - 1 + index, x, z]];
                if (retrySpray)
                    actor.path.push([retrySpray.start - 4, x, z], [retrySpray.start, entranceX, z], [retrySpray.end, entranceX, z], [retrySpray.end + 4.5 + index * 0.5, x, z]);
                actor.path.push([checked, x, z], [checked + 5.8, entranceX, z], [finish - 0.01, 10.9 - index, 111.8 + index]);
            });
            evacuation = createEvacuationPaths(blocked);
            arrivals = evacuation.map(({ path, arrival, passage }, index) => {
                passengers[index].path = path;
                return { time: arrival, name: passengers[index].body.name, passage: passageNames[passage] };
            }).sort((a, b) => a.time - b.time);
        },
        update(time, delta, scenario) {
            const { retrySpray } = scenario;
            const spraying = (time >= scenario.sprayStart && time < scenario.fireOut)
                || Boolean(retrySpray && time >= retrySpray.start && time < retrySpray.end);
            cabinet.setOpening(smooth((time - openAt) / 0.76) * (1 - smooth((time - closeAt) / 0.82)));
            for (const [index, actor] of responders.entries()) {
                const supply = supplies[index];
                const carrying = Boolean(supply && time >= pickupTimes[index]);
                const operate = index === 0 && !scenario.blocked && spraying;
                const focus = index < 2 && !scenario.blocked && time >= 19 && time <= scenario.checked ? source : undefined;
                let reach;
                const reachStart = 7.21 + index * 0.16;
                if (supply && time >= reachStart && time <= pickupDepartsAt + 0.2) {
                    const lift = smooth((time - pickupTimes[index]) / 0.55);
                    const tuck = 1 - smooth((time - pickupDepartsAt) / 0.2);
                    supply.stored.localToWorld(reachAt.set(0, gripHeight, 0));
                    carryAt.set(cabinetX + cabinetSlots[index][0] + 0.055, reachAt.y - 0.08, cabinetZ + 1.21);
                    reachAt.lerp(carryAt, lift);
                    const weight = smooth((time - reachStart) / 0.34) * tuck;
                    reach = { position: reachAt, weight, lean: 0.31 * (1 - lift) * weight };
                }
                move(actor, time, delta, focus, reach, carrying, operate);
                if (supply) {
                    supply.stored.visible = !carrying;
                    supply.held.visible = carrying;
                    if (carrying && actor.body.visible)
                        hold(actor, supply.held, operate);
                }
            }
            for (const [index, actor] of passengers.entries()) {
                const { seat: [x, y, z], standZ, yaw, departAt } = evacuation[index];
                if (time < departAt) {
                    const riseDuration = 0.82;
                    const rise = smooth(1 - (departAt - time) / riseDuration);
                    actor.body.visible = true;
                    actor.body.position.set(x, y, z + (standZ - z) * rise);
                    actor.body.rotation.y = yaw;
                    actor.sit(delta, 1 - rise);
                }
                else
                    move(actor, time, delta);
            }
            for (const [index, actor] of guards.entries()) {
                const deploying = time >= 14.1 && time < (index === 0 ? 23.5 : 18.8);
                const recovering = time >= scenario.checked + (index === 0 ? 1.4 : 4.4)
                    && time < scenario.checked + (index === 0 ? 9.7 : 8.8);
                const kit = guardKits[index];
                kit.visible = (time >= 4 && time < 13.6) || time >= scenario.checked + (index === 0 ? 9.7 : 8.8);
                move(actor, time, delta, undefined, undefined, deploying || recovering || kit.visible);
                if (kit.visible && actor.body.visible)
                    kit.position.copy(actor.body.worldToLocal(actor.updateGrip(grip)));
            }
            reviewers.forEach((actor, index) => {
                const checking = time >= scenario.reviewArrival - 1 + index && time < scenario.checked
                    && (!retrySpray || time < retrySpray.start - 4 || time >= retrySpray.end + 4.5 + index * 0.5);
                move(actor, time, delta, checking ? source : undefined, undefined, checking, checking);
                inspectionTools[index].visible = checking;
                if (checking)
                    inspectionTools[index].position.copy(actor.body.worldToLocal(actor.updateGrip(grip)));
            });
            if (scenario.blocked) {
                move(backup, time, delta, time >= 31 && time <= scenario.checked ? source : undefined, undefined, true, spraying);
                if (backup.body.visible)
                    hold(backup, backupGear, spraying);
            }
            else
                backup.body.visible = false;
            if (spraying)
                (scenario.blocked ? backupGear : supplies[0].held).localToWorld(nozzle.set(0, 0.35, 0.1));
            const evacuated = arrivals.filter(arrival => arrival.time <= time).length;
            return { nozzle: spraying ? nozzle : undefined, evacuated, arrivals };
        },
    };
}
