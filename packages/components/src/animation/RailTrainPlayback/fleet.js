import { Box3, BufferGeometry, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Sphere, Vector3 } from 'three';

const joints = [-24.5, 0, 24.5];
const pivots = [-37.20225, -12.25, 12.25, 37.20225];

export function createRailFleet(template, capacity) {
    const root = new Group();
    root.name = '运行列车实例';
    const cars = pivots.map(pivot => ({ pivot, meshes: [] }));
    const vertex = new Vector3();

    template.traverse(mesh => {
        if (!mesh.isMesh) return;
        const original = mesh.geometry;
        const indices = original.getIndex();
        const positions = original.getAttribute('position');
        const buckets = cars.map(() => []);
        for (let slot = 0; slot < (indices?.count ?? positions.count); slot += 3) {
            const a = indices?.getX(slot) ?? slot;
            const b = indices?.getX(slot + 1) ?? slot + 1;
            const c = indices?.getX(slot + 2) ?? slot + 2;
            const za = positions.getZ(a), zb = positions.getZ(b), zc = positions.getZ(c);
            const min = Math.min(za, zb, zc), max = Math.max(za, zb, zc);
            // 连接面只归属一节车厢，避免道岔处出现双重连接。
            const joint = joints.findIndex(z => min < z && z < max);
            const car = joint >= 0 ? joint : joints.filter(z => (za + zb + zc) / 3 > z).length;
            buckets[car].push(a, b, c);
        }
        buckets.forEach((bucket, index) => {
            if (!bucket.length) return;
            const geometry = new BufferGeometry();
            for (const [name, attribute] of Object.entries(original.attributes)) geometry.setAttribute(name, attribute);
            geometry.setIndex(bucket);
            geometry.boundingBox = new Box3();
            for (const vertexIndex of bucket) geometry.boundingBox.expandByPoint(vertex.fromBufferAttribute(positions, vertexIndex));
            geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());
            const instance = new InstancedMesh(geometry, mesh.material, capacity);
            instance.instanceMatrix.setUsage(DynamicDrawUsage);
            instance.frustumCulled = false;
            cars[index].meshes.push(instance);
            root.add(instance);
        });
    });

    const position = new Vector3();
    const front = new Vector3();
    const rear = new Vector3();
    const matrix = new Matrix4();
    return {
        root,
        place(poses) {
            for (const { meshes, pivot } of cars) {
                poses.forEach(({ sample, distance, direction }, index) => {
                    const center = distance + pivot * direction;
                    sample(center, position);
                    // 以两转向架的连线定朝向，避免道岔折点导致瞬时摆头。
                    sample(center + 9 * direction, front);
                    sample(center - 9 * direction, rear);
                    const angle = Math.atan2(front.x - rear.x, front.z - rear.z);
                    matrix.makeRotationY(angle).setPosition(
                        position.x - Math.sin(angle) * pivot, position.y, position.z - Math.cos(angle) * pivot,
                    );
                    for (const mesh of meshes) mesh.setMatrixAt(index, matrix);
                });
                for (const mesh of meshes) mesh.instanceMatrix.needsUpdate = true;
            }
        }
    };
}
