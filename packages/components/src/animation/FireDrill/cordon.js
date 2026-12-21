import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace } from 'three';
const y = 9.72;
const leftNorth = 25.1;
const leftSouth = 23.5;
const east = 33.65;
const north = 102.65;
const south = 113.2;
export const cordonSections = [
    { label: '北侧警戒线', from: [leftNorth, north], to: [east, north], start: 14.2, end: 18.2, recover: [5.9, 9.7] },
    { label: '南侧警戒线', from: [leftSouth, south], to: [east, south], start: 14.1, end: 18.8, recover: [4.4, 8.8] },
    { label: '检票墙侧警戒线', from: [east, north], to: [east, south], start: 18.2, end: 23.5, recover: [1.4, 5.9] },
];
export function guardPaths(release, finish) {
    return [
        [[0, 15.6, 91.5], [4, 15.6, 91.5], [9.4, 15.65, north], [13.7, leftNorth, north], [14.2, leftNorth, north],
            [18.2, east, north], [23.5, east, south], [27, east + 0.65, 109.4], [release, east + 0.65, 109.4],
            [release + 1.4, east, south], [release + 5.9, east, north], [release + 9.7, leftNorth, north], [finish - 0.01, 15.6, north]],
        [[0, 11.5, 117.9], [4, 11.5, 117.9], [10.5, 22.4, south + 0.3], [13.6, leftSouth, south], [14.1, leftSouth, south],
            [18.8, east, south], [24.5, leftSouth - 0.85, south + 0.45], [release, leftSouth - 0.85, south + 0.45],
            [release + 4.4, east, south], [release + 8.8, leftSouth, south], [finish - 0.01, 11.5, 117.9]],
    ];
}
export function createCordon(root) {
    const tapeCanvas = document.createElement('canvas');
    tapeCanvas.width = 64;
    tapeCanvas.height = 16;
    const ctx = tapeCanvas.getContext('2d');
    ctx.fillStyle = '#fff1d9';
    ctx.fillRect(0, 0, 64, 16);
    ctx.fillStyle = '#dc312c';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(36, 0);
    ctx.lineTo(52, 16);
    ctx.lineTo(16, 16);
    ctx.closePath();
    ctx.fill();
    const texture = new CanvasTexture(tapeCanvas);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = RepeatWrapping;
    const metal = new MeshStandardMaterial({ color: '#a0a7aa', metalness: 0.46, roughness: 0.48 });
    const rubber = new MeshStandardMaterial({ color: '#28292b', roughness: 0.9 });
    const cap = new MeshBasicMaterial({ color: '#d83831' });
    const pole = new CylinderGeometry(0.032, 0.032, 0.92, 12);
    const base = new CylinderGeometry(0.15, 0.18, 0.057, 14);
    const head = new CylinderGeometry(0.057, 0.053, 0.11, 12);
    const band = new BoxGeometry(1, 0.09, 0.015);
    const posts = new Map();
    function post([x, z]) {
        const id = `${x}/${z}`;
        let instance = posts.get(id);
        if (instance)
            return instance;
        instance = new Group();
        instance.name = '警戒立柱';
        instance.position.set(x, y, z);
        const stem = new Mesh(pole, metal), foot = new Mesh(base, rubber), spool = new Mesh(head, cap);
        stem.position.y = 0.46;
        foot.position.y = 0.028;
        spool.position.y = 0.92;
        instance.add(stem, foot, spool);
        root.add(instance);
        posts.set(id, instance);
        return instance;
    }
    const spans = cordonSections.map(section => {
        const [x, z] = section.from;
        const dx = section.to[0] - x, dz = section.to[1] - z;
        const map = texture.clone();
        const mesh = new Mesh(band, new MeshBasicMaterial({ map, toneMapped: false }));
        mesh.name = section.label;
        mesh.rotation.y = -Math.atan2(dz, dx);
        root.add(mesh);
        return { section, mesh, map, x, z, dx, dz, length: Math.hypot(dx, dz), a: post(section.from), b: post(section.to) };
    });
    const clamp = (n) => Math.max(0, Math.min(n, 1));
    return (time, release) => {
        for (const stand of posts.values())
            stand.visible = false;
        for (const { section, mesh, map, x, z, dx, dz, length, a, b } of spans) {
            const [recoverStart, recoverEnd] = section.recover;
            const extension = clamp((time - section.start) / (section.end - section.start));
            const retract = clamp((time - release - recoverStart) / (recoverEnd - recoverStart));
            const amount = extension * (1 - retract);
            a.visible ||= time >= section.start - 0.5 && time < release + recoverEnd;
            b.visible ||= extension === 1 && time < release + recoverStart + 0.12;
            mesh.visible = amount > 0;
            if (!mesh.visible)
                continue;
            mesh.position.set(x + dx * amount / 2, y + 0.92, z + dz * amount / 2);
            mesh.scale.x = length * amount;
            map.repeat.x = length * amount / 0.55;
        }
    };
}
