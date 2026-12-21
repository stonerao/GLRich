export function column(scene, entity, comparison = false) {
    const value = entity.metrics.find(
        (item) => item.id === (comparison ? 'yield' : 'stock')
    )?.value;
    const capacity = comparison ? 100 : entity.capacity;
    if (!capacity || value == null) return;
    const T = scene.THREE;
    const ratio = Math.max(0, Math.min(1, value / capacity));
    const [x, , z] = entity.position;
    const px = x + entity.size[0] * 0.34;
    const height = 88;
    const radius = comparison ? 7 : 11;
    const color = scene.colorFor(entity);
    const shell = new T.Mesh(
        new T.CylinderGeometry(radius, radius, height, 32, 1, true),
        scene.material('#63b3ed', 0.1)
    );
    shell.position.set(px, 8 + height / 2, z);
    scene.add(shell);
    for (let level = 0; level <= 4; level++) {
        const tick = new T.Mesh(
            new T.RingGeometry(radius, radius + 0.65, 40),
            scene.material('#92c8e9', level === 0 ? 0.9 : 0.45)
        );
        tick.rotation.x = -Math.PI / 2;
        tick.position.set(px, 8 + (height * level) / 4, z);
        scene.add(tick);
    }
    const fillHeight = Math.max(0.1, height * ratio);
    const fill = new T.Mesh(
        new T.CylinderGeometry(radius * 0.86, radius * 0.86, fillHeight, 32),
        scene.material(color, 0.66)
    );
    fill.position.set(px, 8 + fillHeight / 2, z);
    scene.add(fill, entity.id);
    scene.hitTargets.push(fill);
    const cap = new T.Mesh(new T.RingGeometry(radius * 0.75, radius, 40), scene.material(color));
    cap.rotation.x = -Math.PI / 2;
    cap.position.set(px, 8 + fillHeight, z);
    scene.add(cap, entity.id);
    if (scene.animations)
        scene.effects.push({
            type: 'reveal',
            mesh: fill,
            cap,
            height: fillHeight,
            start: scene.animationSeconds * 1000
        });
}

export function inspection(scene) {
    const T = scene.THREE;
    const points = scene.inspectionRoute.map((point) =>
        new T.Vector3(...point).add(new T.Vector3(0, 3, 0))
    );
    const curve = new T.CatmullRomCurve3(points, false, 'centripetal');
    scene.add(
        new T.Mesh(new T.TubeGeometry(curve, 64, 1.5, 6, false), scene.material('#63b3ed', 0.8))
    );
    points.forEach((point, index) => {
        const mark = new T.Mesh(new T.RingGeometry(5, 7, 32), scene.material('#63b3ed'));
        mark.rotation.x = -Math.PI / 2;
        mark.position.copy(point);
        scene.add(mark, scene.checkpointEntityRefs[index]);
        scene.hitTargets.push(mark);
    });
    const walker = new T.Mesh(new T.ConeGeometry(4, 10, 12), scene.material('#c4efff'));
    walker.position.copy(curve.getPoint(0));
    scene.add(walker);
    scene.effects.push({ type: 'flow', mesh: walker, curve, offset: 0 });
}

export function cameras(scene) {
    const T = scene.THREE;
    const ids = scene.entities.map((entity) => entity.id);
    for (const lens of [false, true]) {
        const geometry = lens
            ? new T.CylinderGeometry(1.7, 1.7, 3, 10)
            : new T.BoxGeometry(4.5, 3.4, 6);
        const mesh = new T.InstancedMesh(geometry, scene.material('#ffffff'), ids.length);
        const object = new T.Object3D();
        scene.entities.forEach((entity, index) => {
            object.position.fromArray(entity.position);
            object.position.z += lens ? 4 : 0;
            object.rotation.x = lens ? Math.PI / 2 : 0;
            object.updateMatrix();
            mesh.setMatrixAt(index, object.matrix);
            mesh.setColorAt(index, new T.Color(scene.colorFor(entity)));
        });
        mesh.userData.entityIds = ids;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
        scene.add(mesh);
        scene.hitTargets.push(mesh);
    }
}
