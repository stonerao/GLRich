import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { part, mergeParts } from './parts.js';

export function robotModel(color) {
    const group = new THREE.Group();
    group.name = 'inspection-robot';
    const material = (name, settings) => new THREE.MeshPhysicalMaterial({ name, envMapIntensity: 0.8, ...settings });
    const shell = material('robot-painted-shell', { color, metalness: 0.25, roughness: 0.42, clearcoat: 0.45, clearcoatRoughness: 0.25 });
    const frame = material('robot-coated-frame', { color: '#293640', metalness: 0.35, roughness: 0.62 });
    const metal = material('robot-aluminum', { color: '#a8b5ba', metalness: 0.85, roughness: 0.28 });
    const rubber = material('robot-rubber', { color: '#20252a', metalness: 0, roughness: 0.93 });
    const glass = material('robot-sensor-glass', { color: '#102c3c', metalness: 0.1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08, ior: 1.5 });
    const signal = material('robot-status-light', { color: '#59cfc2', emissive: '#38bbae', emissiveIntensity: 0.6, roughness: 0.3 });
    const headlight = material('robot-headlight', { color: '#f3ebcf', emissive: '#f3dfae', emissiveIntensity: 0.7, roughness: 0.2 });
    const taillight = material('robot-taillight', { color: '#bc4335', emissive: '#c23924', emissiveIntensity: 0.45, roughness: 0.3 });
    const rounded = (size, radius = 0.03, segments = 1) => new RoundedBoxGeometry(...size, segments, radius);

    part(group, rounded([1.06, 0.22, 1.5], 0.05), frame, [0, 0.43, 0]);
    part(group, rounded([1.12, 0.5, 1.58], 0.09, 2), shell, [0, 0.73, 0]);
    part(group, rounded([1.01, 0.035, 1.37], 0.015), frame, [0, 0.99, 0]);
    part(group, rounded([0.97, 0.08, 1.33], 0.035), shell, [0, 1.035, 0]);
    for (const z of [-0.77, 0.77]) {
        part(group, rounded([1.16, 0.14, 0.08], 0.035), rubber, [0, 0.46, z]);
        part(group, new THREE.BoxGeometry(0.56, 0.025, 0.018), metal, [0, 0.48, z * 1.055]);
    }

    for (const side of [-1, 1]) {
        part(group, rounded([0.025, 0.22, 0.68], 0.01), frame, [side * 0.565, 0.78, 0.05]);
        for (let row = 0; row < 4; row++) {
            part(group, new THREE.BoxGeometry(0.014, 0.012, 0.42), metal, [side * 0.584, 0.72 + row * 0.038, 0.05]);
        }
        for (const z of [-0.5, 0.5]) {
            part(group, rounded([0.24, 0.09, 0.69], 0.035), frame, [side * 0.575, 0.64, z]);
            const wheel = part(group, new THREE.CylinderGeometry(0.3, 0.3, 0.22, 24), rubber, [side * 0.61, 0.31, z]);
            wheel.rotation.z = Math.PI / 2;
            for (let index = 0; index < 16; index++) {
                const angle = index * Math.PI / 8;
                const tread = part(group, new THREE.BoxGeometry(0.23, 0.035, 0.065), rubber, [side * 0.61, 0.31 + Math.cos(angle) * 0.295, z + Math.sin(angle) * 0.295]);
                tread.rotation.x = angle;
            }
            const hub = part(group, new THREE.CylinderGeometry(0.16, 0.16, 0.024, 20), metal, [side * 0.721, 0.31, z]);
            hub.rotation.z = Math.PI / 2;
            const cap = part(group, new THREE.CylinderGeometry(0.075, 0.075, 0.012, 16), frame, [side * 0.735, 0.31, z]);
            cap.rotation.z = Math.PI / 2;
        }
        part(group, rounded([0.22, 0.065, 0.025], 0.012), headlight, [side * 0.32, 0.76, 0.797]);
        part(group, rounded([0.18, 0.055, 0.025], 0.01), taillight, [side * 0.34, 0.75, -0.797]);
        for (const z of [-0.52, 0.52]) {
            part(group, new THREE.CylinderGeometry(0.022, 0.022, 0.014, 6), metal, [side * 0.38, 1.08, z]);
        }
    }

    part(group, rounded([0.52, 0.2, 0.025], 0.01), frame, [0, 0.76, -0.795]);
    for (let row = 0; row < 5; row++) {
        part(group, new THREE.BoxGeometry(0.42, 0.012, 0.018), metal, [0, 0.69 + row * 0.034, -0.811]);
    }
    part(group, new THREE.CylinderGeometry(0.12, 0.15, 0.06, 20), metal, [0, 1.1, -0.4]);
    part(group, new THREE.CylinderGeometry(0.135, 0.135, 0.085, 24), glass, [0, 1.17, -0.4]);
    part(group, new THREE.CylinderGeometry(0.14, 0.14, 0.035, 24), frame, [0, 1.23, -0.4]);
    part(group, new THREE.CylinderGeometry(0.142, 0.142, 0.016, 24), signal, [0, 1.135, -0.4]);
    part(group, new THREE.CylinderGeometry(0.03, 0.04, 0.37, 12), metal, [0, 1.25, 0.28]);
    part(group, rounded([0.14, 0.065, 0.18], 0.02), frame, [0, 1.09, 0.28]);
    part(group, new THREE.CylinderGeometry(0.012, 0.019, 0.32, 8), frame, [0.34, 1.23, -0.55]);
    mergeParts(group);

    const sensor = new THREE.Group();
    sensor.name = 'robot-pan-tilt-sensor';
    sensor.position.set(0, 1.53, 0.28);
    sensor.userData.sensor = true;
    part(sensor, rounded([0.4, 0.24, 0.31], 0.045, 2), shell, [0, 0, 0]);
    part(sensor, rounded([0.35, 0.17, 0.03], 0.014), frame, [0, 0, 0.155]);
    for (const x of [-0.09, 0.09]) {
        part(sensor, new THREE.TorusGeometry(0.052, 0.009, 6, 20), metal, [x, 0, 0.178]);
        part(sensor, new THREE.CircleGeometry(0.045, 20), glass, [x, 0, 0.18]);
    }
    mergeParts(sensor);
    group.add(sensor);
    return group;
}
