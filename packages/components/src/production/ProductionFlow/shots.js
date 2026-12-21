import * as THREE from 'three';
import { flowCamera } from './layout.js';

export const flowShot = (frame) => frame.phase !== 'chapter' || frame.branch ? 'wide' : frame.local < 0.22 ? 'input' : frame.local < 0.72 ? 'process' : 'output';

export function stageCamera(stage, frame, links, productShots) {
    const shot = flowShot(frame);
    if (stage.id === 'product') {
        const { position, target } = productShots[shot === 'wide' ? 'process' : shot];
        return { position: new THREE.Vector3(...position), target: new THREE.Vector3(...target) };
    }
    const view = flowCamera(stage.bounds, stage.camera);
    if (shot === 'process' || shot === 'wide') return view;
    const link = shot === 'input'
        ? links.find((item) => item.kind === 'main' && stage.nodes.includes(item.to))
        : links.find((item) => item.kind === 'main' && stage.nodes.includes(item.from) && !stage.nodes.includes(item.to));
    if (!link) return view;
    const point = new THREE.Vector3();
    link.path.sample(link.path.length * (shot === 'input' ? 0.8 : 0.22), point);
    const target = view.target.clone().lerp(point, 0.32);
    const offset = view.position.clone().sub(view.target).multiplyScalar(shot === 'input' ? 1.12 : 1.06);
    return { target, position: target.clone().add(offset) };
}
