import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { part, mergeParts } from './parts.js';

const rounded = (size, radius = 0.025) => new RoundedBoxGeometry(...size, 1, radius);

function tube(group, from, to, radius, material) {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    // 管端均埋入机身、电机或端帽，仅保留可见侧壁。
    const mesh = part(group, new THREE.CylinderGeometry(radius, radius, start.distanceTo(end), 8, 1, true), material, start.clone().add(end).multiplyScalar(0.5).toArray());
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
    return mesh;
}

function propellerBlade(direction) {
    const stations = [[0.1, 0.045, 0, 0.32], [0.22, 0.12, 0.005, 0.29], [0.42, 0.145, 0.02, 0.23], [0.64, 0.13, 0.055, 0.16], [0.8, 0.085, 0.09, 0.1], [0.88, 0.015, 0.105, 0.06]];
    const section = [[0, 0], [0.22, 0.1], [0.6, 0.07], [1, 0], [0.6, -0.035], [0.22, -0.04]];
    const positions = [];
    const uvs = [];
    const indices = [];
    // 沿半径改变弦长、后掠与桨距，形成有厚度的翼型，避免平板桨叶。
    stations.forEach(([radius, chord, sweep, pitch], row) => {
        section.forEach(([fraction, thickness], column) => {
            const z = (fraction - 0.25) * chord;
            const y = thickness * chord;
            positions.push(radius, y * Math.cos(pitch) - z * Math.sin(pitch), direction * (sweep + y * Math.sin(pitch) + z * Math.cos(pitch)));
            uvs.push(row / (stations.length - 1), column / section.length);
        });
    });
    const face = (a, b, c) => indices.push(a, direction > 0 ? b : c, direction > 0 ? c : b);
    for (let row = 0; row < stations.length - 1; row++) {
        for (let column = 0; column < section.length; column++) {
            const a = row * section.length + column;
            const b = row * section.length + (column + 1) % section.length;
            face(a, b, b + section.length);
            face(a, b + section.length, a + section.length);
        }
    }
    for (let index = 1; index < section.length - 1; index++) {
        face(0, index + 1, index);
        const tip = (stations.length - 1) * section.length;
        face(tip, tip + index, tip + index + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

export function droneModel(color) {
    const group = new THREE.Group();
    group.name = 'inspection-drone';
    const material = (name, settings) => new THREE.MeshPhysicalMaterial({ name, envMapIntensity: 0.85, ...settings });
    const shell = material('drone-painted-shell', { color: '#d9e3e7', metalness: 0.18, roughness: 0.36, clearcoat: 0.5, clearcoatRoughness: 0.23 });
    const accent = material('drone-accent-panels', { color, metalness: 0.25, roughness: 0.38, clearcoat: 0.4 });
    const frame = material('drone-carbon-frame', { color: '#26333d', metalness: 0.25, roughness: 0.57 });
    const metal = material('drone-machined-aluminum', { color: '#9dabb5', metalness: 0.88, roughness: 0.28 });
    const rubber = material('drone-rubber-isolators', { color: '#181e23', metalness: 0, roughness: 0.92 });
    const propeller = material('drone-composite-propellers', { color: '#35414b', metalness: 0.12, roughness: 0.48 });
    const glass = material('drone-optical-glass', { color: '#123a50', metalness: 0.18, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.5 });
    const red = material('drone-port-light', { color: '#f26e5e', emissive: '#ed3e32', emissiveIntensity: 1.3, roughness: 0.3 });
    const green = material('drone-starboard-light', { color: '#6cddba', emissive: '#35d9a0', emissiveIntensity: 1.1, roughness: 0.3 });
    const white = material('drone-front-light', { color: '#e1f0fc', emissive: '#b9ddf7', emissiveIntensity: 0.7, roughness: 0.2 });
    const blur = material('drone-propeller-motion', { color: '#adc7d5', transparent: true, opacity: 0.045, depthWrite: false, side: THREE.DoubleSide, roughness: 0.65 });

    part(group, rounded([1.04, 0.16, 1.4], 0.055), frame, [0, 0.76, 0]);
    part(group, rounded([1.08, 0.33, 1.48], 0.12), shell, [0, 0.98, 0]);
    part(group, new THREE.BoxGeometry(0.88, 0.035, 1.2), rubber, [0, 1.15, -0.03]);
    part(group, rounded([0.82, 0.15, 1.11], 0.055), accent, [0, 1.23, -0.065]);
    part(group, new THREE.BoxGeometry(0.57, 0.025, 0.82), frame, [0, 1.313, -0.12]);
    for (const side of [-1, 1]) {
        part(group, new THREE.BoxGeometry(0.045, 0.1, 0.76), metal, [side * 0.429, 1.22, -0.12]);
        part(group, rounded([0.026, 0.11, 0.65], 0.012), accent, [side * 0.537, 0.98, -0.06]);
        for (const z of [-0.43, 0.36]) {
            part(group, new THREE.CylinderGeometry(0.021, 0.021, 0.012, 6), metal, [side * 0.34, 1.315, z]);
        }
        part(group, new THREE.BoxGeometry(0.09, 0.04, 0.025), white, [side * 0.39, 0.87, 0.733]);
        part(group, new THREE.BoxGeometry(0.11, 0.035, 0.025), red, [side * 0.29, 0.96, -0.743]);
        tube(group, [side * 0.31, 0.75, -0.4], [side * 0.59, 0.13, -0.55], 0.038, metal);
        tube(group, [side * 0.31, 0.75, 0.4], [side * 0.59, 0.13, 0.55], 0.038, metal);
        tube(group, [side * 0.59, 0.105, -0.78], [side * 0.59, 0.105, 0.78], 0.053, frame);
        for (const z of [-0.78, 0.78]) part(group, new THREE.SphereGeometry(0.053, 6, 4), rubber, [side * 0.59, 0.105, z]);
        for (const z of [-0.5, 0.5]) part(group, new THREE.BoxGeometry(0.14, 0.045, 0.24), rubber, [side * 0.59, 0.038, z]);
        tube(group, [side * 0.3, 1.26, -0.43], [side * 0.3, 1.49, -0.47], 0.012, frame);
        part(group, new THREE.CylinderGeometry(0.026, 0.026, 0.06, 6), rubber, [side * 0.3, 1.49, -0.47]);
    }
    for (let row = 0; row < 5; row++) part(group, new THREE.BoxGeometry(0.34, 0.012, 0.015), frame, [0, 0.91 + row * 0.031, -0.742]);
    part(group, rounded([0.69, 0.1, 0.035], 0.018), frame, [0, 1.02, 0.731]);
    for (const x of [-0.23, 0.23]) {
        part(group, new THREE.TorusGeometry(0.041, 0.008, 3, 16), metal, [x, 1.02, 0.753]);
        part(group, new THREE.CircleGeometry(0.033, 16), glass, [x, 1.02, 0.757]);
    }
    part(group, new THREE.CylinderGeometry(0.12, 0.13, 0.05, 12), shell, [0, 1.36, 0.24]);
    for (let index = 0; index < 4; index++) part(group, new THREE.BoxGeometry(0.028, 0.012, 0.065), green, [-0.075 + index * 0.05, 1.314, -0.5]);

    const rotors = [];
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
        const motorX = x * 1.18;
        const motorZ = z * 1.22;
        const direction = x * z;
        const arm = tube(group, [x * 0.4, 0.88, z * 0.43], [motorX, 1.03, motorZ], 0.079, frame);
        const clamp = part(group, rounded([0.23, 0.17, 0.28], 0.035), accent, [x * 0.45, 0.94, z * 0.49]);
        clamp.rotation.y = Math.atan2(motorX - x * 0.4, motorZ - z * 0.43);
        part(group, new THREE.CylinderGeometry(0.025, 0.025, 0.012, 6), metal, [x * 0.45, 1.033, z * 0.49]);
        arm.name = 'drone-diagonal-arm';
        part(group, new THREE.CylinderGeometry(0.19, 0.21, 0.055, 12), metal, [motorX, 1.04, motorZ]);
        part(group, new THREE.CylinderGeometry(0.17, 0.18, 0.19, 12), frame, [motorX, 1.14, motorZ]);
        for (const y of [1.09, 1.145, 1.195]) part(group, new THREE.CylinderGeometry(0.182, 0.182, 0.014, 12, 1, true), metal, [motorX, y, motorZ]);
        part(group, new THREE.CylinderGeometry(0.183, 0.183, 0.018, 12), x < 0 ? red : green, [motorX, 1.065, motorZ]);
        const rotor = new THREE.Group();
        rotor.name = `drone-rotor-${x}-${z}`;
        rotor.position.set(motorX, 1.265, motorZ);
        rotor.userData.rotor = true;
        rotor.userData.rotorDirection = direction;
        rotor.userData.rotorPhase = (x + z * 2) * 0.37;
        part(rotor, new THREE.CylinderGeometry(0.094, 0.12, 0.065, 10), propeller, [0, 0.015, 0]);
        for (const angle of [0, Math.PI]) {
            const blade = part(rotor, propellerBlade(direction), propeller, [0, 0.015, 0]);
            blade.rotation.y = angle;
        }
        mergeParts(rotor);
        const disc = part(rotor, new THREE.RingGeometry(0.19, 0.9, 24), blur, [0, -0.02, 0]);
        disc.rotation.x = -Math.PI / 2;
        disc.userData.rotorBlur = true;
        disc.visible = false;
        rotors.push(rotor);
        part(group, new THREE.CylinderGeometry(0.032, 0.032, 0.018, 6), metal, [motorX, 1.32, motorZ]);
    }

    part(group, new THREE.CylinderGeometry(0.16, 0.19, 0.07, 12), frame, [0, 0.64, 0.43]);
    for (const x of [-0.13, 0.13]) for (const z of [0.31, 0.55]) part(group, new THREE.SphereGeometry(0.038, 6, 4), rubber, [x, 0.59, z]);
    mergeParts(group);
    group.add(...rotors);

    const sensor = new THREE.Group();
    sensor.name = 'drone-three-axis-gimbal';
    sensor.position.set(0, 0.53, 0.43);
    sensor.userData.sensor = true;
    part(sensor, new THREE.BoxGeometry(0.47, 0.055, 0.25), metal, [0, 0, 0]);
    for (const x of [-0.22, 0.22]) {
        part(sensor, new THREE.BoxGeometry(0.055, 0.23, 0.1), frame, [x, -0.115, 0.07]);
        const bearing = part(sensor, new THREE.CylinderGeometry(0.064, 0.064, 0.04, 10), metal, [x, -0.17, 0.07]);
        bearing.rotation.z = Math.PI / 2;
    }
    part(sensor, rounded([0.39, 0.265, 0.34], 0.055), shell, [0, -0.17, 0.11]);
    part(sensor, rounded([0.34, 0.22, 0.035], 0.025), frame, [0, -0.17, 0.282]);
    for (const [x, radius, y] of [[-0.072, 0.084, -0.17], [0.117, 0.046, -0.135]]) {
        const barrel = part(sensor, new THREE.CylinderGeometry(radius, radius, 0.055, 16), frame, [x, y, 0.316]);
        barrel.rotation.x = Math.PI / 2;
        part(sensor, new THREE.TorusGeometry(radius, 0.009, 3, 16), metal, [x, y, 0.347]);
        part(sensor, new THREE.CircleGeometry(radius - 0.012, 16), glass, [x, y, 0.351]);
    }
    mergeParts(sensor);
    group.add(sensor);
    return group;
}
