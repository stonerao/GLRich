import * as THREE from 'three';

function shadedGeometry(geometry) {
    const source = geometry.index ? geometry.toNonIndexed() : geometry;
    if (source !== geometry) geometry.dispose();
    const normals = source.getAttribute('normal');
    const colors = [];
    for (let index = 0; index < normals.count; index++) {
        const shade = 0.56 + Math.max(0, normals.getY(index) * 0.68 - normals.getX(index) * 0.4 + normals.getZ(index) * 0.22) * 0.44;
        colors.push(shade, shade, shade);
    }
    source.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return source;
}

function cargoGeometry(shape) {
    if (shape === 'rock') return shadedGeometry(new THREE.IcosahedronGeometry(1, 0));
    if (shape === 'crystal') return shadedGeometry(new THREE.OctahedronGeometry(1, 0));
    if (shape === 'powder') return shadedGeometry(new THREE.DodecahedronGeometry(1, 0));
    return shadedGeometry(new THREE.CapsuleGeometry(0.58, 1.6, 3, 7).rotateX(Math.PI / 2));
}

export class FlowCargo {
    constructor(link, flowMaterials) {
        this.link = link;
        this.definition = flowMaterials[link.materialId];
        this.group = new THREE.Group();
        this.group.name = `production-cargo-${link.id}`;
        this.count = THREE.MathUtils.clamp(Math.ceil(link.path.length / 62), 2, 9);
        this.parts = ['rock', 'crystal', 'powder'].includes(this.definition.shape) ? 3 : 1;
        this.speed = this.parts === 3 ? 17 : 21;
        this.mesh = new THREE.InstancedMesh(cargoGeometry(this.definition.shape), new THREE.MeshBasicMaterial({
            color: this.definition.color, vertexColors: true, toneMapped: false
        }), this.count * this.parts);
        this.mesh.name = `material-${link.materialId}`;
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.frustumCulled = false;
        this.mesh.renderOrder = 11;
        this.mesh.userData.flowLink = link.id;
        this.mesh.userData.cargoParts = this.parts;
        this.group.add(this.mesh);
        if (this.definition.shape === 'liquid' || this.definition.shape === 'slurry') {
            this.shell = new THREE.InstancedMesh(this.mesh.geometry, new THREE.MeshBasicMaterial({ color: this.definition.color, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }), this.count);
            this.shell.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.shell.frustumCulled = false;
            this.shell.renderOrder = 12;
            this.group.add(this.shell);
        }
        this.position = new THREE.Vector3();
        this.tangent = new THREE.Vector3();
        this.side = new THREE.Vector3();
        this.transform = new THREE.Object3D();
        this.up = new THREE.Vector3(0, 1, 0);
        this.forward = new THREE.Vector3(0, 0, 1);
        this.lastTime = NaN;
        this.lastCamera = new THREE.Vector3(Infinity, Infinity, Infinity);
        this.lastProjectionScale = NaN;
    }

    sample(slot, time, position, tangent) {
        const distance = ((slot + 0.5) / this.count * this.link.path.length + time * this.speed) % this.link.path.length;
        this.link.path.sample(distance, position, tangent);
        return distance;
    }

    update(time, camera, viewport) {
        const projectionScale = camera.projectionMatrix.elements[5] * viewport.y;
        if (this.lastTime === time && this.lastCamera.distanceToSquared(camera.position) < 0.0001 && this.lastProjectionScale === projectionScale) return;
        this.lastTime = time;
        this.lastCamera.copy(camera.position);
        this.lastProjectionScale = projectionScale;
        for (let slot = 0; slot < this.count; slot++) {
            const distance = this.sample(slot, time, this.position, this.tangent);
            const size = THREE.MathUtils.clamp(this.position.distanceTo(camera.position) * 14 / projectionScale, 0.9, 6.2);
            const edgeScale = THREE.MathUtils.smoothstep(Math.min(distance, this.link.path.length - distance), 0, 10);
            this.side.crossVectors(this.tangent, this.up).normalize();
            for (let part = 0; part < this.parts; part++) {
                this.transform.position.copy(this.position);
                this.transform.position.y += size * 0.8;
                this.transform.quaternion.setFromUnitVectors(this.forward, this.tangent);
                if (this.parts === 3) {
                    const offset = part - 1;
                    this.transform.position.addScaledVector(this.side, offset * size * 0.55);
                    this.transform.position.addScaledVector(this.tangent, Math.abs(offset) * size * 0.5);
                    this.transform.position.y += (part === 1 ? 0.35 : 0) * size;
                    this.transform.rotateZ((slot * 2.399 + part) % Math.PI);
                    this.transform.scale.set(size * (part === 1 ? 0.78 : 0.58), size * (this.definition.shape === 'crystal' ? 0.95 : 0.6), size * 0.74);
                } else {
                    this.transform.scale.set(size * 0.65, size * 0.6, size * 1.4);
                }
                this.transform.scale.multiplyScalar(edgeScale);
                this.transform.updateMatrix();
                this.mesh.setMatrixAt(slot * this.parts + part, this.transform.matrix);
                if (this.shell) {
                    this.transform.scale.multiplyScalar(1.3);
                    this.transform.updateMatrix();
                    this.shell.setMatrixAt(slot, this.transform.matrix);
                }
            }
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.shell) this.shell.instanceMatrix.needsUpdate = true;
    }
}
