// 只有明确可静止的组件才允许视口休眠。自定义组件和运行时服务默认保留更新。
const passiveServices = new Set(['readiness', 'react-canvas-selection', 'react-governance-frames']);
const staticTypes = new Set(['TransformControls', 'HDRLoader', 'GridHelper', 'AxesHelper']);

export class EditorFrames {
    constructor(scene) {
        this.scene = scene;
        this.dirty = true;
        this.sleeping = false;
        this.lastDraw = 0;
        this.interactionUntil = 0;
        this.controls = scene.controls.instance;
        this.start = () => { this.dragging = true; };
        this.end = () => { this.dragging = false; };
        this.change = () => this.wake(this.dragging);
        this.controls.addEventListener('start', this.start);
        this.controls.addEventListener('end', this.end);
        this.controls.addEventListener('change', this.change);
        this.off = scene.getRuntimeService('render').onInvalidate(reason => this.wake(reason === 'component-transform-preview'));
    }

    wake(interaction = false) {
        this.dirty = true;
        if (interaction) this.interactionUntil = this.scene.getFrameTime() + 220;
        if (!this.sleeping) return;
        this.sleeping = false;
        if (this.scene.isRunning) {
            this.scene.clearScheduledFrame();
            this.scene.scheduleNextFrame();
        }
    }

    continuous(readiness) {
        const scene = this.scene;
        if (this.controls.autoRotate || scene.animationManager.needsFrame() || scene.getRuntimeService('cameraFeeds').views.size) return true;
        for (const [name, service] of scene.runtimeServices) {
            if (service.update && !passiveServices.has(name)) return true;
        }
        for (const { type, component } of readiness.records.values()) {
            if (staticTypes.has(type)) continue;
            if (type === 'Mesh' && component.config.materialType !== 'shader') continue;
            if (type === 'ModelLoader' && !component.surfaceEffectsPending) continue;
            if (type === 'ModelAnimation') continue;
            if (type === 'RailTrainPlayback' && (!component.playing || !component.fleet)) continue;
            return true;
        }
        return false;
    }

    // null 执行本帧，0 等下一次 RAF，休眠时低频复查动态状态。
    delay(timestamp) {
        this.sleeping = false;
        const scene = this.scene;
        const readiness = scene.getRuntimeService('readiness');
        const interacting = timestamp < this.interactionUntil;
        scene.renderer.setInteractionQuality(interacting);
        if (!interacting && !this.dirty && readiness.firstFrame) {
            if (!this.continuous(readiness)) {
                this.sleeping = true;
                this.resetOnDraw = true;
                return 250;
            }
            if (timestamp - this.lastDraw + 0.5 < 1000 / 30) return 0;
        }
        if (this.resetOnDraw) {
            // 组件和动画混合器分别计时，休眠期间的时间不能计入恢复后的第一帧。
            scene.animationManager.resetClock();
            for (const { component } of readiness.records.values()) component.clock?.reset?.();
            this.resetOnDraw = false;
        }
        this.dirty = false;
        this.lastDraw = timestamp;
        return null;
    }

    dispose() {
        this.off();
        this.controls.removeEventListener('start', this.start);
        this.controls.removeEventListener('end', this.end);
        this.controls.removeEventListener('change', this.change);
    }
}
