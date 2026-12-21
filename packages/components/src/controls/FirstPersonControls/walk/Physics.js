import * as THREE from 'three';

export class WalkPhysics {
    constructor(world, config = {}) {
        this.world = world;
        this.position = new THREE.Vector3();
        this.radius = config.radius ?? 0.35;
        this.height = config.height ?? 1.8;
        this.eyeHeight = config.eyeHeight ?? 1.65;
        this.stepHeight = config.stepHeight ?? 0.3;
        this.gravity = config.gravity ?? 18;
        this.maxFallSpeed = config.maxFallSpeed ?? 18;
        this.minimumY = config.minimumY ?? -5;
        this.slopeLimit = Math.cos((config.maxSlopeDegrees ?? 45) * Math.PI / 180);
        this.velocityY = 0;
        this.grounded = false;
        this.segment = new THREE.Line3();
        this.box = new THREE.Box3();
        this.onTriangle = new THREE.Vector3();
        this.onCapsule = new THREE.Vector3();
        this.normal = new THREE.Vector3();
        this.faceNormal = new THREE.Vector3();
        this.correction = new THREE.Vector3();
        this.start = new THREE.Vector3();
        this.desired = new THREE.Vector3();
        this.candidate = new THREE.Vector3();
        this.raised = new THREE.Vector3();
        this.stepProbe = new THREE.Vector3();
        this.lastSafe = new THREE.Vector3();
        this.hasGroundContact = false;
        this.blocked = false;
        this.queries = 0;
        this.queryMs = 0;
        this.callbacks = {
            intersectsBounds: (box) => box.intersectsBox(this.box),
            intersectsTriangle: (triangle) => {
                const distance = triangle.closestPointToSegment(this.segment, this.onTriangle, this.onCapsule);
                if (distance >= this.radius) return false;
                this.normal.subVectors(this.onCapsule, this.onTriangle);
                if (distance > 1e-8) this.normal.multiplyScalar(1 / distance);
                else triangle.getNormal(this.normal);
                this.correction.copy(this.normal).multiplyScalar(this.radius - distance + 1e-5);
                triangle.getNormal(this.faceNormal);
                const slope = Math.abs(this.faceNormal.y);
                if (slope > 0.001 && slope < this.slopeLimit && this.normal.y > 0) {
                    this.correction.y = 0;
                    this.correction.divideScalar(Math.max(1e-6, 1 - this.normal.y * this.normal.y));
                }
                this.segment.start.add(this.correction);
                this.segment.end.add(this.correction);
                this.penetration = Math.max(this.penetration, this.radius - distance);
                if (this.normal.y >= this.slopeLimit) this.hasGroundContact = true;
                if (Math.abs(this.normal.y) < this.slopeLimit) this.blocked = true;
                if (this.normal.y < -0.5 && this.velocityY > 0) this.velocityY = 0;
                return false;
            }
        };
    }

    resolve(position) {
        this.segment.start.copy(position).y += this.radius;
        this.segment.end.copy(position).y += this.height - this.radius;
        this.hasGroundContact = false;
        this.blocked = false;
        const time = performance.now();
        for (let i = 0; i < 4; i++) {
            this.box.makeEmpty().expandByPoint(this.segment.start).expandByPoint(this.segment.end);
            this.box.expandByScalar(this.radius);
            this.penetration = 0;
            this.world.bvh.shapecast(this.callbacks);
            this.queries++;
            if (this.penetration < 0.0001) break;
        }
        this.queryMs += performance.now() - time;
        position.copy(this.segment.start).y -= this.radius;
        return position;
    }

    canStand(position) {
        // 低顶棚双面修正可能互相抵消；净空独立于迭代后的最终位移判定。
        if (this.world.hasHeadroom?.(position, this.height) === false) return false;
        this.candidate.copy(position);
        this.resolve(this.candidate);
        return this.candidate.distanceToSquared(position) < 1e-8;
    }

    spawn(position) {
        if (!this.canStand(position)) return false;
        this.position.copy(position);
        this.lastSafe.copy(position);
        this.velocityY = 0;
        this.grounded = true;
        return true;
    }

    step(direction, speed, dt) {
        if (this.grounded && direction.lengthSq() === 0) return;
        this.start.copy(this.position);
        this.desired.copy(this.position).addScaledVector(direction, speed * dt);
        this.resolve(this.desired);
        const blocked = this.blocked;
        // 先确认抬升空间，再尝试跨越低台阶，防止穿过低矮顶棚。
        if (this.grounded && blocked && direction.lengthSq() > 0) {
            this.raised.copy(this.start).y += this.stepHeight;
            if (this.canStand(this.raised)) {
                this.raised.addScaledVector(direction, speed * dt);
                this.resolve(this.raised);
                this.stepProbe.copy(this.raised).addScaledVector(direction, this.radius);
                const floor = this.world.floor(this.stepProbe, 0, this.stepHeight + 0.08);
                if (floor) {
                    this.raised.y = floor.point.y + 0.002;
                    if (this.canStand(this.raised)) this.desired.copy(this.raised);
                }
            }
        }
        this.position.copy(this.desired);
        this.velocityY = Math.max(-this.maxFallSpeed, this.velocityY - this.gravity * dt);
        const subdivisions = Math.max(1, Math.ceil(Math.abs(this.velocityY * dt) / (this.radius * 0.4)));
        let grounded = false;
        for (let i = 0; i < subdivisions; i++) {
            this.position.y += this.velocityY * dt / subdivisions;
            this.resolve(this.position);
            grounded ||= this.hasGroundContact;
        }
        const floor = this.world.floor(this.position, 0.04, this.grounded ? this.stepHeight + 0.06 : 0.04);
        if (floor && this.velocityY <= 0) {
            this.raised.copy(this.position).y = floor.point.y + 0.002;
            if (this.canStand(this.raised)) {
                this.position.copy(this.raised);
                grounded = true;
            }
        }
        this.grounded = grounded;
        if (grounded) {
            this.velocityY = 0;
            this.lastSafe.copy(this.position);
        }
        if (this.position.y < this.minimumY) {
            this.position.copy(this.lastSafe);
            this.velocityY = 0;
            this.grounded = true;
        }
    }
}
