import { AnimationClip, AnimationMixer, Color, Euler, Group, MathUtils, MeshStandardMaterial, Quaternion, SkinnedMesh, Sphere, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
function createSeatedClip(idle) {
    const angles = {
        Hips: [0, 0, 0], Spine: [-3, 0, 0], Spine1: [0, 0, 0], Spine2: [0, 0, 0],
        LeftUpLeg: [-96, 0, 0], RightUpLeg: [-96, 0, 0],
        LeftLeg: [96, 0, 0], RightLeg: [96, 0, 0],
        LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0],
        LeftToeBase: [0, 0, 0], RightToeBase: [0, 0, 0],
        LeftShoulder: [0, 0, 0], RightShoulder: [0, 0, 0],
        LeftArm: [0, -8, -80], RightArm: [0, 8, 80],
        LeftForeArm: [0, -62, 0], RightForeArm: [0, 62, 0],
    };
    // 骨骼使用厘米。坐面约高 0.46 m，髋部下沉后双腿弯曲，脚底落在地面。
    const values = new Map([['mixamorigHips.position', [0, 55.5, -11]]]);
    const rotation = new Quaternion();
    for (const [bone, [x, y, z]] of Object.entries(angles)) {
        const orientation = new Euler(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z), 'ZYX');
        values.set(`mixamorig${bone}.quaternion`, rotation.setFromEuler(orientation).toArray());
    }
    return new AnimationClip('seated', 1, idle.tracks.map(track => {
        const pose = track.clone();
        pose.times = new Float32Array([0]);
        pose.values = new Float32Array(values.get(track.name) ?? track.values.slice(0, track.getValueSize()));
        return pose;
    }));
}
export function createXbotFactory(asset) {
    const bounds = new Sphere(new Vector3(0, 89, 0), 130);
    const clips = ['idle', 'walk', 'run'].map(name => {
        const clip = asset.animations.find(animation => animation.name === name);
        if (!clip)
            throw new Error(`Xbot 缺少 ${name} 动作`);
        return clip;
    });
    const seatedClip = createSeatedClip(clips[0]);
    const materials = new Map();
    return (color) => {
        const body = new Group();
        const rig = clone(asset.scene);
        body.add(rig);
        const tint = new Color(color);
        const palette = materials.get(color) ?? [];
        let materialIndex = 0;
        rig.traverse(object => {
            if (!(object instanceof SkinnedMesh) || !(object.material instanceof MeshStandardMaterial))
                return;
            if (!palette[materialIndex]) {
                const material = object.material.clone();
                material.color.lerp(tint, 0.92);
                if (object.name === 'Beta_Joints')
                    material.color.multiplyScalar(0.53);
                palette[materialIndex] = material;
            }
            object.material = palette[materialIndex++];
            object.boundingSphere = bounds;
        });
        materials.set(color, palette);
        const mixer = new AnimationMixer(rig);
        const actions = clips.map(clip => mixer.clipAction(clip));
        const seated = mixer.clipAction(seatedClip);
        const shoulder = rig.getObjectByName('mixamorigRightArm');
        const elbow = rig.getObjectByName('mixamorigRightForeArm');
        const palm = rig.getObjectByName('mixamorigRightHand');
        const spine = rig.getObjectByName('mixamorigSpine');
        const leftToe = rig.getObjectByName('mixamorigLeftToeBase');
        const rightToe = rig.getObjectByName('mixamorigRightToeBase');
        const footAt = new Vector3();
        const bakedShoulder = new Quaternion();
        const bakedElbow = new Quaternion();
        const bakedSpine = new Quaternion();
        const leaning = new Quaternion();
        const lateral = new Vector3(1, 0, 0);
        const shoulderAt = new Vector3();
        const elbowAt = new Vector3();
        const palmAt = new Vector3();
        const direction = new Vector3();
        const pole = new Vector3();
        const bend = new Vector3();
        const elbowTarget = new Vector3();
        const adjustment = new Quaternion();
        const orientation = new Quaternion();
        const parentInverse = new Quaternion();
        const localFrom = new Vector3();
        const localTo = new Vector3();
        const gripOffset = new Vector3(-5.2, 0, 0);
        const updateGrip = (target) => palm.localToWorld(target.copy(gripOffset));
        function aim(joint, origin, current, target, weight) {
            parentInverse.copy(joint.parent.getWorldQuaternion(orientation)).invert();
            localFrom.subVectors(current, origin).normalize().applyQuaternion(parentInverse);
            localTo.subVectors(target, origin).normalize().applyQuaternion(parentInverse);
            adjustment.setFromUnitVectors(localFrom, localTo).multiply(joint.quaternion);
            joint.quaternion.slerp(adjustment, weight);
        }
        function reach({ position, weight, lean = 0 }) {
            spine.quaternion.multiply(leaning.setFromAxisAngle(lateral, lean));
            shoulder.getWorldPosition(shoulderAt);
            elbow.getWorldPosition(elbowAt);
            palm.getWorldPosition(palmAt);
            const upper = shoulderAt.distanceTo(elbowAt);
            const lower = elbowAt.distanceTo(palmAt);
            direction.subVectors(position, shoulderAt);
            const distance = Math.min(upper + lower - 0.005, Math.max(0.06, direction.length()));
            direction.normalize();
            // 用两段臂长求肘部落点，夹角由握持目标决定，朝下的参考向量保持自然弯肘。
            const along = (upper * upper + distance * distance - lower * lower) / (2 * distance);
            pole.set(-0.55, -1, 0.08).applyAxisAngle(Group.DEFAULT_UP, body.rotation.y);
            bend.copy(pole).addScaledVector(direction, -pole.dot(direction)).normalize();
            elbowTarget.copy(shoulderAt).addScaledVector(direction, along)
                .addScaledVector(bend, Math.sqrt(Math.max(0, upper * upper - along * along)));
            aim(shoulder, shoulderAt, elbowAt, elbowTarget, weight);
            elbow.getWorldPosition(elbowAt);
            palm.getWorldPosition(palmAt);
            aim(elbow, elbowAt, palmAt, position, weight);
        }
        let current = actions[0];
        let armOverridden = false;
        function restoreBasePose() {
            if (!armOverridden)
                return;
            shoulder.quaternion.copy(bakedShoulder);
            elbow.quaternion.copy(bakedElbow);
            spine.quaternion.copy(bakedSpine);
            armOverridden = false;
        }
        return {
            body,
            updateGrip,
            reset(offset) {
                restoreBasePose();
                mixer.stopAllAction();
                current = actions[0];
                current.reset().setEffectiveWeight(1).play().time = offset % current.getClip().duration;
            },
            sit(delta, weight) {
                if (weight === 1 && seated.isScheduled() && seated.getEffectiveWeight() === 1)
                    return;
                seated.play().setEffectiveWeight(weight);
                current.setEffectiveWeight(1 - weight);
                mixer.update(delta);
                if (weight < 1) {
                    // 坐姿、站姿混合时补偿腿部转动造成的下沉，让脚尖留在楼面上。
                    const floorY = body.getWorldPosition(footAt).y;
                    const toeY = Math.min(leftToe.getWorldPosition(footAt).y, rightToe.getWorldPosition(footAt).y);
                    body.position.y += Math.max(0, floorY - toeY);
                }
            },
            animate(delta, speed, arm) {
                restoreBasePose();
                if (seated.isScheduled()) {
                    seated.stop();
                    current.setEffectiveWeight(1);
                }
                const next = actions[speed > 2.35 ? 2 : speed > 0 ? 1 : 0];
                if (next !== current) {
                    next.reset().setEffectiveWeight(1).play().crossFadeFrom(current, 0.18, false);
                    current = next;
                }
                const rate = next === actions[2] ? speed / 3.25 : next === actions[1] ? speed / 1.65 : 1;
                current.setEffectiveTimeScale(Math.max(0.62, Math.min(rate, 1.48)));
                mixer.update(delta);
                if (arm && arm.weight > 0) {
                    bakedShoulder.copy(shoulder.quaternion);
                    bakedElbow.copy(elbow.quaternion);
                    bakedSpine.copy(spine.quaternion);
                    reach(arm);
                    armOverridden = true;
                }
            },
        };
    };
}
