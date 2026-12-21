function sceneMaterials(scene) {
    const materials = new Set();
    scene.traverse(object => {
        if (!(object.isMesh || object.isPoints || object.isLine || object.isSprite) || !object.material) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    return materials;
}

/** WebGL 程序编译门禁，由现有场景循环轮询，可在材质释放时取消。 */
export class SceneCompilation {
    constructor(renderer, scene, camera, onMaterialDisposed) {
        this.renderer = renderer;
        this.scene = scene;
        this.materials = renderer.compile(scene, camera);
        this.onMaterialDisposed = onMaterialDisposed;
        this.disposed = false;
        for (const material of this.materials) material.addEventListener('dispose', onMaterialDisposed);
    }

    poll() {
        if (this.disposed) return 'changed';
        const current = sceneMaterials(this.scene);
        if (current.size !== this.materials.size || [...current].some(material => !this.materials.has(material))) return 'changed';
        let ready = true;
        for (const material of this.materials) {
            const program = this.renderer.properties.get(material).currentProgram;
            if (!program || typeof program.isReady !== 'function') throw new Error(`材质尚未生成 Shader program：${material.name || material.uuid}`);
            // 未启用 KHR 扩展时 isReady 直接返回 true，首帧仍检查实际链接错误。
            if (!program.isReady()) ready = false;
        }
        return ready ? 'ready' : 'pending';
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        for (const material of this.materials) material.removeEventListener('dispose', this.onMaterialDisposed);
        this.materials.clear();
    }
}
