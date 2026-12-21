import * as THREE from 'three';
import { roundedFlowPath } from './paths.js';

function connection(node, toward) {
    const center = node.bounds.getCenter(new THREE.Vector3());
    const size = node.bounds.getSize(new THREE.Vector3());
    const dx = toward[0] - center.x;
    const dz = toward[1] - center.z;
    const factor = Math.min(Math.abs(dx) > 0.01 ? (size.x / 2 + 2) / Math.abs(dx) : Infinity,
        Math.abs(dz) > 0.01 ? (size.z / 2 + 2) / Math.abs(dz) : Infinity, 1);
    return [center.x + dx * factor, node.anchor.y, center.z + dz * factor];
}

export function createFlowLayout(model, profile, bindings = []) {
    const { processNodes, productionStages, productionLinks, linkMaterials } = profile;
    for (const binding of bindings) if (!processNodes.some(node => node.id === binding.id)) throw new Error(`工艺节点绑定不存在: ${binding.id}`);
    model.updateWorldMatrix(true, true);
    const nodes = new Map(processNodes.map((source) => {
        const binding = bindings.find(item => item.id === source.id);
        const definition = {
            ...source,
            meshes: binding?.meshes ?? source.meshes,
            region: binding?.region ?? (binding?.meshes?.length ? undefined : source.region)
        };
        const objects = definition.meshes.map((name) => model.getObjectByName(name)).filter(Boolean);
        const bounds = definition.region
            ? new THREE.Box3(...definition.region.map((point) => new THREE.Vector3(...point)))
            : objects.reduce((box, object) => box.expandByObject(object), new THREE.Box3());
        if (bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)) throw new Error(`工艺节点缺少模型或有效区域: ${definition.id} (${definition.meshes.join(', ')})`);
        const anchor = bounds.getCenter(new THREE.Vector3());
        anchor.y = Math.min(bounds.max.y, definition.id === 'calcination' ? 32 : Infinity) + 6;
        return [definition.id, { ...definition, objects, bounds, anchor, ports: [] }];
    }));
    const stages = productionStages.map((stage) => ({
        ...stage,
        bounds: stage.nodes.reduce((box, id) => box.union(nodes.get(id).bounds), new THREE.Box3())
    }));
    const links = productionLinks.map((definition) => {
        const fromNode = nodes.get(definition.from);
        const toNode = nodes.get(definition.to);
        const from = connection(fromNode, definition.via[0]);
        const to = connection(toNode, definition.via.at(-1));
        fromNode.ports.push(from);
        toNode.ports.push(to);
        const height = Math.max(from[1], to[1]) + ({ main: 3, mother: 8, seed: 14, redmud: 5, utility: 2 }[definition.kind]);
        const points = [from, ...definition.via.map(([x, z]) => [x, height, z]), to];
        const id = `${definition.from}-${definition.to}`;
        return { ...definition, id, materialId: linkMaterials[id], points, path: roundedFlowPath(points) };
    });
    return { nodes, stages, links };
}

export function flowCamera(bounds, direction = [-0.9, 1, -1]) {
    const size = bounds.getSize(new THREE.Vector3());
    const target = bounds.getCenter(new THREE.Vector3());
    target.y = Math.min(35, target.y);
    const distance = Math.max(165, size.x * 1.1, size.z * 1.45, size.y * 3.2);
    const position = new THREE.Vector3(...direction).normalize().multiplyScalar(distance).add(target);
    return { target, position };
}
